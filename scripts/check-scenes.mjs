import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {fresh,eventKey,sceneEvent} from '../src/game/sceneRules.ts';

const now=Date.now(),e={t:now,kind:"buy",tx:"0x"+"a".repeat(64)};
assert.ok(fresh(e,now,now-1));
for(const change of [{t:NaN},{t:now+6000},{t:now-45001},{tx:""},{replay:true}])assert.ok(!fresh({...e,...change},now));
assert.ok(!fresh(e,now,now+1));
assert.equal(eventKey(e),eventKey({...e,id:22}));
const legs = JSON.parse(readFileSync('data/recipe.json')).legs;
const audio = JSON.parse(readFileSync('public/audio/manifest.json'));
assert.equal(legs.filter(l=>!l.reward).length,6);
for(const leg of legs){
  const e={kind:'buy',tok:leg.a.toUpperCase(),sym:'incorrect',usd:10};
  if(leg.reward){assert.equal(sceneEvent(e,legs),null);continue;}
  for(const replay of [true,false]){
    assert.equal(sceneEvent({...e,replay},legs)?.sym,leg.s);
    for(const usd of [9.999,0,-1,null,NaN,Infinity])assert.equal(sceneEvent({...e,usd,replay},legs),null);
  }
  assert.ok(audio.words[leg.s],leg.s);
  assert.equal(sceneEvent({...e,kind:'sell',usd:249},legs),null);
  assert.equal(sceneEvent({...e,kind:'sell',usd:250},legs)?.kind,'sell');
}
for(const kind of ['sell.1','sell.2','sell.3','pool_sell'])assert.ok(!audio.lines[kind]);
for(const l of legs.filter(l=>!l.reward)){
  assert.equal(sceneEvent({kind:'burn',tok:l.a,amt:.001,usd:0},legs)?.sym,l.s);
  assert.equal(sceneEvent({kind:'burn',tok:l.a,amt:0},legs),null);
  assert.equal(sceneEvent({kind:'buyback',tok:l.a,amt:32},legs)?.sym,l.s==="MONTRA"?"MONTRA":undefined);
  assert.equal(sceneEvent({kind:"reward",amt:2,usd:2,tok:l.a},legs)?.sym,l.s);
}
assert.equal(sceneEvent({kind:'pool_buy',amt:1},legs)?.sym,'SACK');
for(const kind of ['mint','redeem','harvest','holder','arb']){
  assert.equal(sceneEvent({kind,usd:12},legs)?.kind,kind);
}
assert.equal(sceneEvent({kind:'buy',sym:'MONTRA',tok:'0x00',usd:500},legs),null);
assert.equal(sceneEvent({kind:"redeem",x:{raw:"sell"}},legs),null);
assert.equal(sceneEvent({kind:'pool_buy',usd:999},legs),null);
console.log('Scene rules passed for all six basket tokens, reward legs, replay, sells and non-trade events.');
