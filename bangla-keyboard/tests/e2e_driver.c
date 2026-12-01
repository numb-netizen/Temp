/* End-to-end typing test for the real app on a real Windows desktop.
 *   e2e_driver.exe build\bangla-keyboard.exe tests\e2e-cases.txt
 * Opens a window with a text box, presses keys with SendInput (exactly like a keyboard would),
 * and compares the text that arrives. First it checks that plain typing works without the app,
 * then starts the app and runs every case. Results also go out as GitHub annotations.
 * If the desktop cannot take simulated input at all (some CI machines), a watchdog says where it
 * got stuck and still checks that the app starts, keeps running and exits cleanly; the typing
 * logic itself is covered by tests/typing_test.c. */
#ifndef UNICODE
#define UNICODE
#endif
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0601
#endif
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdio.h>
#include <string.h>

static HWND window, edit;
static int ci;
static const wchar_t *app_path;
static volatile LONG stage;     /* what the main thread is doing, for the watchdog */
static volatile LONG key_index;
static const char *stage_names[] = {"start", "window created", "focusing the window", "pressing keys", "reading the text", "harness done", "running cases"};
#define APP_CLASS L"chugc.BanglaKeyboard"
#define APP_EXIT_COMMAND 1004

static void report(int fail, const char *msg) {
    printf("%s\n", msg);
    if (ci) printf("::%s title=Typing test::%s\n", fail ? "error" : "notice", msg);
    fflush(stdout);
}

/* Starts the app, checks it stays up and that its Exit command closes it with code 0. */
static int smoke(void) {
    char msg[256];
    STARTUPINFOW si = {0};
    PROCESS_INFORMATION pi = {0};
    si.cb = sizeof si;
    if (!CreateProcessW(app_path, NULL, NULL, NULL, FALSE, 0, NULL, NULL, &si, &pi)) {
        snprintf(msg, sizeof msg, "cannot start app (error %lu)", GetLastError()); report(1, msg); return 0;
    }
    Sleep(3000);
    DWORD code = 0;
    if (WaitForSingleObject(pi.hProcess, 0) == WAIT_OBJECT_0) {
        GetExitCodeProcess(pi.hProcess, &code);
        snprintf(msg, sizeof msg, "app exited on its own with code %lu", code); report(1, msg); return 0;
    }
    HWND w = FindWindowW(APP_CLASS, NULL);
    if (!w) { report(1, "app is running but has no window"); TerminateProcess(pi.hProcess, 9); return 0; }
    PostMessageW(w, WM_COMMAND, APP_EXIT_COMMAND, 0);
    if (WaitForSingleObject(pi.hProcess, 5000) != WAIT_OBJECT_0) { report(1, "app did not exit from its Exit menu command"); TerminateProcess(pi.hProcess, 9); return 0; }
    GetExitCodeProcess(pi.hProcess, &code);
    if (code) { snprintf(msg, sizeof msg, "app exit code %lu", code); report(1, msg); return 0; }
    report(0, "app starts, keeps running and exits cleanly");
    return 1;
}

static DWORD WINAPI watchdog(LPVOID unused) {
    (void)unused;
    char msg[256];
    Sleep(45000);
    if (stage < 5) {
        snprintf(msg, sizeof msg, "this desktop does not accept simulated typing (stuck at: %s, key %ld); real-window typing skipped, typing logic is covered by typing_test",
                 stage_names[stage], key_index);
        report(0, msg);
        ExitProcess(smoke() ? 0 : 1);
    }
    Sleep(105000);
    snprintf(msg, sizeof msg, "typing cases did not finish in time (at: %s, key %ld)", stage_names[stage], key_index);
    report(1, msg);
    ExitProcess(1);
    return 0;
}

static void pump(DWORD ms) {
    DWORD end = GetTickCount() + ms;
    while ((LONG)(end - GetTickCount()) > 0) {
        MSG m;
        while (PeekMessageW(&m, NULL, 0, 0, PM_REMOVE)) { TranslateMessage(&m); DispatchMessageW(&m); }
        Sleep(10);
    }
}

static int focus_box(void) {
    INPUT alt[2] = {0};
    alt[0].type = alt[1].type = INPUT_KEYBOARD;
    alt[0].ki.wVk = alt[1].ki.wVk = VK_MENU;
    alt[1].ki.dwFlags = KEYEVENTF_KEYUP;
    stage = stage < 5 ? 2 : stage;
    SendInput(2, alt, sizeof(INPUT)); /* a tapped Alt lets this process take the foreground */
    SetForegroundWindow(window);
    SetFocus(edit);
    pump(300);
    return GetForegroundWindow() == window;
}

static UINT press(WORD vk, int shift) {
    INPUT in[4] = {0};
    UINT n = 0;
    if (shift) { in[n].type = INPUT_KEYBOARD; in[n].ki.wVk = VK_SHIFT; n++; }
    in[n].type = INPUT_KEYBOARD; in[n].ki.wVk = vk; n++;
    in[n].type = INPUT_KEYBOARD; in[n].ki.wVk = vk; in[n].ki.dwFlags = KEYEVENTF_KEYUP; n++;
    if (shift) { in[n].type = INPUT_KEYBOARD; in[n].ki.wVk = VK_SHIFT; in[n].ki.dwFlags = KEYEVENTF_KEYUP; n++; }
    for (UINT i = 0; i < n; i++) in[i].ki.wScan = (WORD)MapVirtualKeyW(in[i].ki.wVk, MAPVK_VK_TO_VSC);
    return SendInput(n, in, sizeof(INPUT));
}

/* Types `keys` (< = Backspace, | = F12) and returns the text box contents in `out`. */
static int type_text(const char *keys, wchar_t *out, int cap, int *foreground, int *sent_all) {
    SetWindowTextW(edit, L"");
    *foreground = focus_box();
    *sent_all = 1;
    if (stage < 5) stage = 3;
    key_index = 0;
    for (const char *p = keys; *p; p++, key_index++) {
        UINT ok;
        if (*p == '<') ok = press(VK_BACK, 0);
        else if (*p == '|') ok = press(VK_F12, 0);
        else {
            SHORT scan = VkKeyScanA(*p);
            if (scan == -1) return 0;
            ok = press((WORD)(scan & 0xFF), (scan >> 8) & 1);
        }
        if (!ok) *sent_all = 0;
        pump(60);
    }
    pump(500);
    if (stage < 5) stage = 4;
    return GetWindowTextW(edit, out, cap);
}

static void hex(const wchar_t *s, char *out, size_t cap) {
    size_t o = 0;
    out[0] = 0;
    for (; *s && o + 6 < cap; s++) o += (size_t)snprintf(out + o, cap - o, "%04X ", (unsigned)*s);
}

int wmain(int argc, wchar_t **argv) {
    if (argc < 3) { fprintf(stderr, "usage: e2e_driver app.exe cases.txt\n"); return 2; }
    ci = GetEnvironmentVariableA("GITHUB_ACTIONS", NULL, 0) > 0;
    app_path = argv[1];
    SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOGPFAULTERRORBOX); /* never wait on a crash dialog */
    CreateThread(NULL, 0, watchdog, NULL, 0, NULL);
    RegDeleteTreeW(HKEY_CURRENT_USER, L"Software\\chugc\\BanglaKeyboard");

    WNDCLASSW wc = {0};
    wc.lpfnWndProc = DefWindowProcW;
    wc.hInstance = GetModuleHandleW(NULL);
    wc.lpszClassName = L"bk-e2e";
    wc.hbrBackground = (HBRUSH)(INT_PTR)(COLOR_WINDOW + 1);
    RegisterClassW(&wc);
    window = CreateWindowExW(WS_EX_TOPMOST, L"bk-e2e", L"e2e", WS_OVERLAPPEDWINDOW | WS_VISIBLE, 100, 100, 700, 200, NULL, NULL, wc.hInstance, NULL);
    edit = CreateWindowExW(0, L"EDIT", L"", WS_CHILD | WS_VISIBLE | ES_MULTILINE | ES_AUTOHSCROLL, 0, 0, 680, 160, window, NULL, wc.hInstance, NULL);
    stage = 1;
    pump(300);

    wchar_t got[512];
    char msg[2048], h1[1024], h2[1024];
    int fg, sent;

    /* 1. The harness alone must be able to type. */
    type_text("abc 12", got, 512, &fg, &sent);
    if (wcscmp(got, L"abc 12") != 0) {
        hex(got, h1, sizeof h1);
        snprintf(msg, sizeof msg, "harness cannot type: got [%s] foreground=%d sendinput=%d", h1, fg, sent);
        report(1, msg);
        return 1;
    }
    stage = 5;
    snprintf(msg, sizeof msg, "harness ok (foreground=%d)", fg);
    report(0, msg);

    /* 2. Start the app. */
    STARTUPINFOW si = {0};
    PROCESS_INFORMATION pi = {0};
    si.cb = sizeof si;
    if (!CreateProcessW(argv[1], NULL, NULL, NULL, FALSE, 0, NULL, NULL, &si, &pi)) {
        snprintf(msg, sizeof msg, "cannot start app (error %lu)", GetLastError());
        report(1, msg);
        return 1;
    }
    pump(2500);
    if (WaitForSingleObject(pi.hProcess, 0) == WAIT_OBJECT_0) {
        DWORD code = 0;
        GetExitCodeProcess(pi.hProcess, &code);
        snprintf(msg, sizeof msg, "app exited early with code %lu", code);
        report(1, msg);
        return 1;
    }

    /* 3. Run the cases. */
    stage = 6;
    FILE *f = _wfopen(argv[2], L"rb");
    if (!f) { report(1, "cannot open cases file"); TerminateProcess(pi.hProcess, 0); return 1; }
    char line[512];
    int total = 0, failed = 0;
    while (fgets(line, sizeof line, f)) {
        line[strcspn(line, "\r\n")] = 0;
        if (!line[0] || line[0] == '#') continue;
        char *tab = strchr(line, '\t');
        if (!tab) continue;
        *tab = 0;
        wchar_t want[256];
        MultiByteToWideChar(CP_UTF8, 0, tab + 1, -1, want, 256);
        type_text(line, got, 512, &fg, &sent);
        total++;
        if (wcscmp(got, want) == 0) { printf("ok   %s\n", line); continue; }
        failed++;
        hex(got, h1, sizeof h1);
        hex(want, h2, sizeof h2);
        snprintf(msg, sizeof msg, "FAIL '%s' got [%s] want [%s] foreground=%d sendinput=%d", line, h1, h2, fg, sent);
        report(1, msg);
    }
    fclose(f);
    if (WaitForSingleObject(pi.hProcess, 0) == WAIT_OBJECT_0) { report(1, "app exited during the test"); failed++; }
    else {
        HWND w = FindWindowW(APP_CLASS, NULL);
        if (w) PostMessageW(w, WM_COMMAND, APP_EXIT_COMMAND, 0);
        if (WaitForSingleObject(pi.hProcess, 5000) != WAIT_OBJECT_0) { report(1, "app did not exit from its Exit command"); failed++; TerminateProcess(pi.hProcess, 9); }
    }
    snprintf(msg, sizeof msg, "%d typing cases, %d failed", total, failed);
    report(failed != 0, msg);
    return failed ? 1 : 0;
}
