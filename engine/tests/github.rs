use anyhow::{anyhow, Result};
use serde_json::{json, Value};
use starwatch_engine::{Config, Engine};
use std::sync::Arc;

// Opt in to one public search with the unfiltered discovery tab defaults.
#[test]
#[ignore]
fn public_repository_search() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let engine = Engine::open(Config {
        dir: tmp.path().to_owned(),
        legacy: None,
        offline: false,
        host: Arc::new(|op, _| match op {
            "event" => Ok(Value::Null),
            _ => Err(anyhow!("unexpected host action")),
        }),
    })?;
    let rt = tokio::runtime::Runtime::new()?;
    let call = |name: &str, args: Value| {
        rt.block_on(engine.request(name.into(), args))
            .map_err(|e| anyhow!(e))
    };
    let book = call(
        "searchProjects",
        json!([{
            "cat": "", "query": "", "languages": [], "license": "", "kind": "", "sort": "relevance"
        }, false]),
    )?;
    let search = &book["search"];
    println!(
        "GitHub received {} added {} notice {}",
        search["received"], search["added"], book["notice"]
    );
    let hits = search["repos"]
        .as_array()
        .ok_or_else(|| anyhow!("no search result: {}", book["notice"]))?;
    assert!(!hits.is_empty());
    let saved = call("projects", json!([]))?;
    let names: std::collections::HashSet<_> = ["projects", "discovery"]
        .iter()
        .flat_map(|key| saved[*key].as_array().unwrap())
        .map(|p| p["repo"].as_str().unwrap().to_ascii_lowercase())
        .collect();
    assert!(hits
        .iter()
        .all(|name| names.contains(&name.as_str().unwrap().to_ascii_lowercase())));
    println!(
        "Verified {} matching repositories in the catalog",
        hits.len()
    );
    Ok(())
}
