//! Creative library is isolated from the account store and from game directories.
use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
const LIMIT: u64 = 32 * 1024 * 1024;

fn valid_library(v: &Value) -> Result<()> {
    check_public(v)?;
    let fields = [
        "v",
        "profiles",
        "active",
        "guest",
        "favorites",
        "cosmetics",
        "outfits",
        "wallpaper",
    ];
    ensure!(
        v.as_object()
            .is_some_and(|o| o.len() == fields.len() && fields.iter().all(|k| o.contains_key(*k)))
            && v["v"] == 1
            && v["active"].is_string()
            && v["wallpaper"].is_string()
            && v["guest"].is_object()
            && ["profiles", "outfits", "cosmetics", "favorites"]
                .iter()
                .all(|k| v[*k].is_array()),
        "invalidFile"
    );
    Ok(())
}
fn content(ext: &str, body: &str) -> Result<Vec<u8>> {
    ensure!(body.len() <= 16 * 1024 * 1024, "fileSize");
    if ext == "png" {
        let bytes = STANDARD.decode(body)?;
        ensure!(
            bytes.starts_with(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR"),
            "invalidPng"
        );
        return Ok(bytes);
    }
    let kind = match ext {
        "astraloutfit" => "outfit",
        "astralprofile" => "profile",
        "astralcosmetic" => "cosmetic",
        "astraltheme" => "theme",
        "astraltexture" => "texture",
        _ => bail!("invalidFile"),
    };
    let parsed: Value = serde_json::from_str(body)?;
    check_public(&parsed)?;
    ensure!(
        parsed["format"] == format!("astral.{kind}") && parsed["v"] == 1,
        "invalidFile"
    );
    Ok(body.as_bytes().to_vec())
}
pub fn execute(job: &Job, op: &str, data: &Value) -> Result<Value> {
    let file = job.root.join("atelier.json");
    let previous = job.root.join("atelier.previous.json");
    match op {
        "atelierLoad" | "atelierPrevious" => {
            let src = if op == "atelierLoad" { file } else { previous };
            if !src.exists() {
                return Ok(Value::Null);
            }
            ensure!(
                !src.is_symlink() && fs::metadata(&src)?.len() <= LIMIT,
                "fileSize"
            );
            let v = serde_json::from_slice(&fs::read(src)?)?;
            valid_library(&v)?;
            Ok(v)
        }
        "atelierSave" | "atelierRecover" => {
            valid_library(data)?;
            let bytes = serde_json::to_vec(data)?;
            ensure!(bytes.len() as u64 <= LIMIT, "storageFull");
            ensure!(!file.is_symlink(), "invalidFile");
            if file.exists() {
                ensure!(fs::metadata(&file)?.len() <= LIMIT, "fileSize");
                let old = fs::read(&file)?;
                if old == bytes {
                    return Ok(Value::Null);
                }
                if op == "atelierRecover" {
                    let backup = job
                        .root
                        .join(format!("atelier-unreadable-{}.json", uuid::Uuid::new_v4()));
                    atomic(&backup, &old)?;
                } else {
                    atomic(&previous, &old)?
                }
            }
            atomic(&file, &bytes)?;
            Ok(Value::Null)
        }
        "creativeExport" => {
            let ext = string(&data["ext"])?;
            let name = string(&data["filename"])?;
            ensure!(
                files::valid_name(name) && name.ends_with(&format!(".{ext}")),
                "invalidFile"
            );
            let bytes = content(ext, string(&data["body"])?)?;
            if let Some(mut out) = rfd::FileDialog::new()
                .set_file_name(name)
                .add_filter(ext, [ext].as_slice())
                .save_file()
            {
                if out.extension().is_none() {
                    out.set_extension(ext);
                    ensure!(!out.exists(), "Already exists");
                }
                ensure!(
                    out.extension()
                        .and_then(|v| v.to_str())
                        .is_some_and(|s| s.eq_ignore_ascii_case(ext))
                        && !out.is_symlink(),
                    "invalidFile"
                );
                atomic(&out, &bytes)?;
                return Ok(json!(true));
            }
            Ok(json!(false))
        }
        _ => bail!("Unknown command"),
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn exports_are_typed_and_public() {
        let r = r#"{"format":"astral.outfit","v":1}"#;
        assert!(content("astraloutfit", r).is_ok());
        for ext in ["exe", "png", "astraltheme", "bat", "jar", "../txt"] {
            assert!(content(ext, r).is_err())
        }
        assert!(content(
            "astralprofile",
            r#"{"format":"astral.profile","v":1,"private":{"accessToken":"x"}}"#
        )
        .is_err());
    }
    #[test]
    fn gallery_is_independent_and_recoverable() -> Result<()> {
        let j = Job {
            app: None,
            http: client()?,
            root: std::env::temp_dir().join(uuid::Uuid::new_v4().to_string()),
            flag: Arc::default(),
        };
        fs::create_dir_all(&j.root)?;
        let v = json!({"v":1,"profiles":[],"active":"","guest":{},"favorites":[],"cosmetics":[],"outfits":[],"wallpaper":""});
        execute(&j, "atelierSave", &v)?;
        let mut next = v.clone();
        next["favorites"] = json!(["night"]);
        execute(&j, "atelierSave", &next)?;
        assert_eq!(execute(&j, "atelierPrevious", &Value::Null)?, v);
        assert!(execute(&j, "atelierSave", &json!({"accounts":[]})).is_err());
        assert_eq!(execute(&j, "atelierLoad", &Value::Null)?, next);
        assert!(!j.root.join("settings.json").exists());
        fs::remove_dir_all(j.root)?;
        Ok(())
    }
}
