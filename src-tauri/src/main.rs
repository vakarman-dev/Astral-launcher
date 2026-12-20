#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod auth;
mod bridge;
mod catalog;
mod creative;
mod diagnostics;
mod files;
mod game;
mod java;
mod loader;
mod modinfo;
mod net;
mod packs;
mod session;
mod updates;
mod worlds;
use anyhow::{bail, ensure, Context, Result};
use net::*;
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU8, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};
use tauri::{Emitter, Manager};
#[derive(Default)]
struct State {
    active: Mutex<Option<Arc<AtomicU8>>>,
}
#[tauri::command]
fn control(state: tauri::State<State>, mode: u8) -> Result<(), String> {
    if mode > 2 {
        return Err("Control".into());
    }
    if let Some(flag) = state.active.lock().map_err(|_| "State")?.as_ref() {
        if flag.load(Ordering::Acquire) != 2 {
            flag.store(mode, Ordering::Release)
        }
    }
    Ok(())
}
fn validate_settings(data: &Value) -> Result<()> {
    ensure!(
        data["settings"].is_object() && data["instances"].is_array() && data["accounts"].is_array(),
        "Configuration"
    );
    for account in list(&data["accounts"])? {
        let map = account.as_object().context("Account")?;
        ensure!(
            map.len() == 2 && account["name"].is_string() && account["id"].is_string(),
            "Account fields"
        );
    }
    check_public(data)
}
fn check_public(data: &Value) -> Result<()> {
    fn check(v: &Value) -> Result<()> {
        match v {
            Value::Array(values) => {
                for a in values {
                    check(a)?
                }
            }
            Value::Object(map) => {
                for (k, val) in map {
                    let key = k.to_ascii_lowercase();
                    ensure!(
                        !["token", "secret", "password", "credential", "device_code"]
                            .iter()
                            .any(|x| key.contains(x)),
                        "Private field"
                    );
                    check(val)?;
                }
            }
            _ => {}
        }
        Ok(())
    }
    check(data)
}
fn run(job: &Job, op: &str, data: &Value) -> Result<Value> {
    let cfg = files::checked_child(&job.root, "settings.json")?;
    let _hold = if matches!(
        op,
        "import" | "export" | "toggle" | "toggleMods" | "install" | "remove"
    ) {
        Some(session::lock(&job.root, &data["instance"])?)
    } else {
        None
    };
    match op {
        "atelierLoad" | "atelierPrevious" | "atelierSave" | "atelierRecover" | "creativeExport" => {
            creative::execute(job, op, data)
        }
        "load" => {
            let v = if cfg.exists() {
                let config = serde_json::from_slice::<Value>(&fs::read(cfg)?)?;
                validate_settings(&config)?;
                config
            } else {
                Value::Null
            };
            Ok(
                json!({"config":v,"client":option_env!("ASTRAL_CLIENT_ID").unwrap_or_default(),"dir":job.root,"os":std::env::consts::OS}),
            )
        }
        "previous" | "restore" => {
            let previous = fs::read(files::checked_child(&job.root, "previous.json")?)?;
            let config: Value = serde_json::from_slice(&previous)?;
            validate_settings(&config)?;
            if op == "previous" {
                return Ok(config);
            }
            // Restore exactly the revision that passed both UI and Rust validation.
            ensure!(&config == data, "Settings changed");
            let old = fs::read(&cfg)?;
            let backups = files::checked_child(&job.root, "backups")?;
            fs::create_dir_all(&backups)?;
            atomic(
                &backups.join(format!("unreadable-{}.json", uuid::Uuid::new_v4())),
                &old,
            )?;
            atomic(&cfg, &previous)?;
            Ok(Value::Null)
        }
        "save" => {
            validate_settings(data)?;
            let bytes = serde_json::to_vec_pretty(data)?;
            if cfg.exists() && fs::read(&cfg)? == bytes {
                return Ok(Value::Null);
            }
            if cfg.exists() {
                let old = fs::read(&cfg)?;
                let legacy = job.root.join("settings-v0.1.0.json");
                if !legacy.exists()
                    && serde_json::from_slice::<Value>(&old)?["settings"]["theme"].is_null()
                    && data["settings"]["theme"].is_string()
                {
                    atomic(&legacy, &old)?;
                }
                atomic(&job.root.join("previous.json"), &old)?
            }
            atomic(&cfg, &bytes)?;
            Ok(Value::Null)
        }
        "backup" => {
            let dir = job.root.join("backups");
            fs::create_dir_all(&dir)?;
            fs::copy(cfg, dir.join(format!("{}.json", uuid::Uuid::new_v4())))?;
            open::that_detached(dir)?;
            Ok(Value::Null)
        }
        "root" => {
            open::that_detached(&job.root)?;
            Ok(Value::Null)
        }
        "gameLog" => diagnostics::summary(job, &data["instance"]),
        "diagnostics" => Ok(
            json!({"os":std::env::consts::OS,"arch":std::env::consts::ARCH,"java":java::system(),"dir":job.root}),
        ),
        "javaPath" => Ok(json!(rfd::FileDialog::new().pick_file())),
        "worlds" | "worldRestore" | "worldBackup" | "worldDelete" | "worldFolder" => {
            worlds::execute(job, op, data)
        }
        "history" => session::list_history(&job.root),
        "versions" => job.versions(),
        "login" => {
            let a = job.login(string(&data["client"])?, None)?;
            Ok(json!({"id":a.id,"name":a.name}))
        }
        "forget" => {
            auth::forget(string(&data["id"])?)?;
            Ok(Value::Null)
        }
        "play" | "verify" => job.game(data, op == "play"),
        "packs" | "savePacks" | "importAddon" | "removeAddon" => packs::execute(job, op, data),
        "bridgeApply" | "bridgeRemove" | "bridgeStatus" => bridge::execute(job, op, data),
        "installedMods" => modinfo::scan(job, &data["instance"]),
        "modUpdates" => updates::check_updates(job, &data["instance"]),
        "search" => job.search(data),
        "install" => job.install_mod(data),
        "export" | "import" | "remove" | "folder" | "gamePath" | "list" | "toggle"
        | "toggleMods" => job.files(op, data),
        _ => bail!("Unknown command"),
    }
}
#[tauri::command]
async fn request(app: tauri::AppHandle, op: String, data: Value) -> Result<Value, String> {
    let root = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    let exclusive = matches!(op.as_str(), "play" | "verify" | "install" | "login");
    let flag = Arc::new(AtomicU8::new(0));
    if exclusive {
        let state = app.state::<State>();
        let mut guard = state.active.lock().map_err(|_| "State")?;
        if guard.is_some() {
            return Err("Busy".into());
        }
        *guard = Some(flag.clone())
    }
    let handle = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<Value> {
        fs::create_dir_all(&root)?;
        let job = Job {
            app: Some(handle),
            flag,
            root,
            http: client()?,
        };
        run(&job, &op, &data)
    })
    .await;
    if exclusive {
        if let Ok(mut s) = app.state::<State>().active.lock() {
            *s = None
        }
    }
    result
        .map_err(|e| e.to_string())?
        .map_err(diagnostics::message)
}
fn main() {
    tauri::Builder::default()
        .manage(State::default())
        .invoke_handler(tauri::generate_handler![request, control])
        .run(tauri::generate_context!())
        .expect("ASTRAL");
}

#[cfg(test)]
mod integration {
    use super::*;
    fn job() -> Job {
        Job {
            root: std::env::temp_dir().join(uuid::Uuid::new_v4().to_string()),
            flag: Arc::default(),
            app: None,
            http: client().unwrap(),
        }
    }
    #[test]
    fn refuse_credentials() {
        let mut v = json!({"settings":{},"instances":[],"accounts":[]});
        v["settings"]["refreshToken"] = json!("not-stored");
        assert!(validate_settings(&v).is_err());
    }
    #[test]
    fn persistence() {
        let j = job();
        fs::create_dir_all(&j.root).unwrap();
        let cfg = json!({"settings":{"language":"ru"},"instances":[],"accounts":[]});
        run(&j, "save", &cfg).unwrap();
        assert_eq!(run(&j, "load", &Value::Null).unwrap()["config"], cfg);
        assert!(run(&j, "save", &Value::Null).is_err());
        fs::remove_dir_all(j.root).unwrap()
    }
    #[test]
    fn restore_keeps_broken_file_and_requires_matching_revision() -> Result<()> {
        let j = job();
        fs::create_dir_all(&j.root)?;
        let cfg = json!({"settings":{"language":"en"},"accounts":[],"instances":[]});
        run(&j, "save", &cfg)?;
        let mut v = cfg.clone();
        v["settings"]["language"] = json!("pl");
        run(&j, "save", &v)?;
        let file = j.root.join("settings.json");
        fs::write(&file, b"{bad")?;
        ensure!(run(&j, "load", &Value::Null).is_err());
        ensure!(run(&j, "previous", &Value::Null)? == cfg);
        ensure!(run(&j, "restore", &v).is_err());
        ensure!(fs::read(&file)? == b"{bad");
        run(&j, "restore", &cfg)?;
        ensure!(run(&j, "load", &Value::Null)?["config"] == cfg);
        let archived = fs::read_dir(j.root.join("backups"))?
            .next()
            .context("Backup")??;
        ensure!(fs::read(archived.path())? == b"{bad");
        fs::remove_dir_all(j.root)?;
        Ok(())
    }
    #[test]
    #[ignore]
    fn live_sources() -> Result<()> {
        let j = job();
        let versions = j.versions()?;
        ensure!(list(&versions)?.contains(&json!("1.21.4")));
        let overlay = j.loader(
            "Fabric",
            "1.21.4",
            &{
                fs::create_dir_all(&j.root)?;
                j.root.clone()
            },
            Path::new("java"),
        )?;
        ensure!(overlay["inheritsFrom"] == "1.21.4");
        let mut query = json!({"instance":{"id":uuid::Uuid::new_v4().to_string(),"loader":"Fabric","version":"1.21.4"},"kind":"mod","query":"sodium"});
        let r = j.search(&query)?;
        query["project"] = r["hits"][0]["project_id"].clone();
        j.install_mod(&query)?;
        fs::remove_dir_all(j.root)?;
        Ok(())
    }
    #[test]
    #[ignore]
    fn live_packs() -> Result<()> {
        let j = job();
        for (kind, name, folder) in [
            ("resourcepack", "Fresh Animations", "resourcepacks"),
            ("shader", "Complementary Reimagined", "shaderpacks"),
        ] {
            let mut input = json!({"instance":{"id":uuid::Uuid::new_v4().to_string(),"loader":"Vanilla","version":"1.21.4"},"kind":kind,"query":name});
            let data = j.search(&input)?;
            input["project"] = data["hits"][0]["project_id"].clone();
            ensure!(j.install_mod(&input)? == 1);
            let dir = j.instance(&input["instance"])?.join("game").join(folder);
            let file = fs::read_dir(dir)?.next().context("Pack missing")??;
            let path = file.path();
            ensure!(path.extension().and_then(|s| s.to_str()) == Some("zip"));
            let archive = zip::ZipArchive::new(fs::File::open(path)?)?;
            ensure!(!archive.is_empty());
        }
        fs::remove_dir_all(j.root)?;
        Ok(())
    }

    #[test]
    #[ignore]
    fn live_verify() -> Result<()> {
        let j = job();
        let kind = std::env::var("ASTRAL_TEST_LOADER").unwrap_or("Fabric".into());
        let release = std::env::var("ASTRAL_TEST_VERSION").unwrap_or("1.21.4".into());
        let input = json!({
          "instance":{"id":uuid::Uuid::new_v4().to_string(),"version":release,"loader":kind},
          "settings":{"java":""}, "probe":true
        });
        j.game(&input, false)?;
        let prefix = fs::read_dir(j.root.join("assets/objects"))?
            .next()
            .context("No assets")??
            .path();
        let path = fs::read_dir(prefix)?
            .next()
            .context("No asset files")??
            .path();
        let expected = path.file_name().unwrap().to_string_lossy();
        fs::write(&path, b"integrity test")?;
        j.game(&input, false)?;
        ensure!(checksum(fs::File::open(&path)?, &expected)?);
        fs::remove_dir_all(&j.root)?;
        Ok(())
    }
    #[test]
    fn cancelled_job_does_not_write() {
        let j = job();
        j.flag.store(2, Ordering::Release);
        assert!(j
            .download("https://example.invalid", &j.root.join("file"), "")
            .is_err());
        assert!(!j.root.exists());
    }
    #[test]
    fn pause_and_resume() {
        let j = job();
        j.flag.store(1, Ordering::Release);
        let flag = j.flag.clone();
        let worker = std::thread::spawn(move || j.check());
        std::thread::sleep(Duration::from_millis(50));
        assert!(!worker.is_finished());
        flag.store(0, Ordering::Release);
        worker.join().unwrap().unwrap();
    }
    #[test]
    #[ignore]
    fn live_java() -> Result<()> {
        let j = job();
        let v = if java::system() == 25 { 21 } else { 25 };
        let path = j.java(v, "")?;
        ensure!(path.is_file());
        ensure!(path == j.java(v, "")?);
        fs::remove_dir_all(j.root)?;
        Ok(())
    }
}
