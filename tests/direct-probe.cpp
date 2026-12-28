#include <windows.h>
#include <dawn/native/D3D12Backend.h>
#include <dawn/native/DawnNative.h>
#include <dawn/webgpu_cpp.h>
#include <cstdio>
int main(){
    wgpu::InstanceDescriptor id{};
    wgpu::DawnTogglesDescriptor toggles;
    const char *enable[]={"allow_unsafe_apis","allow_experimental_apis"};
    toggles.enabledToggles=enable;toggles.enabledToggleCount=2;
    id.nextInChain=&toggles;
    dawn::native::Instance instance(&id);
    wgpu::RequestAdapterOptions options;
    options.backendType=wgpu::BackendType::D3D12;
    options.powerPreference=wgpu::PowerPreference::HighPerformance;
    auto devices=instance.EnumerateAdapters(&options);
    for(auto& a:devices) {
        wgpu::Adapter adapter(a.Get());
        wgpu::AdapterInfo info;
        adapter.GetInfo(&info);
        auto fmt=wgpu::FeatureName::SharedTextureMemoryD3D12Resource;
        printf("D3D12: %.*s, %.*s, shareable %d\n",(int)info.device.length,info.device.data,(int)info.description.length,info.description.data,int(bool(adapter.HasFeature(fmt))));
        if(!adapter.HasFeature(fmt))fmt=wgpu::FeatureName::SharedTextureMemoryDXGISharedHandle;
        printf("  DXGI %d, SM 6/fp16 %d\n",int(bool(adapter.HasFeature(wgpu::FeatureName::SharedTextureMemoryDXGISharedHandle))),int(bool(adapter.HasFeature(wgpu::FeatureName::ShaderF16))));
        if(!adapter.HasFeature(fmt))continue;
        wgpu::DeviceDescriptor d;d.requiredFeatures=&fmt;d.requiredFeatureCount=1;
        auto device=wgpu::Device::Acquire(a.CreateDevice(&d));
        if(!device)return 2;
        auto native=dawn::native::d3d12::GetD3D12Device(device.Get());
        auto queue=dawn::native::d3d12::GetD3D12CommandQueue(device.Get());
        printf("ID3D12Device %p, ID3D12CommandQueue %p\n",native.Get(),queue.Get());
        device.Destroy();
        return native&&queue?0:3;
    }
    return 1;
}
