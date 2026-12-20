use super::*;
use std::process::Stdio;
fn neo_prefix(mc: &str) -> String {
    if let Some(s) = mc.strip_prefix("1.") {
        if s.contains('.') {
            format!("{s}.")
        } else {
            format!("{s}.0.")
        }
    } else {
        format!("{mc}.")
    }
}
pub fn maven(name: &str) -> Result<String> {
    let c = name.split(':').collect::<Vec<_>>();
    ensure!(matches!(c.len(), 3 | 4), "Maven coordinates");
    let suffix = c.get(3).map_or(String::new(), |s| format!("-{s}"));
    let p = format!(
        "{}/{}/{}/{}-{}{}.jar",
        c[0].replace('.', "/"),
        c[1],
        c[2],
        c[1],
        c[2],
        suffix
    );
    relative(&p)?;
    Ok(p)
}
impl Job {
    pub fn digest(&self, url: &str) -> Result<String> {
        let text = self.fetch(&format!("{url}.sha1"))?.text()?;
        let h = text.split_whitespace().next().context("SHA1")?;
        ensure!(
            h.len() == 40 && h.bytes().all(|b| b.is_ascii_hexdigit()),
            "Invalid SHA1"
        );
        Ok(h.into())
    }
    fn resolve(&self, kind: &str, mc: &str) -> Result<String> {
        Ok(match kind {
            "Fabric" => {
                let data = self.get(&format!(
                    "https://meta.fabricmc.net/v2/versions/loader/{mc}"
                ))?;
                let loader = list(&data)?
                    .iter()
                    .find(|i| i["loader"]["stable"] == true)
                    .context("noLoader")?;
                string(&loader["loader"]["version"])?.into()
            }
            "Forge" => {
                let p=self.get("https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json")?;
                let v = p["promos"][format!("{mc}-recommended")]
                    .as_str()
                    .or(p["promos"][format!("{mc}-latest")].as_str())
                    .context("noLoader")?;
                format!("{mc}-{v}")
            }
            "NeoForge" => {
                let xml=self.fetch("https://maven.neoforged.net/releases/net/neoforged/neoforge/maven-metadata.xml")?.text()?;
                let prefix = neo_prefix(mc);
                xml.split("<version>")
                    .skip(1)
                    .filter_map(|s| s.split_once("</version>").map(|v| v.0))
                    .filter(|v| v.starts_with(&prefix) && v[prefix.len()..].parse::<u32>().is_ok())
                    .max_by_key(|v| v[prefix.len()..].parse::<u32>().ok())
                    .context("noLoader")?
                    .into()
            }
            _ => bail!("Unknown loader"),
        })
    }
    pub fn loader(&self, kind: &str, mc: &str, dir: &Path, java: &Path) -> Result<Value> {
        if kind == "Vanilla" {
            return Ok(Value::Null);
        }
        let lock = dir.join("loader.txt");
        let version = if lock.exists() {
            fs::read_to_string(&lock)?
        } else {
            self.resolve(kind, mc)?
        };
        let v = safe(&version)?;
        let profile = if kind == "Fabric" {
            self.get(&format!(
                "https://meta.fabricmc.net/v2/versions/loader/{mc}/{v}/profile/json"
            ))?
        } else {
            let url=match kind{
 "Forge"=>format!("https://maven.minecraftforge.net/net/minecraftforge/forge/{v}/forge-{v}-installer.jar"),
 "NeoForge"=>format!("https://maven.neoforged.net/releases/net/neoforged/neoforge/{v}/neoforge-{v}-installer.jar"),_=>bail!("Invalid loader")};
            let path = dir.join("installer.jar");
            self.download(&url, &path, &self.digest(&url)?)?;
            let mut z = zip::ZipArchive::new(fs::File::open(&path)?)?;
            let profile: Value = serde_json::from_reader(z.by_name("version.json")?)?;
            let marker = dir.join("installed");
            let broken = list(&profile["libraries"])?.iter().any(|lib| {
                let a = &lib["downloads"]["artifact"];
                a["url"] == ""
                    && a["path"]
                        .as_str()
                        .and_then(|p| relative(p).ok())
                        .and_then(|p| fs::File::open(dir.join("libraries").join(p)).ok())
                        .and_then(|f| checksum(f, a["sha1"].as_str()?).ok())
                        != Some(true)
            });
            if !marker.exists() || broken {
                atomic(
                    &dir.join("launcher_profiles.json"),
                    br#"{"profiles":{},"version":3}"#,
                )?;
                let mut child = java::command(java)
                    .args(java::proxy_args())
                    .current_dir(dir)
                    .args(["-jar", "installer.jar", "--installClient"])
                    .arg(dir)
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn()?;
                loop {
                    if let Some(status) = child.try_wait()? {
                        ensure!(status.success(), "{kind} installer: {status}");
                        break;
                    }
                    if self.flag.load(std::sync::atomic::Ordering::Acquire) == 2 {
                        let _ = child.kill();
                        let _ = child.wait();
                        bail!("Cancelled")
                    }
                    std::thread::sleep(Duration::from_millis(250))
                }
                atomic(&marker, v.as_bytes())?;
            }
            profile
        };
        ensure!(profile["inheritsFrom"] == mc, "Loader version mismatch");
        atomic(&lock, v.as_bytes())?;
        Ok(profile)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn mapping() {
        assert_eq!(neo_prefix("1.21"), "21.0.");
        assert_eq!(neo_prefix("1.21.4"), "21.4.");
        assert_eq!(neo_prefix("26.1.2"), "26.1.2.");
        assert_eq!(
            maven("foo.bar:test:1.0:all").unwrap(),
            "foo/bar/test/1.0/test-1.0-all.jar"
        );
        assert!(maven("a:b:../x").is_err())
    }
}
