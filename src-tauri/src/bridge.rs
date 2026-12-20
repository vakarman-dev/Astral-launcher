//! Build a per-instance Fabric wardrobe using only our compiled classes.
//! Caller-provided names and metadata never become resource names or class files.
use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use files::checked_child;
use std::io::{Cursor, Write};
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};
const JAR: &[u8] = include_bytes!("../resources/astral-cosmetics-fabric-1.21.4.jar");
pub const NAME: &str = "astral-cosmetics-0.2.0+1.21.4.jar";
type Archive = ZipWriter<Cursor<Vec<u8>>>;
fn pixels(width: u32, height: u32, data: &[u8]) -> Result<Vec<u8>> {
    let mut out = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut out, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.write_header()?.write_image_data(data)?;
    }
    Ok(out)
}
fn mirror_legacy(mut rgba: Vec<u8>) -> Vec<u8> {
    rgba.resize(64 * 64 * 4, 0);
    // Legacy left limbs reuse the mirrored right side. Swap side faces as well.
    for (u, v, x, y) in [(0, 16, 16, 48), (40, 16, 32, 48)] {
        for (a, b, tx, h) in [
            (4, 0, 4, 4),
            (8, 0, 8, 4),
            (0, 4, 8, 12),
            (4, 4, 4, 12),
            (8, 4, 0, 12),
            (12, 4, 12, 12),
        ] {
            for j in 0..h {
                for i in 0..4 {
                    let src = 4 * ((v + b + j) * 64 + u + a + 3 - i);
                    let dst = 4 * ((y + b + j) * 64 + x + tx + i);
                    rgba.copy_within(src..src + 4, dst);
                }
            }
        }
    }
    rgba
}
fn validate_png(url: &str, slot: &str) -> Result<(Vec<u8>, u32, bool)> {
    ensure!(url.len() <= 180000, "invalidPng");
    let data = STANDARD.decode(
        url.strip_prefix("data:image/png;base64,")
            .context("invalidPng")?,
    )?;
    let mut decoder = png::Decoder::new(Cursor::new(&data));
    decoder.set_transformations(
        png::Transformations::normalize_to_color8() | png::Transformations::ALPHA,
    );
    let mut reader = decoder.read_info().context("invalidPng")?;
    let (w, h) = (reader.info().width, reader.info().height);
    match slot {
        "skin" => ensure!(w == 64 && matches!(h, 32 | 64), "skinDims"),
        "cape" => ensure!(w == 64 && h == 32, "capeDims"),
        _ => ensure!(w == h && matches!(w, 16 | 32 | 64 | 128), "partDims"),
    }
    let mut buffer = vec![0; reader.output_buffer_size().context("invalidPng")?];
    let info = reader.next_frame(&mut buffer).context("invalidPng")?;
    ensure!(
        info.width == w && info.height == h && info.bit_depth == png::BitDepth::Eight,
        "invalidPng"
    );
    let rgba = match info.color_type {
        png::ColorType::Rgba => buffer,
        png::ColorType::GrayscaleAlpha => buffer
            .as_chunks::<2>()
            .0
            .iter()
            .flat_map(|x| [x[0], x[0], x[0], x[1]])
            .collect(),
        png::ColorType::Rgb => buffer
            .as_chunks::<3>()
            .0
            .iter()
            .flat_map(|x| [x[0], x[1], x[2], 255])
            .collect(),
        png::ColorType::Grayscale => buffer.iter().flat_map(|x| [*x, *x, *x, 255]).collect(),
        _ => bail!("invalidPng"),
    };
    if slot == "skin" && h == 32 {
        Ok((pixels(w, 64, &mirror_legacy(rgba))?, w, true))
    } else {
        Ok((pixels(w, h, &rgba)?, w, false))
    }
}
fn vec3(v: &Value, min: f64, max: f64, default: Option<[f64; 3]>) -> Result<[f64; 3]> {
    if v.is_null() {
        return default.context("invalidFile");
    }
    let a: [f64; 3] = serde_json::from_value(v.clone())?;
    ensure!(a.iter().all(|n| (min..=max).contains(n)), "invalidFile");
    Ok(a)
}
fn group(item: &Value, tr: &Value, texture: &str, resolution: u32) -> Result<Value> {
    let anchor = string(&item["anchor"])?;
    ensure!(matches!(anchor, "head" | "body"), "invalidFile");
    let parts = list(&item["parts"])?;
    ensure!((1..=96).contains(&parts.len()), "invalidFile");
    let mut parsed = Vec::new();
    for part in parts {
        let color = string(&part["color"])?
            .strip_prefix('#')
            .context("invalidFile")?;
        ensure!(
            color.len() == 6 && color.bytes().all(|c| c.is_ascii_hexdigit()),
            "invalidFile"
        );
        let rgb = u32::from_str_radix(color, 16)?;
        let center = vec3(&part["center"], -40., 40., None)?;
        let size = vec3(&part["size"], 0.05, 48., None)?;
        let rotation = vec3(&part["rotation"], -360., 360., Some([0.; 3]))?;
        let uv = if part["uv"].is_null() {
            [0.; 4]
        } else {
            let [x, y, w, h]: [u16; 4] = serde_json::from_value(part["uv"].clone())?;
            ensure!(
                w > 0
                    && h > 0
                    && u32::from(x) + u32::from(w) <= resolution
                    && u32::from(y) + u32::from(h) <= resolution,
                "invalidFile"
            );
            [x, y, w, h].map(|n| f64::from(n) / f64::from(resolution))
        };
        parsed.push(json!({"center":center,"size":size,"rotation":rotation,"rgb":rgb,"uv":uv}));
    }
    let position = vec3(&tr["position"], -24., 24., Some([0.; 3]))?;
    let rotation = vec3(&tr["rotation"], -360., 360., Some([0.; 3]))?;
    let scale = vec3(&tr["scale"], 0.1, 4., Some([1.; 3]))?;
    Ok(
        json!({"anchor":anchor,"texture":texture,"position":position,"rotation":rotation,"scale":scale,"parts":parsed}),
    )
}
fn add_texture(archive: &mut Archive, name: &str, data: &[u8]) -> Result<()> {
    archive.start_file(
        format!("assets/astral_cosmetics/textures/{name}.png"),
        SimpleFileOptions::default(),
    )?;
    archive.write_all(data)?;
    Ok(())
}

fn build(input: &Value) -> Result<Vec<u8>> {
    let mut template = ZipArchive::new(Cursor::new(JAR))?;
    let mut jar = ZipWriter::new(Cursor::new(Vec::new()));
    for i in 0..template.len() {
        let mut file = template.by_index(i)?;
        jar.start_file(file.name()?.into_owned(), SimpleFileOptions::default())?;
        std::io::copy(&mut file, &mut jar)?;
    }
    let mut groups = Vec::new();
    let mut skin = false;
    let mut cape = false;
    let mut slim = input["look"]["slim"].as_bool().context("invalidFile")?;
    let mut seen = std::collections::BTreeSet::new();
    for item in list(&input["items"])? {
        let slot = string(&item["slot"])?;
        ensure!(seen.insert(slot), "invalidFile");
        ensure!(
            matches!(
                slot,
                "skin" | "cape" | "hat" | "wings" | "mask" | "glasses" | "pack" | "accessory"
            ),
            "invalidFile"
        );
        ensure!(
            item["id"].is_string() && input["look"]["items"][slot] == item["id"],
            "invalidFile"
        );
        if slot == "skin" || slot == "cape" {
            let (bytes, _, legacy) = validate_png(string(&item["texture"])?, slot)?;
            add_texture(&mut jar, slot, &bytes)?;
            if slot == "skin" {
                skin = true;
                slim &= !legacy
            } else {
                cape = true
            }
        } else {
            let (texture, resolution) = if let Some(url) = item["texture"].as_str() {
                let path = format!("layer{}", groups.len());
                let (bytes, size, _) = validate_png(url, slot)?;
                add_texture(&mut jar, &path, &bytes)?;
                (path, size)
            } else {
                ("white".into(), 0)
            };
            groups.push(group(
                item,
                &input["look"]["transforms"][slot],
                &texture,
                resolution,
            )?);
        }
    }
    ensure!(!seen.is_empty(), "invalidFile");
    jar.start_file("astral-loadout.json", SimpleFileOptions::default())?;
    let data = serde_json::to_vec(&json!({"skin":skin,"slim":slim,"cape":cape,"groups":groups}))?;
    ensure!(data.len() <= 524288, "invalidFile");
    jar.write_all(&data)?;
    Ok(jar.finish()?.into_inner())
}
pub fn execute(job: &Job, op: &str, data: &Value) -> Result<Value> {
    let p = &data["instance"];
    let game = checked_child(&job.instance(p)?, "game")?;
    let dir = checked_child(&game, "mods")?;
    let target = checked_child(&dir, NAME)?;
    let disabled = checked_child(&dir, &format!("{NAME}.disabled"))?;
    if op == "bridgeStatus" {
        return Ok(
            json!({"installed":target.exists()||disabled.exists(),"enabled":target.exists()}),
        );
    }
    let _guard = session::lock(&job.root, p)?;
    ensure!(!(target.exists() && disabled.exists()), "duplicateMod");
    let source = if target.exists() { &target } else { &disabled };
    if source.exists() {
        ensure!(
            modinfo::identity(source, "Fabric").as_deref() == Some("astral_cosmetics"),
            "fileChanged"
        );
    }
    if op == "bridgeRemove" {
        ensure!(source.is_file(), "fileChanged");
        let trash = checked_child(&job.root, "trash")?.join(uuid::Uuid::new_v4().to_string());
        fs::create_dir_all(&trash)?;
        fs::rename(source, trash.join(NAME))?;
        return Ok(Value::Null);
    }
    ensure!(
        op == "bridgeApply" && p["loader"] == "Fabric" && p["version"] == "1.21.4",
        "fabricRequired"
    );
    if dir.is_dir() {
        for e in fs::read_dir(&dir)? {
            let e = e?;
            let file = e.path();
            if file != target
                && e.file_type()?.is_file()
                && file.extension().is_some_and(|ext| ext == "jar")
            {
                ensure!(
                    modinfo::identity(&file, "Fabric").as_deref() != Some("astral_cosmetics"),
                    "duplicateMod"
                );
            }
        }
    }
    let bytes = build(data)?;
    fs::create_dir_all(&dir)?;
    atomic(&target, &bytes)?;
    if disabled.exists() {
        fs::remove_file(disabled)?
    }
    Ok(json!(true))
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;
    fn input() -> Result<Value> {
        let skin = pixels(64, 32, &vec![107; 64 * 32 * 4])?;
        let data = format!("data:image/png;base64,{}", STANDARD.encode(skin));
        Ok(json!({
          "instance":{"id":uuid::Uuid::new_v4().to_string(),"version":"1.21.4","loader":"Fabric"},
          "look":{"items":{"skin":"s","hat":"h","cape":"c"},"slim":true},
          "items":[{"id":"s","name":"Secret name","slot":"skin","texture":data},
            {"id":"c","slot":"cape","texture":data},
            {"id":"h","slot":"hat","anchor":"head","parts":[{"center":[0,-4,0],"size":[5,1,1],"color":"#f0ab88"}]}],
          "account":"none"
        }))
    }
    #[test]
    fn fabric_snapshot_isolated() -> Result<()> {
        let job = Job {
            http: client()?,
            app: None,
            root: std::env::temp_dir().join(uuid::Uuid::new_v4().to_string()),
            flag: Arc::default(),
        };
        let data = input()?;
        execute(&job, "bridgeApply", &data)?;
        assert_eq!(execute(&job, "bridgeStatus", &data)?["enabled"], true);
        let path = job
            .instance(&data["instance"])?
            .join("game/mods")
            .join(NAME);
        {
            let mut z = ZipArchive::new(fs::File::open(&path)?)?;
            let mut json = String::new();
            z.by_name("astral-loadout.json")?
                .read_to_string(&mut json)?;
            assert!(!json.contains("account") && !json.contains("Secret name"));
            let v: Value = serde_json::from_str(&json)?;
            assert_eq!(v["slim"], false);
            assert_eq!(v["groups"][0]["anchor"], "head");
            let mut png = Vec::new();
            z.by_name("assets/astral_cosmetics/textures/skin.png")?
                .read_to_end(&mut png)?;
            assert_eq!(
                png::Decoder::new(Cursor::new(&png))
                    .read_info()?
                    .info()
                    .height,
                64
            );
            assert!(z.by_name("app/astral/cosmetics/Layer.class").is_ok());
        }
        execute(&job, "bridgeRemove", &data)?;
        assert!(!path.exists());
        let mut other = data.clone();
        other["instance"]["version"] = json!("1.21.1");
        assert!(execute(&job, "bridgeApply", &other).is_err());
        other = data.clone();
        other["items"][2]["slot"] = json!("../../exploit");
        assert!(build(&other).is_err());
        fs::remove_dir_all(&job.root)?;
        Ok(())
    }
}
