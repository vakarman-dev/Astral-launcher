use super::*;
use sha1::{Digest, Sha1};
use sha2::{Sha256, Sha512};
use std::io::{Read, Write};
use std::sync::atomic::{AtomicU8, Ordering};

pub struct Job {
    pub app: Option<tauri::AppHandle>,
    pub http: reqwest::blocking::Client,
    pub root: PathBuf,
    pub flag: Arc<AtomicU8>,
}
pub fn client() -> Result<reqwest::blocking::Client> {
    // All operations use TLS and no cookies. Clones reuse the CA store and
    // connection pool, including when many tiny assets are queued.
    static SHARED: std::sync::OnceLock<reqwest::blocking::Client> = std::sync::OnceLock::new();
    if let Some(http) = SHARED.get() {
        return Ok(http.clone());
    }
    let http = reqwest::blocking::Client::builder()
        .user_agent("AstralLauncher/0.2.0 (desktop; Minecraft Java)")
        .https_only(true)
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(240))
        .build()?;
    Ok(SHARED.get_or_init(|| http).clone())
}
pub fn safe(s: &str) -> Result<&str> {
    ensure!(
        !s.is_empty()
            && s.len() <= 150
            && !s.starts_with('.')
            && !s.ends_with('.')
            && s.bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"-_.+".contains(&b)),
        "Invalid identifier"
    );
    Ok(s)
}
pub fn relative(s: &str) -> Result<&str> {
    for part in s.split('/') {
        safe(part)?;
    }
    Ok(s)
}
pub fn string(v: &Value) -> Result<&str> {
    v.as_str().context("Missing string in metadata")
}
pub fn list(v: &Value) -> Result<&Vec<Value>> {
    v.as_array().context("Missing list in metadata")
}
pub fn checksum(mut r: impl Read, h: &str) -> Result<bool> {
    ensure!(h.bytes().all(|b| b.is_ascii_hexdigit()), "Invalid digest");
    macro_rules! hash {
        ($t:ty) => {{
            let mut d = <$t>::new();
            std::io::copy(&mut r, &mut d)?;
            format!("{:x}", d.finalize())
        }};
    }
    Ok(match h.len() {
        40 => hash!(Sha1),
        64 => hash!(Sha256),
        128 => hash!(Sha512),
        _ => bail!("Missing digest"),
    }
    .eq_ignore_ascii_case(h))
}
pub fn atomic(p: &Path, bytes: &[u8]) -> Result<()> {
    ensure!(!p.is_symlink(), "Unexpected symbolic link");
    let tmp = p.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
    let mut f = fs::File::create_new(&tmp)?;
    let result = (|| -> Result<()> {
        f.write_all(bytes)?;
        f.sync_all()?;
        drop(f);
        fs::rename(&tmp, p)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(tmp);
    }
    result
}
impl Job {
    pub fn event(&self, name: &str, v: Value) {
        if let Some(app) = &self.app {
            let _ = app.emit(name, v);
        }
    }
    pub fn progress(&self, stage: &str, n: usize, total: usize) {
        self.event("progress", json!({"stage":stage,"n":n,"total":total}));
    }
    pub fn check(&self) -> Result<()> {
        loop {
            match self.flag.load(Ordering::Acquire) {
                0 => return Ok(()),
                1 => std::thread::sleep(Duration::from_millis(150)),
                _ => bail!("Cancelled"),
            }
        }
    }
    // Retry only public, idempotent GETs. In particular do not repeat OAuth requests.
    pub fn fetch(&self, url: &str) -> Result<reqwest::blocking::Response> {
        let mut attempt = 0_u32;
        loop {
            self.check()?;
            let result = self.http.get(url).send();
            let retry_after = result
                .as_ref()
                .ok()
                .and_then(|r| r.headers().get(reqwest::header::RETRY_AFTER))
                .map(|s| {
                    s.to_str()
                        .ok()
                        .and_then(|n| n.parse::<u64>().ok())
                        .unwrap_or(u64::MAX)
                });
            let bad = match result.and_then(reqwest::blocking::Response::error_for_status) {
                Ok(response) => return Ok(response),
                Err(e) => e,
            };
            let transient = bad.is_timeout()
                || bad.is_connect()
                || bad
                    .status()
                    .is_some_and(|s| matches!(s.as_u16(), 408 | 429 | 500 | 502 | 503 | 504));
            if !transient || attempt >= 3 || retry_after.is_some_and(|v| v > 20) {
                return Err(bad.into());
            }
            // Small intervals let the queue stop immediately even during a rate limit.
            let delay = (400u64 << attempt).max(retry_after.unwrap_or(0) * 1000);
            for _ in 0..delay.div_ceil(100) {
                self.check()?;
                std::thread::sleep(Duration::from_millis(100));
            }
            attempt += 1;
        }
    }
    pub fn get(&self, url: &str) -> Result<Value> {
        let mut bytes = Vec::new();
        const LIMIT: u64 = 32 << 20;
        self.fetch(url)?.take(LIMIT + 1).read_to_end(&mut bytes)?;
        ensure!(bytes.len() as u64 <= LIMIT, "Metadata size limit");
        Ok(serde_json::from_slice(&bytes)?)
    }
    pub fn download(&self, url: &str, path: &Path, h: &str) -> Result<()> {
        self.check()?;
        ensure!(!path.is_symlink(), "Unexpected symbolic link");
        if path.is_file() && checksum(fs::File::open(path)?, h)? {
            return Ok(());
        }
        ensure!(
            url.starts_with("https://"),
            "Missing secure source: {}",
            path.display()
        );
        fs::create_dir_all(path.parent().context("Directory")?)?;
        let tmp = path.with_extension(format!("{}.part", uuid::Uuid::new_v4()));
        let result = (|| -> Result<()> {
            let mut response = self.fetch(url)?;
            let size = response.content_length().unwrap_or(0);
            ensure!(size <= 2_147_483_648, "Download size limit");
            let mut f = fs::File::create_new(&tmp)?;
            let mut buf = [0; 65536];
            let mut bytes = 0;
            loop {
                self.check()?;
                let n = response.read(&mut buf)?;
                if n == 0 {
                    break;
                }
                f.write_all(&buf[..n])?;
                bytes += n;
                ensure!(bytes <= 2_147_483_648, "Download size limit");
                if size > 4_000_000 && bytes / 524288 != (bytes - n) / 524288 {
                    self.event("bytes", json!([bytes, size]));
                }
            }
            drop(f);
            ensure!(
                checksum(fs::File::open(&tmp)?, h)?,
                "Checksum mismatch: {}",
                path.display()
            );
            fs::rename(&tmp, path)?;
            Ok(())
        })();
        if result.is_err() {
            let _ = fs::remove_file(tmp);
        }
        result
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn temporary_service_failure_retries_but_not_404() {
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/test", server.local_addr().unwrap());
        let worker = std::thread::spawn(move || {
            for (status, body) in [
                ("503 Service Unavailable", ""),
                ("200 OK", "[42]"),
                ("404 Not Found", ""),
            ] {
                let (mut con, _) = server.accept().unwrap();
                con.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
                let mut buf = [0u8; 1024];
                let got = con.read(&mut buf).unwrap();
                assert!(buf[..got].starts_with(b"GET /test "));
                write!(
                    con,
                    "HTTP/1.1 {status}\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
            }
        });
        let job = Job {
            app: None,
            http: reqwest::blocking::Client::builder()
                .no_proxy()
                .timeout(Duration::from_secs(4))
                .build()
                .unwrap(),
            root: std::env::temp_dir(),
            flag: Arc::default(),
        };
        assert_eq!(job.get(&url).unwrap(), json!([42]));
        assert!(job.get(&url).unwrap_err().to_string().contains("404"));
        worker.join().unwrap();
    }
    #[test]
    fn paths() {
        for v in ["../a", "/etc", "x/..", "C:/A", "\\evil", "a//b", "a\0b"] {
            assert!(relative(v).is_err())
        }
        assert!(relative("org/example/1.0+build/file.jar").is_ok())
    }
    #[test]
    fn hashes() {
        let h = "a9993e364706816aba3e25717850c26c9cd0d89d";
        assert!(checksum("abc".as_bytes(), h).unwrap());
        assert!(!checksum("abd".as_bytes(), h).unwrap());
        assert!(checksum("".as_bytes(), "").is_err())
    }
}
