use anyhow::{anyhow, ensure, Result};
use serde_json::{json, Value};
use std::{
    env, fs,
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    process::Command,
    sync::oneshot,
};
fn dir(key: &str) -> Option<PathBuf> {
    env::var_os(key)
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
}
pub fn find() -> Option<PathBuf> {
    let mut roots = vec![];
    if let Some(p) = dir("APPDATA") {
        roots.push(p.join("npm"))
    }
    roots.extend(env::split_paths(&env::var_os("PATH").unwrap_or_default()));
    let cwd = env::current_dir().ok();
    for root in roots {
        if !root.is_absolute()
            || Some(&root) == cwd.as_ref()
            || !matches!(root.components().next(),Some(std::path::Component::Prefix(p))if matches!(p.kind(),std::path::Prefix::Disk(_)))
        {
            continue;
        }
        for pkg in [
            "codex/node_modules/@openai/codex-win32-x64",
            "codex-win32-x64",
            "codex",
        ] {
            let base = root
                .join("node_modules/@openai")
                .join(pkg)
                .join("vendor/x86_64-pc-windows-msvc");
            for name in ["bin/codex.exe", "codex/codex.exe"] {
                let path = base.join(name);
                if path.is_file() {
                    return Some(path);
                }
            }
        }
        let file = root.join("codex.exe");
        if file.is_file() {
            return Some(file);
        }
    }
    if let Some(home) = dir("USERPROFILE") {
        for name in [".local/bin/codex.exe", ".codex/bin/codex.exe"] {
            let path = home.join(name);
            if path.is_file() {
                return Some(path);
            }
        }
    }
    let root = dir("LOCALAPPDATA")?.join("OpenAI/Codex/bin");
    let path = root.join("codex.exe");
    if path.is_file() {
        return Some(path);
    }
    fs::read_dir(root)
        .ok()?
        .flatten()
        .map(|e| e.path().join("codex.exe"))
        .filter(|p| p.is_file())
        .max_by_key(|p| fs::metadata(p).and_then(|s| s.modified()).ok())
}
pub fn catalog() -> Value {
    let home = dir("CODEX_HOME").or_else(|| dir("USERPROFILE").map(|p| p.join(".codex")));
    let data = home
        .and_then(|p| {
            let file = p.join("models_cache.json");
            if file.metadata().ok()?.len() > 10 * 1024 * 1024 {
                return None;
            }
            fs::read_to_string(file).ok()
        })
        .unwrap_or_else(|| "{}".to_owned());
    data.into()
}
fn environment(name: &std::ffi::OsStr) -> bool {
    matches!(
        name.to_string_lossy().to_ascii_uppercase().as_str(),
        "APPDATA"
            | "LOCALAPPDATA"
            | "PROGRAMDATA"
            | "PROGRAMFILES"
            | "PROGRAMFILES(X86)"
            | "PROGRAMW6432"
            | "HOME"
            | "HOMEDRIVE"
            | "HOMEPATH"
            | "USERPROFILE"
            | "USERNAME"
            | "USERDOMAIN"
            | "SYSTEMDRIVE"
            | "SYSTEMROOT"
            | "WINDIR"
            | "PATH"
            | "PATHEXT"
            | "COMSPEC"
            | "TMP"
            | "TEMP"
            | "NUMBER_OF_PROCESSORS"
            | "PROCESSOR_ARCHITECTURE"
            | "LANG"
            | "LC_ALL"
            | "CODEX_HOME"
            | "HTTP_PROXY"
            | "HTTPS_PROXY"
            | "ALL_PROXY"
            | "NO_PROXY"
            | "SSL_CERT_FILE"
            | "SSL_CERT_DIR"
    )
}
fn args(p: &Value, dir: &Path) -> Result<Vec<String>> {
    let mut a: Vec<String> = serde_json::from_value(p["args"].clone())?;
    if a == ["--version"]
        || a == ["exec", "--help"]
        || a == ["login", "status"]
        || a == ["debug", "models"]
        || a == ["debug", "models", "--bundled"]
    {
        return Ok(a);
    }
    // Only the compiled rules can reach this path. There is no process execution
    // command in the WebView protocol. The article goes over stdin only.
    ensure!(
        a.len() > 14
            && a[0..10]
                == [
                    "exec",
                    "--ignore-user-config",
                    "--ephemeral",
                    "--skip-git-repo-check",
                    "--sandbox",
                    "read-only",
                    "--color",
                    "never",
                    "--json",
                    "--model"
                ]
            && a[11] == "--output-schema"
            && a[12] == "schema.json"
            && a.last().unwrap() == "-",
        "无效的 Codex 请求"
    );
    let schema = dir.join("schema.json");
    fs::write(&schema, super::string(&p["schema"])?)?;
    a[12] = schema.to_string_lossy().into_owned();
    Ok(a)
}
pub async fn run(p: Value, mut cancel: oneshot::Receiver<()>) -> Result<Value> {
    let dir = tempfile::Builder::new()
        .prefix("Starwatch-Codex-")
        .tempdir()?;
    let exe = find().ok_or_else(|| anyhow!("未找到 Codex CLI"))?;
    let mut child = Command::new(exe)
        .args(args(&p, dir.path())?)
        .env_clear()
        .envs(env::vars_os().filter(|(key, _)| environment(key)))
        .current_dir(dir.path())
        .creation_flags(0x08000000)
        .kill_on_drop(true)
        .stdin(Stdio::piped())
        .stderr(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()?;
    let mut stdin = child.stdin.take().unwrap();
    let mut stdout = child.stdout.take().unwrap();
    let mut stderr = child.stderr.take().unwrap();
    let input = p["input"].as_str().unwrap_or_default();
    let limit = p["limit"]
        .as_u64()
        .unwrap_or(1024 * 1024)
        .min(10 * 1024 * 1024) as usize;
    let time = p["timeout"].as_u64().unwrap_or(7000).min(300000);
    let mut out = vec![];
    let mut err = vec![];
    let mut finished = [false; 2];
    let mut write = Box::pin(async move {
        let _ = stdin.write_all(input.as_bytes()).await;
        drop(stdin);
    });
    let mut sent = false;
    let deadline = tokio::time::sleep(Duration::from_millis(time));
    tokio::pin!(deadline);
    let mut code = None;
    let failed = loop {
        if out.len() + err.len() > limit {
            break Some("limit");
        }
        if code.is_some() && finished.iter().all(|x| *x) {
            break None;
        }
        tokio::select! {
        _=&mut cancel=>break Some("cancelled"),
        _=&mut deadline=>break Some("timeout"),
        _=&mut write,if !sent=>sent=true,
        res=stdout.read_buf(&mut out),if !finished[0]=>finished[0]=res?==0,
        res=stderr.read_buf(&mut err),if !finished[1]=>finished[1]=res?==0,
        res=child.wait(),if code.is_none()=>code=Some(res?.code().unwrap_or(-1))
        }
    };
    if failed.is_some() {
        let _ = child.kill().await;
    }
    Ok(
        json!({"failed":failed,"out":String::from_utf8_lossy(&out),"err":String::from_utf8_lossy(&err),"code":code}),
    )
}
