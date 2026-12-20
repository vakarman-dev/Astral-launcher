//! Serialize instance mutation across worker threads and launcher processes.
//! Only game metadata goes into the journal, never the Java command or account.
use super::*;
use serde::{Deserialize, Serialize};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

pub fn millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
pub fn lock(root: &Path, p: &Value) -> Result<fs::File> {
    let id = uuid::Uuid::parse_str(string(&p["id"])?)?;
    let dir = root.join("locks");
    ensure!(!dir.is_symlink(), "Unsafe directory");
    fs::create_dir_all(&dir)?;
    let path = dir.join(format!("{id}.lock"));
    ensure!(!path.is_symlink(), "Unsafe file");
    let file = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(path)?;
    file.try_lock().map_err(|_| anyhow::anyhow!("busy"))?;
    Ok(file)
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Session {
    id: String,
    instance: String,
    name: String,
    version: String,
    loader: String,
    started: u64,
    duration_ms: Option<u64>,
    code: Option<i32>,
}
pub struct Journal {
    root: PathBuf,
    id: String,
    start: Instant,
}
static HISTORY: Mutex<()> = Mutex::new(());
fn with_sessions<R>(
    root: &Path,
    write: bool,
    action: impl FnOnce(&mut Vec<Session>) -> Result<R>,
) -> Result<R> {
    let _guard = HISTORY.lock().map_err(|_| anyhow::anyhow!("busy"))?;
    let file = root.join("history.json");
    let guard = root.join("history.lock");
    ensure!(!file.is_symlink() && !guard.is_symlink(), "Unsafe file");
    let mutex = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(guard)?;
    mutex.lock()?;
    let mut list = if file.exists() {
        ensure!(
            fs::metadata(&file)?.len() <= 12 * 1024 * 1024,
            "History size limit"
        );
        serde_json::from_slice(&fs::read(&file)?)?
    } else {
        Vec::new()
    };
    let value = action(&mut list)?;
    if write {
        list.truncate(10000);
        atomic(&file, &serde_json::to_vec(&list)?)?;
    }
    Ok(value)
}
pub fn list_history(root: &Path) -> Result<Value> {
    with_sessions(root, false, |v| Ok(serde_json::to_value(v)?))
}
impl Journal {
    pub fn start(root: &Path, p: &Value) -> Result<Self> {
        let start = Instant::now();
        let id = uuid::Uuid::new_v4().to_string();
        let entry = Session {
            id: id.clone(),
            instance: uuid::Uuid::parse_str(string(&p["id"])?)?.to_string(),
            name: string(&p["name"])?.chars().take(80).collect(),
            version: string(&p["version"])?.into(),
            loader: string(&p["loader"])?.into(),
            started: millis(),
            duration_ms: None,
            code: None,
        };
        with_sessions(root, true, |v| {
            v.insert(0, entry);
            Ok(())
        })?;
        Ok(Self {
            root: root.into(),
            id,
            start,
        })
    }
    pub fn finish(self, code: i32) -> Result<()> {
        let elapsed = self.start.elapsed().as_millis() as u64;
        with_sessions(&self.root, true, |list| {
            let row = list
                .iter_mut()
                .find(|r| r.id == self.id)
                .context("Session missing")?;
            row.duration_ms = Some(elapsed);
            row.code = Some(code);
            Ok(())
        })
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn nested_locks_and_parallel_sessions() -> Result<()> {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir_all(&dir)?;
        let a = json!({"name":"A","loader":"Fabric","version":"1.21.4","id":uuid::Uuid::new_v4().to_string(),"account":"redacted"});
        let b = json!({"name":"B","loader":"Vanilla","version":"1.21.4","id":uuid::Uuid::new_v4().to_string()});
        let hold = lock(&dir, &a)?;
        assert!(lock(&dir, &a).is_err());
        drop(lock(&dir, &b)?);
        drop(hold);
        drop(lock(&dir, &a)?);
        let first = Journal::start(&dir, &a)?;
        let next = Journal::start(&dir, &b)?;
        first.finish(0)?;
        assert_eq!(list_history(&dir)?[0]["durationMs"], Value::Null);
        next.finish(1)?;
        let v = list_history(&dir)?;
        assert_eq!(v[0]["code"], 1);
        assert_eq!(v[1]["code"], 0);
        assert!(!v.to_string().contains("redacted"));
        fs::remove_dir_all(dir)?;
        Ok(())
    }
}
