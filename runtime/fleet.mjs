// Inspect the actual hulls on the same Direct3D device, using the same
// renderer and swapchain as flight. No second window or GL context.
import {ice,line,muted,white,pale,num,ui,clamp} from './ink.mjs';
const views=[['概览',-46,25],['侧面',-90,0],['俯视',-90,89.99],['舰尾',180,0],['仰视',-90,-89.99]];
const rad=Math.PI/180;
export class HangarDesk{
  constructor(hud){this.h=hud;this.yaw=-46;this.pitch=25;this.reset()}
  reset(i=0){
    this.preset=i;this.yaw=views[i][1];this.pitch=views[i][2];
    this.zoom=1;this.panX=this.panY=0;this.dirty=true;
  }
  open(owner,inspectionModel){
    this.owner=owner;this.index=0;
    const {h}=this,T=h.api._THREE;
    this.T=T;this.drag=null;this.hits=[];this.hover=-1;
    this.scene??=new T.Scene();
    this.camera??=new T.PerspectiveCamera(29,1,.2,600);
    if(!this.models){
      this.models=[];this.scene.background=new T.Color(0x071522);
      this.scene.add(new T.HemisphereLight(0xd5eeff,0x465674,1.45));
      const light=(color,power,x,y,z)=>{
        const lamp=new T.DirectionalLight(color,power);
        lamp.position.set(x,y,z);this.scene.add(lamp);
      };
      light(0xffecd6,4.1,-12,45,-23);
      light(0xbedfff,4.7,14,6,29);
      light(0x92baff,1.65,-9,-16,10);
      const ship=owner.ships[0],small=inspectionModel(ship.ext);
      this.models.push(this.add(small.root,small.size,ship.def.name,ship.def.klass,ship.def.reg));
    }
    this.addCarrier();this.select(0);
    this.h.changed=true;
  }
  add(root,size,name,type,reg){
    const T=this.T;
    const holder=new T.Group();
    holder.add(root);holder.scale.setScalar(35/Math.max(size.x,size.y,size.z));
    this.scene.add(holder);
    return {holder,size,name,type,reg};
  }
  addCarrier(){
    for(const ship of this.h.live.carrier?.members??[]){
      if(ship.hull&&!this.models.some(m=>m.reg===ship.hull.reg))this.addFlagship(ship.hull);
    }
  }
  addFlagship(c){
    const T=this.T,cap=new T.Group();
    for(const part of c.group.children){
      if(!part.isMesh)continue;
      const m=part.material;
      const copy=new T.MeshStandardMaterial({
        map:m.map,roughnessMap:m.roughnessMap,metalnessMap:m.metalnessMap,normalMap:m.normalMap,
        color:m.color,roughness:m.roughness,metalness:m.metalness,
        emissiveMap:m.map,emissive:m.emissiveIntensity&&m.emissive.getHex()?m.emissive:0x222833,
        emissiveIntensity:m.emissive.getHex()?m.emissiveIntensity:.32
      });
      // Separate draw range for the viewer, same immutable GPU buffers.
      const geometry=new T.BufferGeometry();
      geometry.setIndex(part.geometry.index);
      for(const [attr,data] of Object.entries(part.geometry.attributes))geometry.setAttribute(attr,data);
      geometry.boundingSphere=part.geometry.boundingSphere;
      cap.add(new T.Mesh(geometry,copy));
    }
    const dims=c.model;cap.visible=true;
    this.models.push(this.add(cap,new T.Vector3(dims.beam,dims.height,dims.length),c.name,'超级航母',c.reg));
  }
  select(i){
    this.addCarrier();
    this.index=(i+this.models.length)%this.models.length;
    for(const [j,m] of this.models.entries())m.holder.visible=j===this.index;
    this.reset();
  }
  close(){
    this.drag=null;this.h.changed=true;
    this.h.display.invalidate();
  }
  key(code,pressed,repeat){
    if(!pressed)return true;
    if(code==='Escape'&&!repeat){this.owner.close();return true}
    if(code==='ArrowLeft'||code==='ArrowRight')this.select(this.index+(code==='ArrowLeft'?-1:1));
    if(code==='KeyQ')this.reset();
    if(/^Digit[1-5]$/.test(code))this.reset(Number(code.at(-1))-1);
    if(code==='Equal'||code==='Minus')this.zoom=clamp(this.zoom*(code==='Equal'?1.15:.87),.55,6);
    this.dirty=true;return true;
  }
  pointer(type,button,x,y,dx,dy,buttons){
    const hit=this.hits?.findIndex(r=>x>=r.x&&x<=r.x+r.w&&Math.abs(y-r.y)<24)??-1;
    if(type==='wheel'){this.zoom=clamp(this.zoom*Math.exp(-dy*.001),.55,6);this.dirty=true}
    if(type==='down'){this.drag={button,x,y,hit}}
    if(type==='up'){
      if(this.drag?.hit===hit&&hit!==-1)this.hits[hit].run();
      this.drag=null;
    }
    if(type==='move'&&this.drag&&this.drag.hit<0&&buttons){
      if(this.drag.button===0){this.yaw-=dx*.36;this.pitch=clamp(this.pitch+dy*.36,-89.99,89.99);this.preset=-1}
      else{this.panX=clamp(this.panX-dx/this.h.W,-.65,.65);this.panY=clamp(this.panY-dy/this.h.H,-.65,.65)}
      this.dirty=true;
    }
    if(this.hover!==hit){this.hover=hit;this.dirty=true}
    return true;
  }
  drawModel(){
    const {scene,camera,zoom}=this,h=this.h;
    const renderer=h.api._renderer;
    const prev=renderer.getRenderTarget();
    const oldTone=renderer.toneMapping,oldExposure=renderer.toneMappingExposure;
    const aspect=h.W/h.H;
    const a=this.yaw*rad,b=this.pitch*rad;
    camera.position.set(Math.sin(a)*Math.cos(b),Math.sin(b),-Math.cos(a)*Math.cos(b)).multiplyScalar(59);
    camera.up.set(-Math.sin(a)*Math.sin(b),Math.cos(b),Math.cos(a)*Math.sin(b));
    camera.lookAt(0,0,0);
    camera.zoom=Math.min(1.01,aspect*.63)*zoom;
    camera.setViewOffset(aspect,1,(this.panX-.088)*aspect,this.panY,aspect,1);
    camera.updateProjectionMatrix();
    try{
      renderer.toneMapping=this.T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
      renderer.setRenderTarget(null);renderer.render(scene,camera);
    }finally{
      renderer.setRenderTarget(prev);renderer.toneMapping=oldTone;renderer.toneMappingExposure=oldExposure;
    }
  }
  paint(){
    const h=this.h,{W,H}=h;
    this.hits=[];const current=this.models[this.index];
    this.drawModel();
    h.gradient(0,0,438,H,['rgba(2,10,18,.99)','rgba(3,13,25,.86)','rgba(3,12,20,0)']);
    h.gradient(0,H-158,W,158,['rgba(3,12,20,0)','rgba(2,9,16,.97)'],true);
    h.mark(73,65,.79);h.track('FLEET   /   '+(this.index+1)+' OF '+this.models.length,114,66,17,ice,2.7);
    h.text('飞船档案',54,168,35,white,'left',ui,600);
    const button=(label,x,y,w,active,run)=>{
      const i=this.hits.length;
      this.hits.push({x,y,w,run});
      const hot=i===this.hover||active;
      if(hot)h.rect(x,y-23,w,46,'rgba(111,219,255,.14)');
      h.stroke(x,y-23,w,46,hot?ice:line);h.text(label,x+w/2,y,17,hot?ice:pale,'center');
    };
    for(const [i,m] of this.models.entries())button(m.name,51,229+55*i,245,this.index===i,()=>this.select(i));
    button('关闭    Esc',W-206,63,162,false,()=>this.owner.close());
    h.text(current.reg,54,401,18,ice,'left',num);
    h.text(current.type,54,441,23,white,'left',ui,600,249);
    h.bar(53,480,307,480,line);
    ['舰长','舰宽','舰高'].forEach((label,i)=>{
      h.text(label,54,519+i*47,17,muted);
      const v=[current.size.z,current.size.x,current.size.y][i];
      h.text((v>=1000?(v*.001).toFixed(3)+' km':v.toFixed(2)+' m'),305,519+i*47,18,white,'right',num);
    });
    for(const [i,v] of views.entries())button((i+1)+'    '+v[0],h.cx-306+126*i,H-100,114,i===this.preset,()=>this.reset(i));
    h.text('← → 切换飞船      拖动旋转      右键平移      滚轮缩放      Q 复位',h.cx,H-42,16,pale,'center');
    this.dirty=false;
  }
}
