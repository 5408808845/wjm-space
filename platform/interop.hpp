#pragma once
#include "window.hpp"
#undef near
#undef far
#undef small
#include "streamline.hpp"

namespace direct {
// These dedicated resources belong to the same ID3D12Device as the scene.
// Access boundaries are ordered on its DIRECT queue. The textures permit
// simultaneous access and decay back to COMMON at each submission. No CPU
// readback, process sharing or extra graphics device is needed.
struct SharedImage {
    wjm::Image image;
    SharedTextureMemory memory;
    Texture texture;
    void reset(){
        if(texture)texture.Destroy();
        texture=nullptr;memory=nullptr;image=wjm::Image{};
    }
    void allocate(wjm::GPU& gpu,UINT width,UINT height,DXGI_FORMAT format,const char* name,int srv=-1,int rtv=-1,bool uav=false) {
        auto& d=driver();reset();image.w=width;image.h=height;
        D3D12_HEAP_PROPERTIES heap{};heap.Type=D3D12_HEAP_TYPE_DEFAULT;heap.CreationNodeMask=heap.VisibleNodeMask=1;
        D3D12_RESOURCE_DESC desc{};
        desc.Dimension=D3D12_RESOURCE_DIMENSION_TEXTURE2D;
        desc.Width=width;desc.Height=height;desc.DepthOrArraySize=1;desc.MipLevels=1;desc.SampleDesc.Count=1;
        desc.Format=format;desc.Flags=D3D12_RESOURCE_FLAG_ALLOW_SIMULTANEOUS_ACCESS;
        if(uav)desc.Flags|=D3D12_RESOURCE_FLAG_ALLOW_UNORDERED_ACCESS;
        if(rtv>=0)desc.Flags|=D3D12_RESOURCE_FLAG_ALLOW_RENDER_TARGET;
        DX(gpu.device->CreateCommittedResource(&heap,D3D12_HEAP_FLAG_NONE,&desc,D3D12_RESOURCE_STATE_COMMON,nullptr,IID_PPV_ARGS(&image.res)));
        image.res->SetName(wjm::wide(name).c_str());
        if(srv>=0)gpu.device->CreateShaderResourceView(image.res.Get(),nullptr,gpu.srv.at(srv));
        if(rtv>=0){
            image.view=gpu.rtv.at(rtv);
            gpu.device->CreateRenderTargetView(image.res.Get(),nullptr,image.view);
        }
        dawn::native::d3d12::SharedTextureMemoryD3D12ResourceDescriptor native;
        native.resource=image.res;
        SharedTextureMemoryDescriptor share;
        share.label=name;share.nextInChain=&native;
        memory=d.dev.ImportSharedTextureMemory(&share);
        if(!memory)throw std::runtime_error(std::string("D3D12 texture import failed: ")+name);
        SharedTextureMemoryProperties properties;
        if(memory.GetProperties(&properties)!=Status::Success||properties.size.width!=width||properties.size.height!=height)
            throw std::runtime_error(std::string("Unsupported native shared texture: ")+name);
        TextureDescriptor view;view.label=name;view.size=properties.size;view.format=properties.format;
        view.usage=TextureUsage::CopyDst|TextureUsage::CopySrc;
        texture=memory.CreateTexture(&view);
        if(!texture)throw std::runtime_error("D3D12 view allocation failed");
    }
    void begin(bool valid){
        SharedTextureMemoryBeginAccessDescriptor desc;desc.initialized=valid;
        if(memory.BeginAccess(texture,&desc)!=Status::Success)throw std::runtime_error("Direct3D texture acquisition failed");
    }
    void end(){
        SharedTextureMemoryEndAccessState state;
        if(memory.EndAccess(texture,&state)!=Status::Success)throw std::runtime_error("Direct3D texture publication failed");
        image.state=D3D12_RESOURCE_STATE_COMMON;
    }
    void copy(const CommandEncoder& encoder,Texture other,bool input){
        if(other.GetWidth()!=image.w||other.GetHeight()!=image.h||other.GetFormat()!=texture.GetFormat())
            throw std::runtime_error("D3D12 size or format mismatch: "+std::to_string(other.GetWidth())+"x"+std::to_string(other.GetHeight())+
                " fmt="+std::to_string(unsigned(other.GetFormat()))+" expected "+std::to_string(image.w)+"x"+std::to_string(image.h)+
                " fmt="+std::to_string(unsigned(texture.GetFormat())));
        begin(!input);
        TexelCopyTextureInfo from,to;from.texture=input?other:texture;to.texture=input?texture:other;
        Extent3D size{image.w,image.h,1};encoder.CopyTextureToTexture(&from,&to,&size);
    }
    void common(wjm::Cmd* cmd){image.set(cmd,D3D12_RESOURCE_STATE_COMMON);}
};
struct SceneInfo {
    // Packed doubles preserve camera-relative transformations at planetary distances.
    double clip[16],clipToPrevious[16],camera[16],origin[3];
    double nearZ,farZ,fov,aspect,jitterX,jitterY,reset;
    static constexpr int dimension=58;
    static DirectX::XMMATRIX convert(const double* source){
        DirectX::XMFLOAT4X4 m;
        for(int j=0;j<16;j++)(&m._11)[j]=float(source[j]);
        return DirectX::XMLoadFloat4x4(&m);
    }
    sl::Constants build(bool invalidate)const{
        using namespace DirectX;
        sl::Constants c{};
        const auto p=convert(clip);
        const auto prior=convert(clipToPrevious);
        c.cameraViewToClip=wjm::slMat(p);c.clipToCameraView=wjm::slMat(XMMatrixInverse(nullptr,p));
        c.clipToLensClip=wjm::slMat(XMMatrixIdentity());
        c.clipToPrevClip=wjm::slMat(prior);c.prevClipToClip=wjm::slMat(XMMatrixInverse(nullptr,prior));
        c.cameraPos=sl::float3(float(origin[0]),float(origin[1]),float(origin[2]));
        c.cameraRight=sl::float3(float(camera[0]),float(camera[1]),float(camera[2]));
        c.cameraUp=sl::float3(float(camera[4]),float(camera[5]),float(camera[6]));
        c.cameraFwd=sl::float3(float(-camera[8]),float(-camera[9]),float(-camera[10]));
        c.cameraNear=float(nearZ);c.cameraFar=float(farZ);c.cameraFOV=float(fov);c.cameraAspectRatio=float(aspect);
        c.jitterOffset=sl::float2(float(jitterX),float(jitterY));
        c.mvecScale=sl::float2(1.f,1.f);c.cameraPinholeOffset=sl::float2(0,0);
        c.depthInverted=sl::eTrue;c.cameraMotionIncluded=sl::eTrue;c.motionVectors3D=sl::eFalse;
        c.reset=(reset!=0||invalidate)?sl::eTrue:sl::eFalse;
        c.orthographicProjection=sl::eFalse;c.motionVectorsDilated=sl::eFalse;c.motionVectorsJittered=sl::eFalse;
        return c;
    }
    static SceneInfo from(Value view){
        static_assert(sizeof(SceneInfo)==dimension*sizeof(double));
        Bytes data(view);SceneInfo info{};
        if(data.size!=sizeof(info))throw std::runtime_error("Invalid camera state");
        memcpy(&info,data.ptr,sizeof(info));return info;
    }
    static SceneInfo stationary(unsigned width,unsigned height){
        using namespace DirectX;
        SceneInfo info{};info.aspect=double(width)/height;info.nearZ=.1;info.farZ=10000000.;info.fov=1.;
        auto p=wjm::mat(XMMatrixPerspectiveFovRH(1,float(info.aspect),float(info.farZ),float(info.nearZ)));
        for(unsigned i=0;i<16;++i){
            info.clip[i]=(&p._11)[i];
            info.clipToPrevious[i]=info.camera[i]=i%5==0?1:0;
        }
        return info;
    }
};
}
