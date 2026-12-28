#pragma once
#include <windows.h>
#include <d3d12.h>
#include <dxgi1_6.h>
#include <wrl.h>
#include <cstdio>
#include <vector>
#include <string>
#include <algorithm>
#include <mutex>
#include <sl_helpers.h>

using Microsoft::WRL::ComPtr;
inline FILE* gameLog = nullptr;
inline std::mutex traceGate;
template<class... Ts> void trace(const char* format,Ts... a) {
    std::lock_guard lock(traceGate);
    if(gameLog){fprintf(gameLog,format,a...);fputc('\n',gameLog);fflush(gameLog);}
}
inline bool slCheck(sl::Result r,const char* task) {
    if(r==sl::Result::eOk)return true;
    trace("[Streamline] %s: %s",task,sl::getResultAsStr(r));return false;
}
inline const sl::Feature requestedSL[]={sl::kFeatureDLSS,sl::kFeaturePCL,sl::kFeatureReflex,sl::kFeatureDLSS_G};
inline bool initSL(bool manual=false){
    sl::Preferences p{};
    p.engine=sl::EngineType::eCustom;
    p.projectId="2b058db2-7fa5-4d62-9bd7-94dcfa1365af";
    p.engineVersion="1.0.0";
    p.logLevel=sl::LogLevel::eDefault;
    p.flags=sl::PreferenceFlags::eDisableCLStateTracking|sl::PreferenceFlags::eUseFrameBasedResourceTagging;
    if(manual)p.flags|=sl::PreferenceFlags::eUseManualHooking;
    // The V8 addon loader can supply an extended path ending in a backslash.
    // Provide a normalized absolute plugin directory for Authenticode checks.
    static const std::wstring root=[]{
        wchar_t path[32768]{};
        DWORD n=GetModuleFileNameW(nullptr,path,DWORD(std::size(path)));
        std::wstring file(path,n);
        if(file.rfind(L"\\\\?\\",0)==0)file.erase(0,4);
        return file.substr(0,file.find_last_of(L"\\/"));
    }();
    static const wchar_t* pathList[]={root.c_str()};
    p.pathsToPlugins=pathList;p.numPathsToPlugins=1;
    p.featuresToLoad=requestedSL;
    p.numFeaturesToLoad=std::size(requestedSL);
    p.logMessageCallback=[](sl::LogType,const char* txt){trace("SL: %s",txt);};
    return slCheck(slInit(p),"init");
}
inline bool supported(DXGI_ADAPTER_DESC1& ad,sl::Feature feature){
    sl::AdapterInfo info{};
    info.deviceLUID=(uint8_t*)&ad.AdapterLuid;
    info.deviceLUIDSizeInBytes=sizeof(ad.AdapterLuid);
    auto result=slIsFeatureSupported(feature,info);
    trace("SL feature %u : %s",feature,sl::getResultAsStr(result));
    return result==sl::Result::eOk;
}
