import assert from 'node:assert/strict';
import * as S from '../../server/sim.mjs';

for (const [planet, division] of [[0,1], [3,0], [3,1], [4,1]]) {
  const track = S.trackMake(1831773036, planet, division);
  const a = track.items.findIndex((kind,j) => j % S.ITEM_N === 0 && kind === S.IT_SLOW);
  assert(a >= 0);
  const k = a / S.ITEM_N, pos = track.items.slice(a + S.IT_X, a + S.IT_X + 3);
  const make = () => S.raceMake({track, cars:2, desc:[{type:0},{type:3}]});
  const r = make(), C = r.cars;
  function approach(i, kmh, gap = .79, side = 0) {
    const o = i*S.CAR_N;
    C.set([pos[0]-r.desc[i].hx-gap,pos[1]+side,pos[2]+r.desc[i].restZ], o+S.C_PX);
    C.set([0,0,0,1],o+S.C_QX);
    C.set([kmh/3.6,0,0],o+S.C_VX);
  }
  approach(0,100,.801);
  S.itemsStep(r);
  assert.equal(r.items[k],0);
  approach(0,100);
  S.itemsStep(r);
  assert.equal(r.items[k],64);
  assert(Math.abs(C[S.C_VX]*3.6-20)<1e-8);
  approach(0,80,0);
  S.itemsStep(r);
  assert.equal(r.items[k],64);
  assert(Math.abs(C[S.C_VX]*3.6-20)<1e-8);
  approach(0,80,-2*r.desc[0].hx-.79);
  S.itemsStep(r);
  assert(Math.abs(C[S.C_VX]*3.6-20)<1e-8);
  approach(0,80,-2*r.desc[0].hx-.81);
  S.itemsStep(r);
  assert.equal(C[S.C_VX],80/3.6,'no hold beyond the old edge');
  approach(0,80,0);
  const clone = make();
  assert(S.raceLoad(clone,S.raceSave(r)));
  assert.equal(S.raceHash(clone),S.raceHash(r));
  const q = S.raceSaveQ(r,new Uint32Array(S.raceQSize(r)));
  const p = S.predMake(clone,0);
  assert(S.predSnap(p,new Uint8Array(2*S.DRIVER_BYTES),q));
  assert.equal(p.confirmedItems[k],64);
  S.itemsStep(clone);
  assert.equal(clone.items[k],64);
  approach(0,0,4); S.itemsStep(r);
  approach(0,100,.75); S.itemsStep(r);
  assert.equal(r.items[k],64);
  approach(0,100,.4); approach(1,100,.4); S.itemsStep(r);
  assert.equal(r.items[k],192);
  assert.equal(C[S.C_VX],C[S.CAR_N+S.C_VX]);
  const limit = (20 + 80*64/255)/3.6;
  assert(Math.abs(C[S.C_VX]-limit)<1e-5);
  S.raceSaveQ(r,q);
  assert(S.predSnap(p,new Uint8Array(2*S.DRIVER_BYTES),q));
  clone.cars[S.C_VX] = 100/3.6;
  S.itemsStep(clone);
  assert(Math.abs(clone.cars[S.C_VX]-limit)<1e-5,'retain entry cap during network correction');
  assert.equal(clone.items[k],192);
  approach(0,0,4); approach(1,0,4); S.itemsStep(r);
  approach(0,200,.2); S.itemsStep(r);
  assert.equal(r.items[k],255);
  assert(r.heapContacts.every(x=>x===0));
  approach(0,100,0); S.itemsStep(r);
  assert.equal(C[S.C_VX],100/3.6);
  assert(S.itemGone(track,S.IT_SLOW,255));
  assert(!S.itemGone(track,S.IT_SLOW,192));
  assert(!S.raceMake({track,items:false}).heapContacts);

  // The core shrinks by 28 cm on a fast hit. Simulate a held throttle
  // immediately after braking at the very edge, then cross the smaller core.
  r.items[k] = 0;
  approach(0,200,.799);
  S.itemsStep(r);
  assert.equal(r.items[k],128);
  for (let tick = 0; tick < 100; tick++) {
    C[S.C_VX] += .12;
    C[S.C_PX] += C[S.C_VX] * S.SIM_DT;
    S.itemsStep(r);
    if (tick < 30) assert(Math.abs(C[S.C_VX]*3.6-20)<1e-8);
    assert.equal(r.items[k],128,'one charge per pass even as the core recedes');
  }
  assert(r.heapContacts.every(x=>x===0));
}
console.log('PASS snow and sand: entry, shrinking, network restore, simultaneous hits and clearing');
