import assert from 'node:assert/strict';
import {Navigator} from '../engine/src/voyage-nav.js';
import {createRoute} from '../engine/src/voyage-route.js';
import {Vector3} from '../engine/node_modules/three/build/three.module.js';

const parent={bodyId:'gas',R:6e6,isGasGiant:true,spec:{bodyId:'gas',radius:6e6}};
const city={bodyId:'site:cloud',R:1250,parentPlanet:parent,type:'artificialHabitat'};
const system={planets:[parent,city],frames:new Map([[parent.bodyId,{position:new Vector3(),spec:parent.spec}]]),
  positionAt:()=>new Vector3(),universe:{timeHours:0},starViews:[],ports:[]};
const world={system,scale:1,hours:()=>0};
const nav={pos:new Vector3(6.01e6,0,0),vel:new Vector3()};
const game={nav,world:()=>world,ctl:{},near:()=>false};
const n=new Navigator(game);
const port={planet:parent,posUniv:new Vector3(9e6,0,0)};
n.goal={port,gate:out=>out.copy(port.posUniv).addScalar(120000)};
const eta=n.estimate();
assert.ok(Number.isFinite(eta)&&eta>0);
system.planets.reverse();
assert.equal(n.estimate(),eta);
system.planets.pop(); // No frame for any loaded surface.
assert.ok(Number.isFinite(n.estimate())); // Approaching the port from space.
for(const goal of [{body:city},{star:{},far:system,bodyId:city.bodyId}]){
  n.goal=goal;
  assert.equal(n.estimate(),null);
  const route=createRoute(world,goal);
  assert.equal(route.plan(nav),null);
  assert.equal(route.reason,'gone');
}
console.log('Navigation regression passed. Port ETA with a floating habitat:',eta);
