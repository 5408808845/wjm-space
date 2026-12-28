export async function run({api,win,doc,ctx,display,secs}){
  const wait=ms=>new Promise(done=>setTimeout(done,ms));
  const until=async(pred,name,limit=90000)=>{
    const start=performance.now();
    while(!pred()){
      if(performance.now()-start>limit)throw Error('Timeout at '+name);
      await wait(50);
    }
    console.log('[arrival '+secs()+']',name,api.state,doc.body.className);
  };
  const click=id=>doc.getElementById(id).click();
  const shot=async name=>{
    await display.capture('artifacts/qa-'+name+'.png');
    console.log('[render '+secs()+']',name,JSON.stringify(display.state));
  };
  await wait(5300);await shot('orbit');
  click('hero-splash');await wait(900);
  console.log('[menu]',doc.getElementById('hero-overlay').className);
  click('hero-start-btn');
  await until(()=>api._internals.arrival?.started,'arrival');
  await wait(3200);await shot('approach');
  await until(()=>api.state==='hangar'&&!api._internals.arrival,'hangar');
  await wait(2000);await shot('hangar');
  const {departure:d}=api._internals;
  console.log('Hangar',JSON.stringify({position:d.eye,spawn:d.bay.spawn,stand:d.stand,yaw:d.yaw,pitch:d.pitch,bay:d.bay.id,prompt:d.prompt(false)}));
  if(d.bay.id!=='A01')throw Error('Wrong berth');
  console.log('Position',api._internals.nav.pos.toArray(),api._internals.nav.quat.toArray());
  console.log('HUD',Array.from(doc.querySelectorAll('#hud [id],#hint,#interact-prompt')).filter(n=>!n.hidden&&!n.classList.contains('hidden')&&n.textContent.trim().length>0&&n.textContent.trim().length<85).map(n=>[n.id,n.textContent.trim()]).slice(0,38));
  await wait(3300);await shot('hangar-rest');
}
