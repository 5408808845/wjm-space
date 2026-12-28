// Retain the last flight overlay on the GPU. Compare what is actually
// drawn, including course labels, the reticle and animation, not just speed.
// The command list is only used by the simple in-flight 2D instruments.
export class FlightInk {
  constructor(ctx){
    this.real=ctx;
    this.items=[];
    this.previous=[];
    this.styles=[];
    this.measurements=new Map();
    for(const name of ['save','restore','scale','translate','rotate','beginPath','moveTo','lineTo',
      'stroke','fill','arc','ellipse','closePath','clearRect','fillRect','strokeRect','fillText']){
      this[name]=(...args)=>this.emit(name,args);
    }
    for(const name of ['createLinearGradient','createRadialGradient']){
      this[name]=(...args)=>{
        const index=this.styles.length;
        this.styles.push(null);
        this.emit(name,args);
        return {index,addColorStop:(p,c)=>this.emit('stop',[index,p,c])};
      };
    }
    for(const key of ['fillStyle','strokeStyle','font','textAlign','letterSpacing','globalAlpha',
      'lineWidth','shadowColor','shadowBlur','shadowOffsetY']){
      Object.defineProperty(this,key,{set:value=>{
        if(key==='font')this.currentFont=value;
        if(key==='fillStyle'&&typeof value==='object')this.emit('gradient',[value.index]);
        else this.emit('set',[key,value]);
      }});
    }
  }
  measureText(text){
    const key=this.currentFont+'\n'+text;
    if(!this.measurements.has(key)){
      if(this.measurements.size>=256)this.measurements.clear();
      this.real.font=this.currentFont;
      this.measurements.set(key,this.real.measureText(text));
    }
    return this.measurements.get(key);
  }
  emit(name,args){
    // Subpixel changes below 1/16 logical pixel need no fresh rasterization.
    if(name==='lineTo'||name==='moveTo'||name==='fillText'||name==='fillRect'){
      for(let i=0;i<args.length;i++)if(typeof args[i]==='number')args[i]=Math.round(args[i]*16)/16;
    }
    this.items.push(name,args.length,...args);
  }
  flush(){
    const arr=this.items,ctx=this.real;
    const changed=arr.length!==this.previous.length||arr.some((v,i)=>v!==this.previous[i]);
    if(changed){
      let g=0;
      for(let i=0;i<arr.length;){
        const name=arr[i++],count=arr[i++];
        if(name==='set')ctx[arr[i]]=arr[i+1];
        else if(name==='gradient')ctx.fillStyle=this.styles[arr[i]];
        else if(name==='stop')this.styles[arr[i]].addColorStop(arr[i+1],arr[i+2]);
        else if(name.startsWith('create'))this.styles[g++]=ctx[name](...arr.slice(i,i+count));
        else ctx[name](...arr.slice(i,i+count));
        i+=count;
      }
      this.items=this.previous;
      this.previous=arr;
    }
    this.items.length=0;this.styles.length=0;
    return changed;
  }
}
