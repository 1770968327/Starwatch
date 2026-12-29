#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod platform;
use anyhow::{anyhow, bail, Result};
use serde_json::{json, Value};
use starwatch_engine::{Config, Engine};
use std::{
    env, fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
};
use tauri::{
    ipc::{InvokeResponseBody, IpcResponse},
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::{NewWindowResponse, PageLoadEvent},
    AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};
const TITLE: &str = "速览";
struct Desktop {
    engine: Engine,
    dir: PathBuf,
    offline: bool,
    bounds: Mutex<(f64, f64, bool)>,
    tray: bool,
    hide_tip: AtomicBool,
}
fn local(u: &url::Url) -> bool {
    u.scheme() == "http"
        && u.host_str() == Some("tauri.localhost")
        && u.port().is_none()
        && matches!(u.path(), "/" | "/index.html")
}
fn view(args: &[String]) -> &'static str {
    if args.iter().any(|a| a == "--twitter") {
        "twitter"
    } else if args.iter().any(|a| a == "--github") {
        "github"
    } else if args.iter().any(|a| a == "--home") {
        "home"
    } else {
        "brief"
    }
}
fn reveal(app: &AppHandle, event: Option<Value>) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        if let Some(event) = event {
            let _ = win.emit("tide-event", event);
        }
    }
}
fn tray(app: &AppHandle) -> tauri::Result<()> {
    let item = |id: &str, label: &str| MenuItem::with_id(app, id, label, true, None::<&str>);
    let menu = Menu::with_items(
        app,
        &[
            &item("open", "打开速览")?,
            &item("brief", "阅读简报")?,
            &item("refresh", "立即刷新")?,
            &PredefinedMenuItem::separator(app)?,
            &item("settings", "推送设置")?,
            &item("quit", "退出速览")?,
        ],
    )?;
    TrayIconBuilder::new()
        .menu(&menu)
        .icon(app.default_window_icon().unwrap().clone())
        .tooltip("速览 · 行业新闻")
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|icon, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                reveal(icon.app_handle(), None)
            }
        })
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => reveal(app, None),
            "quit" => app.exit(0),
            "refresh" => {
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = handle
                        .state::<Desktop>()
                        .engine
                        .request("refresh".into(), json!([]))
                        .await;
                });
            }
            "settings" | "brief" => {
                reveal(app, Some(json!({"kind":"show","view":event.id.as_ref()})))
            }
            _ => {}
        })
        .build(app)?;
    Ok(())
}

fn control(win: &WebviewWindow, state: &Desktop, op: &str) -> Result<Value> {
    match op {
        "min" => win.minimize()?,
        "max" => {
            if win.is_maximized()? {
                win.unmaximize()?
            } else {
                win.maximize()?
            }
        }
        "status" => return Ok(win.is_maximized()?.into()),
        "hide" | "close" => {
            if !state.tray {
                win.minimize()?
            } else {
                win.hide()?;
                if !state.hide_tip.swap(true, Ordering::Relaxed)
                    && !state.offline
                    && !state.dir.join("tray-tip").exists()
                {
                    let _ = platform::notify(
                        win.app_handle(),
                        &json!({"title":"速览仍在后台运行","detail":"从系统托盘重新打开，右键点击图标可退出。"}),
                    );
                    let _ = fs::write(state.dir.join("tray-tip"), b"1");
                }
            }
        }
        "quit" => win.app_handle().exit(0),
        _ if state.offline => bail!("自检不启动外部程序"),
        "data" => open::that(&state.dir)?,
        "licenses" | "help" => {
            let (name, text) = if op == "help" {
                ("使用说明.txt", include_str!("../../docs/使用说明.txt"))
            } else {
                (
                    "LICENSES.txt",
                    include_str!("../../out/native-ui/LICENSES.txt"),
                )
            };
            let path = state.dir.join(name);
            fs::write(&path, text)?;
            open::that(path)?;
        }
        "sct" => platform::link("https://sct.ftqq.com/")?,
        "accountUsage" => platform::link("https://chatgpt.com/codex/settings/usage")?,
        "wecom" => platform::link("https://cloud.tencent.com/document/product/1759/128391")?,
        _ => bail!("未知窗口操作"),
    }
    Ok(true.into())
}
#[tauri::command]
async fn run(
    window: WebviewWindow,
    state: State<'_, Desktop>,
    op: String,
    args: Value,
) -> Result<InvokeResponseBody, String> {
    if window.label() != "main" || !window.url().is_ok_and(|url| local(&url)) {
        return Err("请在速览窗口中操作".into());
    }
    let result = match op.as_str() {
        "snapshot" if args.as_array().is_some_and(Vec::is_empty) => {
            return state
                .engine
                .snapshot_json()
                .await
                .map(InvokeResponseBody::Json);
        }
        "control" => {
            control(&window, &state, args[0].as_str().unwrap_or("")).map_err(|e| e.to_string())
        }
        "drag" => window
            .start_dragging()
            .map(|_| Value::Null)
            .map_err(|_| "无法移动窗口".into()),
        "fonts" => Ok(json!(platform::fonts())),
        "saveLongImage" => {
            let app = window.app_handle().clone();
            let offline = state.offline;
            let dir = state.dir.clone();
            tauri::async_runtime::spawn_blocking(move || {
                let encoded = args[0].as_str().ok_or_else(|| "无效的长图".to_string())?;
                if offline {
                    // The isolated QA profile never opens native dialogs or writes to user documents.
                    let png = platform::decode_paper(encoded).map_err(|e| e.to_string())?;
                    fs::write(dir.join("daily-qa.png"), png).map_err(|e| e.to_string())?;
                    return Ok(Value::Bool(true));
                }
                let stamp = args[1]
                    .as_str()
                    .filter(|v| v.len() == 8 && v.bytes().all(|c| c.is_ascii_digit()))
                    .ok_or_else(|| "早报日期无效".to_string())?;
                platform::host(
                    &app,
                    offline,
                    "save",
                    json!({
                        "name":format!("速览-AI早报-{stamp}.png"),
                        "content": encoded
                    }),
                )
                .map_err(|e| e.to_string())
            })
            .await
            .map_err(|_| "保存图片失败".to_string())?
        }
        _ => state.engine.request(op, args).await,
    }?;
    result.body().map_err(|e| e.to_string())
}

fn setup(app: &AppHandle, offline: bool, args: Vec<String>) -> Result<()> {
    let home = dirs::config_dir().ok_or_else(|| anyhow!("找不到本机数据目录"))?;
    let dir = if offline {
        let id = env::var("STARWATCH_TEST_ID")
            .ok()
            .filter(|s| s.len() == 32 && s.bytes().all(|b| b.is_ascii_hexdigit()))
            .unwrap_or_else(|| std::process::id().to_string());
        env::temp_dir().join(format!("Starwatch-QA-{id}"))
    } else {
        home.join("Starwatch")
    };
    let web = if offline {
        dir.join("web")
    } else {
        dirs::data_local_dir()
            .unwrap_or_else(|| home.clone())
            .join("Starwatch/WebView2")
    };
    let layout = if !offline && !dir.join("news.sqlite").exists() {
        let file = home.join("TideAiNews/starwatch-layout.json");
        let mut map = serde_json::Map::new();
        if file.metadata().is_ok_and(|m| m.len() < 1024 * 1024) {
            if let Some(value) = fs::read(file)
                .ok()
                .and_then(|buf| serde_json::from_slice::<Value>(&buf).ok())
            {
                for k in [
                    "starwatch.density",
                    "starwatch.hideCover",
                    "starwatch.hideRail",
                    "topicsCollapsed",
                    "compact",
                    "projects.pageSize.v1",
                    "projects.filters.v1",
                ] {
                    if let Some(pref) = value[k].as_str() {
                        map.insert(k.to_string(), pref.into());
                    }
                }
            }
        }
        Value::Object(map)
    } else {
        json!({})
    };
    let handle = app.clone();
    let engine = Engine::open(Config {
        dir: dir.clone(),
        legacy: (!offline).then(|| home.join("TideAiNews")),
        offline,
        host: Arc::new(move |op, data| platform::host(&handle, offline, op, data)),
    })?;
    let b = &engine.bounds;
    let width = b["width"].as_f64().unwrap_or(1392.).clamp(940., 7680.);
    let height = b["height"].as_f64().unwrap_or(890.).clamp(610., 4320.);
    let max = b["max"] == true;
    let has_tray = !offline && tray(app).is_ok();
    let show = !offline && (!has_tray || !args.iter().any(|a| a == "--tray"));
    app.manage(Desktop {
        dir,
        engine,
        offline,
        bounds: Mutex::new((width, height, max)),
        tray: has_tray,
        hide_tip: AtomicBool::new(false),
    });
    let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title(TITLE)
        .decorations(false)
        .shadow(true)
        .inner_size(width, height)
        .min_inner_size(940., 610.)
        .maximized(max)
        .center()
        .visible(false)
        .data_directory(web)
        .disable_drag_drop_handler()
        .devtools(false)
        .initialization_script(format!("window.__initial='{}';", view(&args)))
        .initialization_script(format!("if(location.hostname==='tauri.localhost'){{for(const [k,v] of Object.entries({layout})){{if(localStorage.getItem(k)===null)localStorage.setItem(k,v)}}}}"))
        .on_navigation(local)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_download(|_, _| false)
        .on_page_load(move |w, load| {
            if load.event() == PageLoadEvent::Finished && show {
                let _ = w.show();
            }
        });
    let win = builder.build()?;

    let w = win.clone();
    win.on_window_event(move |e| {
        if let WindowEvent::Resized(size) = e {
            if size.width == 0 || size.height == 0 || w.is_minimized().unwrap_or(false) {
                return;
            }
            let maximized = w.is_maximized().unwrap_or(false);
            let state = w.state::<Desktop>();
            let mut bounds = state.bounds.lock().unwrap();
            if bounds.2 != maximized {
                let _ = w.emit("tide-event", json!({"kind":"max","maximized":maximized}));
            }
            bounds.2 = maximized;
            if !maximized {
                let logical = size.to_logical::<f64>(w.scale_factor().unwrap_or(1.));
                bounds.0 = logical.width;
                bounds.1 = logical.height;
            }
        }
    });
    app.state::<Desktop>().engine.start();
    Ok(())
}
fn main() {
    let args = env::args().collect::<Vec<_>>();
    let offline = env::var("STARWATCH_OFFLINE_CHECK").as_deref() == Ok("1");
    let mut builder = tauri::Builder::default();
    if !offline {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _| {
            let page = view(&args);
            reveal(
                app,
                (page != "brief").then(|| json!({"kind":"show","view":page})),
            )
        }));
    }
    let result = builder
        .invoke_handler(tauri::generate_handler![run])
        .setup(move |app| setup(app.handle(), offline, args).map_err(Into::into))
        .build(tauri::generate_context!());
    match result {
        Ok(app) => app.run(|app, event| {
            if let RunEvent::Exit = event {
                if let Some(state) = app.try_state::<Desktop>() {
                    let (w, h, max) = *state.bounds.lock().unwrap();
                    state.engine.stop(json!({"width":w,"height":h,"max":max}));
                }
            }
        }),
        Err(e) => {
            if offline {
                eprintln!("Starwatch QA startup failed: {e}");
            } else {
                rfd::MessageDialog::new().set_title("速览未能启动").set_level(rfd::MessageLevel::Error).set_description("请检查 WebView2、可用空间和数据库权限，关闭其他实例后重试。原数据仍保存在原目录。").show();
            }
            std::process::exit(1)
        }
    }
}
