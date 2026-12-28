#pragma once
#include "interop.hpp"

namespace direct {
struct Display {
    wjm::GPU gpu;
    wjm::Upscaler dl;
    SharedImage scene,motion,depth,upscaled,output;
    wjm::Image hudless,ui;
    ComPtr<ID3D12RootSignature> root;
    wjm::Pipeline copy,blend;
    ComPtr<IWICImagingFactory> wic;
    unsigned index=0,quality=1,requested=1;
    bool initialized=false,midFrame=false,reset=true,imageReady=false,stationary=false,
         pendingFrame=false,uiReady=false,changing=false,debug=false;
    unsigned interopFrames=0,emptyFrames=0;
    double lastTiming=0,baseRate=0,presentRate=0;
    uint64_t lastIndex=0,lastPresents=0;
    SceneInfo last{};
    void programs(){
        D3D12_DESCRIPTOR_RANGE table{};
        table.RangeType=D3D12_DESCRIPTOR_RANGE_TYPE_SRV;table.NumDescriptors=2;
        D3D12_ROOT_PARAMETER binding{};
        binding.ParameterType=D3D12_ROOT_PARAMETER_TYPE_DESCRIPTOR_TABLE;binding.DescriptorTable={1,&table};
        binding.ShaderVisibility=D3D12_SHADER_VISIBILITY_PIXEL;
        D3D12_ROOT_SIGNATURE_DESC rootDesc{};rootDesc.NumParameters=1;rootDesc.pParameters=&binding;
        ComPtr<ID3DBlob> data,err;
        DX(D3D12SerializeRootSignature(&rootDesc,D3D_ROOT_SIGNATURE_VERSION_1,&data,&err));
        DX(gpu.device->CreateRootSignature(0,data->GetBufferPointer(),data->GetBufferSize(),IID_PPV_ARGS(&root)));
        auto vs=wjm::bytes("data/dx12/screenVS.cso");
        auto build=[&](const char* file,wjm::Pipeline& pipeline){
            auto ps=wjm::bytes(file);
            D3D12_GRAPHICS_PIPELINE_STATE_DESC p{};p.pRootSignature=root.Get();
            p.VS={vs.data(),vs.size()};p.PS={ps.data(),ps.size()};
            p.RasterizerState.FillMode=D3D12_FILL_MODE_SOLID;p.RasterizerState.CullMode=D3D12_CULL_MODE_NONE;
            p.RasterizerState.DepthClipEnable=TRUE;p.BlendState.RenderTarget[0].RenderTargetWriteMask=D3D12_COLOR_WRITE_ENABLE_ALL;
            p.SampleMask=UINT_MAX;p.SampleDesc.Count=1;p.PrimitiveTopologyType=D3D12_PRIMITIVE_TOPOLOGY_TYPE_TRIANGLE;
            p.NumRenderTargets=1;p.RTVFormats[0]=wjm::SDR;
            DX(gpu.device->CreateGraphicsPipelineState(&p,IID_PPV_ARGS(&pipeline)));
        };
        build("data/dx12/scenePS.cso",copy);build("data/dx12/combinePS.cso",blend);
    }
    void allocate(){
        const auto w=gpu.width,h=gpu.height;
        dl.configure(quality,w,h);
        unsigned iw=dl.inputW,ih=dl.inputH;
        scene.allocate(gpu,iw,ih,wjm::HDR,"WJM linear scene",-1,5);
        depth.allocate(gpu,iw,ih,DXGI_FORMAT_R32_FLOAT,"WJM visible depth",-1,6);
        motion.allocate(gpu,iw,ih,wjm::MOTION,"WJM temporal motion",-1,7);
        upscaled.allocate(gpu,w,h,wjm::HDR,"WJM reconstructed scene",-1,-1,true);
        output.allocate(gpu,w,h,DXGI_FORMAT_B8G8R8A8_UNORM,"WJM graded scene",0,4);
        ui=gpu.tex(w,h,wjm::SDR,1);
        hudless=gpu.tex(w,h,wjm::SDR,2,3);
        gpu.prepareCpuHUD();
        dl.setFrameGeneration(requested);
        imageReady=uiReady=stationary=false;reset=true;last=SceneInfo::stationary(w,h);
        trace("[%.2fs] Native presentation %ux%u / scene %ux%u / DX12 shared GPU memory",wjm::runtime(),w,h,iw,ih);
    }
    void init(Obj settings){
        if(initialized)return;
        auto& d=driver();auto& win=window();
        if(!win.hwnd||!d.dxQueue)throw std::runtime_error("Window and scene device must precede presentation");
        auto log=wjm::wide(settings.text("log"));
        if(!log.empty())_wfopen_s(&gameLog,log.c_str(),L"wt");
        debug=settings.flag("debug");
        quality=settings.u("quality",1);requested=settings.u("frames",1);
        CoInitializeEx(nullptr,COINIT_MULTITHREADED);
        DX(CoCreateInstance(CLSID_WICImagingFactory,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&wic)));
        trace("wjm-space Windows x64 | same-queue D3D12 renderer | HWND=%p",win.hwnd);
        gpu.create(win.hwnd,settings.u("width",win.w),settings.u("height",win.h),false,d.dxDevice.Get(),d.dxQueue.Get());
        DX(gpu.cmd()->Close());
        dl.fgDepth=DXGI_FORMAT_R32_FLOAT;dl.fgUI=wjm::SDR;dl.init(gpu);
        programs();allocate();initialized=true;
        lastTiming=wjm::runtime();
    }
    void resize(Obj settings){
        if(!initialized||midFrame)throw std::runtime_error("Display resize during render");
        auto width=settings.u("width",gpu.width),height=settings.u("height",gpu.height);
        auto q=settings.u("quality",quality),fg=settings.u("frames",requested);
        if(width<8||height<8)return;
        requested=fg;
        if(width==gpu.width&&height==gpu.height&&q==quality){
            dl.setFrameGeneration(fg);return;
        }
        gpu.flush();dl.free();gpu.flush();
        quality=q;gpu.resize(width,height);allocate();pendingFrame=false;
    }
    void begin(){
        if(pendingFrame||midFrame)return;
        dl.begin(index+1);pendingFrame=true;
    }
    void fromEngine(const Texture& src,SharedImage& dst){
        auto& d=driver();
        auto cmd=d.dev.CreateCommandEncoder();dst.copy(cmd,src,true);
        auto commands=cmd.Finish();d.queue.Submit(1,&commands);dst.end();
    }
    bool resolve(const CallbackInfo& args){
        if(!initialized||midFrame)return false;
        auto& d=driver();
        auto& color=handle<Texture>(args[1]);auto& velocity=handle<Texture>(args[2]);auto& z=handle<Texture>(args[3]);
        if(color.GetWidth()!=dl.inputW||color.GetHeight()!=dl.inputH){
            trace("Skipped mismatched dimensions %ux%u / %ux%u",color.GetWidth(),color.GetHeight(),dl.inputW,dl.inputH);
            reset=true;return false;
        }
        begin();auto cmd=d.dev.CreateCommandEncoder();
        if(dl.quality)scene.copy(cmd,color,true);
        depth.copy(cmd,z,true);motion.copy(cmd,velocity,true);
        auto commands=cmd.Finish();d.queue.Submit(1,&commands);
        if(dl.quality)scene.end();
        depth.end();motion.end();
        last=SceneInfo::from(args[5]);
        auto constants=last.build(reset||stationary);reset=false;stationary=false;
        gpu.start(index);auto* c=gpu.cmd();
        dl.submit(constants);pendingFrame=false;midFrame=true;
        depth.image.set(c,wjm::SRVREAD);motion.image.set(c,wjm::SRVREAD);
        if(dl.quality){scene.image.set(c,wjm::SRVREAD);upscaled.image.set(c,wjm::UAV);}
        const bool resolved=dl.evaluate(c,depth.image,motion.image,scene.image,upscaled.image);
        if(dl.quality){scene.common(c);upscaled.common(c);}
        // The same native command queue gives ordering across the resampler
        // and the remaining glare, tone-mapping and grading passes.
        gpu.submit();
        depth.image.state=motion.image.state=D3D12_RESOURCE_STATE_COMMON;
        if(resolved){
            auto to=d.dev.CreateCommandEncoder();
            upscaled.copy(to,handle<Texture>(args[4]),false);
            auto finished=to.Finish();d.queue.Submit(1,&finished);upscaled.end();
        }
        DX(c->Reset(gpu.active().memory.Get(),nullptr));
        ++interopFrames;
        return resolved;
    }
    void clear(SharedImage& target,float v=0){
        static const D3D12_RECT* noRects=nullptr;
        auto cmd=gpu.cmd();target.image.set(cmd,wjm::TARGET);
        float col[4]={v,v,v,v};
        cmd->ClearRenderTargetView(target.image.view,col,0,noRects);
    }
    void idle(){
        begin();gpu.start(index);
        auto cmd=gpu.cmd();
        auto info=SceneInfo::stationary(gpu.width,gpu.height);
        auto constants=info.build(!stationary||reset);dl.submit(constants);
        pendingFrame=false;reset=false;stationary=true;midFrame=true;
        clear(depth);clear(motion);
        depth.image.set(cmd,wjm::SRVREAD);motion.image.set(cmd,wjm::SRVREAD);
        if(dl.fg&&dl.token){
            auto depthTag=wjm::Upscaler::ref(depth.image);auto vectorTag=wjm::Upscaler::ref(motion.image);
            sl::Extent size{0,0,dl.inputW,dl.inputH};
            sl::ResourceTag tags[]={
                {&depthTag,sl::kBufferTypeDepth,sl::ResourceLifecycle::eValidUntilPresent,&size},
                {&vectorTag,sl::kBufferTypeMotionVectors,sl::ResourceLifecycle::eValidUntilPresent,&size}
            };
            slCheck(slSetTagForFrame(*dl.token,dl.vp,tags,2,cmd),"paused frame");
        }
        ++emptyFrames;
    }
    void interfaceUpload(Value pixels){
        if(!known(pixels)&&uiReady)return;
        auto* dst=gpu.active().pixels;
        if(!known(pixels))memset(dst,0,size_t(gpu.uiStride)*gpu.height);
        else{
            Bytes src(pixels);
            if(src.size!=size_t(gpu.width)*gpu.height*4)throw std::runtime_error("Wrong UI extent");
            if(gpu.uiStride==4*gpu.width)memcpy(dst,src.ptr,src.size);
            else for(UINT row=0;row<gpu.height;++row)memcpy(dst+size_t(row)*gpu.uiStride,src.ptr+size_t(row)*gpu.width*4,size_t(gpu.width)*4);
        }
        gpu.uploadUI(ui,wjm::SDR);uiReady=true;
    }
    void draw(wjm::Image& to,wjm::Pipeline& pipeline){
        auto cmd=gpu.cmd();
        to.set(cmd,wjm::TARGET);cmd->OMSetRenderTargets(1,&to.view,FALSE,nullptr);
        ID3D12DescriptorHeap* tables[]={gpu.srv.heap.Get()};
        cmd->SetDescriptorHeaps(1,tables);cmd->SetGraphicsRootSignature(root.Get());
        cmd->SetGraphicsRootDescriptorTable(0,gpu.srv.heap->GetGPUDescriptorHandleForHeapStart());
        gpu.rect(gpu.width,gpu.height);cmd->SetPipelineState(pipeline.Get());
        cmd->IASetPrimitiveTopology(D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
        cmd->DrawInstanced(3,1,0,0);
    }
    void present(Value color,Value overlay,const std::wstring& capture){
        if(!initialized)return;
        if(!midFrame)idle();
        auto cmd=gpu.cmd();
        if(known(color)){
            auto& src=handle<Texture>(color);
            if(src.GetWidth()==gpu.width&&src.GetHeight()==gpu.height){
                fromEngine(src,output);imageReady=true;
            }
        }
        if(!imageReady){clear(output);imageReady=true;}
        output.image.set(cmd,wjm::SRVREAD);
        interfaceUpload(overlay);
        draw(hudless,copy);hudless.set(cmd,wjm::SRVREAD);
        draw(gpu.target(),blend);
        dl.tagPresentation(cmd,hudless,ui);
        wjm::Res memory;
        if(!capture.empty())memory=gpu.capture();
        gpu.target().set(cmd,wjm::PRESENT);
        gpu.submit();dl.present(gpu);
        output.image.state=depth.image.state=motion.image.state=D3D12_RESOURCE_STATE_COMMON;
        midFrame=false;++index;window().hasImage=true;
        if(memory)gpu.writeCapture(wic.Get(),memory,capture);
        if(debug&&(index%60==0||index<5))gpu.diagnostics();
        const double t=wjm::runtime(),delta=t-lastTiming;
        if(delta>.5){
            baseRate=(index-lastIndex)/delta;presentRate=(dl.actuallyPresented-lastPresents)/delta;
            lastIndex=index;lastPresents=dl.actuallyPresented;lastTiming=t;
        }
        if(index==1||index%300==0)trace("[%.2fs] frame=%u SR=%llu FG=%llu present=%llu extra=%llu",t,index,dl.evaluations,dl.fgChecks,dl.actuallyPresented,dl.extraFrames);
    }
    Object state(Env env){
        auto out=Object::New(env);
        out.Set("width",gpu.width);out.Set("height",gpu.height);out.Set("sceneWidth",dl.inputW);out.Set("sceneHeight",dl.inputH);
        out.Set("quality",dl.quality);out.Set("srSupported",dl.srSupported);out.Set("reflex",dl.reflex);
        out.Set("fgSupported",dl.fgSupported);out.Set("fg",dl.currentFG);out.Set("maxFG",dl.choice.extra);out.Set("dynamic",dl.choice.dynamic);
        out.Set("status",unsigned(dl.state.status));out.Set("badFrames",dl.badFrames);out.Set("failed",dl.failed);
        out.Set("frame",index);out.Set("resolves",interopFrames);out.Set("static",emptyFrames);
        out.Set("evaluations",double(dl.evaluations));out.Set("presents",double(dl.actuallyPresented));out.Set("generated",double(dl.extraFrames));
        out.Set("fps",baseRate);out.Set("displayFPS",presentRate);out.Set("name",wjm::utf8(gpu.description.Description));
        return out;
    }
    void close(){
        if(!initialized)return;
        initialized=false;
        trace("Done frames=%u world=%u static=%u DLSS=%llu FG=%llu presents=%llu extra=%llu",
            index,interopFrames,emptyFrames,dl.evaluations,dl.fgChecks,dl.actuallyPresented,dl.extraFrames);
        gpu.flush();dl.free();gpu.releaseSwap();gpu.diagnostics();
        output.reset();scene.reset();depth.reset();motion.reset();upscaled.reset();
        if(gpu.sl){slShutdown();gpu.sl=false;}
        std::lock_guard guard(traceGate);
        if(gameLog){fclose(gameLog);gameLog=nullptr;}
    }
};
inline Display& display(){static auto* value=new Display;return *value;}
inline Value screen(const CallbackInfo& a){
    return safe(a,[&]()->Value{
        auto& view=display();Env env=a.Env();
        if(!driver().work.empty()&&uint(a[0])!=4)driver().kick();
        switch(uint(a[0])){
        case 0:view.init(Obj(a[1]));return view.state(env);
        case 1:view.begin();break;
        case 2:return Napi::Boolean::New(env,view.resolve(a));
        case 3:view.present(a[1],a[2],wjm::wide(utf(a[3])));break;
        case 4:return view.state(env);
        case 5:view.resize(Obj(a[1]));return view.state(env);
        case 6:view.close();break;
        case 7:view.reset=true;break;
        }
        return env.Undefined();
    });
}
}
