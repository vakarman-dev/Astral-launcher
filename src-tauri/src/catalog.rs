use super::*;
const API: &str = "https://api.modrinth.com/v2";
fn folder(t: &str) -> Result<&'static str> {
    match t {
        "mod" => Ok("mods"),
        "resourcepack" => Ok("resourcepacks"),
        "shader" => Ok("shaderpacks"),
        _ => bail!("Invalid content type"),
    }
}
fn filters(input: &Value) -> Result<(&str, &str, &str)> {
    let t = string(&input["kind"])?;
    folder(t)?;
    let v = safe(string(&input["instance"]["version"])?)?;
    let loader = match (t, string(&input["instance"]["loader"])?) {
        ("mod", "Fabric") => "fabric",
        ("mod", "Forge") => "forge",
        ("mod", "NeoForge") => "neoforge",
        ("mod", _) => bail!("Mods require Fabric, Forge or NeoForge"),
        _ => "",
    };
    Ok((t, v, loader))
}
// Empty JSON arrays mean "match no loaders" on the Modrinth versions endpoint.
// Resource packs and shaders are independent from the selected mod loader.
fn version_query(v: &str, loader: &str) -> Vec<(&'static str, String)> {
    let mut params = vec![("game_versions", json!([v]).to_string())];
    if !loader.is_empty() {
        params.push(("loaders", json!([loader]).to_string()));
    }
    params
}

impl Job {
    pub fn search(&self, input: &Value) -> Result<Value> {
        let (kind, version, loader) = filters(input)?;
        let mut facets = vec![
            vec![format!("project_type:{kind}")],
            vec![format!("versions:{version}")],
        ];
        if !loader.is_empty() {
            facets.push(vec![format!("categories:{loader}")])
        }
        let offset = input["offset"].as_u64().unwrap_or(0).to_string();
        let data: Value = self
            .http
            .get(format!("{API}/search"))
            .query(&[
                ("query", string(&input["query"])?),
                ("facets", &json!(facets).to_string()),
                ("limit", "20"),
                ("offset", &offset),
            ])
            .send()?
            .error_for_status()?
            .json()?;
        Ok(data)
    }
    pub fn install_mod(&self, input: &Value) -> Result<Value> {
        let (kind, v, loader) = filters(input)?;
        let game = files::checked_child(&self.instance(&input["instance"])?, "game")?;
        let dir = files::checked_child(&game, folder(kind)?)?;
        let source = updates::source(self, &dir, input)?;
        let mut queue = vec![(
            safe(string(&input["project"])?)?.to_owned(),
            source.as_ref().map(|(_, id)| id.clone()),
        )];
        let mut seen = std::collections::HashSet::new();
        let mut files = vec![];
        while let Some((id, pin)) = queue.pop() {
            self.check()?;
            if !seen.insert(id.clone()) {
                continue;
            }
            ensure!(seen.len() <= 64, "Dependency limit");
            let pinned = pin.is_some();
            let release = if let Some(pin) = pin {
                self.get(&format!("{API}/version/{}", safe(&pin)?))?
            } else {
                let versions: Value = self
                    .http
                    .get(format!("{API}/project/{}/version", safe(&id)?))
                    .query(&version_query(v, loader))
                    .send()?
                    .error_for_status()?
                    .json()?;
                list(&versions)?
                    .iter()
                    .find(|r| r["version_type"] == "release")
                    .or(versions.get(0))
                    .context("noCompatibleFiles")?
                    .clone()
            };
            ensure!(
                release["project_id"] == id
                    && list(&release["game_versions"])?.iter().any(|i| i == v)
                    && (loader.is_empty()
                        || list(&release["loaders"])?.iter().any(|i| i == loader)),
                "Incompatible dependency: {id}"
            );
            if kind == "mod" {
                for d in list(&release["dependencies"])?
                    .iter()
                    .filter(|d| d["dependency_type"] == "required")
                {
                    queue.push((
                        safe(string(&d["project_id"])?)?.into(),
                        d["version_id"].as_str().map(str::to_owned),
                    ))
                }
            }
            let f = list(&release["files"])?
                .iter()
                .find(|f| f["primary"] == true)
                .or(release["files"].get(0))
                .context("Modrinth file")?;
            let url = string(&f["url"])?;
            ensure!(url.starts_with("https://cdn.modrinth.com/"), "Modrinth CDN");
            let name = string(&f["filename"])?;
            ensure!(
                name.ends_with(if kind == "mod" { ".jar" } else { ".zip" })
                    && files::valid_name(name)
                    && name.len() < 240,
                "Unsafe filename"
            );
            files.push((
                url.to_owned(),
                name.to_owned(),
                string(&f["hashes"]["sha512"])?.to_owned(),
                pinned,
            ));
        }
        updates::deploy(
            self,
            &dir,
            input,
            &files,
            source.as_ref().map(|(path, _)| path.as_path()),
        )?;
        Ok(json!(files.len()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn version_filters() -> Result<()> {
        for (kind, expected) in [("mod", "fabric"), ("shader", ""), ("resourcepack", "")] {
            let input = json!({"kind":kind, "instance":{"loader":"Fabric", "version":"1.21.4"}});
            let (_, v, loader) = filters(&input)?;
            assert_eq!(loader, expected);
            let query = version_query(v, loader);
            assert_eq!(query[0], ("game_versions", r#"["1.21.4"]"#.into()));
            if kind == "mod" {
                assert_eq!(query[1], ("loaders", r#"["fabric"]"#.into()));
            } else {
                assert_eq!(query.len(), 1);
            }
        }
        Ok(())
    }
}
