//! Modrinth identifies content by full SHA-512. No local paths, account information,
//! screenshots or cosmetics are sent when checking for updates.
use super::*;
use files::{checked_child, valid_name};
use sha2::{Digest, Sha512};
use std::collections::{BTreeMap, BTreeSet};
use std::io::Read;
use zip::ZipArchive;

const API: &str = "https://api.modrinth.com/v2";
pub fn hash(file: &Path) -> Result<String> {
    let mut digest = Sha512::new();
    std::io::copy(&mut fs::File::open(file)?, &mut digest)?;
    Ok(format!("{:x}", digest.finalize()))
}
fn post(job: &Job, method: &str, data: &Value) -> Result<Value> {
    let resp = job
        .http
        .post(format!("{API}/{method}"))
        .json(data)
        .send()?
        .error_for_status()?;
    let mut body = Vec::new();
    resp.take(32 * 1024 * 1024 + 1).read_to_end(&mut body)?;
    ensure!(body.len() <= 32 * 1024 * 1024, "API size limit");
    Ok(serde_json::from_slice(&body)?)
}
pub fn check_updates(job: &Job, p: &Value) -> Result<Value> {
    let loader = match string(&p["loader"])? {
        "Fabric" => "fabric",
        "Forge" => "forge",
        "NeoForge" => "neoforge",
        _ => return Ok(json!([])),
    };
    let version = safe(string(&p["version"])?)?;
    let game = checked_child(&job.instance(p)?, "game")?;
    let dir = checked_child(&game, "mods")?;
    let mut files = vec![];
    let mut available = vec![];
    if !dir.is_dir() {
        return Ok(json!([]));
    }
    for entry in fs::read_dir(&dir)? {
        let e = entry?;
        let name = e.file_name().to_string_lossy().to_string();
        if valid_name(&name)
            && name.ends_with(".jar")
            && e.file_type()?.is_file()
            && !name.starts_with("astral-cosmetics-")
        {
            files.push((name, hash(&e.path())?));
        }
    }
    for group in files.chunks(60) {
        let hashes: Vec<_> = group.iter().map(|(_, h)| h).collect();
        let current = post(
            job,
            "version_files",
            &json!({"algorithm":"sha512","hashes":hashes}),
        )?;
        let latest = post(
            job,
            "version_files/update",
            &json!({"algorithm":"sha512","hashes":hashes,"loaders":[loader],"game_versions":[version],"version_types":["release"]}),
        )?;
        for (file, h) in group {
            let old = &current[h];
            let candidate = &latest[h];
            if old.is_null() {
                continue;
            }
            let Some(project) = old["project_id"].as_str() else {
                continue;
            };
            let compatible = project == candidate["project_id"]
                && candidate["version_type"] == "release"
                && candidate["game_versions"]
                    .as_array()
                    .is_some_and(|versions| versions.iter().any(|v| v == version))
                && candidate["loaders"]
                    .as_array()
                    .is_some_and(|list| list.iter().any(|v| v == loader));
            let newer = compatible
                && old["id"] != candidate["id"]
                && string(&candidate["date_published"])? > string(&old["date_published"])?;
            available.push(
                json!({"project":project,"file":file,"hash":h,"installed":old["version_number"],
       "release":if newer{candidate["id"].as_str()}else{None},
       "version":if newer{candidate["version_number"].as_str()}else{None},"matched":compatible}),
            );
        }
    }
    Ok(json!(available))
}
// Every update is bound to the exact file selected in the UI.
pub fn source(job: &Job, dir: &Path, input: &Value) -> Result<Option<(PathBuf, String)>> {
    let update = &input["update"];
    if update.is_null() {
        return Ok(None);
    }
    let name = string(&update["file"])?;
    let h = string(&update["hash"])?;
    ensure!(
        input["kind"] == "mod"
            && name.ends_with(".jar")
            && h.len() == 128
            && h.bytes().all(|c| c.is_ascii_hexdigit()),
        "invalidFile"
    );
    let path = checked_child(dir, name)?;
    ensure!(path.is_file() && hash(&path)? == h, "fileChanged");
    let version = job.get(&format!("{API}/version_file/{h}?algorithm=sha512"))?;
    ensure!(version["project_id"] == input["project"], "fileChanged");
    Ok(Some((path, safe(string(&update["release"])?)?.to_owned())))
}
pub type Artifact = (String, String, String, bool);
pub fn deploy(
    job: &Job,
    dir: &Path,
    input: &Value,
    files: &[Artifact],
    source: Option<&Path>,
) -> Result<()> {
    let loader = string(&input["instance"]["loader"])?;
    let is_mod = input["kind"] == "mod";
    let parent = dir.parent().context("Directory")?;
    fs::create_dir_all(dir)?;
    let work = parent.join(format!(".astral-install-{}", uuid::Uuid::new_v4()));
    fs::create_dir(&work)?;
    let result = (|| -> Result<()> {
        let mut pending = Vec::new();
        let mut ids = BTreeSet::new();
        let mut existing = BTreeMap::new();
        if is_mod {
            for entry in fs::read_dir(dir)? {
                let e = entry?;
                let path = e.path();
                if e.file_type()?.is_file()
                    && path.extension().is_some_and(|x| x == "jar")
                    && Some(path.as_path()) != source
                {
                    if let Some(id) = modinfo::identity(&path, loader) {
                        existing.insert(id, path);
                    }
                }
            }
        }
        for (i, (url, name, h, pinned)) in files.iter().enumerate() {
            job.progress("content", i, files.len());
            let dest = checked_child(dir, name)?;
            if dest.is_file() && hash(&dest)?.eq_ignore_ascii_case(h) {
                ensure!(i != 0 || source.is_none(), "fileChanged");
                continue;
            }
            ensure!(
                !dest.exists() || Some(dest.as_path()) == source,
                "fileChanged"
            );
            ensure!(h.len() == 128, "Missing digest");
            let tmp = checked_child(&work, name)?;
            ensure!(!tmp.exists(), "Duplicate filename");
            job.download(url, &tmp, h)?;
            let z = ZipArchive::new(fs::File::open(&tmp)?)?;
            ensure!(!z.is_empty(), "invalidFile");
            if is_mod {
                if let Some(id) = modinfo::identity(&tmp, loader) {
                    ensure!(ids.insert(id.clone()), "duplicateMod");
                    if existing.contains_key(&id) {
                        if i > 0 {
                            // Keep installed dependencies. A version pin must be resolved explicitly.
                            if !pinned {
                                continue;
                            }
                        }
                        bail!("duplicateMod")
                    }
                }
            }
            pending.push((tmp, dest));
        }
        job.check()?;
        let mut archived = None;
        if let Some(original) = source {
            ensure!(hash(original)? == input["update"]["hash"], "fileChanged");
            let dir = checked_child(&job.instance(&input["instance"])?, "mod-backups")?
                .join(uuid::Uuid::new_v4().to_string());
            fs::create_dir_all(&dir)?;
            let copy = dir.join(original.file_name().context("Mod")?);
            fs::rename(original, &copy)?;
            archived = Some((original, copy));
        }
        let mut written = Vec::new();
        for (tmp, dest) in pending {
            if let Err(e) = fs::rename(tmp, &dest) {
                for d in written {
                    let _ = fs::remove_file(d);
                }
                if let Some((old, copy)) = archived {
                    fs::rename(copy, old).context("Update rollback")?
                }
                return Err(e.into());
            }
            written.push(dest);
        }
        Ok(())
    })();
    let _ = fs::remove_dir_all(work);
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "Uses Modrinth's live API and a real historical release of Sodium, without executing any mod"]
    fn live_update() -> Result<()> {
        let j = Job {
            http: client()?,
            app: None,
            root: std::env::temp_dir().join(uuid::Uuid::new_v4().to_string()),
            flag: Arc::default(),
        };
        let p = json!({"id":uuid::Uuid::new_v4().to_string(),"version":"1.21.4","loader":"Fabric"});
        let old = j.get(&format!("{API}/version/joBzVWtR"))?;
        let f = &old["files"][0];
        let path = j
            .instance(&p)?
            .join("game/mods")
            .join(string(&f["filename"])?);
        j.download(string(&f["url"])?, &path, string(&f["hashes"]["sha512"])?)?;
        let list = check_updates(&j, &p)?;
        let plan = &list[0];
        ensure!(plan["release"].is_string() && plan["project"] == old["project_id"]);
        let mut req = json!({"instance":p,"kind":"mod","project":old["project_id"],"update":plan});
        req["update"]["hash"] = json!("0".repeat(128));
        ensure!(j.install_mod(&req).is_err() && path.is_file());
        req["update"] = plan.clone();
        j.install_mod(&req)?;
        ensure!(!path.exists());
        let result = modinfo::scan(&j, &p)?;
        ensure!(result[0]["id"] == "sodium" && result[0]["loader"] == "Fabric");
        ensure!(check_updates(&j, &p)?[0]["release"].is_null());
        let b = fs::read_dir(j.instance(&p)?.join("mod-backups"))?
            .next()
            .context("missing archive")??;
        let backup = b.path().join(path.file_name().unwrap());
        assert_eq!(hash(&backup)?, plan["hash"]);
        fs::remove_dir_all(j.root)?;
        Ok(())
    }
}
