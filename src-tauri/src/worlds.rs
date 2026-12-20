//! World snapshots. The save being restored is never extracted over a live directory.
use super::*;
use files::{checked_child, valid_name};
use std::io::{Read, Write};
use uuid::Uuid;
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};
const BUDGET: u64 = 16u64 << 30;
const FILES: usize = 100_000;

fn world_name(value: &Value) -> Result<&str> {
    let name = string(value)?;
    ensure!(valid_name(name) && name.len() <= 255, "invalidFile");
    Ok(name)
}
// Match FileChannel.tryLock used by Minecraft, including games started by
// another application. std::fs::File::try_lock uses flock on Linux, which is
// independent of Java NIO's POSIX record lock.
pub(crate) fn guard_world(src: &Path) -> Result<fs::File> {
    ensure!(src.is_dir() && !src.is_symlink(), "noWorld");
    let file = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(checked_child(src, "session.lock")?)?;
    #[cfg(target_os = "linux")]
    rustix::fs::fcntl_lock(&file, rustix::fs::FlockOperation::NonBlockingLockExclusive)
        .map_err(|_| anyhow::anyhow!("worldBusy"))?;
    #[cfg(not(target_os = "linux"))]
    file.try_lock().map_err(|_| anyhow::anyhow!("worldBusy"))?;
    Ok(file)
}
fn add_world(
    z: &mut ZipWriter<fs::File>,
    d: &Path,
    prefix: &str,
    count: &mut usize,
    budget: &mut u64,
    depth: usize,
) -> Result<()> {
    ensure!(depth <= 48, "fileSize");
    for e in fs::read_dir(d)? {
        let e = e?;
        let flag = e.file_type()?;
        let name = e
            .file_name()
            .into_string()
            .map_err(|_| anyhow::anyhow!("invalidFile"))?;
        if name == "session.lock" && depth == 0 {
            continue;
        }
        ensure!(
            valid_name(&name) && !flag.is_symlink(),
            "Unsafe world entry"
        );
        let rel = format!("{prefix}/{name}");
        if flag.is_dir() {
            add_world(z, &e.path(), &rel, count, budget, depth + 1)?
        } else {
            let len = e.metadata()?.len();
            ensure!(
                flag.is_file() && *count < FILES && len <= *budget,
                "World size limit"
            );
            z.start_file(rel, SimpleFileOptions::default())?;
            let written = std::io::copy(&mut fs::File::open(e.path())?.take(len + 1), z)?;
            ensure!(len == written, "World changed");
            *count += 1;
            *budget -= len;
        }
    }
    Ok(())
}

fn write_snapshot(src: &Path, dir: &Path, name: &str, reason: &str, note: &str) -> Result<String> {
    ensure!(
        !src.is_symlink() && checked_child(src, "level.dat")?.is_file(),
        "noWorld"
    );
    fs::create_dir_all(dir)?;
    let id = Uuid::new_v4().to_string();
    let target = dir.join(format!("{id}.zip"));
    let tmp = dir.join(format!("{id}.part"));
    let result = (|| -> Result<()> {
        let mut z = ZipWriter::new(fs::File::create_new(&tmp)?);
        z.start_file("backup.json", SimpleFileOptions::default())?;
        z.write_all(&serde_json::to_vec(
            &json!({"v":1,"name":name,"at":session::millis(),"reason":reason,"note":note}),
        )?)?;
        add_world(&mut z, src, "world", &mut 0, &mut { BUDGET }, 0)?;
        z.finish()?.sync_all()?;
        fs::rename(&tmp, target)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result?;
    Ok(id)
}
fn meta(z: &mut ZipArchive<fs::File>) -> Result<Value> {
    ensure!(z.len() <= FILES + 1, "World size limit");
    let mut bytes = Vec::new();
    z.by_name("backup.json")?
        .take(4097)
        .read_to_end(&mut bytes)?;
    ensure!(bytes.len() <= 4096, "invalidFile");
    let v: Value = serde_json::from_slice(&bytes)?;
    ensure!(
        v["v"] == 1 && v["at"].is_u64() && v["note"].is_string(),
        "invalidFile"
    );
    world_name(&v["name"])?;
    Ok(v)
}
fn unpack(z: &mut ZipArchive<fs::File>, temp: &Path) -> Result<()> {
    let mut budget = BUDGET;
    for i in 0..z.len() {
        let mut entry = z.by_index(i)?;
        let entry_name = entry.name()?.into_owned();
        if entry_name == "backup.json" {
            continue;
        }
        let path = entry_name.strip_prefix("world/").context("invalidFile")?;
        ensure!(
            !entry.is_dir()
                && !entry.is_symlink()
                && entry.enclosed_name().is_some()
                && path.split('/').count() <= 49
                && path.split('/').all(valid_name)
                && path != "session.lock"
                && entry.size() <= budget,
            "Unsafe archive entry"
        );
        let file = temp.join(path);
        fs::create_dir_all(file.parent().context("Directory")?)?;
        let size = entry.size();
        let mut dest = fs::File::create_new(&file)?;
        let n = std::io::copy(&mut entry.by_ref().take(size + 1), &mut dest)?;
        ensure!(n == size, "Size mismatch");
        budget -= n;
    }
    ensure!(temp.join("level.dat").is_file(), "noWorld");
    Ok(())
}
fn restore(src: &Path, dir: &Path, saves: &Path, name: &str) -> Result<()> {
    let mut z = ZipArchive::new(fs::File::open(src)?)?;
    let v = meta(&mut z)?;
    ensure!(v["name"] == name, "Wrong world");
    let game = saves.parent().context("Game directory")?;
    let dest = checked_child(saves, name)?;
    let token = Uuid::new_v4();
    let temp = game.join(format!(".restore-{token}"));
    let old = game.join(format!(".original-{token}"));
    fs::create_dir_all(saves)?;
    fs::create_dir(&temp)?;
    let write = (|| -> Result<()> {
        unpack(&mut z, &temp)?;
        let guard = if dest.exists() {
            Some(guard_world(&dest)?)
        } else {
            None
        };
        if dest.exists() {
            write_snapshot(&dest, dir, name, "beforeRestore", "")?;
            fs::rename(&dest, &old)?;
        }
        if let Err(e) = fs::rename(&temp, &dest) {
            if old.exists() {
                fs::rename(&old, &dest).context("Restore rollback")?;
            }
            return Err(e.into());
        }
        drop(guard);
        if old.exists() {
            fs::remove_dir_all(&old)?
        }
        Ok(())
    })();
    if write.is_err() && temp.is_dir() {
        let _ = fs::remove_dir_all(temp);
    }
    write
}
pub fn execute(job: &Job, op: &str, data: &Value) -> Result<Value> {
    let p = &data["instance"];
    let home = job.instance(p)?;
    let game = checked_child(&home, "game")?;
    let saves = checked_child(&game, "saves")?;
    let backups = checked_child(&job.root, "world-backups")?;
    let dir = checked_child(&backups, &Uuid::parse_str(string(&p["id"])?)?.to_string())?;
    if op == "worlds" {
        let mut worlds = std::collections::BTreeSet::new();
        let mut copies = vec![];
        let mut broken = 0_usize;
        if saves.is_dir() {
            for row in fs::read_dir(&saves)? {
                let e = row?;
                let name = e.file_name().to_string_lossy().to_string();
                if e.file_type()?.is_dir()
                    && valid_name(&name)
                    && e.path().join("level.dat").is_file()
                    && !e.path().join("level.dat").is_symlink()
                {
                    worlds.insert(name);
                }
            }
        }
        if dir.is_dir() {
            for row in fs::read_dir(&dir)? {
                let e = row?;
                let file = e.path();
                let Some(id) = file.file_stem().and_then(|n| n.to_str()) else {
                    continue;
                };
                if !e.file_type()?.is_file()
                    || file.extension().and_then(|ext| ext.to_str()) != Some("zip")
                    || Uuid::parse_str(id).is_err()
                {
                    continue;
                }
                let parsed =
                    (|| -> Result<Value> { meta(&mut ZipArchive::new(fs::File::open(&file)?)?) })();
                match parsed{
        Ok(v)=>copies.push(json!({"name":v["name"],"at":v["at"],"note":v["note"],"reason":v["reason"],"id":id,"size":e.metadata()?.len()})),
        Err(_)=>broken+=1,
       }
            }
        }
        copies.sort_by_key(|v| std::cmp::Reverse(v["at"].as_u64()));
        return Ok(json!({"worlds":worlds,"copies":copies,"broken":broken}));
    }
    if op == "worldFolder" {
        fs::create_dir_all(&dir)?;
        open::that_detached(dir)?;
        return Ok(Value::Null);
    }
    let _hold = session::lock(&job.root, p)?;
    let name = world_name(&data["world"])?;
    if op == "worldBackup" {
        let note = data["note"].as_str().unwrap_or("").trim();
        ensure!(note.len() <= 480, "invalidFile");
        let src = checked_child(&saves, name)?;
        let _guard = guard_world(&src)?;
        return Ok(json!(write_snapshot(&src, &dir, name, "manual", note)?));
    }
    let id = Uuid::parse_str(string(&data["id"])?)?;
    let file = checked_child(&dir, &format!("{id}.zip"))?;
    ensure!(file.is_file(), "invalidFile");
    match op {
        "worldRestore" => restore(&file, &dir, &saves, name)?,
        "worldDelete" => {
            let snapshot = meta(&mut ZipArchive::new(fs::File::open(&file)?)?)?;
            ensure!(snapshot["name"] == name, "Wrong world");
            let trash = checked_child(&job.root, "trash")?;
            fs::create_dir_all(&trash)?;
            fs::rename(file, trash.join(format!("snapshot-{}.zip", Uuid::new_v4())))?;
        }
        _ => bail!("Unknown command"),
    }
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn root() -> Result<(Job, Value, PathBuf)> {
        let j = Job {
            http: client()?,
            app: None,
            root: std::env::temp_dir().join(Uuid::new_v4().to_string()),
            flag: Arc::default(),
        };
        let v = json!({"instance":{"id":Uuid::new_v4().to_string()},"world":"Winter база","note":"Base"});
        let world = j.instance(&v["instance"])?.join("game/saves/Winter база");
        fs::create_dir_all(world.join("region"))?;
        fs::write(world.join("level.dat"), b"before")?;
        fs::write(world.join("session.lock"), b"transient")?;
        fs::write(world.join("region/r.0.0.mca"), [8u8; 1024])?;
        Ok((j, v, world))
    }
    #[test]
    fn active_world_is_protected() -> Result<()> {
        if let Some(path) = std::env::var_os("ASTRAL_GUARD_TEST") {
            let e = guard_world(Path::new(&path)).unwrap_err();
            assert_eq!(e.to_string(), "worldBusy");
            return Ok(());
        }
        let (job, _, w) = root()?;
        let hold = guard_world(&w)?;
        let other = std::process::Command::new(std::env::current_exe()?)
            .args(["--exact", "worlds::tests::active_world_is_protected"])
            .env("ASTRAL_GUARD_TEST", &w)
            .output()?;
        ensure!(other.status.success(), "world lock test failed");
        drop(hold);
        drop(guard_world(&w)?);
        assert_eq!(fs::read(w.join("session.lock"))?, b"transient");
        fs::remove_dir_all(job.root)?;
        Ok(())
    }
    #[test]
    fn backup_restore_keeps_both_revisions() -> Result<()> {
        let (job, mut data, w) = root()?;
        let original = execute(&job, "worldBackup", &data)?;
        fs::write(w.join("level.dat"), b"newer")?;
        fs::write(w.join("extra.txt"), b"extra")?;
        data["id"] = original;
        execute(&job, "worldRestore", &data)?;
        assert_eq!(fs::read(w.join("level.dat"))?, b"before");
        assert!(!w.join("extra.txt").exists() && !w.join("session.lock").exists());
        let rows = execute(&job, "worlds", &data)?;
        let list = list(&rows["copies"])?;
        assert_eq!(list.len(), 2);
        execute(&job, "worldDelete", &data)?;
        data["id"] = list
            .iter()
            .find(|r| r["reason"] == "beforeRestore")
            .unwrap()["id"]
            .clone();
        execute(&job, "worldRestore", &data)?;
        assert_eq!(fs::read(w.join("level.dat"))?, b"newer");
        assert_eq!(fs::read(w.join("extra.txt"))?, b"extra");
        fs::remove_dir_all(job.root)?;
        Ok(())
    }
    #[test]
    fn restore_after_world_removed_and_archive_guard() -> Result<()> {
        let (job, mut data, w) = root()?;
        let id = execute(&job, "worldBackup", &data)?;
        data["id"] = id;
        fs::remove_dir_all(&w)?;
        execute(&job, "worldRestore", &data)?;
        assert!(w.join("level.dat").is_file());
        let f = job
            .root
            .join("world-backups")
            .join(string(&data["instance"]["id"])?)
            .join(format!("{}.zip", string(&data["id"])?));
        let mut z = ZipWriter::new(fs::File::create(&f)?);
        z.start_file("backup.json", SimpleFileOptions::default())?;
        z.write_all(&serde_json::to_vec(
            &json!({"v":1,"name":data["world"],"at":1,"note":""}),
        )?)?;
        z.start_file("world/level.dat", SimpleFileOptions::default())?;
        z.write_all(b"changed")?;
        z.start_file("world/../../outside", SimpleFileOptions::default())?;
        z.write_all(b"no")?;
        z.finish()?;
        assert!(execute(&job, "worldRestore", &data).is_err());
        assert_eq!(fs::read(w.join("level.dat"))?, b"before");
        data["world"] = json!("../world");
        assert!(execute(&job, "worldBackup", &data).is_err());
        fs::remove_dir_all(job.root)?;
        Ok(())
    }
    #[test]
    #[cfg(unix)]
    fn snapshot_rejects_symlink() -> Result<()> {
        let (j, v, w) = root()?;
        std::os::unix::fs::symlink(&j.root, w.join("link"))?;
        assert!(execute(&j, "worldBackup", &v).is_err());
        fs::remove_dir_all(j.root)?;
        Ok(())
    }
}
