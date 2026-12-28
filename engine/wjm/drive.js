import {Vector3,Quaternion,Euler,MathUtils} from 'three';

export const CRUISE=6500,BOOST=19000,SPOOL=6.5,CHARGE=8,EXIT=3,LIGHT=299792458,TICK=1/120;
const GATE=46000,WARP=1.35*LIGHT,RAMP=11.5,RAD=Math.PI/180;
const {clamp,lerp}=MathUtils;
const exp=(dt,t)=>1-Math.exp(-dt/t);
const smooth=t=>(t=clamp(t,0,1),t*t*(3-2*t));
const smoother=t=>(t=clamp(t,0,1),t*t*t*(t*(t*6-15)+10));
const side=new Vector3(),turn=new Quaternion(),delta=new Euler(),v=new Vector3();
export function rateLimit(speed){
  const ratio=speed/CRUISE;
  return RAD*(.111+1.20/(1+6*ratio+16*ratio*ratio))/(1+Math.max(0,ratio-1)*.72);
}

// Swept sphere test in metres. A field step can be several thousand km.
// Find the first contact even if both endpoints are outside the body.
export function ahead(origin,axis,centre,radius){
  const offset=v.copy(centre).sub(origin),along=axis.dot(offset);
  if(along<=0)return Infinity;
  const d2=offset.addScaledVector(axis,-along).lengthSq();
  return d2>=radius*radius?Infinity:Math.max(0,along-Math.sqrt(radius*radius-d2));
}

export class CapitalDrive{
  constructor(nav,events={}){
    this.nav=nav;
    this.events=events;
    this.omega=new Vector3();
    this.forward=new Vector3(0,0,-1);
    this.initial=new Vector3();
    this.heading=new Vector3();
    this.reset();
  }
  reset(){
    this.omega.setScalar(0);this.throttle=0;
    this.mode='cruise';this.time=0;this.remainder=0;this.cooldown=0;
    this.forward.set(0,0,-1).applyQuaternion(this.nav.quat);
  }
  get field(){
    switch(this.mode){
      case 'spool':return .44*smooth(this.time/SPOOL);
      case 'warp':return .44+.56*smooth(this.time/1.25);
      case 'brake':return this.field0*(1-smooth(this.time/EXIT));
      default:return 0;
    }
  }
  get progress(){
    switch(this.mode){
      case 'spool':return this.time/SPOOL;
      case 'warp':return Math.min(1,this.time/RAMP);
      case 'charge':return this.time/CHARGE;
      case 'brake':return 1-this.time/EXIT;
      case 'tunnel':return 1;
      default:return 0;
    }
  }
  get radius(){const speed=this.nav.vel.length();return speed/rateLimit(speed)}
  switchMode(next){this.mode=next;this.time=0;this.events.mode?.(next)}
  charge(){
    if(this.mode==='charge'){this.switchMode('cruise');return true}
    if(this.mode!=='cruise'||this.cooldown>0)return false;
    this.switchMode('charge');return true;
  }
  engage(){
    if(this.mode==='warp'||this.mode==='spool'){this.disengage();return true}
    if(this.mode!=='cruise'||this.cooldown>0)return false;
    this.initial.copy(this.nav.vel);
    this.heading.set(0,0,-1).applyQuaternion(this.nav.quat);
    if(this.path(this.heading)<350000)return false;
    this.switchMode('spool');return true;
  }
  path(axis){return this.events.path?.(this.nav.pos,axis)??Infinity}
  disengage(room=this.path(this.heading)){
    if(this.mode==='charge'){this.switchMode('cruise');return}
    if(this.mode!=='warp'&&this.mode!=='spool')return;
    this.field0=this.field;
    this.v0=Math.min(this.nav.vel.length(),Math.max(0,(room-15000)*2/(EXIT+2*TICK)));
    if(this.mode==='spool'&&this.nav.vel.lengthSq()>1)this.heading.copy(this.nav.vel).normalize();
    this.switchMode('brake');
  }
  advance(dt,input){
    this.remainder+=Math.max(0,Math.min(.25,dt));
    while(this.remainder+1e-10>=TICK){
      this.remainder-=TICK;
      this.step(TICK,input);
      if(this.mode==='tunnel'){this.remainder=0;break}
    }
  }
  step(dt,inpt){
    const {pos,vel,quat}=this.nav;
    const {thrust=false,boost=false,stop=false,brake=false,yaw=0,pitch=0,roll=0}=inpt;
    this.cooldown=Math.max(0,this.cooldown-dt);
    if(this.mode==='tunnel')return;
    if(stop&&this.mode!=='cruise')this.disengage();
    this.time+=dt;
    const locked=this.mode!=='cruise';
    const speed=vel.length(),lim=rateLimit(speed),k=exp(dt,locked?.90:7.6);
    const cmd=locked?0:lim/Math.max(1,Math.hypot(yaw,pitch));
    this.omega.x=lerp(this.omega.x,pitch*cmd*.84,k);
    this.omega.y=lerp(this.omega.y,-yaw*cmd,k);
    this.omega.z=lerp(this.omega.z,locked?0:-roll*1.62*RAD,k);
    if(!locked){
      delta.set(this.omega.x*dt,this.omega.y*dt,this.omega.z*dt,'YXZ');
      quat.multiply(turn.setFromEuler(delta)).normalize();
      this.forward.set(0,0,-1).applyQuaternion(quat);
    }
    switch(this.mode){
      case 'cruise':{
        const braking=brake||stop;
        const command=Number(!braking&&(boost||thrust));
        this.throttle=lerp(this.throttle,command,exp(dt,command>this.throttle?7.8:4.9));
        const vmax=boost?BOOST:CRUISE;
        const accel=(boost?236:107)*this.throttle*(1-smooth((speed/vmax-.76)/.26));
        if(braking){
          vel.setLength(Math.max(0,speed-dt*(stop?365:135)));
          this.throttle=Math.max(0,this.throttle-3*dt);
        }else{
          // Hull orientation and momentum are independent. The manoeuvring
          // engines have limited authority over lateral drift.
          side.copy(vel).addScaledVector(this.forward,-vel.dot(this.forward));
          vel.addScaledVector(this.forward,accel*dt);
          vel.addScaledVector(side,-Math.min(exp(dt,21+speed/900),dt*25/Math.max(.1,side.length())));
          if(vel.lengthSq()>vmax*vmax&&command)vel.setLength(Math.max(vmax,speed-190*dt));
          if(vel.lengthSq()<.01&&this.throttle<.001)vel.setScalar(0);
        }
        break;
      }
      case 'spool':{
        const t=Math.min(1,this.time/SPOOL),s=t*t*(2-t);
        this.throttle=lerp(this.throttle,1,exp(dt,.87));
        vel.copy(this.initial).multiplyScalar(1-s).addScaledVector(this.heading,GATE*s);
        if(this.time+1e-9>=SPOOL)this.switchMode('warp');
        break;
      }
      case 'warp':{
        const t=Math.min(1,this.time/RAMP);
        const speed=lerp(GATE,WARP,t**4*(5-4*t));
        vel.copy(this.heading).multiplyScalar(speed);
        const room=this.path(this.heading);
        if(room<speed*(EXIT+dt)*.5+32000){
          this.disengage(room);this.events.warning?.('前方有天体，正在安全脱离曲速');
        }
        break;
      }
      case 'brake':{
        const k=clamp(1-smoother(this.time/EXIT),0,1);
        vel.copy(this.heading).multiplyScalar(this.v0*k);
        this.throttle=k;
        if(this.time+1e-9>=EXIT){this.switchMode('cruise');this.cooldown=1.8;vel.setScalar(0)}
        break;
      }
      case 'charge':{
        this.throttle*=Math.exp(-dt/3);
        if(this.time+1e-9>=CHARGE){
          this.switchMode('tunnel');
          this.events.jump?.();
          return;
        }
        break;
      }
    }
    pos.addScaledVector(vel,dt);
  }
}
