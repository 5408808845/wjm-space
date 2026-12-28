import {native} from './dx12.mjs';

const names={
  8:'Backspace',9:'Tab',13:'Enter',19:'Pause',20:'CapsLock',27:'Escape',32:'Space',
  33:'PageUp',34:'PageDown',35:'End',36:'Home',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown',
  45:'Insert',46:'Delete',91:'MetaLeft',92:'MetaRight',106:'NumpadMultiply',107:'NumpadAdd',109:'NumpadSubtract',110:'NumpadDecimal',111:'NumpadDivide',
  144:'NumLock',145:'ScrollLock',160:'ShiftLeft',161:'ShiftRight',162:'ControlLeft',163:'ControlRight',164:'AltLeft',165:'AltRight',
  186:'Semicolon',187:'Equal',188:'Comma',189:'Minus',190:'Period',191:'Slash',192:'Backquote',219:'BracketLeft',220:'Backslash',221:'BracketRight',222:'Quote'
};
const glyphs={Space:' ',ControlLeft:'Control',ControlRight:'Control',ShiftLeft:'Shift',ShiftRight:'Shift',AltLeft:'Alt',AltRight:'Alt',Semicolon:';',Equal:'=',Comma:',',Minus:'-',Period:'.',Slash:'/',Backquote:'\x60',BracketLeft:'[',Backslash:'\\',BracketRight:']',Quote:"'"};
function codeOf(vk,extended){
  if(vk>=65&&vk<=90)return 'Key'+String.fromCharCode(vk);
  if(vk>=48&&vk<=57)return 'Digit'+(vk-48);
  if(vk>=96&&vk<=105)return 'Numpad'+(vk-96);
  if(vk>=112&&vk<=135)return 'F'+(vk-111);
  if(vk===13&&extended)return 'NumpadEnter';
  return names[vk];
}
const bit=[1,4,2,8,16];
const flags=mod=>({bubbles:true,composed:true,cancelable:true,shiftKey:!!(mod&1),ctrlKey:!!(mod&2),altKey:!!(mod&4)});
export class Input {
  constructor(context,display,hud,{exit,hidden=false}){
    Object.assign(this,{context,display,hud,exit,hidden});
    const {win,doc}=context;
    this.win=win;this.doc=doc;
    this.x=win.innerWidth/2;this.y=win.innerHeight/2;
    this.down=0;this.lastPad=0;this.pollGamepad=0;
    this.lastClick=0;this.focus=true;this.keys=new Set();
    this.nextResize=0;this.pendingSize=null;
    this.gamepads=[null,null,null,null];
    win.navigator.getGamepads=()=>this.gamepads;
    this.tick=()=>this.pump();
    this.timer=setInterval(this.tick,9).unref();
    display.receive=this.tick;
  }
  pad(){
    const now=performance.now();
    if(this.pollGamepad>now)return;
    const raw=native.desktop(6);
    this.pollGamepad=now+(raw?8:600);
    if(!raw){this.gamepads[0]=null;return}
    const buttons=[4096,8192,16384,32768,256,512,0,0,32,16,64,128,1,2,4,8,1024].map((mask,i)=>{
      const value=i===6||i===7?raw[i-5]/255:Number(!!(raw[0]&mask));
      return {value,pressed:value>.4,touched:value>.1};
    });
    const scale=x=>Math.max(-1,x/32767);
    const controller={connected:true,mapping:'standard',id:'XInput',index:0,timestamp:now,
      axes:[scale(raw[3]),scale(-raw[4]),scale(raw[5]),scale(-raw[6])],buttons};
    this.gamepads[0]=controller;
    if(this.hud.capturesKeys?.()){
      const toggles=[[4096,'Enter'],[8192,'Escape'],[1,'ArrowUp'],[2,'ArrowDown'],[4,'ArrowLeft'],[8,'ArrowRight']];
      for(const [mask,code] of toggles)if(raw[0]&mask&&!(this.lastPad&mask))this.hud.key?.(code,true,false,0);
      this.gamepads[0]=null;
    }
    this.lastPad=raw[0];
  }
  key(vk,pressed,repeat=false,mod=0,extended=false){
    const code=codeOf(vk,extended);
    if(!code)return;
    if(pressed)this.keys.add(code);else this.keys.delete(code);
    if(code==='F11'){
      if(pressed&&!repeat)this.context.fullscreen(this.doc.fullscreenElement?null:this.doc.documentElement);
      return;
    }
    if(this.hud.key?.(code,pressed,repeat,mod))return;
    let key=glyphs[code]??code;
    if(code.startsWith('Key'))key=mod&1?code.slice(-1):code.slice(-1).toLowerCase();
    if(code.startsWith('Digit'))key=code.slice(-1);
    const event=new this.win.KeyboardEvent(pressed?'keydown':'keyup',{...flags(mod),code,key,repeat:!!repeat,location:extended?2:0});
    const target=this.doc.pointerLockElement||this.doc.body;
    target.dispatchEvent(event);
  }
  pointer(type,button,x,y,dx=0,dy=0,mod=0){
    const win=this.win;
    const pressed=type==='down',released=type==='up';
    if(pressed)this.down|=bit[button];
    if(released)this.down&=~bit[button];
    if(this.doc.pointerLockElement){x=win.innerWidth/2;y=win.innerHeight/2}
    this.x=x;this.y=y;
    if(this.hud.pointer?.(type,button,x,y,dx,dy,this.down,mod))return;
    const init={...flags(mod),clientX:x,clientY:y,screenX:x,screenY:y,movementX:dx,movementY:dy,buttons:this.down,
      button,pointerId:1,pointerType:'mouse',isPrimary:true,view:win};
    const canvas=this.doc.pointerLockElement||this.win.NMS?._renderer?.domElement||this.doc.body;
    if(type==='wheel'){
      canvas.dispatchEvent(new win.WheelEvent('wheel',{...init,deltaX:0,deltaY:dy,deltaMode:0}));
      return;
    }
    canvas.dispatchEvent(new win.PointerEvent('pointer'+type,init));
    canvas.dispatchEvent(new win.MouseEvent('mouse'+type,init));
    if(pressed)this.origin=[x,y,performance.now()];
    if(released&&button===0&&this.origin&&Math.hypot(x-this.origin[0],y-this.origin[1])<7){
      const now=performance.now();
      canvas.dispatchEvent(new win.MouseEvent('click',{...init,detail:1}));
      if(now-this.lastClick<320)canvas.dispatchEvent(new win.MouseEvent('dblclick',{...init,detail:2}));
      this.lastClick=now;this.origin=null;
    }
  }
  deactivate(){
    this.down=0;this.keys.clear();
    this.win.dispatchEvent(new this.win.Event('blur'));
    this.context.lock(null);
    this.hud.blur?.();
  }
  pump(){
    if(this.closed)return;
    const packet=native.desktop(1);
    if(packet.quit){this.exit();return}
    const ev=packet.events;
    for(let i=0;i<ev.length;i+=6){
      const type=ev[i],a=ev[i+1],b=ev[i+2],c=ev[i+3],d=ev[i+4],mod=ev[i+5];
      if(type===1||type===2)this.key(a,type===1,type===1&&!!c,mod,!!d);
      if(type===3)this.pointer('move',0,this.x,this.y,a,b,mod);
      if(type===4)this.pointer('move',0,a,b,a-this.x,b-this.y,mod);
      if(type===5||type===6)this.pointer(type===5?'down':'up',a,b,c,0,0,mod);
      if(type===7)this.pointer('wheel',0,b,c,0,a,mod);
      if(type===8&&a>=320&&b>=240){
        this.pendingSize=[a,b];this.nextResize=performance.now()+90;
      }
      if(type===9&&!this.hidden){
        this.focus=!!a;
        if(a)this.win.dispatchEvent(new this.win.Event('focus'));
        else this.deactivate();
      }
      if(type===10&&!this.hidden){
        if(this.doc.hidden!==!!a){
          this.doc.hidden=!!a;this.doc.visibilityState=a?'hidden':'visible';
          this.doc.dispatchEvent(new this.win.Event('visibilitychange'));
          this.display.visible=!a;
        }
      }
      if(type===11&&!!this.doc.fullscreenElement!==!!a)this.context.fullscreen(a?this.doc.documentElement:null);
      if(type===12)this.hud.char?.(String.fromCharCode(a));
    }
    if(this.pendingSize&&performance.now()>this.nextResize&&!this.display.resolved){
      const [width,height]=this.pendingSize;this.pendingSize=null;
      if(width!==this.win.innerWidth||height!==this.win.innerHeight)this.display.configure({width,height});
    }
    if(!this.hidden&&this.focus)this.pad();
  }
  close(){clearInterval(this.timer);this.closed=true;native.desktop(2,false)}
}
