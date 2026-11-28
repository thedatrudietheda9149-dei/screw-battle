const fs = require('fs');
const path = require('path');
const root = __dirname;
const read = name => fs.readFileSync(path.join(root, 'src', name), 'utf8');
const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<meta name="theme-color" content="#173f43">
<title>螺丝大作战 · 可玩预览</title>
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#102a2d;touch-action:none;overscroll-behavior:none}
canvas{display:block;touch-action:none;-webkit-tap-highlight-color:transparent}
</style>
</head>
<body>
<script>
window.__modules = {};
window.__register = function(name, factory){ const module={exports:{}}; factory(module,module.exports); window.__modules[name]=module.exports; };
window.require = function(name){ if(!window.__modules[name]) throw new Error('Module not found: '+name); return window.__modules[name]; };
__register('./adapter.js', function(module, exports){
${read('adapter.js')}
});
__register('./levels.js', function(module, exports){
${read('levels.js')}
});
(function(){
${read('main.js')}
})();
</script>
</body>
</html>`;
fs.writeFileSync(path.join(root, 'index.html'), html, 'utf8');
console.log(`Built index.html (${Math.round(Buffer.byteLength(html) / 1024)} KB)`);
