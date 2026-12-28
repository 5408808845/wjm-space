#pragma once
#include "flight.hpp"
#include "gpu.hpp"
namespace wjm {
using namespace DirectX;
using Matrix=XMFLOAT4X4;
using V4=XMFLOAT4;
inline XMVECTOR vector(V v,float w=0){return XMVectorSet((float)v.x,(float)v.y,(float)v.z,w);}
inline V4 v4(V v,float w=0){return V4((float)v.x,(float)v.y,(float)v.z,w);}
inline sl::float3 sl3(V v){return sl::float3((float)v.x,(float)v.y,(float)v.z);}
inline Matrix mat(FXMMATRIX m){Matrix a;XMStoreFloat4x4(&a,m);return a;}
inline sl::float4x4 slMat(FXMMATRIX m){
    sl::float4x4 r;auto a=mat(m);memcpy(&r,&a,sizeof(a));return r;
}
inline XMMATRIX modelMatrix(Basis b){return XMMATRIX(vector(b.r),vector(b.u),vector(b.f),XMVectorSet(0,0,0,1));}
inline float halton(unsigned i,unsigned base){
    float a=0,f=1;while(i){f/=base;a+=float(i%base)*f;i/=base;}return a;
}
inline float ptype(const Body& b,int sys){
    if(!sys&&b.id=="planet-0")return 0;
    static const char* names[]={"lush","ocean","ice","desert","lava","toxic","exotic","iceGiant","gasGiant","barren"};
    for(int i=0;i<10;i++)if(b.type==names[i])return float(i+1);
    return 10;
}
struct PData {V4 centre,previous,data;};
struct alignas(16) Uniforms {
    Matrix hullVP,oldHullVP,directionVP,oldDirectionVP,shadow,model;
    V4 eye,eyeLocal,right,up,front,key,keyColour,stars[2],spectra[2],screen,temporal,engine,scene,bearing;
    PData planets[32];
};
static_assert(sizeof(Uniforms)<=8192);
struct History {
    Camera camera;
    V centre;
    Matrix hull{},direction{};
    double time=0;
    bool valid=false;
    std::array<V,32> planets;
};
struct Projection {
    Uniforms u{};
    History history{};
    sl::Constants c{};
    static constexpr float zNear=.05f,zFar=20000000.f;
    void set(Pilot& p,UINT w,UINT h,UINT fullW,UINT fullH,bool sr,uint32_t step){
        Camera camera=p.camera();
        bool reset=p.resetHistory||!history.valid;
        p.resetHistory=false;
        u={};
        float aspect=float(fullW)/fullH;
        float sy=tanf(float(camera.fov*.5)),sx=sy*aspect;
        float jy=0,jx=0;
        if(sr){
            uint32_t n=unsigned(std::max(8.,round(8.*fullW/w*fullW/w)));
            jx=halton(1+step%n,2)-.5f;jy=halton(1+step%n,3)-.5f;
        }
        V offset=(camera.pos-p.pos)*.001;
        auto& axes=camera.axes;
        auto proj=XMMatrixPerspectiveFovLH((float)camera.fov,aspect,zFar,zNear);
        auto view=XMMatrixLookToLH(vector(offset,1),vector(axes.f),vector(axes.u));
        auto rot=XMMatrixLookToLH(XMVectorZero(),vector(axes.f),vector(axes.u));
        auto model=modelMatrix(p.craft);
        auto dir=rot*proj;
        u.hullVP=mat(model*view*proj);
        u.directionVP=mat(dir);
        u.model=mat(model);
        u.oldHullVP=reset?u.hullVP:history.hull;
        u.oldDirectionVP=reset?u.directionVP:history.direction;
        u.eye=v4(offset);
        u.eyeLocal=v4(p.craft.inverse(offset));
        u.right=v4(axes.r,sx);u.up=v4(axes.u,sy);u.front=v4(axes.f);
        u.screen=V4((float)w,(float)h,(float)fullW,(float)fullH);
        u.temporal=V4(jx,jy,float(fmod(p.time,7200.)),0);
        u.engine=V4(float(p.engine()),float(p.field()),float(p.jumpProgress()),p.mode==Drive::Tunnel?float((p.elapsed+.005)/p.tunnelTime):0);
        u.scene=V4(zNear,zFar,sr?1.f:0.f,float(p.jumpFlash));
        V aim=axes.inverse(p.craft.f);
        u.bearing=V4(.5f+.5f*float(aim.x/std::max(.01,aim.z))/sx,.5f-.5f*float(aim.y/std::max(.01,aim.z))/sy,float(aim.z),p.brakes?1.f:0.f);
        const auto& system=p.system();
        V key=(system.suns[0].pos-camera.pos).norm();
        u.key=v4(key);
        for(size_t i=0;i<system.suns.size();i++){
            auto& sun=system.suns[i];V delta=sun.pos-camera.pos;
            u.stars[i]=v4(delta.norm(),(float)clamp(sun.radius/delta.len(),.001,1.));
            u.spectra[i]=V4(((sun.color>>16)&255)/255.f,((sun.color>>8)&255)/255.f,(sun.color&255)/255.f,1);
        }
        auto& tint=u.spectra[0];
        u.keyColour=V4(.46f+.57f*tint.x,.46f+.57f*tint.y,.46f+.57f*tint.z,1);
        auto sunLocal=p.craft.inverse(key);
        V up=abs(sunLocal.y)>.96?V{0,0,1}:V{0,1,0};
        auto shadowView=XMMatrixLookToLH(vector(sunLocal*10,1),vector(-sunLocal),vector(up));
        u.shadow=mat(shadowView*XMMatrixOrthographicLH(10.8f,10.8f,.2f,20.f));
        uint32_t used=0;
        for(size_t i=0;i<system.planets.size();++i){
            auto& body=system.planets[i];
            V delta=body.pos-camera.pos;
            double dist=delta.len(),radius=body.radius*(body.ring?2.6:1.18);
            auto dirCam=axes.inverse(delta);
            if(radius/dist>.24/h&&dirCam.z+radius>0&&
               std::abs(dirCam.x)<sx*dirCam.z+radius*(1+sx)&&std::abs(dirCam.y)<sy*dirCam.z+radius*(1+sy)){
                V prev=reset?delta:history.planets[i]-history.camera.pos;
                u.planets[used++]={v4(delta*.001,float(body.radius*.001)),v4(prev*.001),
                    V4(ptype(body,p.current),float(body.seed&65535)/65535.f,(float)body.clouds,body.ring?1.f:0.f)};
            }
            history.planets[i]=body.pos;
        }
        std::sort(u.planets,u.planets+used,[](PData a,PData b){
            auto len=[](V4 v){return v.x*v.x+v.y*v.y+v.z*v.z;};return len(a.centre)>len(b.centre);
        });
        u.temporal.w=(float)used;
        auto oldDir=XMLoadFloat4x4(&u.oldDirectionVP);
        const V deltaEye=reset?V{}:(camera.pos-history.camera.pos)*.001;
        auto reproj=XMMatrixInverse(nullptr,dir)*XMMatrixTranslationFromVector(vector(deltaEye))*oldDir;
        c.cameraViewToClip=slMat(proj);c.clipToCameraView=slMat(XMMatrixInverse(nullptr,proj));
        c.clipToLensClip=slMat(XMMatrixIdentity());
        c.clipToPrevClip=slMat(reproj);c.prevClipToClip=slMat(XMMatrixInverse(nullptr,reproj));
        c.cameraPos=sl3(camera.pos*.001);c.cameraRight=sl3(axes.r);c.cameraUp=sl3(axes.u);c.cameraFwd=sl3(axes.f);
        c.cameraNear=zNear;c.cameraFar=zFar;c.cameraFOV=(float)camera.fov;c.cameraAspectRatio=aspect;
        c.jitterOffset=sl::float2(jx,jy);c.mvecScale=sl::float2(1,1);c.cameraPinholeOffset=sl::float2(0,0);
        c.depthInverted=sl::eTrue;c.cameraMotionIncluded=sl::eTrue;c.motionVectors3D=sl::eFalse;
        c.reset=reset?sl::eTrue:sl::eFalse;
        c.orthographicProjection=sl::eFalse;c.motionVectorsDilated=sl::eFalse;c.motionVectorsJittered=sl::eFalse;
        history.camera=camera;history.centre=p.pos;history.hull=u.hullVP;history.direction=u.directionVP;
        history.time=p.time;history.valid=true;
    }
};
}
