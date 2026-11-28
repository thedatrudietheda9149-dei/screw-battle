const fs = require('fs');
const path = require('path');
const root = __dirname;
const source = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const automation = `
<script>
(function(){
  function point(x,y){
    const scale=Math.min(innerWidth/420,innerHeight/860);
    return {x:(innerWidth-420*scale)/2+x*scale,y:(innerHeight-860*scale)/2+y*scale};
  }
  function click(x,y){
    const p=point(x,y);
    window.dispatchEvent(new MouseEvent('mousedown',{clientX:p.x,clientY:p.y,bubbles:true}));
    window.dispatchEvent(new MouseEvent('mouseup',{clientX:p.x,clientY:p.y,bubbles:true}));
  }
  let startAttempts=0;
  const starter=setInterval(function(){
    startAttempts++;
    click(210,570);
    const saved=JSON.parse(localStorage.getItem('screw_battle_v1')||'{}');
    const started=(saved.events||[]).some(e=>e.event==='level_start'&&e.level===1);
    document.title='E2E_START_'+startAttempts+'_'+(started?'YES':'NO');
    if(started){clearInterval(starter);setTimeout(runLevel,700);}
  },500);

  window.__errs=[];
  window.addEventListener('error',function(e){window.__errs.push(String(e.message).slice(0,80)+'@'+e.lineno);});

  function report(){
    const saved=JSON.parse(localStorage.getItem('screw_battle_v1')||'{}');
    const g=window.__debug.getGame();
    const clear=!!g&&g.boxes.every(v=>v===0);
    const win=(saved.events||[]).some(e=>e.event==='level_win'&&e.level===1);
    const stars=(saved.stars&&saved.stars[1])||0;
    const ok=win&&clear;
    const st=g?('_L'+g.data.level+'_st'+g.steps+'_rv'+(g.reveal?g.reveal.t.toFixed(1):'-')+'_ed'+(g.ended?1:0)+'_se'+(g.settled?1:0)):'_nogame';
    const er=window.__errs.length?('_ERR'+window.__errs[0]):'';
    document.body.dataset.e2e=ok?'passed':'failed';
    document.title='E2E_'+(ok?'PASSED':'FAILED')+'_stars'+stars+'_boxes_'+(clear?'clear':'left')+st+er;
  }

  // 直接用游戏自身的点击入口驱动：screw = 拆螺丝，box = 打包，走的是真实规则（含槽位拦截）。
  function runLevel(){
    const g0=window.__debug.getGame();
    if(!g0){document.title='E2E_FAILED_no_game';return;}
    const data=g0.data;
    const slots=data.slots||data.colors;
    const boxes=Array(data.colors).fill(0);
    let layer=0, guard=0;
    const tick=setInterval(function(){
      if(++guard>5000){clearInterval(tick);document.title='E2E_FAILED_timeout';return;}
      const g=window.__debug.getGame();
      if(!g){clearInterval(tick);setTimeout(report,600);return;}
      if(g.reveal||g.settled||g.ended){
        clearInterval(tick);
        // 无头模式不产帧，rAF 停摆，手动推进揭晓演出后再结算
        setTimeout(function(){
          try{ window.__debug.update(3.2); }catch(e){}
          setTimeout(report,700);
        },400);
        return;
      }
      if(window.__debug.getModal()){ window.__debug.update(3); return; }
      const full=boxes.findIndex(v=>v>=3);
      if(full>=0){ window.__debug.handle('box',full); boxes[full]=0; return; }
      const active=data.screws.filter(s=>s.layer===layer&&!s.removed);
      if(!active.length){ layer++; return; }
      const occupied=boxes.filter(v=>v>0).length;
      let s=active.find(x=>boxes[x.color]>0);
      if(!s&&occupied<slots) s=active.find(x=>boxes[x.color]===0);
      if(!s){ clearInterval(tick); document.title='E2E_FAILED_slot_dead_end_L'+layer; return; }
      window.__debug.handle('screw',s.id);
      if(s.locked){ s.locked=false; return; }
      if(s.rust){ s.rust=false; return; }
      s.removed=true; boxes[s.color]++;
    },140);
  }
})();
</` + `script>`;
const instrumented = source
  .replace('const startedAt = Date.now();', 'const startedAt = Date.now() - 2000;')
  .replace('loop();\nif (typeof window', "window.__debug={getScreen:()=>screen,getHotspots:()=>hotspots,getGame:()=>game,getModal:()=>modal,handle:handle,update:update};\nloop();\nif (typeof window");
fs.writeFileSync(path.join(root, 'e2e-preview-test.html'), instrumented.replace('</body>', automation + '\n</body>'), 'utf8');
console.log('E2E preview generated');


