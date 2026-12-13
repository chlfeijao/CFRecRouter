/* CFRecRouter.exe — lançador portátil (Synth Patch Vault)
   Inicia runtime\pythonw.exe -I app\cfrecrouter.py, a partir da pasta do próprio .exe. */


#include <windows.h>

static void join(wchar_t *dst, const wchar_t *dir, const wchar_t *rel){ lstrcpyW(dst, dir); lstrcatW(dst, rel); }

int WINAPI wWinMain(HINSTANCE hi, HINSTANCE hp, PWSTR args, int show){
    static wchar_t dir[4096], py[4200], script[4200], cmd[16384];
    DWORD n = GetModuleFileNameW(NULL, dir, 4096);
    if (n == 0 || n >= 4096) return 1;
    wchar_t *s = dir + lstrlenW(dir);
    while (s > dir && *s != L'\\') s--;
    *s = 0;
    join(py, dir, L"\\runtime\\pythonw.exe");
    join(script, dir, L"\\app\\cfrecrouter.py");
    if (GetFileAttributesW(py) == INVALID_FILE_ATTRIBUTES || GetFileAttributesW(script) == INVALID_FILE_ATTRIBUTES){
        MessageBoxW(NULL, L"Arquivos do CFRecRouter n\x00E3o encontrados.\n\nMantenha as pastas \x201Cruntime\x201D e \x201C" L"app\x201D na mesma pasta do CFRecRouter.exe.",
                    L"CFRecRouter", MB_ICONERROR | MB_OK);
        return 1;
    }
    lstrcpyW(cmd, L"\""); lstrcatW(cmd, py); lstrcatW(cmd, L"\" -I \""); lstrcatW(cmd, script); lstrcatW(cmd, L"\"");
    if (args && *args && lstrlenW(args) < 8000){ lstrcatW(cmd, L" "); lstrcatW(cmd, args); }
    SetEnvironmentVariableW(L"SD_ENABLE_ASIO", L"1");
    STARTUPINFOW si; PROCESS_INFORMATION pi;
    ZeroMemory(&si, sizeof si); si.cb = sizeof si; ZeroMemory(&pi, sizeof pi);
    if (!CreateProcessW(py, cmd, NULL, NULL, FALSE, 0, NULL, dir, &si, &pi)){
        MessageBoxW(NULL, L"N\x00E3o foi poss\x00EDvel iniciar o CFRecRouter.", L"CFRecRouter", MB_ICONERROR | MB_OK);
        return 1;
    }
    CloseHandle(pi.hThread); CloseHandle(pi.hProcess);
    return 0;
}
