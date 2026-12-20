//! Inspect data-only manifests. No mod classes are loaded by the launcher.
use super::*;
use files::{checked_child, valid_name};
use std::collections::BTreeMap;
use std::io::Read;
use zip::ZipArchive;
#[derive(Default, Debug)]
struct Manifest {
    id: String,
    title: String,
    loader: String,
    version: String,
    mc: Value,
    required: Vec<(String, Value)>,
    provides: Vec<String>,
    embedded: Vec<(String, String)>,
    server_only: bool,
    conflicts: Vec<(String, Value)>,
}

fn read<R: Read + std::io::Seek>(z: &mut ZipArchive<R>, name: &str) -> Result<String> {
    let f = z.by_name(name)?;
    ensure!(f.size() < 512 * 1024, "Metadata size");
    let mut s = String::new();
    f.take(512 * 1024).read_to_string(&mut s)?;
    ensure!(s.len() < 512 * 1024, "Metadata size");
    Ok(s)
}
fn short(s: &Value) -> String {
    s.as_str().unwrap_or("").trim().chars().take(128).collect()
}
fn fabric(v: &Value) -> Result<Manifest> {
    let id = safe(string(&v["id"])?)?.to_owned();
    let mut m = Manifest {
        id,
        title: short(&v["name"]),
        version: short(&v["version"]),
        loader: "Fabric".into(),
        mc: v["depends"]["minecraft"].clone(),
        server_only: v["environment"] == "server",
        ..Default::default()
    };
    if let Some(fields) = v["depends"].as_object() {
        for (k, v) in fields {
            if k != "minecraft" {
                m.required.push((k.clone(), v.clone()));
            }
        }
    }
    for key in ["breaks", "conflicts"] {
        if let Some(fields) = v[key].as_object() {
            for (k, v) in fields {
                m.conflicts.push((k.clone(), v.clone()))
            }
        }
    }
    if let Some(names) = v["provides"].as_array() {
        m.provides
            .extend(names.iter().filter_map(Value::as_str).map(str::to_owned))
    }
    if m.id == "fabric-api" {
        m.provides.push("fabric".into())
    }
    Ok(m)
}
fn forge(content: &str, loader: &str) -> Result<Manifest> {
    let d = toml::from_str::<toml::Value>(content)?;
    let v = serde_json::to_value(d)?;
    let entry = &v["mods"][0];
    let id = safe(string(&entry["modId"])?)?.to_owned();
    let mut m = Manifest {
        id: id.clone(),
        title: short(&entry["displayName"]),
        loader: loader.into(),
        version: short(&entry["version"]),
        ..Default::default()
    };
    if m.version.contains('$') {
        m.version.clear()
    }
    if let Some(deps) = v["dependencies"][&id].as_array() {
        for d in deps {
            let name = short(&d["modId"]);
            if name == "minecraft" {
                m.mc = d["versionRange"].clone()
            } else if d["type"] == "incompatible" && d["side"] != "SERVER" {
                m.conflicts.push((name, d["versionRange"].clone()));
            } else if (d["mandatory"] == true || d["type"] == "required") && d["side"] != "SERVER" {
                m.required.push((name, d["versionRange"].clone()));
            }
        }
    }
    if let Some(others) = v["mods"].as_array() {
        m.provides
            .extend(others.iter().skip(1).map(|d| short(&d["modId"])))
    }
    Ok(m)
}
// Include modules declared by Fabric API and other jar-in-jar mods. The nested
// files are never extracted to disk. Read one level, with a shared size budget.
fn embedded(z: &mut ZipArchive<fs::File>, v: &Value, m: &mut Manifest) {
    let Some(jars) = v["jars"].as_array() else {
        return;
    };
    let mut budget = 32u64 << 20;
    for entry in jars.iter().take(128) {
        let Some(name) = entry["file"].as_str() else {
            continue;
        };
        if !name.ends_with(".jar") {
            continue;
        }
        let Ok(inner) = z.by_name(name) else { continue };
        if inner.size() > budget || inner.size() > 4 * 1024 * 1024 {
            continue;
        }
        let mut bytes = Vec::new();
        let size = inner.size();
        budget -= size;
        if inner.take(size + 1).read_to_end(&mut bytes).is_err() || bytes.len() as u64 != size {
            continue;
        }
        let Ok(mut zip) = ZipArchive::new(std::io::Cursor::new(bytes)) else {
            continue;
        };
        let Ok(s) = read(&mut zip, "fabric.mod.json") else {
            continue;
        };
        let Ok(doc) = serde_json::from_str::<Value>(&s) else {
            continue;
        };
        let Ok(module) = fabric(&doc) else { continue };
        if module.server_only {
            continue;
        }
        for id in std::iter::once(module.id).chain(module.provides) {
            if id != m.id {
                m.embedded.push((id, module.version.clone()))
            }
        }
    }
}
fn inspect(path: &Path, loader: &str, with_modules: bool) -> Result<Manifest> {
    let mut z = ZipArchive::new(fs::File::open(path)?)?;
    let mut options = [
        ("Fabric", "fabric.mod.json"),
        ("NeoForge", "META-INF/neoforge.mods.toml"),
        ("Forge", "META-INF/mods.toml"),
    ];
    options.sort_by_key(|(name, _)| *name != loader);
    for (kind, name) in options {
        if z.index_for_name(name).is_some() {
            let text = read(&mut z, name)?;
            return if kind == "Fabric" {
                let document = serde_json::from_str(&text)?;
                let mut m = fabric(&document)?;
                if with_modules {
                    embedded(&mut z, &document, &mut m)
                }
                Ok(m)
            } else {
                let mut m = forge(&text, kind)?;
                if m.version.is_empty() {
                    if let Ok(manifest) = read(&mut z, "META-INF/MANIFEST.MF") {
                        if let Some(version) = manifest
                            .lines()
                            .find_map(|s| s.strip_prefix("Implementation-Version: "))
                        {
                            m.version = version.trim().chars().take(128).collect();
                        }
                    }
                }
                Ok(m)
            };
        }
    }
    Ok(Manifest::default())
}
pub fn identity(path: &Path, loader: &str) -> Option<String> {
    inspect(path, loader, false)
        .ok()
        .map(|m| m.id)
        .filter(|s| !s.is_empty())
}
fn numeric(v: &str) -> Option<[u32; 4]> {
    let mut parts = [0; 4];
    let mut n = 0;
    for p in v.trim().split('+').next()?.split('.') {
        *parts.get_mut(n)? = p.parse::<u32>().ok()?;
        n += 1
    }
    (n > 0).then_some(parts)
}
fn predicate(v: [u32; 4], expr: &str) -> Option<bool> {
    let e = expr.trim();
    if e == "*" || e == "x" {
        return Some(true);
    }
    if e.starts_with(['[', '(']) && e.ends_with([']', ')']) {
        let inner = &e[1..e.len() - 1];
        if let Some((a, b)) = inner.split_once(',') {
            let lo = a.trim().is_empty()
                || if e.starts_with('[') {
                    v >= numeric(a)?
                } else {
                    v > numeric(a)?
                };
            let hi = b.trim().is_empty()
                || if e.ends_with(']') {
                    v <= numeric(b)?
                } else {
                    v < numeric(b)?
                };
            return Some(lo && hi);
        }
        return Some(v == numeric(inner)?);
    }
    let op = e.find(|c: char| c.is_ascii_digit())?;
    let target = &e[op..];
    if target.split('.').any(|p| matches!(p, "x" | "*" | "X")) {
        if op != 0 {
            return None;
        }
        for (i, p) in target.split('.').enumerate() {
            if matches!(p, "x" | "X" | "*") {
                return Some(true);
            }
            if *v.get(i)? != p.parse::<u32>().ok()? {
                return Some(false);
            }
        }
    }
    // Fabric uses an empty pre-release identifier as the lower boundary
    // of a release family, e.g. >=1.21.4- <1.21.5-. Only a stable local
    // version reaches this point, so equality of the numeric parts counts
    // as strictly newer than the empty pre-release boundary.
    if let Some(release) = target.strip_suffix('-') {
        let n = numeric(release)?;
        return match &e[..op] {
            ">" | ">=" => Some(v >= n),
            "<" | "<=" => Some(v < n),
            "" | "=" => Some(false),
            _ => None,
        };
    }
    let n = numeric(target)?;
    Some(match &e[..op] {
        "<" => v < n,
        "<=" => v <= n,
        ">" => v > n,
        ">=" => v >= n,
        "" | "=" => v == n,
        "~" => {
            let width = if target.contains('.') { 2 } else { 1 };
            v >= n && v[..width] == n[..width]
        }
        "^" => {
            let provided = target.split('.').count().min(4);
            let width = n
                .iter()
                .position(|v| *v != 0)
                .map(|k| k + 1)
                .unwrap_or(provided)
                .min(provided);
            v >= n && v[..width] == n[..width]
        }
        _ => return None,
    })
}
// Unknown syntax stays unknown; never interpret an unparsed constraint as a match.
fn matches_version(version: &str, rule: &Value) -> Option<bool> {
    if rule == "*" {
        return Some(true);
    }
    if let Some(choices) = rule.as_array() {
        let verdicts: Vec<_> = choices
            .iter()
            .map(|r| matches_version(version, r))
            .collect();
        if verdicts.contains(&Some(true)) {
            return Some(true);
        }
        if verdicts.is_empty() || verdicts.contains(&None) {
            return None;
        }
        return Some(false);
    }
    let version = numeric(version)?;
    let expr = rule.as_str()?.trim();
    if expr.contains("||") {
        return matches_version(
            &version
                .iter()
                .map(u32::to_string)
                .collect::<Vec<_>>()
                .join("."),
            &json!(expr.split("||").collect::<Vec<_>>()),
        );
    }
    if expr.starts_with(['[', '(']) {
        return predicate(version, expr);
    }
    if expr.is_empty() {
        return None;
    }
    for part in expr.split_whitespace() {
        if !predicate(version, part)? {
            return Some(false);
        }
    }
    Some(true)
}

type Provided = BTreeMap<String, Vec<String>>;

// Built-in providers are not separate mods. When the instance has already
// been prepared, report mismatches against the exact loader and Java major
// selected by the launcher. Before installation only static data is available.
fn runtime_providers(home: &Path, p: &Value, known: &mut Provided) -> Result<()> {
    for name in ["fabricloader", "java", "forge", "neoforge"] {
        known.remove(name);
    }
    let mc = safe(string(&p["version"])?)?;
    let loader = safe(string(&p["loader"])?)?;
    let root = checked_child(&checked_child(home, "engine")?, &format!("{mc}-{loader}"))?;
    let lock = checked_child(&root, "loader.txt")?;
    if lock.is_file() && lock.metadata()?.len() <= 150 {
        let version = fs::read_to_string(lock)?;
        let version = version.trim();
        let name = match loader {
            "Forge" => "forge",
            "NeoForge" => "neoforge",
            "Fabric" => "fabricloader",
            _ => "",
        };
        let version = if name == "forge" {
            version.strip_prefix(&format!("{mc}-")).unwrap_or(version)
        } else {
            version
        };
        if !name.is_empty() && safe(version).is_ok() {
            known.insert(name.to_owned(), vec![version.to_owned()]);
        }
    }
    let versions = checked_child(&root, "versions")?;
    let json = checked_child(&checked_child(&versions, mc)?, &format!("{mc}.json"))?;
    if json.is_file() && json.metadata()?.len() <= 4 * 1024 * 1024 {
        if let Ok(doc) = serde_json::from_slice::<Value>(&fs::read(json)?) {
            if let Some(major) = doc["javaVersion"]["majorVersion"].as_u64() {
                known.insert("java".into(), vec![major.to_string()]);
            }
        }
    }
    Ok(())
}
fn dependency_label(id: &str, rule: &Value) -> String {
    if rule == "*" {
        return id.to_owned();
    }
    let expression = rule
        .as_str()
        .map(str::to_owned)
        .unwrap_or_else(|| rule.to_string());
    format!("{id} {}", expression.chars().take(100).collect::<String>())
}
fn status(m: &Manifest, p: &Value, known: &Provided, enabled: bool) -> (&'static str, String) {
    if m.loader.is_empty() {
        return ("unknown", String::new());
    }
    if m.server_only {
        return ("serverOnly", String::new());
    }
    if p["loader"] != m.loader {
        return ("wrongLoader", m.loader.clone());
    }
    if enabled && known.get(&m.id).is_some_and(|ids| ids.len() > 1) {
        return ("duplicateMod", m.id.clone());
    }
    let verdict = matches_version(p["version"].as_str().unwrap_or(""), &m.mc);
    if verdict == Some(false) {
        return (
            "wrongVersion",
            m.mc.as_str()
                .map(str::to_owned)
                .unwrap_or_else(|| m.mc.to_string()),
        );
    }
    let mut unknown = verdict.is_none();
    for (id, rule) in &m.required {
        if let Some(versions) = known.get(id) {
            let checks: Vec<_> = versions.iter().map(|v| matches_version(v, rule)).collect();
            if !checks.contains(&Some(true)) {
                if checks.contains(&None) {
                    unknown = true
                } else {
                    return ("missingDependency", dependency_label(id, rule));
                }
            }
        } else if id == "java"
            || matches!(
                (m.loader.as_str(), id.as_str()),
                ("Fabric", "fabricloader") | ("NeoForge", "neoforge") | ("Forge", "forge")
            )
        {
            // The engine has not yet been prepared. The loader will enforce
            // these requirements again at launch.
            continue;
        } else if id.starts_with("fabric-") && known.contains_key("fabric-api") {
            // Fabric API bundles many component modules with their own version numbers.
            unknown = true;
        } else {
            return ("missingDependency", dependency_label(id, rule));
        }
    }
    for (id, rule) in &m.conflicts {
        if let Some(versions) = known.get(id) {
            for v in versions {
                match matches_version(v, rule) {
                    Some(true) => return ("modConflict", id.clone()),
                    None => unknown = true,
                    _ => {}
                }
            }
        }
    }
    (
        if unknown { "unknown" } else { "compatible" },
        String::new(),
    )
}
pub fn scan(job: &Job, p: &Value) -> Result<Value> {
    let game = checked_child(&job.instance(p)?, "game")?;
    let dir = checked_child(&game, "mods")?;
    let mut seen = Provided::new();
    let mut included = Provided::new();
    let mut found = Vec::new();
    if dir.is_dir() {
        for entry in fs::read_dir(dir)? {
            let file = entry?;
            let name = file.file_name().to_string_lossy().to_string();
            let enabled = name.ends_with(".jar");
            if !file.file_type()?.is_file()
                || !valid_name(&name)
                || !(enabled || name.ends_with(".jar.disabled"))
            {
                continue;
            }
            let m = inspect(&file.path(), string(&p["loader"])?, true);
            if let (Ok(item), true) = (&m, enabled) {
                for (id, ver) in &item.embedded {
                    included.entry(id.clone()).or_default().push(ver.clone());
                }
                for id in std::iter::once(&item.id)
                    .chain(item.provides.iter())
                    .filter(|s| !s.is_empty())
                {
                    seen.entry(id.clone())
                        .or_default()
                        .push(item.version.clone());
                }
            }
            found.push((name, enabled, file.metadata()?.len(), m));
        }
    }
    for (id, versions) in included {
        seen.entry(id).or_insert(versions);
    }
    runtime_providers(&job.instance(p)?, p, &mut seen)?;
    found.sort_by(|a, b| a.0.cmp(&b.0));
    let mut result = Vec::new();
    for (file, enabled, size, m) in found {
        let invalid = m.is_err();
        let m = m.unwrap_or_default();
        let (state, detail) = if invalid {
            ("invalidFile", String::new())
        } else {
            status(&m, p, &seen, enabled)
        };
        result.push(json!({"file":file,"name":if m.title.is_empty(){&file}else{&m.title},"id":m.id,"enabled":enabled,"size":size,"status":state,"detail":detail,"loader":m.loader,"version":m.version}));
    }
    Ok(Value::Array(result))
}

#[cfg(test)]
#[test]
#[ignore = "Live Modrinth Fabric API manifest check"]
fn live_fabric_modules() -> Result<()> {
    let job = Job {
        http: client()?,
        app: None,
        root: std::env::temp_dir().join(uuid::Uuid::new_v4().to_string()),
        flag: Arc::default(),
    };
    let p = json!({"id":uuid::Uuid::new_v4().to_string(),"loader":"Fabric","version":"1.21.4"});
    job.install_mod(&json!({"instance":p,"kind":"mod","project":"P7dR8mSH"}))?;
    let dir = job.instance(&p)?.join("game/mods");
    let file = fs::read_dir(dir)?
        .next()
        .context("missing Fabric API")??
        .path();
    let m = inspect(&file, "Fabric", true)?;
    ensure!(m.id == "fabric-api" && m.embedded.iter().any(|(id, _)| id == "fabric-api-base"));
    let report = scan(&job, &p)?;
    ensure!(
        report[0]["status"] == "compatible",
        "Fabric API: unexpected compatibility result for {}",
        m.mc
    );
    println!(
        "Fabric API, {} embedded modules, compatible",
        m.embedded.len()
    );
    fs::remove_dir_all(job.root)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn versions() {
        for exp in [
            json!(">=1.21 <1.22"),
            json!("[1.21.4,1.22)"),
            json!("1.21.x"),
            json!("1.20.x || 1.21.4"),
            json!(["1.20.1", "1.21.4"]),
        ] {
            assert_eq!(matches_version("1.21.4", &exp), Some(true));
            assert_eq!(matches_version("1.22", &exp), Some(false));
        }
        assert_eq!(matches_version("0.6.13", &json!("^0.6.1")), Some(true));
        assert_eq!(matches_version("0.7.0", &json!("^0.6.1")), Some(false));
        assert_eq!(matches_version("0.0.4", &json!("^0.0.3")), Some(false));
        assert_eq!(matches_version("1.21.4", &json!("~1")), Some(true));
        assert_eq!(matches_version("1.21.4", &json!("<1.21.4")), Some(false));
        assert_eq!(matches_version("1.21.4", &json!(">=yesterday")), None);
    }
    #[test]
    fn fabric_release_boundaries() {
        let range = json!(">=1.21.4- <1.21.5-");
        for (version, expected) in [
            ("1.21.3", Some(false)),
            ("1.21.4", Some(true)),
            ("1.21.4+local", Some(true)),
            ("1.21.5", Some(false)),
            ("1.21.5-pre1", None),
        ] {
            assert_eq!(matches_version(version, &range), expected);
        }
        assert_eq!(matches_version("1.21.4", &json!(">1.21.4-")), Some(true));
        assert_eq!(matches_version("1.21.4", &json!("<=1.21.4-")), Some(false));
        assert_eq!(matches_version("1.21.4", &json!("1.21.4-")), Some(false));
        assert_eq!(matches_version("1.21.4", &json!(">=1.21.4-rc.3")), None);
    }
    #[test]
    fn installed_runtime_requirements() -> Result<()> {
        let home = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let p = json!({"loader":"Fabric","version":"1.21.4"});
        let m = fabric(
            &json!({"id":"example","depends":{"minecraft":"*","fabricloader":">=0.16.10","java":">=21"}}),
        )?;
        let mut providers = Provided::new();
        runtime_providers(&home, &p, &mut providers)?;
        assert_eq!(status(&m, &p, &providers, true).0, "compatible");
        let engine = home.join("engine/1.21.4-Fabric");
        let version = engine.join("versions/1.21.4/1.21.4.json");
        fs::create_dir_all(version.parent().unwrap())?;
        fs::write(engine.join("loader.txt"), "0.15.7")?;
        fs::write(&version, r#"{"javaVersion":{"majorVersion":17}}"#)?;
        runtime_providers(&home, &p, &mut providers)?;
        assert_eq!(
            status(&m, &p, &providers, true),
            ("missingDependency", "fabricloader >=0.16.10".into())
        );
        fs::write(engine.join("loader.txt"), "0.16.10")?;
        runtime_providers(&home, &p, &mut providers)?;
        assert_eq!(
            status(&m, &p, &providers, true),
            ("missingDependency", "java >=21".into())
        );
        fs::write(&version, r#"{"javaVersion":{"majorVersion":21}}"#)?;
        runtime_providers(&home, &p, &mut providers)?;
        assert_eq!(status(&m, &p, &providers, true).0, "compatible");
        let forge = home.join("engine/1.21.4-Forge");
        fs::create_dir_all(&forge)?;
        fs::write(forge.join("loader.txt"), "1.21.4-54.1.1")?;
        runtime_providers(
            &home,
            &json!({"loader":"Forge","version":"1.21.4"}),
            &mut providers,
        )?;
        assert_eq!(providers["forge"], ["54.1.1"]);
        assert!(!providers.contains_key("java"));
        fs::remove_dir_all(home)?;
        Ok(())
    }
    #[test]
    fn loader_and_dependencies() -> Result<()> {
        let server = fabric(&json!({"id":"server_tools","environment":"server"}))?;
        assert_eq!(
            status(&server, &json!({"loader":"Fabric"}), &Provided::new(), true).0,
            "serverOnly"
        );
        let mut p = json!({"loader":"Fabric","version":"1.21.4"});
        let m = fabric(
            &json!({"id":"example","version":"1.1","name":"Example","depends":{"minecraft":"1.21.x","lib":">=1.0"},"breaks":{"other":"*"}}),
        )?;
        let mut installed = Provided::new();
        assert_eq!(status(&m, &p, &installed, true).0, "missingDependency");
        installed.insert("lib".into(), vec!["1.0.4".into()]);
        assert_eq!(status(&m, &p, &installed, true).0, "compatible");
        installed.insert("other".into(), vec!["2".into()]);
        assert_eq!(status(&m, &p, &installed, true).0, "modConflict");
        p["loader"] = json!("NeoForge");
        assert_eq!(status(&m, &p, &installed, true).0, "wrongLoader");
        let entry=forge("[[mods]]\nmodId=\"alpha\"\nversion=\"1.0\"\n[[dependencies.alpha]]\nmodId=\"minecraft\"\nversionRange=\"[1.20.1,1.21)\"\n","NeoForge")?;
        assert_eq!(status(&entry, &p, &installed, true).0, "wrongVersion");
        Ok(())
    }
}
