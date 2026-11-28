/*
 * 深水区自检：直接驱动真实游戏逻辑把若干个"高压力关卡"打通，
 * 只读游戏自身状态做决策，验证槽位体系不会在后期关卡把玩家卡死。
 * 无头 Edge 跑完后读 document.title。
 */
const fs = require('fs');
const path = require('path');
const root = __dirname;
const source = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const levels = [11, 21, 26, 31, 41, 46, 50];
const automation = `
<script>
(function(){
  const LEVELS=${JSON.stringify(levels)};
  const results=[];
  let idx=0;
  window.addEventListener('error',function(e){
    document.title='DEEP_ERR_'+String(e.message).slice(0,70)+'_at'+e.lineno;
  });
  function nextLevel(){
    if(idx>=LEVELS.length){
      const bad=results.filter(r=>!r.ok);
      document.title='DEEP_'+(results.length-bad.length)+'/'+results.length+'_'+(bad.length?('FAIL_'+bad.map(b=>b.lv+':'+b.why).join(',')):'PASS');
      return;
    }
    const lv=LEVELS[idx++];
    window.__debug.handle('level',lv);
    let guard=0, rej=0, lastRej='';
    const rec={lv,ok:false,why:'timeout'};
    const tick=setInterval(function(){
      const g=window.__debug.getGame();
      if(!g){return;}
      if(guard++>1200){
        clearInterval(tick);
        rec.why='timeout_st'+g.steps+'_rem'+g.data.screws.filter(s=>!s.removed).length+'_box'+g.boxes.join('')+'_sl'+(g.data.slots||0)+'_rej'+rej+'_'+lastRej;
        results.push(rec); return nextLevel();
      }
      if(g.reveal||g.settled){
        clearInterval(tick);
        if(g.reveal) window.__debug.update(3.2);
        rec.ok=true; rec.why='win';
        results.push(rec); return nextLevel();
      }
      if(g.ended){clearInterval(tick);rec.why='fail_steps_st'+g.steps+'_rem'+g.data.screws.filter(s=>!s.removed).length;results.push(rec);return nextLevel();}
      if(window.__debug.getModal()){ window.__debug.update(3.1); return; }
      const boxes=g.boxes, slots=g.data.slots||g.data.colors;
      const full=boxes.findIndex(v=>v>=3);
      if(full>=0){ window.__debug.handle('box',full); return; }
      const active=g.data.screws.filter(s=>s.layer===g.activeLayer&&!s.removed);
      if(!active.length){
        if(!g.data.screws.filter(s=>!s.removed).length) return; // 交给 finishBoard
        return; // 层切换由游戏自身完成（activeLayer 自动 +1）
      }
      const occ=boxes.filter(v=>v>0).length;
      let s=active.find(x=>boxes[x.color]>0);
      if(!s&&occ<slots) s=active.find(x=>boxes[x.color]===0);
      if(!s){
        clearInterval(tick);
        rec.why='slot_dead_end_L'+layer+'_occ'+occ+'_sl'+slots;
        results.push(rec); return nextLevel();
      }
      const beforeSteps=g.steps, beforeSum=boxes.reduce((a,b)=>a+b,0);
      window.__debug.handle('screw',s.id);
      const after=window.__debug.getGame();
      const afterSum=after.boxes.reduce((a,b)=>a+b,0);
      const changed=(after.steps!==beforeSteps)||(afterSum!==beforeSum)||s.removed||!!window.__debug.getModal();
      if(!changed){
        rej++;
        lastRej='c'+s.color+'_occ'+occ+'_sl'+slots+'_rust'+(s.rust?1:0)+'_lock'+(s.locked?1:0)+'_mod'+(window.__debug.getModal()?window.__debug.getModal().type:'-')+'_st'+after.steps;
        if(rej>=6){
          clearInterval(tick);
          rec.why='rej_'+lastRej+'_id'+s.id+'_layer'+s.layer+'_act'+active.length;
          results.push(rec); return nextLevel();
        }
      }
    },90);
  }
  setTimeout(nextLevel,1400);
})();
</` + `script>`;
const out = source
  .replace('const startedAt = Date.now();', 'const startedAt = Date.now() - 2000;')
  .replace('loop();\nif (typeof window', "window.__debug={getScreen:()=>screen,getHotspots:()=>hotspots,getGame:()=>game,getModal:()=>modal,handle:handle,update:update};\nloop();\nif (typeof window")
  .replace('</body>', automation + '\n</body>');
fs.writeFileSync(path.join(root, 'deep-check.html'), out, 'utf8');
console.log('deep check page ready');


