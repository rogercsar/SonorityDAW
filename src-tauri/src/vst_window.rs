#[cfg(target_os = "windows")]
mod win32_impl {
    use std::collections::HashMap;
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr;
    use std::sync::{Mutex, OnceLock};

    use winapi::shared::minwindef::{LPARAM, LRESULT, UINT, WPARAM};
    use winapi::shared::windef::{HWND, RECT};
    use winapi::um::libloaderapi::GetModuleHandleW;
    use winapi::um::winuser::{
        AdjustWindowRectEx, CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW,
        GetMessageW, GetWindowLongPtrW, KillTimer, LoadCursorW, PostQuitMessage, RegisterClassExW,
        SetForegroundWindow, SetTimer, SetWindowLongPtrW, SetWindowPos, ShowWindow,
        TranslateMessage, UpdateWindow, CS_HREDRAW, CS_VREDRAW, CW_USEDEFAULT, GWLP_USERDATA,
        IDC_ARROW, MSG, SWP_NOMOVE, SWP_NOZORDER, SW_RESTORE, SW_SHOW, WM_CLOSE, WM_DESTROY,
        WM_TIMER, WNDCLASSEXW, WS_OVERLAPPEDWINDOW, WS_VISIBLE,
    };

    use crate::vst_host::{get_global_input_fx_manager, get_global_instrument_manager};

    struct EditorWindowState {
        track_id: String,
        is_fx: bool,
        slot_index: usize,
    }

    fn open_windows() -> &'static Mutex<HashMap<String, isize>> {
        static MAP: OnceLock<Mutex<HashMap<String, isize>>> = OnceLock::new();
        MAP.get_or_init(|| Mutex::new(HashMap::new()))
    }

    fn make_window_key(track_id: &str, is_fx: bool, slot_index: usize) -> String {
        if is_fx {
            format!("fx:{}:{}", track_id, slot_index)
        } else {
            format!("inst:{}", track_id)
        }
    }

    fn to_wide(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
    }

    unsafe extern "system" fn vst_wnd_proc(
        hwnd: HWND,
        msg: UINT,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        match msg {
            WM_TIMER => {
                let ptr_raw = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *mut EditorWindowState;
                if !ptr_raw.is_null() {
                    let state = &*ptr_raw;
                    if state.is_fx {
                        if let Ok(mut mgr) = get_global_input_fx_manager().try_lock() {
                            mgr.idle_editor(&state.track_id, state.slot_index);
                        }
                    } else if let Ok(mut mgr) = get_global_instrument_manager().try_lock() {
                        mgr.idle_editor(&state.track_id);
                    }
                }
                0
            }
            WM_CLOSE => {
                let _ = KillTimer(hwnd, 1);
                let ptr_raw = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *mut EditorWindowState;
                if !ptr_raw.is_null() {
                    let state = &*ptr_raw;
                    if state.is_fx {
                        if let Ok(mut mgr) = get_global_input_fx_manager().lock() {
                            mgr.close_editor(&state.track_id, state.slot_index);
                        }
                    } else if let Ok(mut mgr) = get_global_instrument_manager().lock() {
                        mgr.close_editor(&state.track_id);
                    }
                }
                DestroyWindow(hwnd);
                0
            }
            WM_DESTROY => {
                let ptr_raw = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *mut EditorWindowState;
                if !ptr_raw.is_null() {
                    SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0);
                    drop(Box::from_raw(ptr_raw));
                }
                PostQuitMessage(0);
                0
            }
            _ => DefWindowProcW(hwnd, msg, wparam, lparam),
        }
    }

    pub fn open_native_vst_editor_window(
        track_id: String,
        plugin_name: String,
        is_fx: bool,
        slot_index: usize,
    ) -> Result<(), String> {
        let win_key = make_window_key(&track_id, is_fx, slot_index);
        // Se já houver janela aberta para esta faixa, traz para frente
        if let Ok(map) = open_windows().lock() {
            if let Some(&existing_hwnd) = map.get(&win_key) {
                if existing_hwnd != 0 {
                    unsafe {
                        let hwnd = existing_hwnd as HWND;
                        ShowWindow(hwnd, SW_RESTORE);
                        SetForegroundWindow(hwnd);
                    }
                    return Ok(());
                }
            }
        }

        let (tx, rx) = std::sync::mpsc::channel::<Result<(), String>>();

        std::thread::spawn(move || unsafe {
            let hinstance = GetModuleHandleW(ptr::null());
            let class_name = to_wide("SonorityVstNativeEditorWnd");

            static CLASS_REGISTERED: OnceLock<()> = OnceLock::new();
            CLASS_REGISTERED.get_or_init(|| {
                let wc = WNDCLASSEXW {
                    cbSize: std::mem::size_of::<WNDCLASSEXW>() as UINT,
                    style: CS_HREDRAW | CS_VREDRAW,
                    lpfnWndProc: Some(vst_wnd_proc),
                    cbClsExtra: 0,
                    cbWndExtra: 0,
                    hInstance: hinstance,
                    hIcon: ptr::null_mut(),
                    hCursor: LoadCursorW(ptr::null_mut(), IDC_ARROW),
                    hbrBackground: ptr::null_mut(),
                    lpszMenuName: ptr::null(),
                    lpszClassName: class_name.as_ptr(),
                    hIconSm: ptr::null_mut(),
                };
                RegisterClassExW(&wc);
            });

            let title = to_wide(&format!("{} — Interface VST", plugin_name));
            let style = WS_OVERLAPPEDWINDOW | WS_VISIBLE;
            let hwnd = CreateWindowExW(
                0,
                class_name.as_ptr(),
                title.as_ptr(),
                style,
                CW_USEDEFAULT,
                CW_USEDEFAULT,
                800,
                600,
                ptr::null_mut(),
                ptr::null_mut(),
                hinstance,
                ptr::null_mut(),
            );

            if hwnd.is_null() {
                let _ = tx.send(Err("Falha ao criar janela Win32 nativa para o plugin VST.".to_string()));
                return;
            }

            let state_box = Box::into_raw(Box::new(EditorWindowState {
                track_id: track_id.clone(),
                is_fx,
                slot_index,
            }));
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, state_box as isize);

            let open_res = if is_fx {
                match get_global_input_fx_manager().lock() {
                    Ok(mut mgr) => mgr.open_editor(&track_id, slot_index, hwnd as *mut std::ffi::c_void),
                    Err(_) => Err("Motor de efeitos VST ocupado.".to_string()),
                }
            } else {
                match get_global_instrument_manager().lock() {
                    Ok(mut mgr) => mgr.open_editor(&track_id, hwnd as *mut std::ffi::c_void),
                    Err(_) => Err("Motor de instrumentos ocupado.".to_string()),
                }
            };

            let (w, h) = match open_res {
                Ok(dims) => dims,
                Err(err) => {
                    DestroyWindow(hwnd);
                    let _ = tx.send(Err(err));
                    return;
                }
            };

            let mut rect = RECT {
                left: 0,
                top: 0,
                right: w.max(320),
                bottom: h.max(240),
            };
            AdjustWindowRectEx(&mut rect, style, 0, 0);
            SetWindowPos(
                hwnd,
                ptr::null_mut(),
                0,
                0,
                rect.right - rect.left,
                rect.bottom - rect.top,
                SWP_NOMOVE | SWP_NOZORDER,
            );
            ShowWindow(hwnd, SW_SHOW);
            UpdateWindow(hwnd);
            SetTimer(hwnd, 1, 40, None);

            if let Ok(mut map) = open_windows().lock() {
                map.insert(win_key.clone(), hwnd as isize);
            }
            let _ = tx.send(Ok(()));

            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, ptr::null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }

            if let Ok(mut map) = open_windows().lock() {
                map.remove(&win_key);
            }
        });

        rx.recv().unwrap_or_else(|_| Err("Janela VST encerrada.".to_string()))
    }
}

pub fn open_native_vst_editor_window(
    track_id: String,
    plugin_name: String,
    is_fx: bool,
    slot_index: usize,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        win32_impl::open_native_vst_editor_window(track_id, plugin_name, is_fx, slot_index)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (track_id, plugin_name, is_fx, slot_index);
        Err("Janela nativa VST disponível apenas no Windows.".to_string())
    }
}
