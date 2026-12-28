// Resolve Node-API functions from the running V8 host even when Windows has
// launched the game's versioned, self-contained executable.
#include <windows.h>
#include <delayimp.h>
static FARPROC WINAPI hostApi(unsigned phase,PDelayLoadInfo detail){
    if(phase==dliNotePreLoadLibrary&&!_stricmp(detail->szDll,"node.exe"))
        return reinterpret_cast<FARPROC>(GetModuleHandleW(nullptr));
    return nullptr;
}
extern "C" const PfnDliHook __pfnDliNotifyHook2=hostApi;
