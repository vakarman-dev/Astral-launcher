//! Only fixed labels may leave the Java output readers. Neither arbitrary
//! output, JVM arguments nor launch credentials are sent to the webview.
use super::*;
use std::io::{BufRead, BufReader, Read};

fn classify(line: &str) -> Option<&'static str> {
    [
        "OutOfMemoryError",
        "UnsupportedClassVersionError",
        "ClassNotFoundException",
        "NoClassDefFoundError",
        "UnsatisfiedLinkError",
        "GLFW error",
        "Incompatible mods",
        "Invalid maximum heap size",
        "Could not reserve enough space",
        "Unrecognized VM option",
        "Failed to create window",
        "MixinApplyError",
        "ModResolutionException",
        "Failed to verify authentication",
        "Fatal error",
    ]
    .into_iter()
    .find(|code| line.contains(code))
}
pub fn monitor(app: Option<tauri::AppHandle>, stream: impl Read + Send + 'static) {
    std::thread::spawn(move || {
        let mut reader = BufReader::new(stream);
        let mut seen = std::collections::HashSet::new();
        let mut buf = Vec::with_capacity(4096);
        loop {
            buf.clear();
            match reader.by_ref().take(16384).read_until(b'\n', &mut buf) {
                Ok(0) | Err(_) => break,
                Ok(_) => {
                    if let Some(label) = classify(&String::from_utf8_lossy(&buf)) {
                        if seen.insert(label) {
                            if let Some(app) = &app {
                                let _ = app.emit("java-error", label);
                            }
                        }
                    }
                }
            }
        }
    });
}
/// Emit counts of known error categories only. Never return arbitrary log text,
/// even on malformed lines or if a mod writes access credentials to latest.log.
pub fn summary(job: &Job, instance: &Value) -> Result<Value> {
    use files::checked_child;
    use std::io::{Seek, SeekFrom};
    let game = checked_child(&job.instance(instance)?, "game")?;
    let logs = checked_child(&game, "logs")?;
    let log = checked_child(&logs, "latest.log")?;
    if !log.exists() {
        return Ok(json!({"present":false,"issues":{}}));
    }
    ensure!(log.is_file(), "invalidFile");
    let mut file = fs::File::open(log)?;
    let size = file.metadata()?.len();
    const MAX: u64 = 2 << 20;
    file.seek(SeekFrom::Start(size.saturating_sub(MAX)))?;
    let mut bytes = Vec::new();
    file.take(MAX).read_to_end(&mut bytes)?;
    let text = String::from_utf8_lossy(&bytes);
    let mut counts = std::collections::BTreeMap::new();
    let mut levels = [0u32; 3];
    for line in text.lines() {
        let tag = line.split_once("]:").map(|(h, _)| h).unwrap_or_default();
        if tag.contains("/WARN") {
            levels[1] += 1
        } else if tag.contains("/ERROR") || tag.contains("/FATAL") {
            levels[2] += 1
        } else if tag.contains("/INFO") {
            levels[0] += 1
        }
        if let Some(key) = classify(line) {
            *counts.entry(key).or_insert(0_u32) += 1;
        }
    }
    Ok(json!({"present":true,"bytes":size,"levels":levels,"issues":counts,"partial":size>MAX}))
}
pub fn message(error: anyhow::Error) -> String {
    // Do not surface signed download URLs, search parameters or credentials.
    if let Some(http) = error.downcast_ref::<reqwest::Error>() {
        let host = http.url().and_then(|u| u.host_str()).unwrap_or("HTTPS");
        if let Some(s) = http.status() {
            return format!("{host} · HTTP {s}");
        }
        return format!(
            "{host} · {}",
            if http.is_timeout() {
                "Timeout"
            } else {
                "Network error"
            }
        );
    }
    format!("{error:#}")
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn report_returns_only_counts_and_known_labels() -> Result<()> {
        let job = Job {
            http: client()?,
            app: None,
            root: std::env::temp_dir().join(uuid::Uuid::new_v4().to_string()),
            flag: Arc::default(),
        };
        let p = json!({"id":uuid::Uuid::new_v4().to_string()});
        let log = job.instance(&p)?.join("game/logs");
        assert_eq!(summary(&job, &p)?["present"], false);
        fs::create_dir_all(&log)?;
        fs::write(log.join("latest.log"),b"[12:44:33] [main/INFO]: User private\n[main/WARN]: Server details\n[main/ERROR]: Secret OutOfMemoryError test\n")?;
        let report = summary(&job, &p)?;
        assert_eq!(report["levels"], json!([1, 1, 1]));
        assert_eq!(report["issues"]["OutOfMemoryError"], 1);
        for word in ["User", "private", "Secret", "Server", "test"] {
            assert!(!report.to_string().contains(word))
        }
        fs::remove_dir_all(&job.root)?;
        Ok(())
    }
    #[test]
    fn no_raw_output() {
        assert_eq!(classify("accessToken sensitive-value"), None);
        assert_eq!(
            classify("java.lang.OutOfMemoryError: sensitive-value"),
            Some("OutOfMemoryError")
        );
    }
}
