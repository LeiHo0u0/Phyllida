pub fn pick() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    { windows_picker::pick() }
    #[cfg(not(target_os = "windows"))]
    { Err("This screen picker requires Windows.".into()) }
}

#[cfg(target_os = "windows")]
mod windows_picker {
    use std::{cell::RefCell, ffi::c_void, ptr::null_mut,
        sync::atomic::{AtomicBool, Ordering}, thread, time::{Duration, Instant}};

    type Handle = *mut c_void;
    type HookProc = unsafe extern "system" fn(i32, usize, isize) -> isize;
    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct Point { x: i32, y: i32 }
    #[repr(C)]
    struct MouseHookData {
        point: Point, mouse_data: u32, flags: u32, time: u32, extra_info: usize,
    }
    #[repr(C)]
    struct Message {
        hwnd: Handle, message: u32, wparam: usize, lparam: isize,
        time: u32, point: Point, private: u32,
    }
    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetAsyncKeyState(key: i32) -> i16;
        fn GetDC(hwnd: Handle) -> Handle;
        fn ReleaseDC(hwnd: Handle, dc: Handle) -> i32;
        fn SetThreadDpiAwarenessContext(context: Handle) -> Handle;
        fn SetWindowsHookExW(kind: i32, callback: Option<HookProc>, module: Handle, thread: u32) -> Handle;
        fn UnhookWindowsHookEx(hook: Handle) -> i32;
        fn CallNextHookEx(hook: Handle, code: i32, wparam: usize, lparam: isize) -> isize;
        fn PeekMessageW(message: *mut Message, hwnd: Handle, min: u32, max: u32, remove: u32) -> i32;
        fn TranslateMessage(message: *const Message) -> i32;
        fn DispatchMessageW(message: *const Message) -> isize;
    }
    #[link(name = "kernel32")]
    unsafe extern "system" { fn GetModuleHandleW(name: *const u16) -> Handle; }
    #[link(name = "gdi32")]
    unsafe extern "system" { fn GetPixel(dc: Handle, x: i32, y: i32) -> u32; }

    #[derive(Default)]
    struct Selection { point: Option<Point>, cancelled: bool, finished: bool }
    thread_local! { static SELECTION: RefCell<Selection> = RefCell::new(Selection::default()); }
    static ACTIVE: AtomicBool = AtomicBool::new(false);
    struct ActiveGuard;
    impl Drop for ActiveGuard {
        fn drop(&mut self) { ACTIVE.store(false, Ordering::Release); }
    }
    struct DpiGuard(Handle);
    impl Drop for DpiGuard {
        fn drop(&mut self) {
            if !self.0.is_null() { unsafe { SetThreadDpiAwarenessContext(self.0); } }
        }
    }
    struct DcGuard(Handle);
    impl Drop for DcGuard {
        fn drop(&mut self) { unsafe { ReleaseDC(null_mut(), self.0); } }
    }
    struct HookGuard(Handle);
    impl Drop for HookGuard {
        fn drop(&mut self) { unsafe { UnhookWindowsHookEx(self.0); } }
    }
    unsafe extern "system" fn mouse_hook(code: i32, wparam: usize, lparam: isize) -> isize {
        if code >= 0 && lparam != 0 {
            let handled = SELECTION.with(|cell| {
                let Ok(mut selection) = cell.try_borrow_mut() else { return false; };
                match wparam as u32 {
                    0x0201 => { // WM_LBUTTONDOWN: consume the selection click.
                        if selection.point.is_none() && !selection.cancelled {
                            // Windows supplies a valid MSLLHOOKSTRUCT for this callback.
                            selection.point = Some(unsafe { (*(lparam as *const MouseHookData)).point });
                        }
                        true
                    }
                    0x0202 if selection.point.is_some() => {
                        selection.finished = true;
                        true
                    }
                    0x0204 => { selection.cancelled = true; true }
                    0x0205 if selection.cancelled => { selection.finished = true; true }
                    _ => false,
                }
            });
            if handled { return 1; }
        }
        unsafe { CallNextHookEx(null_mut(), code, wparam, lparam) }
    }
    fn down(key: i32) -> bool { unsafe { GetAsyncKeyState(key) < 0 } }
    fn hex(color: u32) -> String {
        format!("#{:02x}{:02x}{:02x}", color & 255, (color >> 8) & 255, (color >> 16) & 255)
    }
    pub(super) fn pick() -> Result<String, String> {
        if ACTIVE.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire).is_err() {
            return Err("BUSY: another color selection is running".into());
        }
        let _active = ActiveGuard;
        let start = Instant::now();
        let timeout = Duration::from_secs(60);
        // Do not treat the click used to launch the picker as the selection.
        while down(1) || down(2) {
            if down(0x1b) { return Err("CANCELLED".into()); }
            if start.elapsed() >= timeout { return Err("TIMEOUT".into()); }
            thread::sleep(Duration::from_millis(8));
        }
        // Use physical screen coordinates on a worker thread, restoring its context on exit.
        let previous = unsafe { SetThreadDpiAwarenessContext((-4_isize) as Handle) };
        if previous.is_null() {
            return Err(format!("DPI context: {}", std::io::Error::last_os_error()));
        }
        let _dpi = DpiGuard(previous);
        SELECTION.with(|cell| *cell.borrow_mut() = Selection::default());
        let dc = unsafe { GetDC(null_mut()) };
        if dc.is_null() { return Err(format!("GetDC: {}", std::io::Error::last_os_error())); }
        let _dc = DcGuard(dc);
        let hook = unsafe { SetWindowsHookExW(14, Some(mouse_hook), GetModuleHandleW(std::ptr::null()), 0) };
        if hook.is_null() {
            return Err(format!("Mouse hook: {}", std::io::Error::last_os_error()));
        }
        let _hook = HookGuard(hook);
        let mut selected_color = None;
        loop {
            // Low-level hooks require their installing thread to pump messages.
            let mut message: Message = unsafe { std::mem::zeroed() };
            while unsafe { PeekMessageW(&mut message, null_mut(), 0, 0, 1) } != 0 {
                unsafe { TranslateMessage(&message); DispatchMessageW(&message); }
            }
            let (point, cancelled, finished) = SELECTION.with(|cell| {
                let selection = cell.borrow();
                (selection.point, selection.cancelled, selection.finished)
            });
            if cancelled && finished { return Err("CANCELLED".into()); }
            if selected_color.is_none() {
                if let Some(point) = point {
                    let color = unsafe { GetPixel(dc, point.x, point.y) };
                    if color == u32::MAX {
                        return Err("GetPixel: screen pixel is unavailable".into());
                    }
                    selected_color = Some(hex(color));
                }
            }
            if finished {
                return selected_color.ok_or_else(|| "CANCELLED".into());
            }
            if down(0x1b) { return Err("CANCELLED".into()); }
            if start.elapsed() >= timeout { return Err("TIMEOUT".into()); }
            thread::sleep(Duration::from_millis(8));
        }
    }
    #[cfg(test)]
    mod tests {
        #[test]
        fn colorref_to_hex() {
            assert_eq!(super::hex(0x000000ff), "#ff0000");
            assert_eq!(super::hex(0x0000ff00), "#00ff00");
            assert_eq!(super::hex(0x00ff0000), "#0000ff");
            assert_eq!(super::hex(0x00332211), "#112233");
        }
    }
}
