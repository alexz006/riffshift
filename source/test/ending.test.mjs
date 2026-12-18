// Drive the ceremony clock without GPU, assets, audio or a wall-clock delay.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src/ending.js', import.meta.url), 'utf8');
const window = new EventTarget();
let attempts = 0;
const button = {classList:{contains:()=>false}}, again={...button,style:{},disabled:true}, line = {style:{}}, root = {
  getBoundingClientRect:()=>({width:1280,height:720}),
  style: {}, querySelector: s => s.includes('exit') ? button : s.includes('watch') ? again : line,
  remove() { this.removed = true; }
};
const layer = {style:{}}, backdrop = root.firstElementChild = {style:{},firstElementChild:layer};
const stage = { replaceChildren() { root.removed = false; }, getBoundingClientRect:()=>({width:1280,left:140,top:0}) };
const { start, frame, close } = runInNewContext(source + `
  endingHall = () => () => {};
  endingPicture = async () => {};
  ({start: endingShow, frame: endingFrame, close: endingClose})`, {
  DRIVERS: [{name:'Pilot'}], AC:null, window, innerWidth:1560, innerHeight:720,
  musicTap:()=>attempts++, document:{createElement:()=>root},
  matchMedia:()=>({matches:false}), cBtn:()=>''
});
const advance = n => { for (let k=0;k<n;k++) frame(.25); };
const seen = [], replay = {
  async load(i) {
    assert(line.textContent);
    seen.push(i);
    if (i===3) throw new Error('Bad clip');
    return true;
  },
  start(){seen.push('start');},
  frame(){return false;},
  stop(){seen.push('stop');}
};
const show = {driver:0,stories:Array.from({length:6},(_,planet)=>({
  planet, place:1, event:'lead', hasClip:planet!==2
})),replay};
const run = start(stage,show);
assert.equal(root.style.width,'1560px');
assert.equal(root.style.left,'-140px');
assert.equal(backdrop.style.opacity,'1');
for(let i=0;i<60;i++){advance(4);await Promise.resolve();}
assert(!root.removed && !again.disabled);
assert.match(line.textContent,/cup is yours/);
advance(120);
assert(!root.removed);
again.onclick();
assert(again.disabled);
assert.match(line.textContent,/Give it up/);
advance(22);
assert.equal(seen.pop(),0);
button.onclick();
await run;
assert.deepEqual(seen,[0,'start','stop',1,'start','stop',3,4,'start','stop',5,'start','stop']);
assert(root.removed);
let late;
const skip=start(stage,{...show,replay:{...replay,load:()=>new Promise(ok=>{late=ok;})}});
root.onclick();
window.dispatchEvent(new Event('keydown'));
assert.equal(attempts,2);
advance(22);
button.onclick();
await skip;
late(true);
await Promise.resolve();
advance(60);
close(); close();
window.dispatchEvent(new Event('keydown'));
assert.equal(attempts,2);
assert(root.removed);
assert.equal(seen.length,13);
console.log('PASS Full-screen finale, missing and rejected clips, hold, replay, exit while loading and late callbacks');
