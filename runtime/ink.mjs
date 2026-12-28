import {createCanvas} from './common.mjs';

export const ice='#8ceaff',pale='#d7e9f0',teal='#69eddd',white='#f4fbff',muted='#93b2c3',amber='#ffc48a',line='rgba(174,221,242,.30)';
export const ui='"Microsoft YaHei UI","Segoe UI"',num='Bahnschrift,"Microsoft YaHei UI"',mono='Consolas,"Microsoft YaHei UI"';
export const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
export const dist=metres=>Math.abs(metres)>1.496e10?(metres/1.495978707e11).toFixed(2)+' AU':Math.abs(metres)>=1e9?(metres*1e-9).toFixed(2)+' Gm':
  Math.abs(metres)>=1e6?(metres*1e-6).toFixed(2)+' Mm':Math.abs(metres)>=1000?(metres*.001).toFixed(1)+' km':Math.round(metres)+' m';
export const speed=mps=>Math.abs(mps)>=29979245.8?(mps/299792458).toFixed(3)+' c':Math.abs(mps)>1e6?(mps*1e-6).toFixed(2)+' Mm/s':
  Math.abs(mps)>=1000?(mps*.001).toFixed(2)+' km/s':Math.round(mps)+' m/s';

// All UI coordinates are in logical pixels. Scale once at the native display
// resolution, independently of the internal resolution of the world buffers.
export class Ink {
  resize({width,height}){
    const unit=this.unit=Math.min(width/1430,height/900);
    this.W=width/unit;this.H=height/unit;this.cx=this.W/2;this.cy=this.H/2;
    this.canvas=createCanvas(width,height);
    const c=this.c=this.canvas.getContext('2d');
    c.scale(unit,unit);c.textBaseline='middle';c.lineJoin='round';
    this.changed=true;
  }
  rect(x,y,w,h,color){
    this.c.fillStyle=color;this.c.fillRect(x,y,w,h);
  }
  stroke(x,y,w,h,color=line,weight=1){
    const c=this.c;c.strokeStyle=color;c.lineWidth=weight;c.strokeRect(x,y,w,h);
  }
  gradient(x,y,w,h,colors,vertical=false){
    const c=this.c,g=c.createLinearGradient(x,y,x+(vertical?0:w),y+(vertical?h:0));
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    this.rect(x,y,w,h,g);
  }
  path(pts,color=line,width=1,fill=false){
    const c=this.c;c.beginPath();c.moveTo(pts[0],pts[1]);
    for(let i=2;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);
    if(fill){c.closePath();c.fillStyle=color;c.fill()}
    else{c.lineWidth=width;c.strokeStyle=color;c.stroke()}
  }
  bar(x,y,xx,yy,color=line,width=1){this.path([x,y,xx,yy],color,width)}
  ring(x,y,r,color=ice,width=1,start=0,end=2*Math.PI){
    const c=this.c;c.beginPath();c.arc(x,y,r,start,end);
    if(!width){c.fillStyle=color;c.fill()}else{c.strokeStyle=color;c.lineWidth=width;c.stroke()}
  }
  diamond(x,y,d,color=ice,w=1.5){this.path([x-d,y,x,y-d,x+d,y,x,y+d,x-d,y],color,w,!w)}
  text(t,x,y,size=18,color=white,align='left',font=ui,bold=400,maxWidth){
    if(t==null||t==='')return;
    const c=this.c;
    c.font=bold+' '+size+'px '+font;c.textAlign=align;c.fillStyle=color;
    if(maxWidth)c.fillText(String(t),x,y,maxWidth);else c.fillText(String(t),x,y);
  }
  track(t,x,y,size=14,color=muted,spacing=3,align='left',font=num,bold=500){
    // One shaped text run and one shadow blur instead of one per glyph.
    const c=this.c;c.font=bold+' '+size+'px '+font;c.textAlign=align;c.fillStyle=color;
    c.letterSpacing=spacing+'px';
    c.fillText(t,x+spacing*(align==='right'?1:align==='center'?.5:0),y);
    c.letterSpacing='0px';
  }
  shadow(amount){
    this.c.shadowColor=amount?'rgba(0,8,19,.96)':'transparent';this.c.shadowBlur=amount*this.unit;
    this.c.shadowOffsetY=amount?1:0;
  }
  keycap(key,x,y,w=35,color=pale,fill='rgba(8,23,37,.7)'){
    this.rect(x,y-14,w,28,fill);this.stroke(x,y-14,w,28,'rgba(189,222,241,.56)');
    this.text(key,x+w/2,y+1,16,color,'center',num,600);
    return w;
  }
  progress(x,y,w,k,color=ice,h=3){
    this.rect(x,y,w,h,'rgba(172,215,239,.24)');this.rect(x,y,w*clamp(k,0,1),h,color);
  }
  mark(x,y,s=1,color=ice){
    // Asymmetric orbital sweep surrounding three tapered vanes.
    const c=this.c;c.save();c.translate(x,y);c.scale(s,s);
    c.beginPath();c.ellipse(0,0,33,12,-.59,1.81,6.82);c.strokeStyle=color;c.lineWidth=1.5;c.stroke();
    this.path([-24,-13,-15,-13,-6,8,-10,17],color,0,true);
    this.path([-4,17,-9,6,2,-16,9,-16],white,0,true);
    this.path([3,9,18,-17,25,-17,9,15],color,0,true);
    this.ring(-27,14,2.4,white,0);c.restore();
  }
  point(x,y,d=9){
    this.ring(x,y,2,white,0);
    for(let i=0;i<4;++i){const a=i*Math.PI/2,dx=Math.cos(a),dy=Math.sin(a);this.bar(x+dx*6,y+dy*6,x+dx*(d+4),y+dy*(d+4),pale,1.5)}
  }
}
