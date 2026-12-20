//! Manage the actual options used by Minecraft and Iris/Oculus.
//! Disk order is low-to-high priority. The editor displays highest priority first.
use super::*;
use files::{checked_child, valid_name};
use std::io::Read;
use zip::ZipArchive;
fn read(path: &Path) -> Result<String> {
    if !path.exists() {
        return Ok(String::new());
    }
    ensure!(
        !path.is_symlink() && fs::metadata(path)?.len() < 4 * 1024 * 1024,
        "invalidFile"
    );
    Ok(fs::read_to_string(path)?)
}
fn get<'a>(s: &'a str, key: &str) -> Option<&'a str> {
    s.lines()
        .rev()
        .map(str::trim_start)
        .find_map(|s| s.strip_prefix(key))
}
fn set_field(s: &str, key: &str, value: &str) -> String {
    let mut lines: Vec<&str> = s
        .lines()
        .filter(|l| !l.trim_start().starts_with(key))
        .collect();
    let line = format!("{key}{value}");
    lines.push(&line);
    let end = if s.contains("\r\n") { "\r\n" } else { "\n" };
    lines.join(end) + end
}
fn properties(name: &str) -> String {
    let mut out = String::new();
    for c in name.encode_utf16() {
        if !(32..127).contains(&c) {
            out.push_str(&format!("\\u{c:04X}"))
        } else {
            out.push(c as u8 as char)
        }
    }
    out
}
fn resource_names(config: &str) -> Result<Vec<String>> {
    serde_json::from_str(get(config, "resourcePacks:").unwrap_or("[]")).context("invalidFile")
}
fn content(z: &mut ZipArchive<fs::File>, entry: &str) -> Result<Value> {
    let mut data = String::new();
    let f = z.by_name(entry)?;
    ensure!(f.size() < 1024 * 1024, "invalidFile");
    f.take(1024 * 1024).read_to_string(&mut data)?;
    ensure!(data.len() < 1024 * 1024, "invalidFile");
    Ok(serde_json::from_str(&data)?)
}
fn description(path: &Path, kind: &str) -> Result<String> {
    let data = if path.is_dir() {
        if kind == "shader" {
            ensure!(checked_child(path, "shaders")?.is_dir(), "invalidFile");
            return Ok(String::new());
        }
        serde_json::from_str(&read(&checked_child(path, "pack.mcmeta")?)?)?
    } else {
        let mut z = ZipArchive::new(fs::File::open(path)?)?;
        ensure!(z.len() < 100_000, "invalidFile");
        if kind == "shader" {
            let has_shaders = z
                .file_names()
                .any(|name| name.is_ok_and(|s| s.starts_with("shaders/") && !s.ends_with('/')));
            ensure!(has_shaders, "invalidFile");
            return Ok(String::new());
        }
        content(&mut z, "pack.mcmeta")?
    };
    let pack = &data["pack"];
    ensure!(pack.is_object(), "invalidFile");
    let format = pack
        .get("pack_format")
        .or_else(|| pack.get("min_format"))
        .map(Value::to_string)
        .unwrap_or_default();
    Ok(format.chars().take(40).collect())
}
fn inspect(name: &str, path: &Path, kind: &str) -> Result<()> {
    ensure!(
        valid_name(name) && name.len() <= 245 && !path.is_symlink(),
        "invalidFile"
    );
    if kind == "mod" {
        ensure!(name.ends_with(".jar"), "invalidFile");
        let z = ZipArchive::new(fs::File::open(path)?)?;
        ensure!(!z.is_empty() && z.len() <= 100_000, "invalidFile");
    } else {
        ensure!(name.ends_with(".zip"), "invalidFile");
        description(path, kind)?;
    }
    Ok(())
}
fn import(dir: &Path, kind: &str) -> Result<Value> {
    let ext = if kind == "mod" { "jar" } else { "zip" };
    let Some(file) = rfd::FileDialog::new().add_filter(ext, &[ext]).pick_file() else {
        return Ok(Value::Null);
    };
    let name = file
        .file_name()
        .and_then(|n| n.to_str())
        .context("invalidFile")?;
    let dest = checked_child(dir, name)?;
    ensure!(!dest.exists(), "fileChanged");
    ensure!(
        file.is_file() && fs::metadata(&file)?.len() <= 2_147_483_648,
        "invalidFile"
    );
    inspect(name, &file, kind)?;
    fs::create_dir_all(dir)?;
    let tmp = dir.join(format!(".import-{}", uuid::Uuid::new_v4()));
    let result = (|| -> Result<()> {
        let mut dst = fs::File::create_new(&tmp)?;
        std::io::copy(&mut fs::File::open(&file)?, &mut dst)?;
        dst.sync_all()?;
        drop(dst);
        inspect(name, &tmp, kind)?;
        ensure!(!dest.exists(), "fileChanged");
        fs::rename(&tmp, dest)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(tmp);
    }
    result?;
    Ok(json!(name))
}
fn persist(path: &Path, old: &str, next: &str) -> Result<()> {
    if old != next {
        ensure!(read(path)? == old, "fileChanged");
        fs::create_dir_all(path.parent().context("Directory")?)?;
        if path.exists() {
            atomic(&path.with_extension("astral.previous"), old.as_bytes())?
        }
        atomic(path, next.as_bytes())?;
    }
    Ok(())
}
pub fn execute(job: &Job, op: &str, data: &Value) -> Result<Value> {
    let p = &data["instance"];
    let game = checked_child(&job.instance(p)?, "game")?;
    let kind = string(&data["kind"])?;
    let dir = checked_child(
        &game,
        match kind {
            "resourcepack" => "resourcepacks",
            "shader" => "shaderpacks",
            "mod" => "mods",
            _ => bail!("invalidFile"),
        },
    )?;
    let _lock = if op != "packs" {
        Some(session::lock(&job.root, p)?)
    } else {
        None
    };
    if op == "importAddon" {
        return import(&dir, kind);
    }
    if op == "removeAddon" {
        let name = string(&data["name"])?;
        let source = checked_child(&dir, name)?;
        ensure!(
            source.is_file()
                && if kind == "mod" {
                    name.ends_with(".jar") || name.ends_with(".jar.disabled")
                } else {
                    name.ends_with(".zip")
                },
            "invalidFile"
        );
        let tmp = checked_child(&job.root, "trash")?.join(uuid::Uuid::new_v4().to_string());
        fs::create_dir_all(&tmp)?;
        fs::rename(source, tmp.join(name))?;
        return Ok(Value::Null);
    }
    let resources = kind == "resourcepack";
    ensure!(resources || kind == "shader", "invalidFile");
    let config = checked_child(&game, "config")?;
    let setting = if resources {
        checked_child(&game, "options.txt")?
    } else {
        let iris = checked_child(&config, "iris.properties")?;
        let oculus = checked_child(&config, "oculus.properties")?;
        if oculus.exists() && !iris.exists() {
            oculus
        } else {
            iris
        }
    };
    let raw = read(&setting)?;
    let packs = if resources {
        resource_names(&raw)?
    } else {
        vec![]
    };
    let active = get(&raw, "shaderPack=").unwrap_or("");
    let mut names = vec![];
    let mut rows = Vec::new();
    if dir.is_dir() {
        for i in fs::read_dir(&dir)? {
            let e = i?;
            let file = e.file_type()?;
            let name = e.file_name().to_string_lossy().to_string();
            if !valid_name(&name) || !(file.is_dir() || (file.is_file() && name.ends_with(".zip")))
            {
                continue;
            }
            names.push(name.clone());
            let position = if resources {
                packs.iter().position(|v| v == &format!("file/{name}"))
            } else {
                ((active == name || active == properties(&name))
                    && get(&raw, "enableShaders=") != Some("false"))
                .then_some(0)
            };
            let format = description(&e.path(), kind);
            rows.push(json!({"name":name,"size":if file.is_file(){e.metadata()?.len()}else{0},"enabled":position.is_some(),"order":position.map(|v|v+1).unwrap_or(0),"valid":format.is_ok(),"format":format.unwrap_or_default(),"directory":file.is_dir()}));
        }
    }
    if op == "packs" {
        rows.sort_by(|a, b| {
            b["order"]
                .as_u64()
                .cmp(&a["order"].as_u64())
                .then_with(|| a["name"].as_str().cmp(&b["name"].as_str()))
        });
        return Ok(Value::Array(rows));
    }
    ensure!(op == "savePacks", "Unknown command");
    let mut wanted = Vec::new();
    for f in list(&data["enabled"])? {
        let name = string(f)?;
        ensure!(
            names.iter().any(|n| n == name) && !wanted.contains(&name),
            "fileChanged"
        );
        description(&checked_child(&dir, name)?, kind)?;
        wanted.push(name);
    }
    let next = if resources {
        let mut chosen = packs;
        chosen.retain(|p| {
            !p.strip_prefix("file/")
                .is_some_and(|s| names.iter().any(|n| n == s))
        });
        if !chosen.iter().any(|p| p == "vanilla") {
            chosen.insert(0, "vanilla".into())
        }
        chosen.extend(wanted.iter().rev().map(|name| format!("file/{name}")));
        set_field(&raw, "resourcePacks:", &serde_json::to_string(&chosen)?)
    } else {
        ensure!(wanted.len() <= 1, "invalidFile");
        let s = set_field(
            &raw,
            "enableShaders=",
            if wanted.is_empty() { "false" } else { "true" },
        );
        set_field(
            &s,
            "shaderPack=",
            &properties(wanted.first().unwrap_or(&"")),
        )
    };
    persist(&setting, &raw, &next)?;
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn local() -> Result<(Job, Value, PathBuf)> {
        let job = Job {
            app: None,
            http: client()?,
            flag: Arc::default(),
            root: std::env::temp_dir().join(uuid::Uuid::new_v4().to_string()),
        };
        let p = json!({"id":uuid::Uuid::new_v4().to_string()});
        let game = job.instance(&p)?.join("game");
        fs::create_dir_all(&game)?;
        Ok((job, p, game))
    }
    #[test]
    fn persist_order_and_vanilla() -> Result<()> {
        let (job, p, game) = local()?;
        for name in ["First", "Second"] {
            let sub = game.join("resourcepacks").join(name);
            fs::create_dir_all(&sub)?;
            fs::write(sub.join("pack.mcmeta"), r#"{"pack":{"pack_format":46}}"#)?;
        }
        let old="fullscreen:true\nresourcePacks:[\"vanilla\",\"fabric:abc\",\"file/First\"]\nsoundCategory_music:0.3\n";
        fs::write(game.join("options.txt"), old)?;
        let mut input = json!({"instance":p,"kind":"resourcepack","enabled":["Second","First"]});
        execute(&job, "savePacks", &input)?;
        let raw = fs::read_to_string(game.join("options.txt"))?;
        assert_eq!(
            resource_names(&raw)?,
            ["vanilla", "fabric:abc", "file/First", "file/Second"]
        );
        assert_eq!(get(&raw, "soundCategory_music:"), Some("0.3"));
        assert_eq!(
            fs::read_to_string(game.join("options.astral.previous"))?,
            old
        );
        let list = execute(&job, "packs", &input)?;
        assert_eq!(list[0]["name"], "Second");
        input["enabled"] = json!(["../fail"]);
        assert!(execute(&job, "savePacks", &input).is_err());
        assert_eq!(fs::read_to_string(game.join("options.txt"))?, raw);
        fs::remove_dir_all(&job.root)?;
        Ok(())
    }
    #[test]
    fn one_shader_at_a_time() -> Result<()> {
        let (job, p, game) = local()?;
        for name in ["Зима", "Summer"] {
            fs::create_dir_all(game.join("shaderpacks").join(name).join("shaders"))?
        }
        let mut input = json!({"instance":p,"kind":"shader","enabled":["Зима","Summer"]});
        assert!(execute(&job, "savePacks", &input).is_err());
        input["enabled"] = json!(["Зима"]);
        execute(&job, "savePacks", &input)?;
        let path = game.join("config/iris.properties");
        assert!(fs::read_to_string(&path)?.contains("enableShaders=true"));
        assert_eq!(execute(&job, "packs", &input)?[0]["name"], "Зима");
        input["enabled"] = json!([]);
        execute(&job, "savePacks", &input)?;
        assert!(fs::read_to_string(path)?.contains("enableShaders=false"));
        fs::remove_dir_all(job.root)?;
        Ok(())
    }
}
