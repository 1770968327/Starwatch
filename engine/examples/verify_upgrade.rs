//! Check a 2.x DB on this machine through a temporary copy. No scheduler,
// remote calls, personal values, or articles are ever emitted.
use anyhow::{anyhow, ensure, Result};
use rusqlite::{Connection, OpenFlags};
use serde_json::{json, Value};
use starwatch_engine::{Config, Engine};
use std::{env, path::PathBuf, sync::Arc};
fn main() -> Result<()> {
    let home = PathBuf::from(env::var_os("APPDATA").ok_or_else(|| anyhow!("Windows only"))?);
    let old = home.join("TideAiNews");
    let temp = tempfile::tempdir()?;
    let current = temp.path().join("Starwatch");
    let read = |dir: &PathBuf| {
        Connection::open_with_flags(dir.join("news.sqlite"), OpenFlags::SQLITE_OPEN_READ_ONLY)
    };
    let db = read(&old)?;
    let count:i64=db.query_row("SELECT count(*) FROM settings WHERE k IN ('secret.ai','secret.wecom','secret.server') AND length(v)>5",[],|r|r.get(0))?;
    let engine = Engine::open(Config {
        dir: current.clone(),
        legacy: Some(old.clone()),
        offline: false,
        host: Arc::new(|_, _| Ok(Value::Null)),
    })?;

    let rt = tokio::runtime::Runtime::new()?;
    let s = rt
        .block_on(engine.request("snapshot".into(), json!([])))
        .map_err(|_| anyhow!("snapshot failed"))?;
    ensure!(s["lockWarning"] != true, "some settings need re-entry");
    ensure!(
        s["secrets"]
            .as_object()
            .unwrap()
            .values()
            .filter(|v| **v == true)
            .count()
            == count as usize,
        "secret count mismatch"
    );
    engine.stop(Value::Null);
    let fresh = read(&current)?;
    for table in [
        "items",
        "settings",
        "delivery",
        "documents",
        "full_translations",
        "images",
        "illustrations",
        "codex_usage",
    ] {
        let sql = format!("SELECT count(*) FROM {table}");
        let before: i64 = db.query_row(&sql, [], |r| r.get(0))?;
        let after: i64 = fresh.query_row(&sql, [], |r| r.get(0))?;
        ensure!(
            before == after,
            "table {table} not preserved {before} vs {after}"
        );
    }
    for sql in [
        "select id,readAt,openedAt,savedAt,event from items order by id",
        "select k,v from settings where k not like 'secret.%' order by k",
    ] {
        let mut old_rows = db.prepare(sql)?;
        let mut new_rows = fresh.prepare(sql)?;
        let mut a = old_rows.query([])?;
        let mut b = new_rows.query([])?;
        while let Some(row) = a.next()? {
            let other = b.next()?.unwrap();
            for i in 0..row.as_ref().column_count() {
                ensure!(row.get_ref(i)? == other.get_ref(i)?, "record mismatch")
            }
        }
    }
    println!("Verified 8 tables, reading progress, favorites, preferences and protected settings.");
    Ok(())
}
