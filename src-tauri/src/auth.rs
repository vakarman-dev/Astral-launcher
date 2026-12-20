use super::*;
const BASE: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
const MC: &str = "https://api.minecraftservices.com";
const SCOPE: &str = "XboxLive.signin offline_access";
pub struct Session {
    pub name: String,
    pub id: String,
    pub token: String,
    pub xuid: String,
}
fn vault(id: &str) -> Result<keyring::Entry> {
    ensure!(
        id.len() == 32 && id.bytes().all(|b| b.is_ascii_hexdigit()),
        "Invalid UUID"
    );
    Ok(keyring::Entry::new("app.astral.launcher", id)?)
}
pub fn forget(id: &str) -> Result<()> {
    match vault(id)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.into()),
    }
}
impl Job {
    fn device(&self, client: &str) -> Result<Value> {
        let d: Value = self
            .http
            .post(format!("{BASE}/devicecode"))
            .form(&[("client_id", client), ("scope", SCOPE)])
            .send()?
            .error_for_status()?
            .json()?;
        let uri = string(&d["verification_uri"])?;
        ensure!(
            uri.starts_with("https://www.microsoft.com/")
                || uri.starts_with("https://microsoft.com/")
                || uri.starts_with("https://login.microsoftonline.com/"),
            "Unexpected verification URL"
        );
        self.event("device", json!({"code":string(&d["user_code"])?,"url":uri}));
        let _ = open::that_detached(uri);
        let until = std::time::Instant::now()
            + Duration::from_secs(d["expires_in"].as_u64().unwrap_or(900).min(1800));
        let mut wait = d["interval"].as_u64().unwrap_or(5).clamp(5, 60);
        while std::time::Instant::now() < until {
            for _ in 0..wait * 5 {
                self.check()?;
                std::thread::sleep(Duration::from_millis(200))
            }
            let t: Value = self
                .http
                .post(format!("{BASE}/token"))
                .form(&[
                    ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
                    ("client_id", client),
                    ("device_code", string(&d["device_code"])?),
                ])
                .send()?
                .json()?;
            match t["error"].as_str() {
                None => return Ok(t),
                Some("authorization_pending") => {}
                Some("slow_down") => wait += 5,
                _ => bail!("oauthExpired"),
            }
        }
        bail!("oauthExpired")
    }
    pub fn login(&self, client: &str, id: Option<&str>) -> Result<Session> {
        uuid::Uuid::parse_str(client).context("Microsoft Client ID")?;
        let ms = if let Some(i) = id {
            let refresh = vault(i)?
                .get_password()
                .map_err(|_| anyhow::anyhow!("noSession"))?;
            self.http
                .post(format!("{BASE}/token"))
                .form(&[
                    ("grant_type", "refresh_token"),
                    ("client_id", client),
                    ("refresh_token", &refresh),
                    ("scope", SCOPE),
                ])
                .send()?
                .error_for_status()?
                .json::<Value>()?
        } else {
            self.device(client)?
        };
        let post = |url: &str, v: Value| -> Result<Value> {
            Ok(self
                .http
                .post(url)
                .header("Accept", "application/json")
                .json(&v)
                .send()?
                .error_for_status()?
                .json()?)
        };
        let xbox = post(
            "https://user.auth.xboxlive.com/user/authenticate",
            json!({"Properties":{"AuthMethod":"RPS","SiteName":"user.auth.xboxlive.com","RpsTicket":format!("d={}",string(&ms["access_token"])?) },"RelyingParty":"http://auth.xboxlive.com","TokenType":"JWT"}),
        )?;
        let xsts = post(
            "https://xsts.auth.xboxlive.com/xsts/authorize",
            json!({"Properties":{"SandboxId":"RETAIL","UserTokens":[string(&xbox["Token"])?]},"RelyingParty":"rp://api.minecraftservices.com/","TokenType":"JWT"}),
        )?;
        let claims = &xsts["DisplayClaims"]["xui"][0];
        let auth = post(
            &format!("{MC}/authentication/login_with_xbox"),
            json!({"identityToken":format!("XBL3.0 x={};{}",string(&claims["uhs"])?,string(&xsts["Token"])?) }),
        )?;
        let token = string(&auth["access_token"])?;
        let get = |route: &str| -> Result<Value> {
            Ok(self
                .http
                .get(format!("{MC}/{route}"))
                .bearer_auth(token)
                .send()?
                .error_for_status()?
                .json()?)
        };
        let ent = get("entitlements/mcstore")?;
        require_entitlement(&ent)?;
        let p = get("minecraft/profile")?;
        let pid = string(&p["id"])?;
        ensure!(id.is_none_or(|i| i == pid), "Account mismatch");
        self.check()?;
        vault(pid)?.set_password(string(&ms["refresh_token"])?)?;
        Ok(Session {
            name: string(&p["name"])?.into(),
            id: pid.into(),
            token: token.into(),
            xuid: claims["xid"].as_str().unwrap_or_default().into(),
        })
    }
}

fn require_entitlement(ent: &Value) -> Result<()> {
    ensure!(
        list(&ent["items"])?.iter().any(|e| matches!(
            e["name"].as_str(),
            Some("product_minecraft" | "game_minecraft")
        )),
        "entitlementRequired"
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reject_unrelated_or_missing_license() {
        for ent in [
            Value::Null,
            json!({"items":[]}),
            json!({"items":[{"name":"other"}]}),
        ] {
            assert!(require_entitlement(&ent).is_err());
        }
        assert!(vault("not-a-uuid").is_err());
    }

    #[test]
    #[ignore = "Only in an isolated, unlocked OS keyring session"]
    fn isolated_keyring() -> Result<()> {
        ensure!(
            std::env::var("ASTRAL_TEST_VAULT").as_deref() == Ok("isolated"),
            "Run only in a disposable OS account or an isolated D-Bus session"
        );
        let id = uuid::Uuid::new_v4().simple().to_string();
        let value = uuid::Uuid::new_v4().to_string();
        let record = vault(&id)?;
        record.set_password(&value)?;
        let stored = record.get_password();
        forget(&id)?;
        ensure!(stored? == value, "OS keyring mismatch");
        ensure!(matches!(
            record.get_password(),
            Err(keyring::Error::NoEntry)
        ));
        Ok(())
    }
}
