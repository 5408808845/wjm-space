import {white,ice,pale,teal,amber,muted,line,dist,clamp,ui,num,mono} from './ink.mjs';

const pi=Math.PI,tau=Math.PI*2,AU=149597870700;
const colours={gasGiant:'#d6ad88',iceGiant:'#7bceea',water:'#5bbde1',desert:'#b28663',blackHole:'#fbb477',rocky:'#91abbd',lava:'#db7d52',ocean:'#69afa9'};
const pick=(n,len)=>(n+len)%len;
const dot=(h,x,y,r,c)=>h.ring(x,y,r,c,0);

export class Atlas{
  constructor(h){this.h=h}
  open(map){
    this.map=map;this.h.changed=true;
    this.home=map.getUniverse().system.star;
    const pos=map.getNav().pos;
    this.stars=map.globalCandidates().map(star=>{
      const label=map.systemLabelIdentity(star);
      return {star,id:star.id,name:label.properName||star.name,number:label.catalogId||star.id,
        distance:star.pos.distanceTo(pos),colour:'#'+(star.color?.getHexString?.()||'b3d9ff'),
        here:star.id===this.home.id,hole:label.isBlackHoleSystem};
    }).sort((a,b)=>b.here-a.here||a.distance-b.distance);
    this.here=this.stars.find(r=>r.here)||this.stars[0];
    this.drag=null;this.hits=[];this.query='';this.input='';this.data=this.stars;
    this.coord=['0','0'];this.reset();this.choose(this.here);
    console.log('[星图] 星系数量',this.stars.length,'当前位置',this.home.id,'行星与卫星',this.preview.bodies.length);
  }
  reset(){
    this.tilt=.62;this.yaw=-.23;this.scale=1;this.pan=[0,0];this.drag=null;this.redraw();
  }
  close(){this.stars=[];this.data=[];this.preview=null;this.drag=null;this.input='';this.h.changed=true}
  get mode(){return this.map.mode}
  get pilot(){return this.map.getState()==='space'}
  get carrier(){return this.h.live.carrier?.active}
  get options(){return this.landmarks?.[this.arrival]}
  redraw(){this.dirty=true}
  choose(record){
    if(!record)return;
    this.rec=record;this.map.selectedStar=record.star;
    this.preview=this.map.systemPreview(record.star);
    this.rec.visited=this.map.visitedSystems.has(record.id);
    this.percent=this.map.surveyPercent(this.preview);
    this.bodyIndex=-1;this.selectBody(0);this.redraw();
  }
  enterSystem(record=this.rec){
    if(this.rec!==record)this.choose(record);
    this.map.mode='system';this.scale=1;this.pan=[0,0];this.input='';this.redraw();
  }
  selectBody(index){
    if(!this.preview.bodies.length){this.bodyIndex=-1;this.body=null;this.landmarks=[];this.arrival=0;return}
    this.bodyIndex=pick(index,this.preview.bodies.length);
    const body=this.body=this.preview.bodies[this.bodyIndex];
    this.map.selectedPlanet=body;
    this.dossier=this.map.bodyDossier(this.rec.star,body.name);
    this.landmarks=this.map.nativeLandmarks(this.rec.star,body);this.arrival=0;this.redraw();
  }
  search(){
    const q=this.query.trim().toLowerCase();
    this.data=q?this.stars.filter(r=>[r.name,r.id,r.number,r.star.name].some(s=>String(s).toLowerCase().includes(q))):this.stars;
    if(this.data.length)this.choose(this.data[0]);this.redraw();
  }
  back(){
    if(this.input){this.input='';this.redraw();return}
    if(this.mode==='system'){this.map.mode='galaxy';this.reset()}
    else this.map.onRequestClose();
  }
  change(t){
    if(this.mode==='system')this.selectBody(this.bodyIndex+t);
    else if(this.data.length)this.choose(this.data[pick(this.data.indexOf(this.rec)+t,this.data.length)]);
  }
  destination(d){
    if(this.landmarks.length)this.arrival=pick(this.arrival+d,this.landmarks.length);
    this.redraw();
  }
  plot(){
    if(!this.pilot){this.h.toast('请先回到驾驶座并起飞');return}
    const local=this.rec.here;
    if(this.mode!=='system'&&local){this.enterSystem();return}
    const body=this.mode==='system'?this.body:null;
    const option=body?this.options:null;
    if(this.carrier&&local){
      const cap=this.h.live.carrier;
      if(!body){this.h.toast('请选择一颗天体');return}
      this.map.onRequestClose();cap.courseTo(body);return;
    }
    const point=option?.kind==='disk'||!option?null:{...option};
    if(point?.kind==='coordinates'){
      const [lat,lon]=this.coord.map(Number);
      if(!Number.isFinite(lat+lon)||Math.abs(lat)>90||Math.abs(lon)>180||this.coord.some(v=>!v)){
        this.h.toast('纬度范围 ±90°，经度范围 ±180°');return;
      }
      point.latitude=lat;point.longitude=lon;
    }
    if(local&&point?.kind==='port'){
      this.map.onPortTarget(point.portId);
    }else this.map.onWarpTarget(this.rec.star,body?.bodyId||null,point);
  }
  key(code,pressed,repeat){
    if(!pressed)return true;
    if(this.input){
      if(code==='Enter'||code==='NumpadEnter'||code==='Escape')this.input='';
      else if(code==='Backspace'){
        if(this.input==='query'){this.query=this.query.slice(0,-1);this.search()}
        else this.coord[Number(this.input)]=this.coord[Number(this.input)].slice(0,-1);
      }else if(code==='Tab'&&this.input!=='query')this.input=this.input==='0'?'1':'0';
      this.redraw();return true;
    }
    if(['Escape','KeyM','Tab'].includes(code)){if(!repeat){if(code==='Escape')this.back();else this.map.onRequestClose()}return true}
    if(['ArrowDown','ArrowRight','KeyD','KeyS'].includes(code))this.change(1);
    if(['ArrowUp','ArrowLeft','KeyA','KeyW'].includes(code))this.change(-1);
    if(code==='PageDown'||code==='PageUp'){
      if(this.mode==='system')this.destination(code==='PageDown'?1:-1);
      else this.change(code==='PageDown'?9:-9);
    }
    if(!repeat&&['Enter','NumpadEnter','Space'].includes(code)){if(this.mode==='galaxy')this.enterSystem();else this.plot()}
    else if(!repeat&&code==='KeyX')this.plot();
    else if(!repeat&&code==='KeyC'){this.map.onClearCourse?.();this.h.live.carrier?.cancelCourse?.();this.h.toast('已清除航线')}
    else if(!repeat&&code==='KeyF'&&this.mode==='galaxy'){this.input='query';this.redraw()}
    else if(!repeat&&code==='KeyQ'){this.query='';this.search();this.reset();this.choose(this.here)}
    else if(code==='Minus'||code==='Equal'){this.zoom(code==='Equal'?.22:-.22)}
    return true;
  }
  char(ch){
    if(!this.input||ch.charCodeAt(0)<32)return;
    if(this.input==='query'){
      if(this.query.length<25)this.query+=ch;
      this.search();
    }else if(/^[0-9.\-]$/.test(ch)){
      const i=Number(this.input);
      this.coord[i]=this.coord[i]==='0'?ch:(this.coord[i]+ch).slice(0,10);
    }
    this.redraw();
  }
  zoom(amount){
    this.scale=clamp(this.scale*Math.exp(amount),.45,this.mode==='galaxy'?35:2.85);this.redraw();
  }
  pointer(type,button,x,y,dx,dy,buttons,mod){
    const hit=this.hits?.findLast(k=>x>=k.x&&x<=k.x+k.w&&y>=k.y&&y<k.y+k.h);
    if(type==='wheel'){
      if(x<310)this.change(dy>0?1:-1);
      else if(x>this.h.W-350&&this.mode==='system')this.destination(dy>0?1:-1);
      else this.zoom(-dy*.00142);
      return true;
    }
    if(type==='down'){this.input='';this.drag={x,y,button,lastX:x,lastY:y,hit};this.redraw()}
    if(type==='move'){
      if(this.drag&&buttons){
        const a=this.drag,dX=x-a.lastX,dY=y-a.lastY;a.lastX=x;a.lastY=y;
        if(Math.hypot(x-a.x,y-a.y)>4)a.moving=true;
        if(a.moving){
          if(a.button===0&&!(mod&1)){
            this.yaw+=dX*.0055;this.tilt=clamp(this.tilt-dY*.004,.095,1.54);
          }else{this.pan[0]+=dX;this.pan[1]+=dY}
          this.redraw();
        }
      }else if(this.hover!==hit?.id){this.hover=hit?.id;this.redraw()}
    }
    if(type==='up'&&this.drag){
      const action=this.drag.hit;
      if(!this.drag.moving){
        if(button===2)this.back();
        else if(action)action.run();
      }
      this.drag=null;this.redraw();
    }
    return true;
  }
  bind(id,x,y,w,height,run){this.hits.push({id,x,y,w,h:height,run})}
  button(id,caption,x,y,w,f,solid=false){
    const h=this.h,hot=this.hover===id,colour=solid?(hot?white:ice):hot?ice:pale;
    h.rect(x,y,w,46,solid?colour:hot?'rgba(113,231,255,.11)':'rgba(32,60,81,.23)');
    h.stroke(x,y,w,46,hot?ice:line);
    h.text(caption,x+w/2,y+24,18,solid?'#071726':colour,'center',ui,500,w-16);
    this.bind(id,x,y,w,46,f);
  }
  screenCoords(pos,x,y){
    const dx=pos.x,dy=pos.y,dz=pos.z;
    const vx=dx*Math.cos(this.yaw)-dz*Math.sin(this.yaw);
    const d=dx*Math.sin(this.yaw)+dz*Math.cos(this.yaw);
    const vy=d*Math.sin(this.tilt)+dy*Math.cos(this.tilt);
    const k=this.scale*Math.min(this.h.W-720,this.h.H*1.33)*.000000000000716;
    return [x+vx*k,y+vy*k,d*Math.cos(this.tilt)];
  }
  field(){
    const h=this.h,{W,H,c,cx,cy}=h;
    const x=cx-18+this.pan[0],y=cy+this.pan[1];
    h.rect(0,0,W,H,'#030912');
    const g=c.createRadialGradient(x,y,1,x,y,.48*W);
    g.addColorStop(0,'#153147');g.addColorStop(.5,'#0c1b2e');g.addColorStop(1,'#030912');
    h.rect(0,0,W,H,g);
    let n=23377;
    const rand=()=>{n=(n*16807)%2147483647;return n/2147483647};
    for(let j=0;j<1650;j++){
      const strength=rand(),size=.36+strength**5;
      h.rect(rand()*W,rand()*H,size,size,strength>.89?'rgba(229,245,255,.6)':'rgba(182,211,249,.28)');
    }
    return [x,y];
  }
  galaxy(x,y){
    const h=this.h,{W,H,c}=h;
    const sy=Math.sin(this.tilt);
    const [homeX,homeY]=this.screenCoords(this.home.pos,x,y);
    c.save();c.translate(x,y);c.scale(1,sy);
    for(let i=1;i<=5;i++){
      h.ring(0,0,92*i*this.scale,'rgba(131,192,220,.16)',1);
    }
    h.bar(-W,-0,W,0,'rgba(131,192,220,.16)');h.bar(0,-H,0,H,'rgba(131,192,220,.16)');
    c.restore();
    const stars=this.map.nativeDust;
    const pos={x:0,y:0,z:0};
    if(stars)for(let i=0;i<stars.length;i+=3){
      pos.x=stars[i]*12e9;pos.y=stars[i+1]*12e9;pos.z=stars[i+2]*12e9;
      const [px,py]=this.screenCoords(pos,x,y);
      const r=i%7===0?1.6:.9;
      h.rect(px,py,r,r,i%9===0?'rgba(255,208,169,.22)':'rgba(145,197,249,.35)');
    }
    const names=[];
    for(const rec of this.data){
      const [xx,yy,z]=this.screenCoords(rec.star.pos,x,y);
      if(xx<300||xx>W-345||yy<111||yy>H-76)continue;
      const special=this.rec===rec,hot=this.hover==='s'+rec.id;
      const r=rec.here||special||hot?4.5:rec.hole?3.3:clamp(1.85-z*1.28e-12,1.12,2.55);
      const tint=rec.here?teal:rec.hole?amber:rec.colour;
      dot(h,xx,yy,r*3.5,tint+'11');dot(h,xx,yy,r*1.85,tint+'23');dot(h,xx,yy,r,tint);
      const hit=Math.max(r*2.8,5);
      this.bind('s'+rec.id,xx-hit,yy-hit,hit*2,hit*2,()=>this.rec===rec?this.enterSystem():this.choose(rec));
      if(special||hot||rec.here||rec.hole||names.length<7)names.push({xx,yy,rec,special,hot});
    }
    const [xx,yy]=this.screenCoords(this.rec.star.pos,x,y);
    if(!this.rec.here&&this.data.length){
      c.setLineDash([6,5]);h.bar(homeX,homeY,xx,yy,'rgba(100,238,243,.7)',1.4);c.setLineDash([]);
    }
    const used=[];
    for(const item of names.sort((a,b)=>Number(b.special||b.hot||b.rec.here)-Number(a.special||a.hot||a.rec.here))){
      const {xx,yy,rec,special,hot}=item;
      if(!special&&!hot&&!rec.here&&used.some(p=>Math.abs(p.xx-xx)<135&&Math.abs(p.yy-yy)<42))continue;
      if(special)h.ring(xx,yy,16,ice,1.4);
      if(rec.here)h.diamond(xx,yy,11,teal,1.6);
      h.shadow(4);
      h.text(rec.name+(rec.here?'  ·  当前':''),xx+17,yy-15,special?18:14,special||hot?white:rec.here?teal:muted,'left',ui,500,135);
      h.shadow(0);used.push(item);
    }
  }
  globe(x,y,r,tint,isRing=false){
    const h=this.h,{c}=h;
    if(isRing){c.beginPath();c.ellipse(x,y,r*1.8,r*.4,-.24,0,tau);c.strokeStyle=tint+'88';c.lineWidth=r*.16;c.stroke()}
    const g=c.createRadialGradient(x-.37*r,y-.45*r,r*.05,x,y,r*1.04);
    g.addColorStop(0,'#effaff');g.addColorStop(.23,tint);g.addColorStop(.68,tint+'bc');g.addColorStop(.96,'#101728');g.addColorStop(1,tint);
    dot(h,x,y,r,g);
    if(isRing){c.beginPath();c.ellipse(x,y,r*1.8,r*.4,-.24,0,pi);c.strokeStyle=tint+'c6';c.lineWidth=r*.16;c.stroke()}
  }
  system(x,y){
    const {h,preview}=this,{c,W,H}=h;
    const stars=preview.stars,planets=preview.bodies.filter(b=>!b.isMoon);
    const d=Math.min((W-690)*.46,H*.405)*this.scale;
    const tilt=clamp(Math.sin(this.tilt),.22,1.0);
    const glow=c.createRadialGradient(x,y,0,x,y,185*this.scale);
    const tint=this.rec.colour;
    glow.addColorStop(0,'#fff6da');glow.addColorStop(.14,tint+'ac');glow.addColorStop(.42,tint+'20');glow.addColorStop(1,tint+'00');
    dot(h,x,y,185*this.scale,glow);dot(h,x,y,20*this.scale,'#fff8ed');
    if(stars.length>1)dot(h,x+48*this.scale,y+9*this.scale,10*this.scale,'#ffe2bc');
    const pts=[];
    for(const [i,body] of planets.entries()){
      const r=d*(.17+.83*(i+1)/planets.length);
      const a=this.yaw+Number(body.orbitSpec?.phase||0)+i*2.4;
      const selected=body===this.body||body.index===this.body?.parentSpec;
      c.beginPath();c.ellipse(x,y,r,r*tilt,0,0,tau);c.strokeStyle=selected?'rgba(117,230,248,.63)':'rgba(134,182,211,.29)';c.lineWidth=selected?1.65:1;c.stroke();
      const xx=x+Math.cos(a)*r,yy=y+Math.sin(a)*r*tilt;
      const giant=/Giant/.test(body.type);
      const radius=(giant?15:8)*Math.sqrt(this.scale);
      pts.push({xx,yy,radius,body});
      const moons=preview.bodies.filter(b=>b.isMoon&&b.parentSpec===body.index);
      if(selected)for(const [i,m] of moons.entries()){
        const arm=25+7*i,angle=2.05+i*2.41;
        h.ring(xx,yy,arm,'rgba(121,196,231,.18)');
        pts.push({xx:xx+arm*Math.cos(angle),yy:yy+arm*Math.sin(angle),radius:4,body:m});
      }
    }
    for(const {xx,yy,radius,body} of pts){
      const id='p'+body.index,active=this.body===body;
      const tint=body.type==='blackHole'?amber:colours[body.type]||(['#abcfdf','#caaa90','#93c8d7','#d1af95'][body.index%4]);
      this.globe(xx,yy,radius,tint,body.ringSystem?.present);
      if(active||this.hover===id)h.ring(xx,yy,radius+9,ice,1.5);
      if(!body.isMoon||active)h.text(body.name,xx,yy+radius+21,active?17:14,active?white:pale,'center',ui,500,125);
      this.bind(id,xx-radius-8,yy-radius-8,2*radius+16,2*radius+16,()=>this.selectBody(body.index));
    }
  }
  list(){
    const h=this.h,{H}=h,sys=this.mode==='system';
    const list=sys?this.preview.bodies:this.data,active=sys?this.bodyIndex:list.indexOf(this.rec);
    h.rect(28,111,274,H-193,'rgba(2,12,23,.87)');h.stroke(28,111,274,H-193,'rgba(113,185,218,.22)');
    h.text(sys?'星系天体':'星系列表',48,140,18,white,'left',ui,600);
    h.text((active+1)+'  /  '+list.length,280,141,16,muted,'right',mono);
    if(!sys){
      h.rect(43,165,244,40,'#0c2232');h.stroke(43,165,244,40,this.input==='query'?ice:line);
      h.text((this.query||'')+(this.input==='query'?'│':this.query?'':'搜索名称或编号    [F]'),56,186,16,this.input==='query'?white:muted,'left',ui,400,220);
      this.bind('query',43,165,244,40,()=>this.input='query');
    }
    const start=sys?168:221,height=44,rows=Math.floor((H-97-start)/height);
    const first=clamp(active-Math.trunc(rows/2),0,Math.max(0,list.length-rows));
    if(!list.length)h.text('无匹配结果',48,253,16,muted);
    for(let i=first;i<Math.min(list.length,first+rows);i++){
      const r=list[i],y=start+height*(i-first),id='row'+i,s=i===active,hot=s||this.hover===id;
      if(hot)h.gradient(39,y,252,height-2,[s?'rgba(91,221,255,.21)':'rgba(91,221,255,.12)','rgba(45,85,118,.08)']);
      if(s)h.rect(39,y,2,height-2,ice);
      const x=59+(sys&&r.isMoon?20:0),color=sys?colours[r.type]||'#acc3d0':r.colour;
      if(sys)this.globe(x,y+21,r.isMoon?4.5:8,color,r.ringSystem?.present);
      else if(r.here)h.diamond(x,y+21,6,teal,1.6);
      else dot(h,x,y+21,3.3,r.hole?amber:color);
      h.text(r.name,x+18,y+22,sys&&r.isMoon?15:16,hot?white:r.here?teal:pale,'left',ui,hot?600:400,sys?176:135);
      if(!sys)h.text(r.here?'所在':r.id,282,y+22,14,r.here?teal:muted,'right',mono,400,66);
      this.bind(id,39,y,252,height-1,()=>sys?this.selectBody(i):s?this.enterSystem():this.choose(r));
    }
    if(list.length>rows){
      const track=rows*height;
      h.rect(297,start,2,track,'#162f43');h.rect(297,start+track*first/list.length,2,Math.max(9,track*rows/list.length),ice);
    }
  }
  detail(){
    const h=this.h,{H,W}=h,x=W-318,w=270,r=x+w,sys=this.mode==='system';
    h.rect(x-20,111,w+40,H-193,'rgba(2,12,23,.9)');h.stroke(x-20,111,w+40,H-193,'rgba(113,185,218,.22)');
    const p=this.preview,b=this.body,d=this.dossier,rec=this.rec;
    h.text(sys?'BODY    /    '+(this.bodyIndex+1):'SYSTEM    /    '+rec.number,x,150,15,ice,'left',mono,500,w);
    h.text(sys?d?.name||b?.name||p.name:rec.name,x,199,29,white,'left',ui,600,w);
    h.text(sys?d?.type||p.name:rec.here?'当前星系':rec.visited?'已到访':'未到访',x,238,17,rec.here?teal:pale);
    h.bar(x,267,r,267,line);
    const row=(label,value,i)=>{
      h.text(label,x,300+i*40,16,muted);
      h.text(value||'—',r,300+i*40,16,white,'right',ui,400,184);
    };
    if(sys&&b){
      row('本星系',rec.name,0);row('温度',d?.temperature,1);row('重力',d?.gravity,2);
      row('大气',d?.atmosphere,3);row('卫星',d?.moons,4);
      if(this.landmarks.length&&!this.carrier){
        h.text('抵达位置',x,532,16,muted);
        this.button('prev','‹',x,560,39,()=>this.destination(-1));
        this.button('next','›',r-39,560,39,()=>this.destination(1));
        h.text(this.options?.label,x+w/2,583,16,pale,'center',ui,500,184);
        if(this.options?.kind==='coordinates'){
          for(let i=0;i<2;i++){
            const xx=x+i*142,id=String(i);
            h.rect(xx,627,128,39,'#0c2232');h.stroke(xx,627,128,39,this.input===id?ice:line);
            h.text((i?'经度 ':'纬度 ')+this.coord[i]+(this.input===id?'│':'°'),xx+9,647,16,pale,'left',ui,400,108);
            this.bind(id,xx,627,128,39,()=>this.input=id);
          }
        }
      }else if(this.carrier){
        h.text(rec.here?'引导舰首对准目标':'按 J 充能，前往目标星系',x,542,16,ice);
      }
    }else{
      row('航行距离',dist(rec.distance),0);row('恒星数',String(p.stars.length),1);
      row('行星数',String(p.bodies.filter(b=>!b.isMoon&&b.type!=='blackHole').length),2);
      row('天体总数',String(p.bodies.length),3);
      row('恒星光谱',p.stars[0]?.spectralClass||rec.star.spectralClass,4);
      row('勘测进度',this.percent+'%',5);
      h.progress(x,532,w,this.percent*.01,ice,3);
      this.button('inspect','查看星系    ↵',x,H-226,w,()=>this.enterSystem(),rec.here||!this.pilot);
    }
    if(this.pilot&&(!rec.here||sys)){
      const caption=this.carrier?rec.here?'对准天体':'设为跳跃目标':'设定航线';
      this.button('plot',caption+'    X',x,H-163,w,()=>this.plot(),true);
    }
    else if(this.map.getCourse?.())this.button('cancel','清除航线    C',x,H-163,w,()=>this.map.onClearCourse());
  }
  paint(now){
    if(!this.map?.isOpen)return;
    const h=this.h,{c,W,H}=h;
    this.hits=[];
    const [x,y]=this.field(),sys=this.mode==='system';
    c.save();c.beginPath();c.rect(300,100,W-637,H-176);c.clip();
    if(sys)this.system(x,y);else this.galaxy(x,y);
    c.restore();
    h.gradient(0,0,W,108,['#030b13','rgba(3,11,19,.94)','rgba(3,11,19,0)'],true);
    h.mark(62,54,.7);h.track('NAVIGATION',102,55,16,ice,3);
    h.text(sys?'星图    /    '+this.rec.name:'星图    /    银河系',335,54,23,white,'left',ui,600);
    h.text('当前星系     '+this.here.name,W-231,54,17,pale,'right');
    this.button('close',sys?'返回星图   Esc':'关闭   [M]',W-193,31,164,()=>this.back());
    h.bar(29,92,W-29,92,line);
    this.list();this.detail();
    h.text('拖动旋转    ·    右键拖动平移    ·    滚轮缩放    ·    ↑ ↓ 选择    ·    Q 复位    ·    C 清除航线    ·    M 关闭',W/2,H-43,16,muted,'center');
    this.dirty=false;this.lastDraw=now;
  }
}
