import assert from 'node:assert/strict';

// Keep a live course in the normal flight HUD. If this system lacks a city,
// only expose the additional unframed surface to the synchronous ETA query.
export async function testCourse({api,wait,down,up}){
  const {nav,voyageNav:n,universe}=api._internals;
  const s=universe.system;
  const target=s.planets.find(p=>p!==s.planets[0]&&p.spec&&s.frames.has(p.bodyId));
  assert.ok(target&&api.state==='space');
  assert.ok(n.lock({body:target,label:target.name}));
  const from=nav.pos.clone();
  const city={bodyId:'site:regression',parentPlanet:s.planets[0],R:1250};
  let count=0,valid=0;
  down(87);
  try{
    for(let i=0;i<36;i++){
      await wait(260);
      if(i===7)up(87);
      const eta=n.estimate();
      s.planets.push(city);
      try{
        assert.equal(n.estimate(),eta);
        if(Number.isFinite(eta))valid++;
        count++;
      }finally{s.planets.pop()}
    }
  }finally{up(87);n.clear()}
  const distance=from.distanceTo(nav.pos);
  console.log('[navigation]',{count,valid,distance,body:target.bodyId});
  assert.ok(distance>1&&count===36&&valid>0);
}
