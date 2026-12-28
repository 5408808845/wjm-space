import assert from 'node:assert/strict';
export async function run({hud,config,tap,wait,shot}){
  tap(13);await wait(1800);assert.equal(hud.screen(),'home');await shot('menu');
  if(config.graphics){
    tap(40);tap(13);await wait(600);assert.equal(hud.screen(),'settings');await shot('settings');
    tap(38);tap(38);tap(38);tap(13);await wait(480);assert.equal(hud.screen(),'graphics');
    for(let k=0;k<6;k++)tap(40);
    tap(39);await wait(620);tap(37);await wait(390);
    tap(40);tap(40);tap(13);await wait(400);assert.equal(hud.screen(),'detail');await shot('vegetation');
    tap(37);await wait(800);tap(27);await wait(560);await shot('world-settings');
    tap(27);await wait(420);assert.equal(hud.screen(),'settings');
    tap(38);tap(38);tap(13);await wait(530);assert.equal(hud.screen(),'game');await shot('game-settings');
  }
  await wait(Number(config.rest||2)*1000);
}
