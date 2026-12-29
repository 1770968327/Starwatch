use anyhow::{anyhow, bail, ensure, Result};
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use rusqlite::{
    params, params_from_iter,
    types::{Value as Sql, ValueRef},
    Connection, OpenFlags, OptionalExtension,
};
use serde_json::{json, value::RawValue, Value};
use std::{fs, path::Path, ptr, time::Duration};
use windows_sys::Win32::{
    Foundation::LocalFree,
    Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    },
};

fn dpapi(bytes: &[u8], protect: bool) -> Result<Vec<u8>> {
    ensure!(!bytes.is_empty() && bytes.len() < 1048576, "无效凭据");
    let input = CRYPT_INTEGER_BLOB {
        cbData: bytes.len() as u32,
        pbData: bytes.as_ptr().cast_mut(),
    };
    let mut out = CRYPT_INTEGER_BLOB::default();
    // DPAPI allocates its own result on success, valid until the matching LocalFree.
    unsafe {
        let ok = if protect {
            CryptProtectData(
                &input,
                ptr::null(),
                ptr::null(),
                ptr::null(),
                ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        } else {
            CryptUnprotectData(
                &input,
                ptr::null_mut(),
                ptr::null(),
                ptr::null(),
                ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        };
        ensure!(
            ok != 0 && !out.pbData.is_null(),
            "Windows 用户加密服务不可用"
        );
        let data = std::slice::from_raw_parts_mut(out.pbData, out.cbData as usize);
        let result = data.to_vec();
        data.fill(0);
        LocalFree(out.pbData.cast());
        Ok(result)
    }
}
pub fn encrypt(text: &str) -> Result<String> {
    Ok(format!(
        "dpapi:{}",
        B64.encode(dpapi(text.as_bytes(), true)?)
    ))
}
pub fn decrypt(wrapped: &str) -> Result<String> {
    let bytes = B64.decode(
        wrapped
            .strip_prefix("dpapi:")
            .ok_or_else(|| anyhow!("请重新配置此密钥"))?,
    )?;
    Ok(String::from_utf8(dpapi(&bytes, false)?)?)
}

// Snapshot the old SQLite database (including committed WAL records) once. Do
// everything in a staging directory on the same volume. Never open the old
// database for writes, merge two journals, or replace a live 3.x database.
fn import(dir: &Path, old: &Path) -> Result<()> {
    let stage = tempfile::tempdir_in(dir)?;
    let src =
        Connection::open_with_flags(old.join("news.sqlite"), OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let path = stage.path().join("news.sqlite");
    let mut dest = Connection::open(&path)?;
    rusqlite::backup::Backup::new(&src, &mut dest)?.run_to_completion(
        256,
        Duration::from_millis(10),
        None,
    )?;
    let integrity: String = dest.query_row("PRAGMA quick_check", [], |r| r.get(0))?;
    ensure!(integrity == "ok", "旧数据库完整性校验失败");
    dest.execute_batch("PRAGMA journal_mode=DELETE; PRAGMA trusted_schema=OFF;")?;
    // The upgrade helper rewraps only this app's own encrypted settings for
    // CurrentUser. Bind each envelope to the exact previous ciphertext.
    let wrapped: Value = fs::read(old.join("starwatch-migration.json"))
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    for key in ["secret.ai", "secret.wecom", "secret.server"] {
        let row: Option<String> = dest
            .query_row("SELECT v FROM settings WHERE k=?", [key], |r| r.get(0))
            .optional()?;
        if let Some(raw) = row {
            if let Some(value) = wrapped[key][super::hash(raw.as_bytes())].as_str() {
                decrypt(value)?;
                dest.execute(
                    "UPDATE settings SET v=? WHERE k=?",
                    params![serde_json::to_string(value)?, key],
                )?;
            }
        }
    }
    dest.close().map_err(|(_, err)| err)?;
    // On Windows rename via hard_link provides create-new semantics, including
    // when a competing process won the race.
    let target = dir.join("news.sqlite");
    std::fs::hard_link(&path, &target).or_else(|e| {
        if target.exists() {
            return Err(e);
        }
        let mut file = tempfile::NamedTempFile::new_in(dir)?;
        std::io::copy(&mut fs::File::open(&path)?, &mut file)?;
        file.as_file().sync_all()?;
        file.persist_noclobber(target).map_err(|e| e.error)?;
        Ok(())
    })?;
    Ok(())
}
pub fn open(dir: &Path, legacy: Option<&Path>) -> Result<Connection> {
    fs::create_dir_all(dir)?;
    let path = dir.join("news.sqlite");
    if !path.try_exists()? {
        if let Some(old) = legacy {
            if old.join("news.sqlite").try_exists()? {
                import(dir, old)?
            }
        }
    }
    let db = Connection::open(path)?;
    db.busy_timeout(Duration::from_secs(5))?;
    db.execute_batch("PRAGMA trusted_schema=OFF;")?;
    db.set_prepared_statement_cache_capacity(96);
    Ok(db)
}

/// A single validated JSON array per database owner. SQLite's change count
/// covers this connection and data_version covers commits on other connections.
#[derive(Default)]
pub struct EntryCache {
    rows: Option<(u64, i64, Box<RawValue>)>,
}

#[derive(serde::Serialize)]
struct Snapshot<'a> {
    #[serde(flatten)]
    metadata: serde_json::Map<String, Value>,
    entries: &'a RawValue,
}

impl EntryCache {
    pub fn snapshot(&mut self, db: &Connection, sql: &str, metadata: &str) -> Result<String> {
        let mut metadata: serde_json::Map<String, Value> = serde_json::from_str(metadata)?;
        metadata.remove("entries");
        let changes = db.total_changes();
        let version = db.query_row("PRAGMA data_version", [], |r| r.get::<_, i64>(0))?;
        // A rolled-back write must never leave uncommitted rows in the cache.
        if db.is_autocommit() {
            if let Some((count, stamp, entries)) = &self.rows {
                if changes == *count && version == *stamp {
                    return Ok(serde_json::to_string(&Snapshot { metadata, entries })?);
                }
            }
        }
        self.rows = None;
        let entries = read_entries(db, sql)?;
        let result = serde_json::to_string(&Snapshot {
            metadata,
            entries: &entries,
        })?;
        if db.is_autocommit() && entries.get().len() <= 16 * 1024 * 1024 {
            self.rows = Some((changes, version, entries));
        }
        Ok(result)
    }
}

/// Match fromRow in store.ts. Serialize one story at a time to avoid keeping
/// thousands of parsed object trees alive alongside the response buffer.
fn read_entries(db: &Connection, sql: &str) -> Result<Box<RawValue>> {
    use serde::ser::{SerializeSeq, Serializer};
    let mut stmt = db.prepare_cached(sql)?;
    let mut rows = stmt.query([])?;
    let mut bytes = Vec::with_capacity(256 * 1024);
    let mut writer = serde_json::Serializer::new(&mut bytes);
    let mut stories = writer.serialize_seq(None)?;
    while let Some(row) = rows.next()? {
        let mut item: serde_json::Map<String, Value> =
            serde_json::from_str(row.get_ref(0)?.as_str()?)?;
        for (i, key) in ["firstSeen", "readAt", "savedAt", "openedAt"]
            .iter()
            .enumerate()
        {
            item.insert((*key).into(), row.get::<_, i64>(i + 1)?.into());
        }
        if let ValueRef::Text(bytes) = row.get_ref(5)? {
            if !bytes.is_empty() {
                let language: serde_json::Map<String, Value> = serde_json::from_slice(bytes)?;
                item.extend(language);
            }
        }
        stories.serialize_element(&item)?;
    }
    stories.end()?;
    Ok(RawValue::from_string(String::from_utf8(bytes)?)?)
}

fn bind(v: &Value) -> Result<Sql> {
    Ok(match v {
        Value::Null => Sql::Null,
        Value::String(s) => Sql::Text(s.clone()),
        Value::Bool(b) => Sql::Integer(*b as i64),
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                Sql::Integer(i)
            } else {
                Sql::Real(n.as_f64().unwrap_or_default())
            }
        }
        _ => Sql::Blob(B64.decode(v["__b64"].as_str().ok_or_else(|| anyhow!("无效参数"))?)?),
    })
}
pub fn query(db: &Connection, op: &str, param: &Value) -> Result<Value> {
    match op {
        "exec" => {
            db.execute_batch(super::string(param)?)?;
            return Ok(Value::Null);
        }
        "checkpoint" => {
            db.execute_batch("PRAGMA wal_checkpoint(PASSIVE)")?;
            return Ok(Value::Null);
        }
        "run" | "get" | "all" => {}
        _ => bail!("操作不可用"),
    }
    let args = param[1]
        .as_array()
        .ok_or_else(|| anyhow!("无效参数"))?
        .iter()
        .map(bind)
        .collect::<Result<Vec<_>>>()?;
    let mut stmt = db.prepare_cached(super::string(&param[0])?)?;
    let bindings = params_from_iter(args);
    if op == "run" {
        let changes = stmt.execute(bindings)?;
        return Ok(json!({"changes":changes,"lastInsertRowid":db.last_insert_rowid()}));
    }
    let names: Vec<String> = stmt
        .column_names()
        .into_iter()
        .map(str::to_string)
        .collect();
    let mut rows = stmt.query(bindings)?;
    let mut results = vec![];
    while let Some(row) = rows.next()? {
        let mut obj = serde_json::Map::new();
        for (i, k) in names.iter().enumerate() {
            obj.insert(
                k.clone(),
                match row.get_ref(i)? {
                    ValueRef::Integer(n) => n.into(),
                    ValueRef::Real(n) => n.into(),
                    ValueRef::Null => Value::Null,
                    ValueRef::Text(b) => Value::String(std::str::from_utf8(b)?.to_string()),
                    ValueRef::Blob(b) => json!({"__b64":B64.encode(b)}),
                },
            );
        }
        if op == "get" {
            return Ok(Value::Object(obj));
        }
        results.push(Value::Object(obj))
    }
    Ok(if op == "get" {
        Value::Null
    } else {
        Value::Array(results)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn snapshot_reuses_only_committed_entries_and_keeps_metadata_live() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join("entries.sqlite");
        let db = Connection::open(&path)?;
        let external = Connection::open(&path)?;
        db.execute_batch("CREATE TABLE items(payload,firstSeen,readAt,savedAt,openedAt,language)")?;
        let payload = json!({"id":"一", "title":"图片 \"样例\"\n<内容>", "readAt":99});
        let translation = json!({"translated":"本机翻译", "synopsis":null});
        db.execute(
            "INSERT INTO items VALUES (?,1,0,0,0,?)",
            params![payload.to_string(), translation.to_string()],
        )?;
        let mut cache = EntryCache::default();
        let sql = "SELECT * FROM items";
        let mut read = |progress| -> Result<Value> {
            let meta = json!({"entries":[],"sync":{"done":progress},"prefs":{"theme":"dark"}});
            let text = cache.snapshot(&db, sql, &meta.to_string())?;
            Ok(serde_json::from_str(&text)?)
        };
        let first = read(1)?;
        assert_eq!(first["entries"][0]["title"], payload["title"]);
        assert_eq!(first["entries"][0]["translated"], "本机翻译");
        assert_eq!(first["entries"][0]["readAt"], 0);
        assert_eq!(read(2)?["sync"]["done"], 2);
        db.execute_batch("UPDATE items SET savedAt=3")?;
        assert_eq!(read(3)?["entries"][0]["savedAt"], 3);
        db.execute_batch("BEGIN;UPDATE items SET readAt=4")?;
        assert_eq!(read(4)?["entries"][0]["readAt"], 4);
        db.execute_batch("ROLLBACK")?;
        assert_eq!(read(5)?["entries"][0]["readAt"], 0);
        external.execute_batch("UPDATE items SET language=NULL,openedAt=6")?;
        let changed = read(6)?;
        assert_eq!(changed["entries"][0]["openedAt"], 6);
        assert!(changed["entries"][0].get("translated").is_none());
        db.execute_batch("UPDATE items SET payload='invalid'")?;
        assert!(read(7).is_err());
        db.execute_batch("DELETE FROM items")?;
        assert_eq!(read(8)?["entries"], json!([]));
        Ok(())
    }
    #[test]
    fn import_is_one_time_and_preserves_legacy() -> Result<()> {
        let root = tempfile::tempdir()?;
        let old = root.path().join("old");
        let new = root.path().join("new");
        let db = open(&old, None)?;
        db.execute_batch("PRAGMA journal_mode=WAL;CREATE TABLE settings(k TEXT PRIMARY KEY,v TEXT); CREATE TABLE items(id INTEGER PRIMARY KEY,savedAt INTEGER);INSERT INTO items VALUES(1,1234);INSERT INTO settings VALUES('secret.ai','old');")?;
        let value = encrypt("test-only")?;
        let mut data = json!({});
        data["secret.ai"][super::super::hash(b"old")] = value.into();
        fs::write(old.join("starwatch-migration.json"), data.to_string())?;
        let imported = open(&new, Some(&old))?;
        let get = |c: &Connection| {
            c.query_row("SELECT v FROM settings WHERE k='secret.ai'", [], |r| {
                r.get::<_, String>(0)
            })
        };
        assert_eq!(
            decrypt(&serde_json::from_str::<String>(&get(&imported)?)?)?,
            "test-only"
        );
        assert_eq!(get(&db)?, "old");
        let saved = |c: &Connection| {
            c.query_row("SELECT savedAt FROM items WHERE id=1", [], |r| {
                r.get::<_, i64>(0)
            })
        };
        assert_eq!(saved(&imported)?, 1234);
        imported.execute_batch("UPDATE items SET savedAt=555")?;
        drop(imported);
        assert_eq!(saved(&open(&new, Some(&old))?)?, 555);
        assert_eq!(saved(&db)?, 1234);
        Ok(())
    }
    #[test]
    fn failed_import_does_not_create_empty_profile() -> Result<()> {
        let old = tempfile::tempdir()?;
        let new = tempfile::tempdir()?;
        fs::write(old.path().join("news.sqlite"), b"this is not a database")?;
        assert!(open(new.path(), Some(old.path())).is_err());
        assert!(!new.path().join("news.sqlite").exists());
        Ok(())
    }
}
