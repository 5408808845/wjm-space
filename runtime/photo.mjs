import {ice,muted,white,pale,line,num,ui,clamp} from './ink.mjs';
import {SETTING_DEFS,ASPECT_OPTIONS,PRESETS} from '../engine/src/photo-mode.js';
import {SHOTS,TARGETS} from '../engine/src/flight-shot.js';

const tabs=['lens','light','color','frame','director'],titles=['镜头','光线','色彩','构图','导演'];
const options=(set,value,delta)=>{
  const idx=set.indexOf(value);return set[(Math.max(idx,0)+delta+set.length)%set.length];
};
export class CameraPanel{
  constructor(h){this.h=h;this.index=0;this.hits=[]}
  get pm(){return this.h.live.photoMode}
  tab(n){this.pm.selectTab(tabs[n]);this.index=0}
  async take(clean=false){
    const pm=this.pm;
    try{return await pm.requestCapture({clean,download:true})}
    catch(e){console.warn('Photograph',e.message);this.h.toast('拍摄未完成，等待场景载入后请重试')}
  }
  rows(){
    const p=this.pm,tab=p.activeTab,records=[];
    const turn=(def,delta)=>{
      const val=p.settings[def.key];
      if(def.kind==='toggle')p.setSettings({[def.key]:!val});
      else if(def.kind==='segment')p.setSettings({[def.key]:options(def.options.map(x=>x.value),val,delta)});
      else p.setSettings({[def.key]:Number((val+delta*def.step*(def.key==='time'?8:1)).toFixed(4))});
    };
    if(tab==='color')records.push(['预设',PRESETS.find(s=>s.id===p.preset)?.label||'自定义',dir=>p.applyPreset(options(PRESETS.map(s=>s.id),p.preset,dir))]);
    for(const def of SETTING_DEFS){
      if(tab!==def.tab)continue;
      if(def.key==='time'&&!p.host.timeAvailable?.())continue;
      if(def.key==='showPlayer'&&!p.host.hasPlayer?.())continue;
      if(def.key==='showShip'&&!p.host.hasShip?.())continue;
      const v=p.settings[def.key];
      records.push([def.label,def.format?.(v,{timeLabel:p._timeLabel})??String(v),dir=>turn(def,dir),
        def.range?(v-def.range[0])/(def.range[1]-def.range[0]):null]);
    }
    if(tab==='director'){
      if(!this.h.live.carrier.active){
        const choose=(field,choices,dir)=>{
          p.director.set({...p.shot,[field]:options(Object.keys(choices),p.shot[field],dir),phase:0,tripod:{}});
          p.setSettings({showShip:p.shot.mode!=='landmark'&&p.host.hasShip()});p.host.cut?.();
        };
        records.push(['机位',SHOTS[p.shot.mode],dir=>choose('mode',SHOTS,dir)],['参照物',TARGETS[p.shot.target],dir=>choose('target',TARGETS,dir)]);
        records.push(['追踪拍摄','启动',()=>p.host.track?.()]);
      }
      if(p.host.canArm?.())records.push(['闪电快门',p.armed?'等待闪电':'开启',()=>{p.armed=!p.armed}]);
      records.push(['无水印拍摄','快门',()=>this.take(true)],['重置相机','R',()=>p.resetCamera()]);
    }
    return records;
  }
  key(code,pressed,repeat){
    if(!pressed)return false;
    const p=this.pm;
    if(['Enter','NumpadEnter','KeyF'].includes(code)){if(!repeat)this.take();return true}
    if(/^Digit[1-5]$/.test(code)){this.tab(Number(code.at(-1))-1);return true}
    if(code==='KeyP'){if(!repeat)p.host.onExit();return true}
    if(code==='Tab'){this.tab((tabs.indexOf(p.activeTab)+1)%5);return true}
    if(!code.startsWith('Arrow'))return false;
    const r=this.rows(),dir=['ArrowDown','ArrowRight'].includes(code)?1:-1;
    this.index=clamp(this.index,0,r.length-1);
    if(code==='ArrowUp'||code==='ArrowDown')this.index=(this.index+dir+r.length)%r.length;
    else r[this.index]?.[2]?.(dir);
    return true;
  }
  pointer(type,button,x,y,dx,dy,buttons){
    const p=this.pm;
    const hit=p.uiHidden?null:this.hits.find(r=>x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.height);
    if(type==='move'&&!buttons&&hit?.row!=null)this.index=hit.row;
    if(type==='down')this.down=hit;
    if(type==='up'){
      if(hit&&this.down&&hit.id===this.down.id)hit.run(x<hit.x+hit.w*.46||button===2?-1:1);
      this.down=null;return true;
    }
    if(type==='wheel'){
      if(hit?.row!=null)hit.run(dy<0?1:-1);
      else p.setSettings({fov:p.rig.fov+Math.sign(dy)*2});
    }
    if(type==='move'&&buttons&&!this.down){
      if(buttons&1)p.rig.look(dx,dy,innerHeight);
      if(buttons&2)p.rig.pan(dx,dy);
    }
    return true;
  }
  paint(){
    const h=this.h,p=this.pm,{W,H,cx,cy}=h;
    this.hits=[];
    const ratio=ASPECT_OPTIONS.find(o=>o.key===p.settings.aspect)?.ratio||W/H;
    const w=Math.min(W,H*ratio),height=w/ratio,x=cx-w/2,y=cy-height/2;
    if(x>0){h.rect(0,0,x,H,'#000');h.rect(W-x,0,x,H,'#000')}
    if(y>0){h.rect(0,0,W,y,'#000');h.rect(0,H-y,W,y,'#000')}
    if(p.uiHidden)return;
    const grid='rgba(202,234,255,.5)';
    if(p.settings.grid==='diagonal'){
      h.bar(x,y,W-x,H-y,grid);h.bar(x,H-y,W-x,y,grid);
    }else if(p.settings.grid!=='none'){
      for(const t of p.settings.grid==='thirds'?[1/3,2/3]:[.5]){
        h.bar(x+w*t,y,x+w*t,H-y,grid);h.bar(x,y+height*t,W-x,y+height*t,grid);
      }
    }
    const records=this.rows(),left=W-424,top=121;
    h.gradient(0,0,W,160,['rgba(4,10,18,.73)','rgba(4,10,18,0)'],true);
    h.shadow(3);h.mark(63,63,.74);h.text('摄影模式',104,52,22,white,'left',ui,600);
    h.text([p.host.context().system,p.host.context().body].filter(Boolean).join('   /   '),104,81,16,pale);
    h.shadow(0);
    h.rect(left-10,34,401,105+records.length*53,'rgba(1,11,20,.86)');
    for(let i=0;i<5;i++){
      const xx=left+i*76,active=p.activeTab===tabs[i];
      h.text((i+1)+' '+titles[i],xx+38,76,16,active?white:muted,'center');
      h.bar(xx+3,100,xx+74,100,active?ice:line,active?2:1);
      this.hits.push({id:'t'+i,x:xx,y:50,w:75,height:51,run:()=>this.tab(i)});
    }
    this.index=clamp(this.index,0,records.length-1);
    records.forEach(([label,value,run,progress],i)=>{
      const yy=top+i*53,hot=this.index===i;
      if(hot)h.rect(left,yy-1,380,48,'rgba(126,226,253,.14)');
      h.text(label,left+13,yy+20,16,hot?white:pale);
      h.text(value,left+363,yy+21,16,ice,'right',ui,500,195);
      if(progress!=null)h.progress(left+12,yy+44,350,progress,ice,1.8);
      this.hits.push({id:'r'+i,x:left,y:yy,w:379,height:48,run,row:i});
    });
    h.gradient(0,H-126,W,126,['rgba(1,10,21,0)','rgba(1,10,21,.85)'],true);
    h.text('WASD 移动    ·    Q / E 升降    ·    拖动转向    ·    滚轮变焦    ·    ↑ ↓ 选择    ·    ← → 调节    ·    H 隐藏    ·    Esc 返回',38,H-49,16,pale,'left',ui,400,W-365);
    h.rect(W-280,H-78,232,52,ice);h.text(p._captureBusy?'正在拍摄':'拍摄    /    Enter',W-164,H-52,18,'#092035','center',ui,600);
    this.hits.push({id:'take',x:W-280,y:H-78,w:232,height:52,run:()=>this.take()});
  }
}
