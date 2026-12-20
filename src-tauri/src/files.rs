use super::*;
use std::io::{Read, Write};
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};
pub(crate) fn checked_child(parent: &Path, name: &str) -> Result<PathBuf> {
    ensure!(valid_name(name), "Unsafe path");
    let path = parent.join(name);
    ensure!(!path.is_symlink(), "Unexpected symbolic link");
    Ok(path)
}
pub const FOLDERS: [&str; 5] = ["mods", "resourcepacks", "shaderpacks", "saves", "config"];
pub(crate) fn valid_name(s: &str) -> bool {
    let stem = s
        .split('.')
        .next()
        .unwrap_or_default()
        .trim_end()
        .to_ascii_uppercase();
    let device = stem
        .strip_prefix("COM")
        .or_else(|| stem.strip_prefix("LPT"));

    !s.is_empty()
        && !s.starts_with('.')
        && !s.ends_with(['.', ' '])
        && !s.contains(['\\', '/', ':', '\0'])
        && !s.chars().any(|c| c.is_control())
        && !s.contains(['<', '>', '"', '|', '?', '*'])
        && !matches!(
            stem.as_str(),
            "CON" | "PRN" | "NUL" | "AUX" | "CONIN$" | "CONOUT$"
        )
        && !matches!(
            device,
            Some("0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³")
        )
}
fn allowed(path: &str) -> bool {
    path == "options.txt"
        || path.split_once('/').is_some_and(|(first, rest)| {
            FOLDERS.contains(&first) && rest.split('/').all(valid_name)
        })
}
fn add(z: &mut ZipWriter<fs::File>, game: &Path, p: &Path) -> Result<()> {
    if !p.exists() || p.is_symlink() {
        return Ok(());
    }
    let name = p.strip_prefix(game)?.to_string_lossy().replace('\\', "/");
    // A player's local wardrobe belongs to this device and is opt-in per instance.
    if name == format!("mods/{}", bridge::NAME) || name == format!("mods/{}.disabled", bridge::NAME)
    {
        return Ok(());
    }
    if name.starts_with("saves/") && name.ends_with("/session.lock") {
        return Ok(());
    }
    if p.is_dir() {
        let _hold = if name.starts_with("saves/")
            && name.split('/').count() == 2
            && p.join("level.dat").is_file()
        {
            Some(worlds::guard_world(p)?)
        } else {
            None
        };
        for f in fs::read_dir(p)? {
            add(z, game, &f?.path())?
        }
    } else if p.is_file() && allowed(&name) {
        z.start_file(name, SimpleFileOptions::default())?;
        std::io::copy(&mut fs::File::open(p)?, z)?;
    }
    Ok(())
}
fn pack(game: &Path, p: &Value, out: &Path) -> Result<()> {
    let mut z = ZipWriter::new(fs::File::create_new(out)?);
    z.start_file("astral.json", SimpleFileOptions::default())?;
    z.write_all(&serde_json::to_vec(
        &json!({"name":p["name"],"description":p["description"].as_str().unwrap_or_default(),"version":p["version"],"loader":p["loader"],"cover":p["cover"]}),
    )?)?;
    for dir in FOLDERS.into_iter().chain(["options.txt"]) {
        add(&mut z, game, &game.join(dir))?
    }
    z.finish()?.sync_all()?;
    Ok(())
}
fn extract(path: &Path, game: &Path) -> Result<Value> {
    let mut zip = ZipArchive::new(fs::File::open(path)?)?;
    ensure!(zip.len() <= 50000, "Archive item limit");
    let mut metadata = String::new();
    let manifest = zip.by_name("astral.json")?;
    ensure!(manifest.size() <= 4096, "Manifest size");
    manifest.take(4097).read_to_string(&mut metadata)?;
    let p: Value = serde_json::from_str(&metadata)?;
    let name = string(&p["name"])?.trim();
    ensure!(!name.is_empty() && name.len() <= 256, "Invalid name");
    let description = p["description"].as_str().unwrap_or_default();
    ensure!(
        description.encode_utf16().count() <= 500,
        "Invalid description"
    );
    let v = safe(string(&p["version"])?)?;
    ensure!(
        v.contains('.')
            && v.split('.')
                .all(|s| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit())),
        "Invalid release"
    );
    let kind = string(&p["loader"])?;
    ensure!(
        matches!(kind, "Fabric" | "Vanilla" | "Forge" | "NeoForge"),
        "Loader"
    );
    let mut budget = 8u64 << 30;
    for i in 0..zip.len() {
        let mut f = zip.by_index(i)?;
        let name = f.name()?.into_owned();
        if name == "astral.json" || f.is_dir() {
            continue;
        }
        ensure!(
            allowed(&name) && f.enclosed_name().is_some() && !f.is_symlink() && f.size() <= budget,
            "Unsafe archive entry"
        );
        let out = game.join(name);
        fs::create_dir_all(out.parent().context("Parent")?)?;
        let count = std::io::copy(
            &mut f.by_ref().take(budget + 1),
            &mut fs::File::create_new(out)?,
        )?;
        ensure!(count <= budget && count == f.size(), "Size limit");
        budget -= count;
    }
    Ok(
        json!({"name":name,"description":description,"version":v,"loader":kind,"favorite":false,"cover":p["cover"].as_u64().unwrap_or(0).min(2)}),
    )
}
fn toggle_mods(dir: &Path, names: &[&str]) -> Result<()> {
    ensure!(!names.is_empty() && names.len() <= 4096, "invalidFile");
    let mut plan = Vec::new();
    let mut seen = std::collections::BTreeSet::new();
    for &name in names {
        ensure!(seen.insert(name.to_lowercase()), "duplicateMod");
        ensure!(
            name.ends_with(".jar") || name.ends_with(".jar.disabled"),
            "invalidFile"
        );
        let target = if let Some(n) = name.strip_suffix(".disabled") {
            n.to_owned()
        } else {
            format!("{name}.disabled")
        };
        let from = checked_child(dir, name)?;
        let to = checked_child(dir, &target)?;
        ensure!(from.is_file() && !to.exists(), "fileChanged");
        plan.push((from, to));
    }
    for (i, (from, to)) in plan.iter().enumerate() {
        if let Err(e) = fs::rename(from, to) {
            for (prev, next) in plan[..i].iter().rev() {
                fs::rename(next, prev).context("Mod state rollback")?;
            }
            return Err(e.into());
        }
    }
    Ok(())
}
impl Job {
    pub fn instance(&self, p: &Value) -> Result<PathBuf> {
        let id = uuid::Uuid::parse_str(string(&p["id"])?)?;
        checked_child(&checked_child(&self.root, "instances")?, &id.to_string())
    }
    pub fn files(&self, op: &str, input: &Value) -> Result<Value> {
        let p = &input["instance"];
        let home = self.instance(p)?;
        let game = checked_child(&home, "game")?;
        match op {
            "gamePath" => return Ok(json!(game)),
            "export" => {
                if let Some(path) = rfd::FileDialog::new()
                    .set_file_name("astral.zip")
                    .add_filter("ZIP", &["zip"])
                    .save_file()
                {
                    let tmp = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
                    ensure!(
                        !tmp.starts_with(&game),
                        "Choose a location outside this instance"
                    );
                    pack(&game, p, &tmp)?;
                    fs::rename(tmp, path)?;
                    return Ok(json!(true));
                }
            }
            "import" => {
                if let Some(path) = rfd::FileDialog::new()
                    .add_filter("ZIP", &["zip"])
                    .pick_file()
                {
                    ensure!(!home.exists(), "Instance exists");
                    let temp = home.with_extension(format!("{}.import", uuid::Uuid::new_v4()));
                    fs::create_dir_all(home.parent().context("Parent")?)?;
                    fs::create_dir(&temp)?;
                    let mut data = match extract(&path, &temp.join("game")) {
                        Ok(p) => p,
                        Err(e) => {
                            let _ = fs::remove_dir_all(&temp);
                            return Err(e);
                        }
                    };
                    fs::rename(temp, home)?;
                    data["id"] = p["id"].clone();
                    return Ok(data);
                }
            }
            "remove" => {
                if home.exists() {
                    let trash = checked_child(&self.root, "trash")?;
                    fs::create_dir_all(&trash)?;
                    fs::rename(&home, trash.join(uuid::Uuid::new_v4().to_string()))?
                }
            }
            "folder" => {
                let sub = input["sub"].as_str().unwrap_or("");
                ensure!(
                    sub.is_empty() || FOLDERS.contains(&sub) || sub == "logs",
                    "Directory"
                );
                let dir = if sub.is_empty() {
                    game
                } else {
                    checked_child(&game, sub)?
                };
                fs::create_dir_all(&dir)?;
                open::that_detached(dir)?
            }
            "list" => {
                let mut items = vec![];
                for folder in FOLDERS {
                    let dir = checked_child(&game, folder)?;
                    if dir.is_dir() {
                        for entry in fs::read_dir(dir)? {
                            let e = entry?;
                            let kind = e.file_type()?;
                            if !(kind.is_dir() || kind.is_file()) {
                                continue;
                            }
                            items.push(json!({"folder":folder,"directory":kind.is_dir(),"name":e.file_name().to_string_lossy(),"size":e.metadata()?.len()}))
                        }
                    }
                }
                return Ok(json!(items));
            }
            "toggle" | "toggleMods" => {
                let names = if op == "toggle" {
                    vec![string(&input["name"])?]
                } else {
                    list(&input["files"])?
                        .iter()
                        .map(string)
                        .collect::<Result<Vec<_>>>()?
                };
                toggle_mods(&checked_child(&game, "mods")?, &names)?;
            }
            _ => bail!("Unknown action"),
        }
        Ok(Value::Null)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn toggle_multiple_preflights_every_path() -> Result<()> {
        let d = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir(&d)?;
        fs::write(d.join("alpha.jar"), "a")?;
        fs::write(d.join("beta.jar"), "b")?;
        fs::write(d.join("beta.jar.disabled"), "existing")?;
        assert!(toggle_mods(&d, &["alpha.jar", "../beta.jar"]).is_err());
        assert!(toggle_mods(&d, &["alpha.jar", "beta.jar"]).is_err());
        assert_eq!(fs::read_to_string(d.join("alpha.jar"))?, "a");
        assert_eq!(fs::read_to_string(d.join("beta.jar.disabled"))?, "existing");
        fs::remove_file(d.join("beta.jar.disabled"))?;
        toggle_mods(&d, &["alpha.jar", "beta.jar"])?;
        assert_eq!(fs::read_to_string(d.join("beta.jar.disabled"))?, "b");
        toggle_mods(&d, &["alpha.jar.disabled", "beta.jar.disabled"])?;
        assert!(d.join("alpha.jar").is_file() && d.join("beta.jar").is_file());
        fs::remove_dir_all(d)?;
        Ok(())
    }
    #[test]
    fn archive_guard() {
        for s in [
            "mods/../foo",
            "mods//foo",
            "mods/a\\b",
            "config/C:payload",
            "mods/.",
            "engine/launcher.jar",
            "/root",
            "mods/CON.txt",
            "mods/com9.jar",
            "mods/LPT².jar",
            "mods/invalid?.jar",
            "config/PRN .ini",
        ] {
            assert!(!allowed(s))
        }
    }
    #[test]
    fn roundtrip() {
        let d = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir_all(d.join("game/saves/test")).unwrap();
        fs::write(d.join("game/saves/test/level.dat"), "data").unwrap();
        let p = json!({"name":"Мир","description":"Дальний мир 🌌","loader":"Vanilla","version":"1.21.4","jvm":"ignored"});
        let invalid = d.join("bad.zip");
        let mut invalid_p = p.clone();
        invalid_p["version"] = json!("invalid-version");
        pack(&d.join("game"), &invalid_p, &invalid).unwrap();
        assert!(extract(&invalid, &d.join("broken-copy")).is_err());
        let archive = d.join("a.zip");
        pack(&d.join("game"), &p, &archive).unwrap();
        let r = extract(&archive, &d.join("copy")).unwrap();
        assert_eq!(r["name"], "Мир");
        assert_eq!(r["description"], "Дальний мир 🌌");
        assert!(r.get("jvm").is_none());
        assert_eq!(
            fs::read_to_string(d.join("copy/saves/test/level.dat")).unwrap(),
            "data"
        );
        fs::remove_dir_all(d).unwrap()
    }
}
