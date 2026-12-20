use super::*;
use std::collections::HashSet;
use std::process::Stdio;
use std::sync::atomic::{AtomicUsize, Ordering};
const MANIFEST: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
fn allowed(a: &Value) -> bool {
    let Some(rules) = a["rules"].as_array() else {
        return true;
    };
    let mut ok = false;
    for r in rules {
        let os = &r["os"];
        if os["name"]
            .as_str()
            .is_some_and(|s| s != std::env::consts::OS)
            || os["arch"]
                .as_str()
                .is_some_and(|s| s != std::env::consts::ARCH)
            || os.get("version").is_some()
        {
            continue;
        }
        if r["features"]
            .as_object()
            .is_some_and(|m| m.iter().any(|(k, v)| v != (k == "has_custom_resolution")))
        {
            continue;
        }
        ok = r["action"] == "allow"
    }
    ok
}
fn arguments(base: &Value, overlay: &Value, key: &str, vars: &Value) -> Result<Vec<String>> {
    let mut out = vec![];
    for profile in [base, overlay] {
        if let Some(args) = profile["arguments"][key].as_array() {
            for arg in args.iter().filter(|a| allowed(a)) {
                let val = arg.get("value").unwrap_or(arg);
                for a in val
                    .as_array()
                    .map(Vec::as_slice)
                    .unwrap_or(std::slice::from_ref(val))
                {
                    let mut s = string(a)?.to_owned();
                    for (k, v) in vars.as_object().context("Variables")? {
                        s = s.replace(&format!("${{{k}}}"), string(v)?)
                    }
                    ensure!(!s.contains("$\x7b"), "Unknown Minecraft argument");
                    out.push(s)
                }
            }
        }
    }
    Ok(out)
}
pub fn releases(data: &Value) -> Result<Vec<&str>> {
    Ok(list(&data["versions"])?
        .iter()
        .filter(|v| v["type"] == "release")
        .filter_map(|v| v["id"].as_str())
        .take_while(|id| *id != "1.19.2")
        .collect())
}
impl Job {
    pub fn versions(&self) -> Result<Value> {
        Ok(json!(releases(&self.get(MANIFEST)?)?))
    }
    fn artifact(&self, meta: &Value, path: &Path) -> Result<()> {
        self.download(string(&meta["url"])?, path, string(&meta["sha1"])?)
    }
    fn assets(&self, idx: &Value) -> Result<()> {
        let assets = self.root.join("assets");
        let index = assets.join(format!("indexes/{}.json", safe(string(&idx["id"])?)?));
        self.artifact(idx, &index)?;
        let data: Value = serde_json::from_slice(&fs::read(index)?)?;
        let hashes = data["objects"]
            .as_object()
            .context("Assets")?
            .values()
            .map(|o| string(&o["hash"]))
            .collect::<Result<HashSet<_>>>()?
            .into_iter()
            .collect::<Vec<_>>();
        let next = AtomicUsize::new(0);
        let done = AtomicUsize::new(0);
        let count = hashes.len();
        std::thread::scope(|scope| -> Result<()> {
            let mut workers = vec![];
            for _ in 0..6 {
                workers.push(scope.spawn(|| -> Result<()> {
                    while let Some(&h) = hashes.get(next.fetch_add(1, Ordering::Relaxed)) {
                        ensure!(
                            h.len() == 40 && h.bytes().all(|b| b.is_ascii_hexdigit()),
                            "Invalid asset"
                        );
                        let key = format!("{}/{h}", &h[..2]);
                        if let Err(e) = self.download(
                            &format!("https://resources.download.minecraft.net/{key}"),
                            &assets.join("objects").join(&key),
                            h,
                        ) {
                            next.store(count, Ordering::Relaxed);
                            return Err(e);
                        }
                        let n = done.fetch_add(1, Ordering::Relaxed) + 1;
                        if n.is_multiple_of(20) || n == count {
                            self.progress("assets", n, count)
                        }
                    }
                    Ok(())
                }))
            }
            for w in workers {
                w.join().map_err(|_| anyhow::anyhow!("Asset worker"))??
            }
            Ok(())
        })
    }
    fn libraries(&self, dir: &Path, base: &Value, overlay: &Value) -> Result<Vec<PathBuf>> {
        let mut cp = vec![];
        let mut seen = HashSet::new();
        let libs = [overlay, base]
            .into_iter()
            .filter_map(|v| v["libraries"].as_array())
            .flatten()
            .filter(|l| allowed(l))
            .collect::<Vec<_>>();
        for (i, l) in libs.iter().enumerate() {
            self.progress("libraries", i, libs.len());
            let name = string(&l["name"])?;
            let key = name
                .split(':')
                .enumerate()
                .filter(|(i, _)| *i != 2)
                .map(|(_, s)| s)
                .collect::<Vec<_>>();
            if !seen.insert(key) {
                continue;
            }
            let path = if let Some(a) = l["downloads"].get("artifact") {
                let p = dir.join(relative(string(&a["path"])?)?);
                self.artifact(a, &p)?;
                p
            } else {
                let path = loader::maven(name)?;
                let url = format!("{}{path}", string(&l["url"])?);
                ensure!(
                    url.starts_with("https://maven.fabricmc.net/")
                        || url.starts_with("https://libraries.minecraft.net/"),
                    "Maven source"
                );
                let hash = if let Some(h) = l["sha512"].as_str().or(l["sha1"].as_str()) {
                    h.into()
                } else {
                    self.digest(&url)?
                };
                let p = dir.join(path);
                self.download(&url, &p, &hash)?;
                p
            };
            cp.push(path)
        }
        Ok(cp)
    }
    pub fn game(&self, input: &Value, play: bool) -> Result<Value> {
        let p = &input["instance"];
        let cfg = &input["settings"];
        let hold = session::lock(&self.root, p)?;
        let home = self.instance(p)?;
        let mc = safe(string(&p["version"])?)?;
        let kind = safe(string(&p["loader"])?)?;
        let dir = files::checked_child(
            &files::checked_child(&home, "engine")?,
            &format!("{mc}-{kind}"),
        )?;
        let game = files::checked_child(&home, "game")?;
        fs::create_dir_all(&game)?;
        self.progress("metadata", 0, 1);
        let manifest = self.get(MANIFEST)?;
        ensure!(releases(&manifest)?.contains(&mc), "Unsupported release");
        let info = list(&manifest["versions"])?
            .iter()
            .find(|v| v["id"] == mc)
            .context("Version")?;
        let folder = dir.join("versions").join(mc);
        let meta = folder.join(format!("{mc}.json"));
        self.artifact(info, &meta)?;
        let v: Value = serde_json::from_slice(&fs::read(meta)?)?;
        self.progress("java", 0, 1);
        let java = self.java(
            v["javaVersion"]["majorVersion"]
                .as_u64()
                .context("Java version")?,
            string(&cfg["java"])?,
        )?;
        let jar = folder.join(format!("{mc}.jar"));
        self.progress("client", 0, 1);
        self.artifact(&v["downloads"]["client"], &jar)?;
        self.progress("loader", 0, 1);
        let overlay = self.loader(kind, mc, &dir, &java)?;
        let lib = dir.join("libraries");
        let mut cp = self.libraries(&lib, &v, &overlay)?;
        cp.push(jar);
        self.progress("assets", 0, 1);
        self.assets(&v["assetIndex"])?;
        self.check()?;
        // Construct the JVM class path before authentication. Access tokens must
        // never be part of a Java argument file or a verification command.
        let natives = dir.join("natives");
        fs::create_dir_all(&natives)?;
        let classpath = std::env::join_paths(cp)?
            .into_string()
            .map_err(|_| anyhow::anyhow!("Classpath"))?;
        let vars = json!({
            "version_name":overlay["id"].as_str().unwrap_or(mc),
            "assets_root":self.root.join("assets"),"assets_index_name":v["assetIndex"]["id"],
            "game_directory":game,"natives_directory":natives,"launcher_name":"ASTRAL",
            "launcher_version":env!("CARGO_PKG_VERSION"),"library_directory":lib,
            "classpath_separator":if cfg!(windows){";"}else{":"},"classpath":classpath
        });
        let main = string(overlay.get("mainClass").unwrap_or(&v["mainClass"]))?;
        let jvm = arguments(&v, &overlay, "jvm", &vars)?;
        if !play {
            // Test-only Java launcher validation. --dry-run loads the main class
            // without invoking main(). No authentication parameters are supplied.
            #[cfg(test)]
            if input["probe"] == true {
                let result = java::command(&java)
                    .arg("--dry-run")
                    .args(&jvm)
                    .arg(main)
                    .current_dir(&game)
                    .output()?;
                ensure!(
                    result.status.success(),
                    "JVM validation failed: {}",
                    String::from_utf8_lossy(&result.stderr)
                        .chars()
                        .take(900)
                        .collect::<String>()
                );
            }
            return Ok(Value::Null);
        }
        let dimension = |k: &str| -> Result<String> {
            let n = cfg[k].as_u64().context("Resolution")?;
            ensure!((320..=16384).contains(&n), "Resolution");
            Ok(n.to_string())
        };
        let mut args = java::options(cfg)?;
        args.extend(jvm);
        // Java 17+ supports argument files. Keep the access token off disk.
        if cfg!(windows)
            && args
                .iter()
                .map(|s| s.encode_utf16().count() + 3)
                .sum::<usize>()
                > 24000
        {
            let path = dir.join("classpath.args");
            let encoded = args
                .iter()
                .map(|v| format!("\"{}\"", v.replace('\\', "\\\\").replace('"', "\\\"")))
                .collect::<Vec<_>>()
                .join("\n");
            atomic(&path, encoded.as_bytes())?;
            args = vec![format!("@{}", path.display())];
        }
        args.push(main.to_owned());
        self.progress("auth", 0, 1);
        let client = string(&cfg["client"])?;
        let a = self.login(client, Some(string(&input["account"])?))?;
        let mut vars = vars;
        let game_vars = json!({
            "auth_player_name":a.name,"auth_uuid":a.id,"auth_access_token":a.token,
            "auth_xuid":a.xuid,"clientid":client,"user_type":"msa","version_type":"release",
            "resolution_width":dimension("width")?,"resolution_height":dimension("height")?
        });
        vars.as_object_mut()
            .context("Launch paths")?
            .extend(game_vars.as_object().context("Game options")?.clone());
        args.extend(arguments(&v, &overlay, "game", &vars)?);
        if cfg["fullscreen"] == true {
            args.push("--fullscreen".into())
        }
        self.check()?;
        self.progress("launch", 1, 1);
        let mut child = java::command(&java)
            .args(args)
            .current_dir(&game)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        if let Some(out) = child.stdout.take() {
            diagnostics::monitor(self.app.clone(), out)
        }
        if let Some(err) = child.stderr.take() {
            diagnostics::monitor(self.app.clone(), err)
        }
        let pid = child.id();
        let journal = session::Journal::start(&self.root, p);
        if journal.is_err() {
            self.event("session-error", json!("historyError"))
        }
        let app = self.app.clone();
        std::thread::spawn(move || {
            let code = child.wait().ok().and_then(|s| s.code()).unwrap_or(-1);
            let saved = journal.and_then(|j| j.finish(code));
            drop(hold);
            if let Some(app) = app {
                if saved.is_err() {
                    let _ = app.emit("session-error", "historyError");
                }
                let _ = app.emit("exit-game", json!({"pid":pid,"code":code}));
            }
        });
        Ok(json!(pid))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rules() {
        assert!(!allowed(
            &json!({"rules":[{"action":"allow","features":{"is_demo_user":true}}]})
        ));
        assert!(!allowed(
            &json!({"rules":[{"action":"allow"},{"action":"disallow","os":{"name":std::env::consts::OS}}]})
        ));
    }
    #[test]
    fn args() {
        let a = json!({"arguments":{"game":["--gameDir","$\x7bgame_directory}",{"rules":[{"action":"allow","features":{"has_custom_resolution":true}}],"value":["--width","800"]}]}});
        assert_eq!(
            arguments(&a, &Value::Null, "game", &json!({"game_directory":"A B"})).unwrap(),
            ["--gameDir", "A B", "--width", "800"]
        )
    }
}
