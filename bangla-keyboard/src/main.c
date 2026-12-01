/* Bangla Keyboard for Windows: phonetic Bangla typing in every app.
 * Copyright (C) 2026 chugc. GPL-3.0-or-later.
 *
 * A low-level keyboard hook collects the Latin letters of the word being typed, converts the
 * word with the engine after every key, and replaces what is on screen with only the changed
 * tail (backspaces + Unicode characters via SendInput). Any other key ends the word. */
#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0601 /* Windows 7+ APIs (RegGetValueW, TokenElevation) */
#endif
#ifndef _WIN32_IE
#define _WIN32_IE 0x0600 /* tray balloon fields */
#endif
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <string.h>

#include "engine.h"
#include "version.h"

#define WM_TRAY (WM_APP + 1)
#define WM_SHOW_RUNNING (WM_APP + 2)
#define ID_TOGGLE 1001
#define ID_AUTOSTART 1002
#define ID_HELP 1003
#define ID_EXIT 1004
#define INJECTED_BY_US ((ULONG_PTR)0x424B4244) /* marks our own SendInput events */

static const wchar_t *kClass = L"chugc.BanglaKeyboard";
static const wchar_t *kSettingsKey = L"Software\\chugc\\BanglaKeyboard";
static const wchar_t *kRunKey = L"Software\\Microsoft\\Windows\\CurrentVersion\\Run";
static const wchar_t *kRunValue = L"BanglaKeyboard";

static HINSTANCE instance;
static HWND window;
static HHOOK keyboard_hook, mouse_hook;
static NOTIFYICONDATAW tray;
static HICON icon_bangla, icon_english;
static UINT taskbar_created;
static BOOL enabled;

/* The word in progress. */
static char latin[BK_MAX_INPUT + 1];
static size_t latin_len;
static uint16_t shown[BK_MAX_OUTPUT];
static size_t shown_len;
static HWND last_foreground;
static BOOL foreground_blocked;
static INPUT inputs[2 * (BK_MAX_OUTPUT * 2)];

static void reset_word(void) {
    latin_len = 0;
    latin[0] = 0;
    shown_len = 0;
}

static void add_key(INPUT *in, WORD vk, WORD unit, DWORD flags) {
    ZeroMemory(in, sizeof *in);
    in->type = INPUT_KEYBOARD;
    in->ki.wVk = vk;
    in->ki.wScan = unit ? unit : (WORD)MapVirtualKeyW(vk, MAPVK_VK_TO_VSC);
    in->ki.dwFlags = flags;
    in->ki.dwExtraInfo = INJECTED_BY_US;
}

/* Replace the word on screen: erase the part that changed, then type the new tail. */
static void show_word(void) {
    uint16_t out[BK_MAX_OUTPUT];
    size_t n = bk_transliterate(latin, out, BK_MAX_OUTPUT), same = 0, count = 0;
    while (same < n && same < shown_len && out[same] == shown[same]) same++;
    for (size_t i = same; i < shown_len; i++) {
        add_key(&inputs[count++], VK_BACK, 0, 0);
        add_key(&inputs[count++], VK_BACK, 0, KEYEVENTF_KEYUP);
    }
    for (size_t i = same; i < n; i++) {
        add_key(&inputs[count++], 0, out[i], KEYEVENTF_UNICODE);
        add_key(&inputs[count++], 0, out[i], KEYEVENTF_UNICODE | KEYEVENTF_KEYUP);
    }
    if (count) SendInput((UINT)count, inputs, sizeof(INPUT));
    memcpy(shown, out, n * sizeof out[0]);
    shown_len = n;
}

/* Windows blocks input into apps running as administrator unless we are elevated too.
 * In those windows keys pass through untouched, so typing never silently disappears. */
static BOOL is_blocked(HWND hwnd) {
    DWORD pid = 0;
    GetWindowThreadProcessId(hwnd, &pid);
    if (!pid || pid == GetCurrentProcessId()) return FALSE;
    HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
    if (!process) return TRUE;
    HANDLE token = NULL;
    BOOL blocked = TRUE;
    if (OpenProcessToken(process, TOKEN_QUERY, &token)) {
        TOKEN_ELEVATION elevation;
        DWORD size = 0;
        if (GetTokenInformation(token, TokenElevation, &elevation, sizeof elevation, &size)) {
            static int self_elevated = -1;
            if (self_elevated < 0) {
                HANDLE self = NULL;
                TOKEN_ELEVATION mine = {0};
                self_elevated = 0;
                if (OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &self)) {
                    if (GetTokenInformation(self, TokenElevation, &mine, sizeof mine, &size)) self_elevated = mine.TokenIsElevated != 0;
                    CloseHandle(self);
                }
            }
            blocked = elevation.TokenIsElevated && !self_elevated;
        }
        CloseHandle(token);
    }
    CloseHandle(process);
    return blocked;
}

static BOOL down(int vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }

static BOOL is_modifier(DWORD vk) {
    switch (vk) {
    case VK_SHIFT: case VK_LSHIFT: case VK_RSHIFT: case VK_CONTROL: case VK_LCONTROL: case VK_RCONTROL:
    case VK_MENU: case VK_LMENU: case VK_RMENU: case VK_LWIN: case VK_RWIN: case VK_CAPITAL:
        return TRUE;
    default:
        return FALSE;
    }
}

/* Keys by position on the standard US layout; Caps Lock is ignored on purpose (only Shift counts). */
static char key_char(DWORD vk, BOOL shift) {
    if (vk >= 'A' && vk <= 'Z') return (char)(shift ? vk : vk - 'A' + 'a');
    if (vk >= '0' && vk <= '9') {
        if (!shift) return (char)vk;
        if (vk == '4') return '$';
        if (vk == '6') return '^';
        return 0;
    }
    if (vk == VK_OEM_1 && shift) return ':';
    if (vk == VK_OEM_PERIOD && !shift) return '.';
    if (vk == VK_OEM_3 && !shift) return '`';
    return 0;
}

static void update_tray(void);
static void save_enabled(void);

static void set_enabled(BOOL on) {
    enabled = on;
    reset_word();
    update_tray();
    save_enabled();
}

static LRESULT CALLBACK keyboard_proc(int code, WPARAM wparam, LPARAM lparam) {
    if (code != HC_ACTION) return CallNextHookEx(keyboard_hook, code, wparam, lparam);
    const KBDLLHOOKSTRUCT *k = (const KBDLLHOOKSTRUCT *)lparam;
    if (k->dwExtraInfo == INJECTED_BY_US) return CallNextHookEx(keyboard_hook, code, wparam, lparam);
    BOOL pressed = wparam == WM_KEYDOWN || wparam == WM_SYSKEYDOWN;
    BOOL ctrl = down(VK_CONTROL), alt = down(VK_MENU), win = down(VK_LWIN) || down(VK_RWIN), shift = down(VK_SHIFT);

    if (k->vkCode == VK_F12 && !ctrl && !alt && !win && !shift) {
        if (pressed) PostMessageW(window, WM_COMMAND, ID_TOGGLE, 0);
        return 1;
    }
    if (!enabled) return CallNextHookEx(keyboard_hook, code, wparam, lparam);

    HWND foreground = GetForegroundWindow();
    if (foreground != last_foreground) {
        last_foreground = foreground;
        foreground_blocked = is_blocked(foreground);
        reset_word();
    }
    if (foreground_blocked) return CallNextHookEx(keyboard_hook, code, wparam, lparam);

    char c = (ctrl || alt || win) ? 0 : key_char(k->vkCode, shift);
    if (c && bk_is_input_char(c)) {
        if (pressed) {
            if (latin_len >= BK_MAX_INPUT) reset_word(); /* very long word: keep it, start a new one */
            latin[latin_len++] = c;
            latin[latin_len] = 0;
            show_word();
        }
        return 1;
    }
    if (k->vkCode == VK_BACK && !ctrl && !alt && !win && latin_len > 0) {
        if (pressed) {
            latin[--latin_len] = 0;
            show_word();
        }
        return 1;
    }
    if (pressed && !is_modifier(k->vkCode)) reset_word(); /* space, Enter, arrows, punctuation... */
    return CallNextHookEx(keyboard_hook, code, wparam, lparam);
}

/* A click usually moves the caret, so the next letters start a new word. */
static LRESULT CALLBACK mouse_proc(int code, WPARAM wparam, LPARAM lparam) {
    if (code == HC_ACTION && (wparam == WM_LBUTTONDOWN || wparam == WM_RBUTTONDOWN || wparam == WM_MBUTTONDOWN)) reset_word();
    return CallNextHookEx(mouse_hook, code, wparam, lparam);
}

/* ---------- settings ---------- */

static DWORD read_dword(const wchar_t *name, DWORD fallback) {
    DWORD value = fallback, size = sizeof value;
    if (RegGetValueW(HKEY_CURRENT_USER, kSettingsKey, name, RRF_RT_REG_DWORD, NULL, &value, &size) != ERROR_SUCCESS) return fallback;
    return value;
}

static void save_enabled(void) {
    DWORD value = enabled ? 1 : 0;
    RegSetKeyValueW(HKEY_CURRENT_USER, kSettingsKey, L"Enabled", REG_DWORD, &value, sizeof value);
}

static BOOL autostart_on(void) {
    return RegGetValueW(HKEY_CURRENT_USER, kRunKey, kRunValue, RRF_RT_REG_SZ, NULL, NULL, NULL) == ERROR_SUCCESS;
}

static void set_autostart(BOOL on) {
    if (!on) {
        RegDeleteKeyValueW(HKEY_CURRENT_USER, kRunKey, kRunValue);
        return;
    }
    wchar_t path[MAX_PATH], command[MAX_PATH + 3];
    DWORD n = GetModuleFileNameW(NULL, path, MAX_PATH);
    if (!n || n >= MAX_PATH) return;
    wsprintfW(command, L"\"%s\"", path);
    RegSetKeyValueW(HKEY_CURRENT_USER, kRunKey, kRunValue, REG_SZ, command, (DWORD)((lstrlenW(command) + 1) * sizeof(wchar_t)));
}

/* ---------- tray ---------- */

static HICON make_icon(const wchar_t *text, COLORREF background, BOOL bengali) {
    int size = GetSystemMetrics(SM_CXSMICON);
    if (size < 16) size = 16;
    HDC screen = GetDC(NULL), dc = CreateCompatibleDC(screen);
    HBITMAP color = CreateCompatibleBitmap(screen, size, size);
    HBITMAP mask = CreateBitmap(size, size, 1, 1, NULL);
    HGDIOBJ old = SelectObject(dc, color);
    RECT r = {0, 0, size, size};
    HBRUSH brush = CreateSolidBrush(background);
    FillRect(dc, &r, brush);
    DeleteObject(brush);
    HFONT font = CreateFontW(-(bengali ? size * 7 / 8 : size * 5 / 8), 0, 0, 0, FW_BOLD, 0, 0, 0, DEFAULT_CHARSET,
                             OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH,
                             bengali ? L"Nirmala UI" : L"Segoe UI");
    HGDIOBJ old_font = SelectObject(dc, font);
    SetBkMode(dc, TRANSPARENT);
    SetTextColor(dc, RGB(255, 255, 255));
    DrawTextW(dc, text, -1, &r, DT_CENTER | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX);
    SelectObject(dc, old_font);
    DeleteObject(font);
    SelectObject(dc, mask);
    PatBlt(dc, 0, 0, size, size, BLACKNESS); /* fully opaque */
    SelectObject(dc, old);
    ICONINFO info = {TRUE, 0, 0, mask, color};
    HICON icon = CreateIconIndirect(&info);
    DeleteObject(color);
    DeleteObject(mask);
    DeleteDC(dc);
    ReleaseDC(NULL, screen);
    return icon;
}

static void update_tray(void) {
    tray.hIcon = enabled ? icon_bangla : icon_english;
    lstrcpynW(tray.szTip, enabled ? L"বাংলা কিবোর্ড: বাংলা (F12 চাপলে ইংরেজি)" : L"বাংলা কিবোর্ড: ইংরেজি (F12 চাপলে বাংলা)",
              ARRAYSIZE(tray.szTip));
    tray.uFlags = NIF_ICON | NIF_TIP | NIF_MESSAGE;
    Shell_NotifyIconW(NIM_MODIFY, &tray);
}

static void add_tray(void) {
    ZeroMemory(&tray, sizeof tray);
    tray.cbSize = sizeof tray;
    tray.hWnd = window;
    tray.uID = 1;
    tray.uCallbackMessage = WM_TRAY;
    tray.uFlags = NIF_ICON | NIF_TIP | NIF_MESSAGE;
    tray.hIcon = enabled ? icon_bangla : icon_english;
    Shell_NotifyIconW(NIM_ADD, &tray);
    update_tray();
}

static void balloon(const wchar_t *title, const wchar_t *text) {
    tray.uFlags = NIF_INFO;
    tray.dwInfoFlags = NIIF_INFO;
    lstrcpynW(tray.szInfoTitle, title, ARRAYSIZE(tray.szInfoTitle));
    lstrcpynW(tray.szInfo, text, ARRAYSIZE(tray.szInfo));
    Shell_NotifyIconW(NIM_MODIFY, &tray);
}

static const wchar_t *kHelp =
    L"F12 চাপলে বাংলা ↔ ইংরেজি বদলায় (ট্রে আইকনে ক্লিক করলেও)।\n\n"
    L"ami → আমি    bangla → বাংলা    kemon acho → কেমন আছ\n"
    L"স্বরবর্ণ: a আ/া  i ই/ি  I ঈ/ী  u উ/ু  U ঊ/ূ  e এ/ে  o অ  O ও/ো  OI ঐ  OU ঔ  rri ঋ/ৃ\n"
    L"k ক  kh খ  g গ  gh ঘ  Ng ঙ  c চ  ch ছ  j জ  jh ঝ  NG ঞ\n"
    L"T ট  Th ঠ  D ড  Dh ঢ  N ণ  t ত  th থ  d দ  dh ধ  n ন\n"
    L"p প  ph/f ফ  b ব  bh/v ভ  m ম  z য  r র  l ল  sh/S শ  Sh ষ  s স  h হ\n"
    L"R ড়  Rh ঢ়  y য়  ng ং  t`` ৎ  ^ ঁ  : ঃ  . ।  .. .  $ ৳\n\n"
    L"যুক্তাক্ষর নিজে থেকেই হয়: kk ক্ক, nd ন্দ, sht শ্ত, kkh ক্ষ, gg জ্ঞ\n"
    L"ফলা: kr ক্র, ky ক্য, kw ক্ব;  রেফ: rr + বর্ণ (dhorrmo → ধর্ম)\n"
    L"যুক্তাক্ষর না চাইলে মাঝে ` দাও: k`k → কক\n\n"
    L"Administrator হিসেবে চলা অ্যাপে Windows বাইরের টাইপিং আটকায়, সেখানে ইংরেজিই থাকবে।";

static void show_menu(void) {
    HMENU menu = CreatePopupMenu();
    AppendMenuW(menu, MF_STRING | (enabled ? MF_CHECKED : 0), ID_TOGGLE, L"বাংলা টাইপিং চালু\tF12");
    AppendMenuW(menu, MF_STRING | (autostart_on() ? MF_CHECKED : 0), ID_AUTOSTART, L"Windows চালু হলে নিজে থেকে শুরু");
    AppendMenuW(menu, MF_STRING, ID_HELP, L"টাইপিং নিয়ম…");
    AppendMenuW(menu, MF_SEPARATOR, 0, NULL);
    AppendMenuW(menu, MF_STRING, ID_EXIT, L"বন্ধ করো (Exit)");
    POINT p;
    GetCursorPos(&p);
    SetForegroundWindow(window);
    TrackPopupMenu(menu, TPM_RIGHTBUTTON, p.x, p.y, 0, window, NULL);
    PostMessageW(window, WM_NULL, 0, 0);
    DestroyMenu(menu);
}

static LRESULT CALLBACK window_proc(HWND hwnd, UINT msg, WPARAM wparam, LPARAM lparam) {
    if (msg == taskbar_created && taskbar_created) { add_tray(); return 0; }
    switch (msg) {
    case WM_TRAY:
        if (lparam == WM_LBUTTONUP) set_enabled(!enabled);
        else if (lparam == WM_RBUTTONUP || lparam == WM_CONTEXTMENU) show_menu();
        return 0;
    case WM_SHOW_RUNNING:
        balloon(L"বাংলা কিবোর্ড চলছে", enabled ? L"এখন বাংলা। F12 চাপলে ইংরেজি।" : L"এখন ইংরেজি। F12 চাপলে বাংলা।");
        return 0;
    case WM_COMMAND:
        switch (LOWORD(wparam)) {
        case ID_TOGGLE: set_enabled(!enabled); break;
        case ID_AUTOSTART: set_autostart(!autostart_on()); break;
        case ID_HELP: MessageBoxW(hwnd, kHelp, L"বাংলা কিবোর্ড " BK_VERSION_W L": টাইপিং নিয়ম", MB_OK | MB_ICONINFORMATION); break;
        case ID_EXIT: DestroyWindow(hwnd); break;
        }
        return 0;
    case WM_DESTROY:
        Shell_NotifyIconW(NIM_DELETE, &tray);
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(hwnd, msg, wparam, lparam);
}

int WINAPI wWinMain(HINSTANCE hinst, HINSTANCE prev, LPWSTR cmd, int show) {
    (void)prev; (void)cmd; (void)show;
    instance = hinst;
    HANDLE single = CreateMutexW(NULL, TRUE, L"Local\\chugc-bangla-keyboard");
    if (GetLastError() == ERROR_ALREADY_EXISTS) {
        HWND other = FindWindowW(kClass, NULL);
        if (other) PostMessageW(other, WM_SHOW_RUNNING, 0, 0);
        return 0;
    }

    WNDCLASSW wc = {0};
    wc.lpfnWndProc = window_proc;
    wc.hInstance = hinst;
    wc.lpszClassName = kClass;
    RegisterClassW(&wc);
    window = CreateWindowW(kClass, L"বাংলা কিবোর্ড", 0, 0, 0, 0, 0, NULL, NULL, hinst, NULL);
    taskbar_created = RegisterWindowMessageW(L"TaskbarCreated");

    BOOL first_run = read_dword(L"Enabled", 2) == 2;
    enabled = read_dword(L"Enabled", 1) != 0;
    icon_bangla = make_icon(L"বা", RGB(11, 107, 58), TRUE);
    icon_english = make_icon(L"EN", RGB(70, 70, 70), FALSE);
    add_tray();

    keyboard_hook = SetWindowsHookExW(WH_KEYBOARD_LL, keyboard_proc, hinst, 0);
    mouse_hook = SetWindowsHookExW(WH_MOUSE_LL, mouse_proc, hinst, 0);
    if (!keyboard_hook) {
        MessageBoxW(NULL, L"কিবোর্ড চালু করা যায়নি (keyboard hook failed).", L"বাংলা কিবোর্ড", MB_OK | MB_ICONERROR);
        return 1;
    }
    if (first_run) {
        save_enabled();
        balloon(L"বাংলা কিবোর্ড চালু হয়েছে", L"যেকোনো অ্যাপে ইংরেজি অক্ষরে লেখো: ami → আমি। F12 চাপলে বাংলা/ইংরেজি বদলাবে।");
    }

    MSG msg;
    while (GetMessageW(&msg, NULL, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    UnhookWindowsHookEx(keyboard_hook);
    if (mouse_hook) UnhookWindowsHookEx(mouse_hook);
    DestroyIcon(icon_bangla);
    DestroyIcon(icon_english);
    if (single) CloseHandle(single);
    return 0;
}
