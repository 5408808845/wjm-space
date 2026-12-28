#pragma once
#include "interface.hpp"
#include <bcrypt.h>
#include <fstream>
#include <chrono>
#pragma comment(lib,"bcrypt.lib")

namespace direct {
namespace fs=std::filesystem;
struct ShaderCache {
    fs::path path;
    std::atomic<unsigned> hits=0,misses=0,writes=0;
    static std::string hash(const uint8_t* bytes,size_t length) {
        static const BCRYPT_ALG_HANDLE sha=[]{
            BCRYPT_ALG_HANDLE out=nullptr;
            BCryptOpenAlgorithmProvider(&out,BCRYPT_SHA256_ALGORITHM,nullptr,0);
            return out;
        }();
        if(!sha||length>UINT32_MAX)return {};
        uint8_t id[32];
        if(BCryptHash(sha,nullptr,0,const_cast<PUCHAR>(bytes),ULONG(length),id,sizeof(id))<0)return {};
        constexpr char digits[]="0123456789abcdef";
        std::string text(64,'0');
        for(size_t i=0;i<sizeof(id);++i){text[i*2]=digits[id[i]>>4];text[i*2+1]=digits[id[i]&15];}
        return text;
    }
    fs::path key(const uint8_t* bytes,size_t length){
        auto name=hash(bytes,length);
        return name.empty()?fs::path{}:path/(name+".dxil");
    }
    size_t load(size_t keySize,const uint8_t* k,size_t size,uint8_t* value)noexcept {
        try {
            auto file=key(k,keySize);
            if(file.empty())return 0;
            std::ifstream stream(file,std::ios::binary|std::ios::ate);
            if(!stream){++misses;return 0;}
            auto len=stream.tellg();
            if(len<65||len>128ll*1024*1024)return 0;
            auto dataSize=static_cast<size_t>(len)-64;
            if(!value||!size)return dataSize;
            if(size<dataSize)return 0;
            stream.seekg(0);
            std::string check(64,' ');
            stream.read(check.data(),64);
            stream.read(reinterpret_cast<char*>(value),dataSize);
            if(!stream||hash(value,dataSize)!=check)return 0;
            ++hits;return dataSize;
        }catch(...){return 0;}
    }
    void store(size_t keySize,const uint8_t* k,size_t size,const uint8_t* value)noexcept {
        try{
            const auto filename=key(k,keySize);
            if(filename.empty()||!size)return;
            const auto temp=filename.wstring()+L"."+std::to_wstring(GetCurrentProcessId())+L"."+std::to_wstring(GetCurrentThreadId())+L".tmp";
            auto checksum=hash(value,size);
            if(checksum.empty())return;
            std::ofstream stream(fs::path(temp),std::ios::binary|std::ios::trunc);
            if(!stream)return;
            stream.write(checksum.data(),checksum.size());
            stream.write(reinterpret_cast<const char*>(value),size);stream.close();
            if(stream&&MoveFileExW(temp.c_str(),filename.c_str(),MOVEFILE_REPLACE_EXISTING))++writes;
            else DeleteFileW(temp.c_str());
        }catch(...){}
    }
};
constexpr const char* features[]={
    "core-features-and-limits","timestamp-query","indirect-first-instance","depth-clip-control",
    "shader-f16","depth32float-stencil8","texture-compression-bc","texture-compression-bc-sliced-3d",
    "rg11b10ufloat-renderable","bgra8unorm-storage","float32-filterable","float32-blendable",
    "clip-distances","dual-source-blending","subgroups","texture-formats-tier1","texture-formats-tier2",
    "atomic-vec2u-min-max"
};
struct Driver {
    ShaderCache cache;
    std::mutex gate;
    std::vector<std::string> errs;
    std::string lost;
    std::unique_ptr<dawn::native::Instance> instance;
    std::vector<dawn::native::Adapter> cards;
    wgpu::Adapter card;
    wgpu::Device dev;
    wgpu::Queue queue;
    Microsoft::WRL::ComPtr<ID3D12Device> dxDevice;
    Microsoft::WRL::ComPtr<ID3D12CommandQueue> dxQueue;
    uint64_t calls=0,submits=0,pipelines=0;
    // Adjacent passes share a D3D12 submit. Writes issued between two
    // command buffers go into an ordered copy list to preserve the time
    // at which a uniform becomes visible, including repeated shadow views.
    bool batch=false;
    uint64_t submittedLists=0;
    std::vector<CommandBuffer> work;
    CommandEncoder copies;
    void seal(){
        if(copies){work.push_back(copies.Finish());copies=nullptr;}
    }
    void kick(){
        seal();
        if(work.empty())return;
        queue.Submit(work.size(),work.data());++submits;submittedLists+=work.size();work.clear();
    }
    void write(const Buffer& b,uint64_t offset,const void* data,uint64_t size){
        if(batch&&!work.empty()&&size<=4*1024*1024){
            if(!copies)copies=dev.CreateCommandEncoder();
            copies.WriteBuffer(b,offset,data,size);
        }else{
            if(!work.empty())kick();
            queue.WriteBuffer(b,offset,data,size);
        }
    }
    void submit(Obj list){
        seal();
        auto count=list.length();
        for(uint32_t i=0;i<count;i++)work.push_back(handle<CommandBuffer>(list.at(i)));
        if(!batch||work.size()>=40||count==0)kick();
    }
    std::atomic_uint pending=0;
    bool closing=false;
    void error(std::string message){std::lock_guard lock(gate);errs.push_back(std::move(message));}
    void init(const std::string& folder) {
        if(instance)return;
        // Native resource sharing uses Dawn's host-only D3D12 extension.
        // Keep validation and robustness on for all shader code.
        wgpu::InstanceDescriptor descriptor{};
        wgpu::DawnTogglesDescriptor toggles;
        const char *enable[]={"allow_unsafe_apis","allow_experimental_apis"};
        toggles.enabledToggles=enable;toggles.enabledToggleCount=2;
        descriptor.nextInChain=&toggles;
        instance=std::make_unique<dawn::native::Instance>(&descriptor);
        wgpu::RequestAdapterOptions options{};
        options.backendType=BackendType::D3D12;
        options.powerPreference=PowerPreference::HighPerformance;
        cards=instance->EnumerateAdapters(&options);
        for(auto& a:cards){
            Adapter candidate(a.Get());
            AdapterInfo info;candidate.GetInfo(&info);
            if(info.adapterType==AdapterType::CPU||!candidate.HasFeature(FeatureName::SharedTextureMemoryD3D12Resource))continue;
            if(!card||info.vendorID==0x10de){card=candidate;std::swap(cards.front(),a);}
            if(info.vendorID==0x10de)break;
        }
        if(!card)throw std::runtime_error("No supported hardware Direct3D 12 device");
        std::error_code ec;
        cache.path=fs::path(std::u8string_view(reinterpret_cast<const char8_t*>(folder.data()),folder.size()))/"dx12-cache-v2";
        fs::create_directories(cache.path,ec);
        if(ec)cache.path.clear();
    }
    void create(Obj opts){
        if(dev)return;
        auto requested=opts.sub("requiredFeatures");
        std::vector<FeatureName> flags;
        for(uint32_t i=0;i<requested.length();++i){
            auto f=parse<FeatureName>(utf(requested.at(i)));
            if(std::find(flags.begin(),flags.end(),f)==flags.end())flags.push_back(f);
        }
        flags.push_back(FeatureName::SharedTextureMemoryD3D12Resource);
        if(card.HasFeature(FeatureName::SharedFenceDXGISharedHandle))flags.push_back(FeatureName::SharedFenceDXGISharedHandle);
        Limits limits;applyLimits(limits,opts.sub("requiredLimits"));
        DeviceDescriptor desc;
        desc.requiredLimits=&limits;
        desc.requiredFeatureCount=flags.size();desc.requiredFeatures=flags.data();
        WGPUDawnCacheDeviceDescriptor cd=WGPU_DAWN_CACHE_DEVICE_DESCRIPTOR_INIT;
        if(!cache.path.empty()){
            cd.isolationKey={"wjm-space-native-v2",WGPU_STRLEN};
            cd.dawnLoadCacheDataCallbackInfo.callback=[](size_t n,uint8_t const* k,size_t m,uint8_t* v,void* c,void*)->size_t{return static_cast<ShaderCache*>(c)->load(n,k,m,v);};
            cd.dawnStoreCacheDataCallbackInfo.callback=[](size_t n,uint8_t const* k,size_t m,uint8_t const* v,void* c,void*){static_cast<ShaderCache*>(c)->store(n,k,m,v);};
            cd.dawnLoadCacheDataCallbackInfo.userdata1=cd.dawnStoreCacheDataCallbackInfo.userdata1=&cache;
            desc.nextInChain=reinterpret_cast<const ChainedStruct*>(&cd);
        }
        desc.SetUncapturedErrorCallback([](const Device&,ErrorType t,StringView m,Driver* self){
            self->error("D3D12 "+std::to_string(unsigned(t))+": "+utf(m));
        },this);
        desc.SetDeviceLostCallback(CallbackMode::AllowProcessEvents,[](const Device&,DeviceLostReason why,StringView m,Driver* self){
            if(why!=DeviceLostReason::Destroyed){std::lock_guard lock(self->gate);self->lost=utf(m);}
        },this);
        dev=Device::Acquire(cards.front().CreateDevice(&desc));
        if(!dev)throw std::runtime_error("D3D12 CreateDevice failed, check driver or dxcompiler.dll");
        queue=dev.GetQueue();
        dxDevice=dawn::native::d3d12::GetD3D12Device(dev.Get());
        dxQueue=dawn::native::d3d12::GetD3D12CommandQueue(dev.Get());
        if(!dxDevice||!dxQueue)throw std::runtime_error("Native D3D12 command queue unavailable");
    }
    Object describe(Env env,bool device){
        auto result=Object::New(env);
        auto info=Object::New(env);
        AdapterInfo props;card.GetInfo(&props);
        info.Set("vendor",utf(props.vendor));info.Set("architecture",utf(props.architecture));
        info.Set("device",utf(props.device));info.Set("description",utf(props.device));
        info.Set("driver",utf(props.description));info.Set("isFallbackAdapter",false);
        info.Set("vendorID",props.vendorID);info.Set("deviceID",props.deviceID);
        result.Set("info",info);
        Array set=Array::New(env);
        for(auto name:features){
            auto f=parse<FeatureName>(name);
            if(device?dev.HasFeature(f):card.HasFeature(f))set.Set(set.Length(),String::New(env,name));
        }
        result.Set("features",set);
        Limits limits;if(device)dev.GetLimits(&limits);else card.GetLimits(&limits);
        result.Set("limits",limitsObject(env,limits));
        return result;
    }
    Value poll(Env env) {
        if(instance&&!closing)wgpuInstanceProcessEvents(instance->Get());
        std::lock_guard lock(gate);
        if(errs.empty()&&lost.empty())return Number::New(env,pending.load());
        auto result=Object::New(env);auto a=Array::New(env);
        for(auto& err:errs)a.Set(a.Length(),String::New(env,err));
        result.Set("errors",a);result.Set("lost",lost);result.Set("pending",pending.load());
        errs.clear();lost.clear();return result;
    }
    Value stats(Env env){
        auto obj=Object::New(env);
        obj.Set("cacheHits",cache.hits.load());obj.Set("cacheMisses",cache.misses.load());obj.Set("cacheWrites",cache.writes.load());
        obj.Set("calls",double(calls));obj.Set("submits",double(submits));obj.Set("pipelines",double(pipelines));obj.Set("pending",pending.load());
        obj.Set("commandLists",double(submittedLists));
        return obj;
    }
    void close(){
        if(closing)return;
        closing=true;
        kick();
        if(dev)dev.Destroy();
        queue=nullptr;dxQueue.Reset();dxDevice.Reset();
        dev=nullptr;card=nullptr;cards.clear();instance.reset();
    }
};
inline Driver& driver(){static auto* d=new Driver;return *d;}
struct Completion {
    Env env;
    Promise::Deferred event;
    explicit Completion(Env e):env(e),event(Promise::Deferred::New(e)){++driver().pending;}
    void resolve(Value v){--driver().pending;if(!driver().closing)event.Resolve(v);}
    void reject(StringView reason){--driver().pending;if(!driver().closing)event.Reject(Napi::Error::New(env,utf(reason)).Value());}
};
constexpr auto processEvents=CallbackMode::AllowProcessEvents;
}
