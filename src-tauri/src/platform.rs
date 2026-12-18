use super::reveal;
use anyhow::{anyhow, bail, ensure, Result};
use serde_json::{json, Value};
use std::{collections::BTreeSet, path::Path, ptr};
use tauri::{AppHandle, Emitter, Manager};
use tauri_winrt_notification::Toast;
use windows_sys::Win32::{Graphics::Gdi::*, UI::WindowsAndMessaging::*};
use winreg::{
    enums::{HKEY_CURRENT_USER, KEY_SET_VALUE},
    RegKey,
};

pub fn fonts() -> Vec<String> {
    unsafe extern "system" fn collect(
        font: *const LOGFONTW,
        _: *const TEXTMETRICW,
        _: u32,
        state: isize,
    ) -> i32 {
        // EnumFontFamiliesExW invokes the callback synchronously with LOGFONTW as
        // the first member of ENUMLOGFONTEXW. The set lives for the entire call.
        let face = &(*font).lfFaceName;
        let len = face.iter().position(|&n| n == 0).unwrap_or(face.len());
        let family = String::from_utf16_lossy(&face[..len]);
        if !family.starts_with('@') && !family.is_empty() {
            (*(state as *mut BTreeSet<String>)).insert(family);
        }
        1
    }
    let mut set = BTreeSet::<String>::new();
    unsafe {
        let dc = GetDC(ptr::null_mut());
        if !dc.is_null() {
            let font = LOGFONTW {
                lfCharSet: DEFAULT_CHARSET,
                ..Default::default()
            };
            EnumFontFamiliesExW(
                dc,
                &font,
                Some(collect),
                (&mut set as *mut BTreeSet<String>) as isize,
                0,
            );
            ReleaseDC(ptr::null_mut(), dc);
        }
    }
    set.into_iter().collect()
}
fn startup(enabled: bool) -> Result<()> {
    let key = RegKey::predef(HKEY_CURRENT_USER).open_subkey_with_flags(
        r"Software\Microsoft\Windows\CurrentVersion\Run",
        KEY_SET_VALUE,
    )?;
    if enabled {
        key.set_value(
            "TideAiNews",
            &format!("\"{}\" --tray", std::env::current_exe()?.display()),
        )?;
    } else if let Err(e) = key.delete_value("TideAiNews") {
        if e.kind() != std::io::ErrorKind::NotFound {
            return Err(e.into());
        }
    }
    Ok(())
}
pub fn notify(app: &AppHandle, data: &Value) -> Result<()> {
    // Unpackaged desktop apps need a per-user notification identity.
    let (app_id, _) = RegKey::predef(HKEY_CURRENT_USER)
        .create_subkey(r"Software\Classes\AppUserModelId\cn.tidenews.reader")?;
    app_id.set_value("DisplayName", &"巡星 Starwatch")?;
    app_id.set_value(
        "IconUri",
        &std::env::current_exe()?.to_string_lossy().into_owned(),
    )?;
    let app = app.clone();
    let event = if let Some(id) = data["storyId"].as_str() {
        json!({"kind":"show","id":id})
    } else {
        json!({"kind":"show","view":"alerts","recordId":data["deliveryId"]})
    };
    Toast::new("cn.tidenews.reader")
        .title(data["title"].as_str().unwrap_or("巡星 Starwatch"))
        .text1(data["detail"].as_str().unwrap_or(""))
        .sound(None)
        .on_activated(move |_| {
            reveal(&app, Some(event.clone()));
            Ok(())
        })
        .show()
        .map_err(|_| anyhow!("Windows 通知不可用"))?;
    Ok(())
}
pub fn link(text: &str) -> Result<()> {
    let url = url::Url::parse(text)?;
    ensure!(
        url.scheme() == "https"
            && url.domain().is_some()
            && url.username().is_empty()
            && url.password().is_none()
            && url.port().is_none(),
        "链接无效"
    );
    open::that(url.as_str())?;
    Ok(())
}
pub fn decode_paper(encoded: &str) -> Result<Vec<u8>> {
    use base64::Engine;
    ensure!(encoded.len() <= 48 * 1024 * 1024, "图片过大，请关闭配图后重试");
    let png = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|_| anyhow!("图片数据无效"))?;
    ensure!(
        png.len() > 33 && png.starts_with(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR")
            && png.ends_with(b"\0\0\0\0IEND\xaeB\x60\x82"),
        "图片格式无效"
    );
    let width = u32::from_be_bytes(png[16..20].try_into()?);
    let height = u32::from_be_bytes(png[20..24].try_into()?);
    ensure!((1..=1440).contains(&width) && (1..=30000).contains(&height), "图片尺寸无效");
    Ok(png)
}

pub fn host(app: &AppHandle, offline: bool, op: &str, data: Value) -> Result<Value> {
    if op == "event" {
        app.emit("tide-event", data)?;
        return Ok(Value::Null);
    }
    if offline {
        bail!("离线测试已禁用外部操作")
    }
    match op {
        "link" => link(data.as_str().unwrap_or_default())?,
        "startup" => startup(data == true).map_err(|_| anyhow!("无法更新开机启动项"))?,
        "notify" => {
            notify(app, &data)?;
            return Ok("已提交至 Windows 通知区域".into());
        }
        "confirm" => {
            let win = app
                .get_webview_window("main")
                .ok_or_else(|| anyhow!("窗口已关闭"))?;
            if !win.is_visible()? || win.is_minimized()? {
                return Ok(false.into());
            }
            let wide = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<_>>();
            let desc = wide(&format!(
                "{}\n\n{}\n\n是  ·  {}\n否  ·  取消",
                data["message"].as_str().unwrap_or_default(),
                data["detail"].as_str().unwrap_or_default(),
                data["scope"].as_str().unwrap_or_default()
            ));
            let title = wide("巡星 Starwatch · Codex 额度保护");
            let hwnd = win.hwnd()?.0;
            let result = unsafe {
                MessageBoxW(
                    hwnd,
                    desc.as_ptr(),
                    title.as_ptr(),
                    MB_YESNO | MB_DEFBUTTON2 | MB_ICONWARNING,
                )
            };
            return Ok((result == IDYES).into());
        }
        "save" => {
            let file = data["name"].as_str().ok_or_else(|| anyhow!("文件名无效"))?;
            let ext = Path::new(file)
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or_default();
            ensure!(
                matches!(ext, "md" | "csv" | "png") && Path::new(file).components().count() == 1,
                "导出格式无效"
            );
            let content = data["content"].as_str().ok_or_else(|| anyhow!("内容无效"))?;
            let png = if ext == "png" { Some(decode_paper(content)?) } else { None };
            let mut dialog = rfd::FileDialog::new()
                .set_title("巡星 · 导出")
                .set_file_name(file)
                .add_filter(
                    if ext == "png" {
                        "PNG 长图"
                    } else if ext == "csv" {
                        "CSV 表格"
                    } else {
                        "Markdown"
                    },
                    &[ext],
                );
            if let Some(dir) = dirs::document_dir() {
                dialog = dialog.set_directory(dir)
            }
            if let Some(win) = app.get_webview_window("main") {
                dialog = dialog.set_parent(&win)
            }
            if let Some(path) = dialog.save_file() {
                ensure!(
                    path.extension()
                        .and_then(|e| e.to_str())
                        .is_some_and(|e| e.eq_ignore_ascii_case(ext)),
                    "请选择 .{ext} 文件"
                );
                std::fs::write(path, png.as_deref().unwrap_or_else(|| content.as_bytes()))?;
                return Ok(true.into());
            }
            return Ok(false.into());
        }
        _ => bail!("操作不可用"),
    }
    Ok(Value::Null)
}
