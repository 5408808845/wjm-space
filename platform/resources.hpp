#pragma once
#include "device.hpp"

namespace direct {
inline Value allocate(const CallbackInfo& info,unsigned op) {
    Env env=info.Env();auto& d=driver();auto& dev=d.dev;
    Obj input(info[1]);StableStrings keep;
    switch(op){
    case 10:{
        BufferDescriptor b;b.label=keep.field(input);
        b.usage=BufferUsage(input.size("usage"));b.size=input.size("size");b.mappedAtCreation=input.flag("mappedAtCreation");
        return wrap(env,dev.CreateBuffer(&b));
    }
    case 11:{
        TextureDescriptor t;t.label=keep.field(input);t.size=extent(input.sub("size"));
        t.format=input.get<TextureFormat>("format");t.usage=TextureUsage(input.size("usage"));
        t.dimension=input.get("dimension",TextureDimension::e2D);
        t.sampleCount=input.u("sampleCount",1);t.mipLevelCount=input.u("mipLevelCount",1);
        auto types=formats(input.sub("viewFormats"));t.viewFormatCount=types.size();t.viewFormats=types.data();
        return wrap(env,dev.CreateTexture(&t));
    }
    case 12:{
        auto& texture=handle<Texture>(info[2]);
        if(!input.valid())return wrap(env,texture.CreateView());
        TextureViewDescriptor v;v.label=keep.field(input);
        v.format=input.get<TextureFormat>("format");v.dimension=input.get<TextureViewDimension>("dimension");
        v.aspect=input.get("aspect",TextureAspect::All);v.usage=TextureUsage(input.size("usage"));
        v.baseArrayLayer=input.u("baseArrayLayer");v.arrayLayerCount=input.u("arrayLayerCount",kArrayLayerCountUndefined);
        v.baseMipLevel=input.u("baseMipLevel");v.mipLevelCount=input.u("mipLevelCount",kMipLevelCountUndefined);
        return wrap(env,texture.CreateView(&v));
    }
    case 13:{
        SamplerDescriptor s;s.label=keep.field(input);
        s.compare=input.get<CompareFunction>("compare");
        s.addressModeU=input.get("addressModeU",AddressMode::ClampToEdge);
        s.addressModeV=input.get("addressModeV",AddressMode::ClampToEdge);
        s.addressModeW=input.get("addressModeW",AddressMode::ClampToEdge);
        s.magFilter=input.get("magFilter",FilterMode::Nearest);s.minFilter=input.get("minFilter",FilterMode::Nearest);
        s.mipmapFilter=input.get("mipmapFilter",MipmapFilterMode::Nearest);s.maxAnisotropy=uint16_t(input.u("maxAnisotropy",1));
        s.lodMinClamp=float(input.number("lodMinClamp"));s.lodMaxClamp=float(input.number("lodMaxClamp",32));
        return wrap(env,dev.CreateSampler(&s));
    }
    case 14:{
        BindGroupLayoutDescriptor l;l.label=keep.field(input);
        auto entries=input.sub("entries");std::vector<BindGroupLayoutEntry> bindings(entries.length());
        for(uint32_t i=0;i<bindings.size();++i){
            Obj entry(entries.at(i));auto& b=bindings[i];
            b.binding=entry.u("binding");b.visibility=ShaderStage(entry.u("visibility"));
            if(auto buffer=entry.sub("buffer");buffer.valid()){
                b.buffer.type=buffer.get("type",BufferBindingType::Uniform);
                b.buffer.minBindingSize=buffer.size("minBindingSize");
                b.buffer.hasDynamicOffset=buffer.flag("hasDynamicOffset");
            }else if(auto sampler=entry.sub("sampler");sampler.valid()){
                b.sampler.type=sampler.get("type",SamplerBindingType::Filtering);
            }else if(auto texture=entry.sub("texture");texture.valid()){
                b.texture.sampleType=texture.get("sampleType",TextureSampleType::Float);
                b.texture.viewDimension=texture.get("viewDimension",TextureViewDimension::e2D);
                b.texture.multisampled=texture.flag("multisampled");
            }else if(auto storage=entry.sub("storageTexture");storage.valid()){
                b.storageTexture.access=storage.get("access",StorageTextureAccess::WriteOnly);
                b.storageTexture.viewDimension=storage.get("viewDimension",TextureViewDimension::e2D);
                b.storageTexture.format=storage.get<TextureFormat>("format");
            }else throw std::runtime_error("Empty binding layout");
        }
        l.entryCount=bindings.size();l.entries=bindings.data();
        return wrap(env,dev.CreateBindGroupLayout(&l));
    }
    case 15:{
        BindGroupDescriptor b;b.label=keep.field(input);b.layout=handle<BindGroupLayout>(input["layout"]);
        auto entries=input.sub("entries");std::vector<BindGroupEntry> values(entries.length());
        for(uint32_t i=0;i<values.size();++i){
            Obj entry(entries.at(i));auto& r=values[i];
            r.binding=entry.u("binding");
            auto resource=entry["resource"];Obj view(resource);
            if(view.present("buffer")){
                r.buffer=handle<Buffer>(view["buffer"]);r.offset=view.size("offset");r.size=view.size("size",kWholeSize);
            }else{
                auto* item=opaque(resource);
                if(auto* s=dynamic_cast<Wrapped<Sampler>*>(item))r.sampler=s->ref;
                else if(auto* t=dynamic_cast<Wrapped<TextureView>*>(item))r.textureView=t->ref;
                else if(auto* tex=dynamic_cast<Wrapped<Texture>*>(item))r.textureView=tex->ref.CreateView();
                else if(auto* buf=dynamic_cast<Wrapped<Buffer>*>(item))r.buffer=buf->ref;
                else throw std::runtime_error("Unknown shader binding at "+std::to_string(r.binding));
            }
        }
        b.entryCount=values.size();b.entries=values.data();
        return wrap(env,dev.CreateBindGroup(&b));
    }
    case 16:{
        PipelineLayoutDescriptor layout;layout.label=keep.field(input);
        auto groups=handles<BindGroupLayout>(input.sub("bindGroupLayouts"));
        layout.bindGroupLayoutCount=groups.size();layout.bindGroupLayouts=groups.data();
        return wrap(env,dev.CreatePipelineLayout(&layout));
    }
    case 17:{
        ShaderSourceWGSL wgsl;wgsl.code=keep.field(input,"code");
        ShaderModuleDescriptor module;module.nextInChain=&wgsl;module.label=keep.field(input);
        return wrap(env,dev.CreateShaderModule(&module));
    }
    case 18:{
        QuerySetDescriptor query;query.label=keep.field(input);
        query.type=input.get<QueryType>("type");query.count=input.u("count");
        return wrap(env,dev.CreateQuerySet(&query));
    }
    case 19:{
        CommandEncoderDescriptor cmd;cmd.label=keep.field(input);
        return wrap(env,dev.CreateCommandEncoder(&cmd));
    }
    default:throw std::runtime_error("Unknown resource type");
    }
}
inline Value transfer(const CallbackInfo& info,unsigned op) {
    Env env=info.Env();auto& d=driver();auto& dev=d.dev;
    switch(op){
    case 23:{
        uint32_t index=uint(info[2]);
        if(auto* render=dynamic_cast<Wrapped<RenderPipeline>*>(opaque(info[1])))return wrap(env,render->ref.GetBindGroupLayout(index));
        return wrap(env,handle<ComputePipeline>(info[1]).GetBindGroupLayout(index));
    }
    case 24:handle<QuerySet>(info[1]).Destroy();break;
    case 25:handle<Buffer>(info[1]).Destroy();break;
    case 26:handle<Texture>(info[1]).Destroy();break;
    case 27:handle<Buffer>(info[1]).Unmap();break;
    case 28:{
        auto& buffer=handle<Buffer>(info[1]);auto completion=std::make_shared<Completion>(env);
        auto future=completion->event.Promise();
        buffer.MapAsync(MapMode(uint(info[2])),bigint(info[3]),bigint(info[4],kWholeMapSize),processEvents,
            [completion](MapAsyncStatus status,StringView reason){
                if(driver().closing)return;
                HandleScope scope(completion->env);
                if(status==MapAsyncStatus::Success)completion->resolve(completion->env.Undefined());
                else completion->reject(reason);
            });
        return future;
    }
    case 29:{
        auto& buffer=handle<Buffer>(info[1]);size_t off=bigint(info[2]),size=bigint(info[3]);
        void* ptr=boolean(info[4])?const_cast<void*>(buffer.GetConstMappedRange(off,size)):buffer.GetMappedRange(off,size);
        if(!ptr)throw std::runtime_error("Invalid mapped range");
        return Napi::ArrayBuffer::New(env,ptr,size);
    }
    case 30:{
        auto completion=std::make_shared<Completion>(env);auto future=completion->event.Promise();
        handle<ShaderModule>(info[1]).GetCompilationInfo(processEvents,[completion](CompilationInfoRequestStatus,CompilationInfo const* stats){
            if(driver().closing)return;
            Env e=completion->env;HandleScope scope(e);auto result=Object::New(e);auto items=Array::New(e);
            if(stats)for(uint32_t i=0;i<stats->messageCount;++i){
                const auto& m=stats->messages[i];auto item=Object::New(e);
                item.Set("message",utf(m.message));item.Set("lineNum",double(m.lineNum));item.Set("linePos",double(m.linePos));
                item.Set("offset",double(m.offset));item.Set("length",double(m.length));
                item.Set("type",m.type==CompilationMessageType::Error?"error":m.type==CompilationMessageType::Warning?"warning":"info");
                items.Set(i,item);
            }
            result.Set("messages",items);completion->resolve(result);
        });
        return future;
    }
    case 31:dev.PushErrorScope(parse<ErrorFilter>(utf(info[1])));break;
    case 32:{
        auto completion=std::make_shared<Completion>(env);auto future=completion->event.Promise();
        dev.PopErrorScope(processEvents,[completion](PopErrorScopeStatus status,ErrorType type,StringView message){
            if(driver().closing)return;
            auto e=completion->env;HandleScope scope(e);
            if(status!=PopErrorScopeStatus::Success)completion->reject(message);
            else if(type==ErrorType::NoError)completion->resolve(e.Null());
            else completion->resolve(Napi::Error::New(e,utf(message)).Value());
        });
        return future;
    }
    case 33:{
        Bytes source(info[3]);const uint64_t offset=bigint(info[4]),size=bigint(info[5],source.size-offset);
        d.write(handle<Buffer>(info[1]),bigint(info[2]),source.range(offset,size),size);
        break;
    }
    case 34:{
        auto dest=texCopy(Obj(info[1]));Bytes src(info[2]);auto layout=copyLayout(Obj(info[3]));auto dimensions=extent(Obj(info[4]));
        d.queue.WriteTexture(&dest,src.ptr,src.size,&layout,&dimensions);break;
    }
    case 35:{
        d.submit(Obj(info[1]));break;
    }
    case 36:{
        auto completion=std::make_shared<Completion>(env);auto future=completion->event.Promise();
        d.queue.OnSubmittedWorkDone(processEvents,[completion](QueueWorkDoneStatus status,StringView m){
            if(driver().closing)return;
            auto e=completion->env;HandleScope scope(e);
            if(status==QueueWorkDoneStatus::Success)completion->resolve(e.Undefined());
            else completion->reject(m);
        });
        return future;
    }
    case 37:info[1].As<Napi::ArrayBuffer>().Detach();break;
    default:throw std::runtime_error("Unknown transfer request");
    }
    return ok(env);
}
}
