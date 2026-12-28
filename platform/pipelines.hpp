#pragma once
#include "resources.hpp"
namespace direct {
inline StencilFaceState stencil(Obj o){
    StencilFaceState s;
    s.compare=o.get("compare",CompareFunction::Always);s.failOp=o.get("failOp",StencilOperation::Keep);
    s.depthFailOp=o.get("depthFailOp",StencilOperation::Keep);s.passOp=o.get("passOp",StencilOperation::Keep);return s;
}
inline BlendComponent blend(Obj o){
    BlendComponent b;b.srcFactor=o.get("srcFactor",BlendFactor::One);b.dstFactor=o.get("dstFactor",BlendFactor::Zero);
    b.operation=o.get("operation",BlendOperation::Add);return b;
}
struct Stage {
    std::vector<ConstantEntry> constants;
    template<class T>void init(T& s,Obj opts,StableStrings& names){
        s.module=handle<ShaderModule>(opts["module"]);s.entryPoint=names.field(opts,"entryPoint");
        auto c=opts.sub("constants");
        if(c.valid()){
            const auto props=c.data.GetPropertyNames();
            constants.resize(props.Length());
            for(uint32_t i=0;i<props.Length();++i){
                const auto key=props.Get(i);auto& item=constants[i];
                item.key=names.keep(utf(key));item.value=numeric(c.data.Get(key));
            }
            s.constantCount=constants.size();s.constants=constants.data();
        }
    }
};
template<class T>inline auto pipelineReady(std::shared_ptr<Completion> completion){
    return [completion](CreatePipelineAsyncStatus status,T pipeline,StringView msg){
        if(driver().closing)return;
        Env env=completion->env;HandleScope scope(env);
        if(status==CreatePipelineAsyncStatus::Success)completion->resolve(wrap(env,std::move(pipeline)));
        else completion->reject(msg);
    };
}
inline Value makePipeline(const CallbackInfo& info,unsigned op) {
    Env env=info.Env();auto& d=driver();auto& dev=d.dev;
    Obj input(info[1]);const bool async=boolean(info[2]);StableStrings text;
    if(op==22){
        RenderBundleEncoderDescriptor b;b.label=text.field(input);
        auto colorFormats=formats(input.sub("colorFormats"));
        b.colorFormatCount=colorFormats.size();b.colorFormats=colorFormats.data();
        b.depthStencilFormat=input.get<TextureFormat>("depthStencilFormat");
        b.sampleCount=input.u("sampleCount",1);b.depthReadOnly=input.flag("depthReadOnly");
        b.stencilReadOnly=input.flag("stencilReadOnly");
        return wrap(env,dev.CreateRenderBundleEncoder(&b));
    }
    auto layout=optional<PipelineLayout>(input["layout"]);
    ++d.pipelines;
    if(op==20){
        ComputePipelineDescriptor p;p.label=text.field(input);p.layout=layout;
        Stage stage;stage.init(p.compute,input.sub("compute"),text);
        if(!async)return wrap(env,dev.CreateComputePipeline(&p));
        auto done=std::make_shared<Completion>(env);auto promise=done->event.Promise();
        dev.CreateComputePipelineAsync(&p,processEvents,pipelineReady<ComputePipeline>(done));
        return promise;
    }
    RenderPipelineDescriptor p;
    p.label=text.field(input);p.layout=layout;
    Stage vs,fs;auto vertex=input.sub("vertex");
    vs.init(p.vertex,vertex,text);
    auto buffers=vertex.sub("buffers");
    std::vector<VertexBufferLayout> slots(buffers.length());
    std::vector<std::vector<VertexAttribute>> attrs(slots.size());
    for(uint32_t i=0;i<slots.size();++i){
        Obj v(buffers.at(i));if(!v.valid())continue;
        auto& slot=slots[i];slot.stepMode=v.get("stepMode",VertexStepMode::Vertex);slot.arrayStride=v.size("arrayStride");
        auto attributes=v.sub("attributes");auto& values=attrs[i];values.resize(attributes.length());
        for(uint32_t j=0;j<values.size();++j){
            auto& a=values[j];Obj attr(attributes.at(j));a.format=attr.get<VertexFormat>("format");
            a.offset=attr.size("offset");a.shaderLocation=attr.u("shaderLocation");
        }
        slot.attributeCount=values.size();slot.attributes=values.data();
    }
    p.vertex.bufferCount=slots.size();p.vertex.buffers=slots.data();
    auto prim=input.sub("primitive");
    p.primitive.topology=prim.get("topology",PrimitiveTopology::TriangleList);
    p.primitive.frontFace=prim.get("frontFace",FrontFace::CCW);
    p.primitive.cullMode=prim.get("cullMode",CullMode::None);
    p.primitive.stripIndexFormat=prim.get<IndexFormat>("stripIndexFormat");
    p.primitive.unclippedDepth=prim.flag("unclippedDepth");
    DepthStencilState depth;
    if(auto z=input.sub("depthStencil");z.valid()){
        depth.format=z.get<TextureFormat>("format");depth.depthCompare=z.get<CompareFunction>("depthCompare");
        if(z.present("depthWriteEnabled"))depth.depthWriteEnabled=z.flag("depthWriteEnabled");
        depth.stencilFront=stencil(z.sub("stencilFront"));depth.stencilBack=stencil(z.sub("stencilBack"));
        depth.stencilReadMask=z.u("stencilReadMask",UINT32_MAX);depth.stencilWriteMask=z.u("stencilWriteMask",UINT32_MAX);
        depth.depthBias=int32_t(z.number("depthBias"));depth.depthBiasSlopeScale=float(z.number("depthBiasSlopeScale"));
        depth.depthBiasClamp=float(z.number("depthBiasClamp"));p.depthStencil=&depth;
    }
    if(auto ms=input.sub("multisample");ms.valid()){
        p.multisample.count=ms.u("count",1);p.multisample.mask=ms.u("mask",UINT32_MAX);
        p.multisample.alphaToCoverageEnabled=ms.flag("alphaToCoverageEnabled");
    }
    FragmentState fragment;
    std::vector<ColorTargetState> targets;
    std::vector<BlendState> blends;
    if(auto f=input.sub("fragment");f.valid()){
        fs.init(fragment,f,text);
        auto attachments=f.sub("targets");
        targets.resize(attachments.length());blends.resize(targets.size());
        for(uint32_t i=0;i<targets.size();++i){
            Obj surface(attachments.at(i));if(!surface.valid())continue;
            targets[i].format=surface.get<TextureFormat>("format");targets[i].writeMask=ColorWriteMask(surface.u("writeMask",15));
            if(auto b=surface.sub("blend");b.valid()){
                blends[i].color=blend(b.sub("color"));blends[i].alpha=blend(b.sub("alpha"));targets[i].blend=&blends[i];
            }
        }
        fragment.targetCount=targets.size();fragment.targets=targets.data();p.fragment=&fragment;
    }
    if(!async)return wrap(env,dev.CreateRenderPipeline(&p));
    auto done=std::make_shared<Completion>(env);auto promise=done->event.Promise();
    dev.CreateRenderPipelineAsync(&p,processEvents,pipelineReady<RenderPipeline>(done));
    return promise;
}
}
