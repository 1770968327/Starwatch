use anyhow::{anyhow, Result};
use serde_json::{json, Value};
use starwatch_engine::{Config, Engine};
use std::sync::Arc;

// Explicit opt-in network check. No personal DB, notification delivery,
// external model request or test message. The scheduler is never started.
#[test]
#[ignore]
fn public_feed_sync() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let engine = Engine::open(Config {
        dir: tmp.path().to_owned(),
        legacy: None,
        offline: false,
        host: Arc::new(|op, _| {
            if op == "event" {
                Ok(Value::Null)
            } else {
                Err(anyhow!("禁止外发"))
            }
        }),
    })?;
    let rt = tokio::runtime::Runtime::new()?;
    let call = |name: &str, args: Value| {
        rt.block_on(engine.request(name.into(), args))
            .map_err(|e| anyhow!(e))
    };
    call(
        "configure",
        json!([{"prefs":{"interval":0,"breaking":false,"morning":false,"weekly":false,"autoTranslate":false,"codexAutoTranslate":false,"codexDaily":false,"channels":{"desktop":false,"wecom":false,"server":false},
            "watches":["Codex"],"searches":["Codex"],"redditDirect":true}}]),
    )?;
    let details = call("codexInfo", json!([false]))?;
    println!(
        "Codex CLI detection {} ({})",
        details["status"], details["version"]
    );
    let result = call("refresh", json!([]))?;
    println!("Feed results: {result}");
    if result["failed"].as_u64().unwrap_or(0) > 0 {
        let retry = call("refresh", json!(["failed"]))?;
        println!("Targeted retry: {retry}");
    }
    let snapshot = call("snapshot", json!([]))?;
    let sources = snapshot["sources"].as_array().unwrap();
    for row in sources.iter().filter(|s| s["enabled"] == true) {
        println!(
            "{} {} {} {} {}",
            row["id"], row["count"], row["error"], row["route"], row["partial"]
        );
    }
    assert!(result["done"].as_u64() > result["failed"].as_u64());
    assert!(snapshot["deliveries"].as_array().unwrap().is_empty());
    match call("trending", json!([])) {
        Ok(book) => println!("Trending: {}", book["search"]["received"]),
        Err(err) => println!("Trending unavailable: {err}"),
    }
    let mut article = false;
    for item in snapshot["entries"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|s| {
            s["source"] == "openai"
                || s["source"] == "google"
                || s["source"] == "tc"
                || s["source"] == "hf"
                || s["source"] == "mtp"
        })
        .take(4)
    {
        let value = call("detail", json!([item["id"], false]))?;
        if value["blocks"].as_array().is_some_and(|a| a.len() > 3) {
            println!(
                "article {} blocks {}",
                item["source"],
                value["blocks"].as_array().unwrap().len()
            );
            article = true;
            if value["full"]["total"].as_u64().is_some_and(|n| n > 0) {
                let first = call(
                    "translateBody",
                    json!([item["id"], value["full"]["revision"], "local", false]),
                )?;
                println!(
                    "translation: {} / {} {}",
                    first["done"], first["total"], first["issue"]
                );
                assert!(first["done"].as_u64().unwrap_or(0) > 0);
            }
            break;
        }
    }
    assert!(article);
    Ok(())
}
