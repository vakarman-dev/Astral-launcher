use super::*;
use std::process::Command;

pub fn command(path: &Path) -> Command {
    let mut cmd = Command::new(path);
    if let Some(host) = std::env::var_os("ASTRAL_HOST_LD") {
        cmd.env("LD_LIBRARY_PATH", host);
        for var in [
            "APPDIR",
            "APPIMAGE",
            "WEBKIT_INJECTED_BUNDLE_PATH",
            "ASTRAL_HOST_LD",
        ] {
            cmd.env_remove(var);
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd
}

// java.net does not consume HTTPS_PROXY directly. Never copy credentials.
pub fn proxy_args() -> Vec<String> {
    let source = std::env::var("HTTPS_PROXY")
        .or_else(|_| std::env::var("https_proxy"))
        .unwrap_or_default();
    if let Ok(url) = reqwest::Url::parse(&source) {
        if url.scheme() == "http" && url.username().is_empty() && url.password().is_none() {
            if let (Some(host), Some(port)) = (url.host_str(), url.port_or_known_default()) {
                return vec![
                    format!("-Dhttps.proxyHost={host}"),
                    format!("-Dhttps.proxyPort={port}"),
                ];
            }
        }
    }
    vec![]
}
fn major(path: &Path) -> Option<u64> {
    let r = command(path).arg("-version").output().ok()?;
    let text = String::from_utf8_lossy(&r.stderr);
    let v = text.split('"').nth(1)?;
    v.strip_prefix("1.")
        .unwrap_or(v)
        .split(['.', '-', '_'])
        .next()?
        .parse()
        .ok()
}
pub fn system() -> Value {
    json!(major(Path::new("java")))
}
fn binary(dir: &Path) -> Option<PathBuf> {
    fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|d| {
            d.path().join(if cfg!(windows) {
                "bin/java.exe"
            } else {
                "bin/java"
            })
        })
        .find(|p| p.is_file())
}
impl Job {
    pub fn java(&self, v: u64, custom: &str) -> Result<PathBuf> {
        if !custom.is_empty() {
            let p = PathBuf::from(custom);
            ensure!(
                p.is_absolute()
                    && matches!(
                        p.file_name().and_then(|i| i.to_str()),
                        Some("java" | "java.exe")
                    )
                    && major(&p) == Some(v),
                "Java {v} required"
            );
            return Ok(p);
        }
        if system() == v {
            return Ok("java".into());
        }
        let dir = self.root.join(format!("runtime/{v}"));
        if let Some(p) = binary(&dir) {
            if major(&p) == Some(v) {
                return Ok(p);
            }
        }
        let os = std::env::consts::OS;
        ensure!(cfg!(target_arch = "x86_64"), "Automatic Java requires x64");
        let meta=self.get(&format!("https://api.adoptium.net/v3/assets/latest/{v}/hotspot?architecture=x64&image_type=jre&os={os}"))?;
        let pkg = &meta[0]["binary"]["package"];
        let url = string(&pkg["link"])?;
        ensure!(
            url.starts_with("https://github.com/adoptium/"),
            "Unexpected JRE source"
        );
        let archive = dir.with_extension("archive");
        self.download(url, &archive, string(&pkg["checksum"])?)?;
        let f = fs::File::open(&archive)?;
        let temp = dir.with_extension(uuid::Uuid::new_v4().to_string());
        fs::create_dir_all(&temp)?;
        if cfg!(windows) {
            zip::ZipArchive::new(f)?.extract(&temp)?
        } else {
            tar::Archive::new(flate2::read::GzDecoder::new(f)).unpack(&temp)?
        }
        let p = binary(&temp).context("Java binary")?;
        ensure!(major(&p) == Some(v), "Incorrect Java runtime");
        if dir.exists() {
            fs::rename(&dir, dir.with_extension(uuid::Uuid::new_v4().to_string()))?
        }
        fs::rename(temp, &dir)?;
        let _ = fs::remove_file(archive);
        binary(&dir).context("Java installation")
    }
}
pub fn options(v: &Value) -> Result<Vec<String>> {
    let mb = v["ram"].as_u64().context("RAM")?;
    ensure!((1024..=65536).contains(&mb), "Invalid RAM");
    let mut args = vec![format!("-Xmx{mb}M")];
    for arg in shlex::split(v["jvm"].as_str().unwrap_or("")).context("JVM quotes")? {
        ensure!(
            (arg.starts_with("-XX:")
                || arg.starts_with("-Xms")
                || arg.starts_with("-Xss")
                || arg.starts_with("-D"))
                && ![
                    "OnError",
                    "OnOutOfMemoryError",
                    "Flags=",
                    "SettingsFile",
                    "java.class.path",
                    "java.system.class.loader"
                ]
                .iter()
                .any(|k| arg.contains(k)),
            "invalidJvm"
        );
        args.push(arg)
    }
    Ok(args)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn jvm() {
        assert!(options(&json!({"ram":2048,"jvm":"-XX:+UseG1GC -Xms1G"})).is_ok());
        for a in ["-jar foo", "-javaagent:foo", "-XX:OnError=bad", "@args"] {
            assert!(options(&json!({"ram":4096,"jvm":a})).is_err())
        }
    }
}
