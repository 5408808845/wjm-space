import {readGraphicsSettings,writeGraphicsSettings,graphicsRestartNeeded,sanitizeGraphicsSettings} from '../engine/src/graphics-settings.js';

const tiers={auto:'自动',performance:'性能',balanced:'均衡',high:'高',ultra:'极高'};
const steps=['auto','performance','balanced','high','ultra'];
function advance(items,now,dir){
  return items[(Math.max(0,items.indexOf(now))+dir+items.length)%items.length];
}
const choices=(label,map,value,set)=>[label,map[value],dir=>set(advance(Object.keys(map),value,dir))];
const toggle=(label,v,set)=>[label,v?'开':'关',()=>set(!v)];

export class WorldSettings{
  constructor(h){this.h=h;this.pending=readGraphicsSettings()}
  get live(){return this.h.live?.graphics}
  get reboot(){return !!this.live&&graphicsRestartNeeded(this.live.settings,this.pending)}
  apply(diff){
    const h=this.h;
    this.pending=writeGraphicsSettings({...this.pending,...diff});
    if(this.reboot){
      h.toast('已保存画质设置   ·   下次启动游戏时生效',2300);
    }else{
      h.live.ui.cb.onApplyGraphics(this.pending);
      h.toast('画面设置已应用',1150);
    }
    h.changed=true;
  }
  rows(page){
    const h=this.h,p=this.pending,to=page=>()=>h.enter(page);
    const back=['返回','Esc',to(page==='detail'?'graphics':'settings')];
    const detail=(label,key)=>{
      const current=p.overrides[key]||'auto';
      return [label,current==='auto'?'跟随预设':tiers[current],dir=>{
        const next=advance(steps,current,dir);
        // The preset is already represented by "follow". Skip the duplicate
        // level, or turning the selector could get stuck at high / low.
        const v=next!=='auto'&&next===p.quality?advance(steps,next,dir):next;
        this.apply({overrides:{...p.overrides,[key]:v}});
      }];
    };
    const effect=(label,key)=>{
      const val=p.overrides[key]??(p.quality==='auto'?this.live?.tier!=='performance':p.quality!=='performance');
      return toggle(label,val,v=>this.apply({overrides:{...p.overrides,[key]:v}}));
    };
    if(page==='detail')return [
      detail('地形精度','terrain'),detail('植被层次','lod'),detail('树木密度','trees'),
      detail('树木视距','treeReach'),detail('灌木密度','shrubs'),detail('草地密度','grass'),
      detail('草木视距','reach'),detail('岩石细节','rocks'),back];
    if(page==='graphics')return [
      choices('场景预设',tiers,p.quality,quality=>this.apply({quality,overrides:{}})),
      detail('体积云','clouds'),detail('太阳阴影','shadows'),detail('阴影视距','shadowRange'),
      detail('间接光照','lighting'),detail('屏幕空间反射','reflections'),
      effect('环境光遮蔽','ao'),effect('辉光','bloom'),
      ['地形与植被','详细设置',to('detail')],
      ['画面锐度',p.sharpness+'%',dir=>this.apply({sharpness:Math.max(0,Math.min(100,p.sharpness+5*dir))})],
      toggle('云层高精度采样',globalThis.wjm.fullClouds,v=>{
        globalThis.wjm.setClouds(v);
        h.toast(v?'极高体积云将使用高精度采样，帧率可能下降':'体积云已恢复时序采样',2000);
        h.changed=true;
      }),
      toggle('DLSS 联动云采样',globalThis.wjm.linkClouds,v=>{
        globalThis.wjm.setLinkClouds(v);
        h.toast(v?'均衡与性能档减少体积云采样，高精度模式优先':'体积云采样只跟随场景预设',2300);
        h.changed=true;
      }),
      ['恢复场景默认设置','自动',()=>{globalThis.wjm.setClouds(false);globalThis.wjm.setLinkClouds(true);this.apply(sanitizeGraphicsSettings())}],
      ...(this.reboot?[['重启并应用画质','返回标题',to('restart')]]:[]),back];
    const {game,controls,audio}=h.prefs.get(),write=(group,key)=>val=>h.setting(group,key,val);
    const scale=(label,group,key,source,step=5)=>[label,source[key]+'%',dir=>write(group,key)(source[key]+dir*step)];
    if(page==='game')return [
      choices('操作提示',{auto:'自动',always:'始终显示',off:'关闭'},game.hints,write('game','hints')),
      toggle('自动保存',game.autosave,write('game','autosave')),
      toggle('减弱闪电',game.dimLightning,write('game','dimLightning')),
      toggle('巨行星脱离辅助',game.giantExit,write('game','giantExit')),
      scale('音效音量','audio','sfx',audio),scale('界面音量','audio','ui',audio),
      toggle('失去焦点时静音',audio.muteUnfocused,write('audio','muteUnfocused')),
      scale('手柄视角灵敏度','controls','gamepadLook',controls),
      scale('手柄飞行转向','controls','padSteer',controls),
      scale('摇杆死区','controls','padDeadzone',controls,1),back];
    return [];
  }
}
