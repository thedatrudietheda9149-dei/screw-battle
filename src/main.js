const A = require('./adapter.js');
const { COLORS, PARTS, THEMES, themeFor, generateLevel, starRules, starsFor } = require('./levels.js');

const W = 420, H = 860;
const AD_UNIT = '替换成你的激励视频广告位ID';
const INTERSTITIAL_AD_UNIT = '替换成你的插屏广告位ID';
const SAVE_KEY = 'screw_battle_v1';
const canvas = A.createCanvas();
const ctx = canvas.getContext('2d');
let view = { scale: 1, x: 0, y: 0, dpr: 1 };
let hotspots = [], modalHotspots = [];
let screen = 'splash';
let modal = null;
let game = null;
let particles = [], flyers = [], floaters = [];
let toast = null;
let rotation = 0, mapScroll = 0;
let pointer = null;
let lastTime = Date.now();
let audioCtx = null;
const startedAt = Date.now();

const freshSave = () => ({
  coins: 200, unlocked: 1, stars: {}, parts: {}, sound: true,
  vibration: true, lastSign: '', signStreak: 0, best: 0,
  noAds: false, events: []
});
let save = Object.assign(freshSave(), A.storage.get(SAVE_KEY, {}));
function persist() { A.storage.set(SAVE_KEY, save); }
function track(event, params) {
  save.events = (save.events || []).slice(-49);
  save.events.push(Object.assign({ event, ts: Date.now() }, params || {}));
  persist();
  if (typeof console !== 'undefined') console.log('[track]', event, params || {});
}
track('session_start');

function resize() {
  const s = A.getScreen();
  view.dpr = s.pixelRatio || 1;
  view.scale = Math.min(s.width / W, s.height / H);
  view.x = (s.width - W * view.scale) / 2;
  view.y = (s.height - H * view.scale) / 2;
  canvas.width = Math.round(s.width * view.dpr);
  canvas.height = Math.round(s.height * view.dpr);
  if (canvas.style) {
    canvas.style.width = `${s.width}px`;
    canvas.style.height = `${s.height}px`;
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
  }
}
resize();
if (typeof window !== 'undefined') window.addEventListener('resize', resize);
A.setShareInfo();

function sound(kind) {
  if (!save.sound || A.isNative || typeof window === 'undefined') return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const now = audioCtx.currentTime;
    const map = { screw: [260, 0.055], pack: [520, 0.11], win: [740, 0.24], bad: [130, 0.12], click: [390, 0.04] };
    const v = map[kind] || map.click;
    osc.type = kind === 'screw' ? 'square' : 'sine';
    osc.frequency.setValueAtTime(v[0], now);
    if (kind === 'win') osc.frequency.exponentialRampToValueAtTime(1180, now + v[1]);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + v[1]);
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.start(now); osc.stop(now + v[1]);
  } catch (e) { /* 无音频设备时静默。 */ }
}
function feedback(kind) { sound(kind); if (save.vibration) A.vibrate(); }
/* 全局提示开关：按需求关闭所有气泡提示、新手引导与底部说明文案，只保留 HUD 数字。 */
const SHOW_HINTS = false;
function showToast(text, color) { if (!SHOW_HINTS) return; toast = { text, color: color || '#173f43', until: Date.now() + 1900 }; }
function burst(x, y, color, count) {
  for (let i = 0; i < (count || 12); i++) {
    const a = Math.random() * Math.PI * 2, speed = 35 + Math.random() * 90;
    particles.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 35,
      life: 0.65 + Math.random() * 0.35, max: 1, color, size: 2 + Math.random() * 4 });
  }
}
function floatText(x, y, text, color) {
  // 提示关闭时只留"+5 / -1"这类纯数值反馈，文字说明一律不飘出来。
  if (!SHOW_HINTS && !/^[+-]/.test(text)) return;
  floaters.push({ x, y, text, color: color || '#fff', life: 1 });
}

function pathRound(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function box(x, y, w, h, r, fill, stroke, lw) {
  pathRound(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1.5; ctx.stroke(); }
}
function txt(text, x, y, size, color, align, weight) {
  ctx.fillStyle = color || '#173f43'; ctx.font = `${weight || 500} ${size}px "PingFang SC","Microsoft YaHei",sans-serif`;
  ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle'; ctx.fillText(String(text), x, y);
}
function shadow(color, blur, y) { ctx.shadowColor = color; ctx.shadowBlur = blur; ctx.shadowOffsetY = y || 0; }
function clearShadow() { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
function hit(list, id, x, y, w, h, data) { list.push({ id, x, y, w, h, data }); }
function button(id, x, y, w, h, label, opts) {
  opts = opts || {};
  const fill = opts.disabled ? '#cbd5cf' : (opts.fill || '#f5b944');
  shadow('#0b2d3025', 8, 4); box(x, y, w, h, opts.r || 16, fill, opts.stroke); clearShadow();
  txt(label, x + w / 2, y + h / 2 + (opts.sub ? -7 : 0), opts.size || 17, opts.color || '#173f43', 'center', 700);
  if (opts.sub) txt(opts.sub, x + w / 2, y + h / 2 + 14, 10, opts.color || '#527074', 'center', 500);
  if (!opts.disabled) hit(modal ? modalHotspots : hotspots, id, x, y, w, h, opts.data);
}
function circleButton(id, x, y, r, label, opts) {
  opts = opts || {}; shadow('#0b2d3022', 6, 3);
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = opts.fill || '#fff'; ctx.fill(); clearShadow();
  txt(label, x, y + 1, opts.size || 17, opts.color || '#173f43', 'center', 700);
  hit(modal ? modalHotspots : hotspots, id, x - r, y - r, r * 2, r * 2, opts.data);
}
function themeOf(data) {
  const id = data && data.theme;
  return THEMES.find(t => t.id === id) || THEMES[0];
}
function background(bg) {
  const top = (bg && bg[0]) || '#dff4e9', bottom = (bg && bg[1]) || '#f8f2df';
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, top); g.addColorStop(1, bottom);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.07; ctx.strokeStyle = '#1d5a5c'; ctx.lineWidth = 2;
  for (let y = 20; y < H; y += 62) for (let x = (y / 62 % 2) * 31; x < W; x += 62) {
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x + 4, y); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function gear(x, y, r, color, teeth, inner) {
  teeth = teeth || 10; inner = inner || r * 0.35;
  ctx.save(); ctx.translate(x, y); ctx.fillStyle = color; ctx.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const a = i * Math.PI / teeth, rr = i % 2 ? r * 0.82 : r;
    const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
    if (!i) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.moveTo(inner, 0); ctx.arc(0, 0, inner, 0, Math.PI * 2, true);
  ctx.fill('evenodd'); ctx.restore();
}
function screwIcon(x, y, r, color, angle) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle || -0.45);
  box(-r * 0.16, r * 0.25, r * 0.32, r * 1.25, r * 0.1, '#9aabaa');
  ctx.strokeStyle = '#d9e1dc'; ctx.lineWidth = 1.4;
  for (let yy = r * 0.48; yy < r * 1.35; yy += r * 0.23) { ctx.beginPath(); ctx.moveTo(-r * 0.16, yy); ctx.lineTo(r * 0.16, yy - r * 0.1); ctx.stroke(); }
  shadow('#102a2d35', 5, 2); ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); clearShadow();
  ctx.strokeStyle = '#ffffff70'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(-r * 0.15, -r * 0.15, r * 0.65, Math.PI, Math.PI * 1.65); ctx.stroke();
  ctx.strokeStyle = '#173f4380'; ctx.lineWidth = Math.max(2, r * 0.16); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-r * 0.45, 0); ctx.lineTo(r * 0.45, 0); ctx.moveTo(0, -r * 0.45); ctx.lineTo(0, r * 0.45); ctx.stroke();
  ctx.restore();
}
function coin(x, y, r) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#f5bd45'; ctx.fill();
  ctx.strokeStyle = '#d58e23'; ctx.lineWidth = 2; ctx.stroke(); txt('G', x, y + 1, r * 1.15, '#9b631b', 'center', 800);
}
function topBar(title, back) {
  if (back) circleButton('back', 32, 44, 20, '‹', { size: 30 });
  txt(title, back ? 62 : 24, 44, 23, '#173f43', 'left', 800);
  box(290, 24, 106, 40, 20, '#ffffffb8'); coin(312, 44, 12); txt(save.coins, 333, 45, 15, '#6b4b20', 'left', 800);
}
function drawHome() {
  background(); topBar('', false);
  circleButton('settings', 268, 44, 20, '⚙', { size: 18 });
  txt('MINT WORKSHOP', 24, 95, 11, '#579085', 'left', 800);
  txt('螺丝大作战', 24, 137, 39, '#173f43', 'left', 900);
  txt('一转一拆，烦恼松开', 26, 174, 15, '#5f7f78');
  ctx.save(); ctx.translate(212, 322); ctx.rotate(-0.08);
  shadow('#174d4930', 22, 10); box(-132, -86, 264, 172, 35, '#80c7ad', '#4d9e88', 3); clearShadow();
  gear(62, -12, 62, '#e5f0d7', 12, 22); gear(-65, 30, 42, '#f3d690', 10, 15);
  screwIcon(-30, -20, 37, '#ef6258', -0.5); screwIcon(70, 34, 27, '#4b8ee8', 0.4);
  ctx.restore();
  txt('今日小目标', 28, 443, 12, '#729188'); txt(`通关第 ${save.unlocked} 关`, 28, 469, 20, '#245a59', 'left', 800);
  const progress = Math.min(1, (save.unlocked - 1) / 50);
  box(26, 491, 368, 9, 5, '#c8ddd2'); box(26, 491, 368 * progress, 9, 5, '#efad3e');
  button('start', 32, 535, 356, 76, `继续第 ${save.unlocked} 关`, { fill: '#f3b942', size: 23, sub: '开始拆解  →' });
  button('levels', 32, 627, 356, 58, '关卡地图', { fill: '#fff', size: 18, stroke: '#d2e1d7' });
  button('collection', 32, 710, 110, 74, '零件图鉴', { fill: '#fff', size: 15, sub: `${Object.keys(save.parts).length}/30` });
  button('rank', 155, 710, 110, 74, '本机排行', { fill: '#fff', size: 15, sub: `最高 ${save.best} 关` });
  button('sign', 278, 710, 110, 74, '每日签到', { fill: '#fff', size: 15, sub: save.lastSign === dayKey() ? '已领取' : '有奖励' });
  txt('原创机械工坊 · 解压拆螺丝', 210, 824, 11, '#729188', 'center');
}
function dayKey(offset) { const d = new Date(Date.now() + (offset || 0)); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }

function drawLevels() {
  background(); topBar('关卡地图', true); txt(`已点亮 ${Object.keys(save.stars).length}/50`, 24, 86, 13, '#688a80');
  const startY = 116 + mapScroll;
  for (let level = 1; level <= 50; level++) {
    const col = (level - 1) % 5, row = Math.floor((level - 1) / 5);
    const x = 24 + col * 76, y = startY + row * 67;
    if (y < 82 || y > 825) continue;
    const unlocked = level <= save.unlocked, current = level === save.unlocked;
    const stars = save.stars[level] || 0;
    shadow('#244c4520', current ? 12 : 4, 3);
    box(x, y, 62, 56, 17, !unlocked ? '#c8d2cb' : (current ? '#f4bb48' : '#fff'), current ? '#db9b2d' : null); clearShadow();
    txt(unlocked ? level : '•', x + 31, y + 23, 19, unlocked ? '#234f50' : '#91a299', 'center', 800);
    if (stars) txt('★'.repeat(stars), x + 31, y + 44, 9, '#e6a12f', 'center', 800);
    else if (unlocked) txt(current ? '当前' : '待挑战', x + 31, y + 44, 9, '#7b9187', 'center');
    if (unlocked) hit(hotspots, 'level', x, y, 62, 56, level);
  }
}
function drawCollection() {
  background(); topBar('机械零件图鉴', true); txt(`已收集 ${Object.keys(save.parts).length}/30 · 通关随机掉落`, 24, 86, 13, '#688a80');
  for (let i = 0; i < PARTS.length; i++) {
    const p = PARTS[i], count = save.parts[p.id] || 0;
    const col = i % 5, row = Math.floor(i / 5), x = 22 + col * 77, y = 116 + row * 111;
    box(x, y, 66, 94, 15, count ? '#ffffffd9' : '#a9bbb344');
    drawPart(p, x + 33, y + 31, 20, !!count);
    txt(count ? p.name : '未发现', x + 33, y + 66, 10, count ? '#315d59' : '#8ca096', 'center', 600);
    txt(count ? `${p.rarity}${count > 1 ? ' ×' + count : ''}` : '剪影', x + 33, y + 82, 8, p.rarity === '传说' ? '#d38d29' : '#82958c', 'center');
    if (count) hit(hotspots, 'part', x, y, 66, 94, p);
  }
}
function drawPart(p, x, y, r, visible) {
  const colors = p.rarity === '传说' ? ['#f4bd48', '#d9892b'] : (p.rarity === '稀有' ? ['#62a8d9', '#4776b5'] : ['#77b7a0', '#4f8a7b']);
  const c = visible ? colors[p.shape % 2] : '#879b91';
  if (p.shape % 3 === 0) gear(x, y, r, c, 8 + p.shape, r * 0.32);
  else if (p.shape % 3 === 1) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.6); box(-r * 0.18, -r * 0.75, r * 0.36, r * 1.5, r * 0.15, c);
    ctx.beginPath(); ctx.arc(0, -r * 0.63, r * 0.5, 0.2, Math.PI - 0.2); ctx.strokeStyle = c; ctx.lineWidth = r * 0.35; ctx.stroke(); ctx.restore();
  } else screwIcon(x, y - r * 0.2, r * 0.65, c, 0.2);
}
function drawShop() {
  background(); topBar('工坊商城', true);
  box(24, 110, 372, 160, 24, '#204f50'); txt('清爽工坊通行证', 48, 145, 24, '#fff', 'left', 800);
  txt('去除插屏 · 道具免广告前置', 48, 180, 14, '#c2ded5'); txt('一次性买断，永久生效', 48, 208, 12, '#9fc4b8');
  button('buy_noads', 258, 215, 112, 40, save.noAds ? '已拥有' : '¥ 6', { disabled: save.noAds, fill: '#f4bb48' });
  const packs = [['小袋金币', 3000, 6], ['中箱金币', 10000, 18], ['大车金币', 20000, 30]];
  packs.forEach((p, i) => {
    const y = 300 + i * 120; box(24, y, 372, 98, 20, '#fff'); coin(65, y + 48, 24);
    txt(p[0], 108, y + 34, 18, '#234f50', 'left', 800); txt(`${p[1]} 金币`, 108, y + 64, 13, '#789087');
    button('buy_coin', 278, y + 29, 92, 42, `¥ ${p[2]}`, { fill: '#e6f2e9', data: p });
  });
  txt('浏览器预览不发起真实支付；上线需接入平台内购。', 210, 708, 11, '#7c928a', 'center');
}
function drawSettings() {
  background(); topBar('设置', true);
  const rows = [
    ['sound', '音效', save.sound ? '已开启' : '已关闭'],
    ['vibration', '震动反馈', save.vibration ? '已开启' : '已关闭'],
    ['privacy', '隐私政策', '查看'],
    ['terms', '用户协议', '查看'],
    ['minor', '未成年人保护', '适龄提示：8+']
  ];
  rows.forEach((r, i) => {
    const y = 112 + i * 68; box(24, y, 372, 56, 16, '#ffffffc9'); txt(r[1], 44, y + 28, 16, '#295653', 'left', 700);
    txt(r[2], 371, y + 28, 13, '#769087', 'right'); hit(hotspots, r[0], 24, y, 372, 56);
  });
  button('delete_save', 24, 505, 372, 52, '删除本机存档', { fill: '#f9e6df', color: '#a95145', size: 15 });
  txt('螺丝大作战 MVP V1', 210, 610, 12, '#81968e', 'center');
  txt('所有美术均由程序原创绘制', 210, 634, 11, '#81968e', 'center');
}

function startLevel(level) {
  const data = generateLevel(level);
  game = {
    data, steps: data.steps, boxes: Array(data.colors).fill(0), activeLayer: 0,
    used: { magnet: 0, hint: 0, add: 0, slot: 0, revive: 0, double: 0 },
    hintId: -1, ended: false, settled: false, tapped: false, slotBonus: 0, reveal: null,
    timeLeft: data.timeLimit, started: Date.now(), rotation: 0
  };
  particles = []; flyers = []; floaters = []; rotation = 0; screen = 'game'; modal = null;
  track('level_start', { level, slots: data.slots, theme: data.theme });
  if (data.tip) showToast(data.tip);
  else if (level > 1) showToast(`${data.themeName} · 本关 ${data.slots + 0} 个槽位`);
}
function activeScrews() { return game ? game.data.screws.filter(s => s.layer === game.activeLayer && !s.removed) : []; }
function remaining() { return game ? game.data.screws.filter(s => !s.removed).length : 0; }
function screwPos(slot) { return { x: 87 + (slot % 4) * 82, y: 238 + Math.floor(slot / 4) * 64 }; }
function remainingOfColor(color) {
  return game.data.screws.filter(s => !s.removed && s.color === color).length;
}
/** 槽位上限：基础槽位 + 本关用道具加的槽位。槽位满时不能开启新颜色，必须先打包。 */
function slotLimit() { return (game.data.slots || game.data.colors) + (game.slotBonus || 0); }
function occupiedColors() {
  const list = [];
  for (let i = 0; i < game.data.colors; i++) if (game.boxes[i] > 0) list.push(i);
  return list;
}
function slotRect(idx, total) {
  const n = Math.max(1, total), gap = 10;
  const w = Math.min(72, Math.floor((372 - (n - 1) * gap) / n));
  const totalW = n * w + (n - 1) * gap;
  const x = (W - totalW) / 2;
  return { x: x + idx * (w + gap), y: 600, w, h: 96 };
}
function slotTotal() { return Math.max(slotLimit(), occupiedColors().length); }
function boxPos(color) {
  const occ = occupiedColors();
  const idx = occ.indexOf(color);
  return slotRect(idx < 0 ? occ.length : idx, slotTotal());
}
function drawGame(dt) {
  const theme = themeOf(game.data);
  background(theme.bg);
  if (game.reveal) { drawReveal(); return; }
  circleButton('pause', 31, 42, 20, 'Ⅱ', { size: 15 });
  txt(`第 ${game.data.level} 关`, 62, 40, 21, '#173f43', 'left', 800);
  txt(theme.name, 63, 62, 10, '#6d8b80', 'left', 700);
  coin(280, 42, 11); txt(save.coins, 297, 43, 13, '#6b4b20', 'left', 800);
  box(339, 22, 62, 40, 20, game.steps <= 5 ? '#f8d8cd' : '#fff');
  txt(game.steps, 369, 38, 19, game.steps <= 5 ? '#b64e42' : '#234f50', 'center', 900); txt('步数', 369, 55, 9, '#789087', 'center');
  const tools = [
    ['magnet', '磁铁', '补 3 颗'],
    ['hint', '提示', '指一颗'],
    ['add', '+5 步', '续一下'],
    ['slot', '加槽', '+1 槽位']
  ];
  tools.forEach((t, i) => button('tool', 14 + i * 99, 78, 94, 50, t[1], {
    fill: game.used[t[0]] ? '#d4ded7' : '#fff', size: 14, sub: game.used[t[0]] ? '已用' : t[2], disabled: !!game.used[t[0]], data: t[0]
  }));
  // 通关目标 + 进度 + 星级条件，玩家能一眼看到要做什么、几星要几步
  const totalScrews = game.data.total, clearedScrews = totalScrews - remaining();
  txt(`目标 拆完 ${totalScrews} 颗`, 24, 146, 12, '#4d6f66', 'left', 800);
  txt(`已拆 ${clearedScrews}/${totalScrews}`, 396, 146, 12, '#4d6f66', 'right', 700);
  box(24, 157, 372, 7, 4, '#c9dcd1');
  box(24, 157, Math.max(2, 372 * (clearedScrews / totalScrews)), 7, 4, '#3fa47f');
  if (game.data.timeLimit) {
    const urgent = game.timeLeft <= 15;
    txt(`限时 ${Math.ceil(game.timeLeft)}s`, 262, 40, 11, urgent ? '#bc5045' : '#527a70', 'right', 800);
  }

  drawBoard();
  drawSlots();
  if (game.hintId >= 0) {
    const s = activeScrews().find(v => v.id === game.hintId);
    if (s) { const p = screwPos(s.slot); ctx.strokeStyle = '#fff6a0'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(p.x, p.y, 31 + Math.sin(Date.now() / 140) * 3, 0, Math.PI * 2); ctx.stroke(); }
  }
  if (SHOW_HINTS && game.data.level === 1 && !game.tapped) drawTutorialHand();
}
/** 首关新手引导：脉冲手指指向第一颗可拆螺丝，拆下第一颗后永久消失。 */
function drawTutorialHand() {
  const s = activeScrews().find(v => !v.locked);
  if (!s) return;
  const p = screwPos(s.slot), t = (Date.now() % 1200) / 1200, k = 1 - Math.abs(t - 0.5) * 0.6;
  ctx.save(); ctx.globalAlpha = 0.85;
  ctx.beginPath(); ctx.arc(p.x, p.y, 34 * k, 0, Math.PI * 2); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();
  ctx.restore();
  const label = '先点这里 · 从这里开始拆';
  ctx.font = '700 12px sans-serif';
  const tw = ctx.measureText(label).width + 24;
  box((W - tw) / 2, 560, tw, 28, 14, '#ffffff', '#cfe3d9', 1.5);
  txt(label, W / 2, 574, 12, '#2c5c58', 'center', 700);
}
/** 揭晓演出：最后一颗拆完 → 零件飞散 → 完整机械"复位" → 皇冠 + 礼花，再进结算。 */
function drawReveal() {
  const r = game.reveal, t = Math.min(1, r.t / 1.6), ease = 1 - Math.pow(1 - t, 3);
  const theme = themeOf(game.data);
  ctx.fillStyle = '#0e2b2eb8'; ctx.fillRect(0, 0, W, H);
  const cx = 210, cy = 388;
  ctx.save(); ctx.globalAlpha = 0.3 + 0.7 * ease;
  ctx.translate(cx, cy); ctx.scale(0.72 + 0.28 * ease, 0.72 + 0.28 * ease); ctx.translate(-cx, -cy);
  box(84, 286, 252, 248, 44, '#0f3438d9', '#2c6a63', 2);
  ctx.save(); pathRound(84, 286, 252, 248, 44); ctx.clip();
  ctx.globalAlpha = 0.16;
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    ctx.beginPath(); ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx + Math.cos(a) * 150, cy - 10 + Math.sin(a) * 150);
    ctx.strokeStyle = theme.board[0]; ctx.lineWidth = 14; ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
  emblem(theme.emblem, cx, cy - 16, 74, theme.board[0], theme.board[3]);
  ctx.restore();
  txt(theme.caption, cx, 566, 26, '#ffffff', 'center', 900);
  txt(`${theme.name} · 复位完成`, cx, 596, 13, '#bfe0d6', 'center', 600);
  if (r.t > 0.9) {
    const k = Math.min(1, (r.t - 0.9) / 0.45);
    ctx.save(); ctx.globalAlpha = k;
    box(cx - 96, 200, 192, 46, 23, '#f6c445');
    txt('★ 通关 ★', cx, 223, 22, '#7a4b10', 'center', 900);
    ctx.restore();
  }
}
function drawBoard() {
  const cx = 210, cy = 376;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rotation); ctx.translate(-cx, -cy);
  const left = game.data.layers - game.activeLayer;
  for (let i = Math.min(left - 1, 3); i >= 1; i--) {
    box(38 + i * 5, 196 + i * 7, 344, 360, 28, i % 2 ? '#6ca79466' : '#d8b97855', '#55857944', 2);
  }
  const boardColors = themeOf(game.data).board;
  shadow('#163e3b38', 18, 9); box(38, 196, 344, 360, 28, boardColors[game.activeLayer % 4], '#568f7b', 3); clearShadow();
  ctx.globalAlpha = 0.14; ctx.strokeStyle = '#285e52';
  for (let y = 220; y < 550; y += 27) { ctx.beginPath(); ctx.moveTo(50, y); ctx.bezierCurveTo(150, y - 6, 270, y + 6, 370, y); ctx.stroke(); }
  ctx.globalAlpha = 1;
  activeScrews().forEach(s => {
    const p = screwPos(s.slot); drawScrew(s, p.x, p.y);
    hit(hotspots, 'screw', p.x - 30, p.y - 30, 60, 60, s.id);
  });
  ctx.restore();
}
function drawScrew(s, x, y) {
  const color = COLORS[s.color];
  if (s.rust) {
    ctx.beginPath(); ctx.arc(x, y, 26, 0, Math.PI * 2); ctx.fillStyle = '#8c674c'; ctx.fill();
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(x - 16 + (i * 13) % 31, y - 14 + (i * 17) % 29, 3, 0, Math.PI * 2); ctx.fillStyle = '#c18b58'; ctx.fill(); }
  }
  screwIcon(x, y, 23, s.rust ? '#aa7954' : color.hex, ((Date.now() / 900 + s.id) % 6) * 0.05);
  if (s.rust) { box(x + 10, y - 29, 24, 17, 8, '#694b3b'); txt('2', x + 22, y - 20, 10, '#fff', 'center', 800); }
  if (s.locked) {
    ctx.beginPath(); ctx.arc(x + 19, y + 19, 12, 0, Math.PI * 2); ctx.fillStyle = '#284c50'; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x + 19, y + 16, 4, Math.PI, 0); ctx.stroke();
    box(x + 14, y + 16, 10, 8, 2, '#fff');
  }
}
function drawColorBox(i, p) {
  p = p || boxPos(i);
  const c = COLORS[i], count = game.boxes[i], full = count >= 3;
  shadow('#163e3b20', 6, 3); box(p.x, p.y, p.w, p.h, 14, full ? c.hex : '#ffffffdf', full ? c.dark : '#d0ded5', 2); clearShadow();
  box(p.x + 6, p.y + 9, p.w - 12, 17, 8, full ? '#ffffff35' : c.hex);
  txt(c.name, p.x + p.w / 2, p.y + 18, 10, full ? '#fff' : '#fff', 'center', 800);
  for (let k = 0; k < 3; k++) {
    const gap = Math.min(15, p.w * 0.22);
    ctx.beginPath(); ctx.arc(p.x + p.w / 2 + (k - 1) * gap, p.y + 44, 5, 0, Math.PI * 2);
    ctx.fillStyle = k < count ? (full ? '#fff' : c.hex) : '#c8d5ce'; ctx.fill();
  }
  txt(full ? '点击打包' : `${count}/3`, p.x + p.w / 2, p.y + p.h - 13, 10, full ? '#fff' : '#6d867c', 'center', full ? 800 : 500);
  hit(hotspots, 'box', p.x, p.y, p.w, p.h, i);
}
/** 底部槽位：已占用显示颜色与计数，未占用显示空槽，占满即无法开新颜色。 */
function drawSlots() {
  const total = slotTotal(), occ = occupiedColors();
  for (let i = 0; i < total; i++) {
    const p = slotRect(i, total);
    if (i < occ.length) { drawColorBox(occ[i], p); continue; }
    ctx.save(); ctx.setLineDash([6, 5]);
    pathRound(p.x, p.y, p.w, p.h, 14); ctx.strokeStyle = '#aec4b8'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    txt('空槽', p.x + p.w / 2, p.y + p.h / 2, 11, '#a3b8ad', 'center', 600);
  }
  const used = occ.length, cap = slotLimit();
  txt(`槽位 ${used}/${cap}`, 396, 740, 11, used >= cap ? '#b4574a' : '#78958a', 'right', used >= cap ? 800 : 500);
}
/** 主题揭晓物：用基础图形拼出"复位后的完整机械"，替代 3D 场景复原的观感。 */
function emblem(kind, x, y, r, main, sub) {
  if (kind === 'flower') {
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.34, r * 0.24, a, 0, Math.PI * 2);
      ctx.fillStyle = main; ctx.fill();
    }
    ctx.beginPath(); ctx.arc(x, y, r * 0.26, 0, Math.PI * 2); ctx.fillStyle = sub; ctx.fill();
    return;
  }
  if (kind === 'pot') {
    box(x - r * 0.66, y - r * 0.16, r * 1.32, r * 0.72, r * 0.16, main);
    box(x - r * 0.78, y - r * 0.34, r * 1.56, r * 0.2, r * 0.08, sub);
    ctx.strokeStyle = sub; ctx.lineWidth = r * 0.1; ctx.beginPath(); ctx.arc(x, y - r * 0.62, r * 0.18, 0.6, 2.4); ctx.stroke();
    return;
  }
  if (kind === 'planet') {
    ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, Math.PI * 2); ctx.fillStyle = main; ctx.fill();
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.42);
    ctx.strokeStyle = sub; ctx.lineWidth = r * 0.13; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.95, r * 0.3, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    return;
  }
  if (kind === 'anchor') {
    ctx.strokeStyle = main; ctx.lineWidth = r * 0.14; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y - r * 0.62); ctx.lineTo(x, y + r * 0.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - r * 0.34, y - r * 0.36); ctx.lineTo(x + r * 0.34, y - r * 0.36); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y + r * 0.34, r * 0.42, 0.15, Math.PI - 0.15); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y - r * 0.74, r * 0.16, 0, Math.PI * 2); ctx.strokeStyle = sub; ctx.stroke();
    return;
  }
  gear(x, y, r, main, 12, r * 0.34);
  ctx.beginPath(); ctx.arc(x, y, r * 0.2, 0, Math.PI * 2); ctx.fillStyle = sub; ctx.fill();
}
function drawEffects(dt) {
  particles.forEach(p => {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 180 * dt; p.life -= dt;
    ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.size, p.size);
  });
  particles = particles.filter(p => p.life > 0); ctx.globalAlpha = 1;
  flyers.forEach(f => {
    f.t += dt * 2.4; const t = Math.min(1, f.t), ease = 1 - Math.pow(1 - t, 3);
    const x = f.sx + (f.tx - f.sx) * ease, y = f.sy + (f.ty - f.sy) * ease - Math.sin(t * Math.PI) * 60;
    screwIcon(x, y, 18 * (1 - t * 0.4), f.color, t * 8);
  });
  flyers = flyers.filter(f => f.t < 1);
  floaters.forEach(f => { f.y -= 35 * dt; f.life -= dt; ctx.globalAlpha = Math.max(0, f.life); txt(f.text, f.x, f.y, 16, f.color, 'center', 800); });
  floaters = floaters.filter(f => f.life > 0); ctx.globalAlpha = 1;
}

function unscrew(id) {
  if (!game || game.ended || modal || game.reveal) return;
  const s = activeScrews().find(v => v.id === id); if (!s) return;
  game.tapped = true;
  if (s.locked) {
    requestReward('unlock', () => { s.locked = false; burst(screwPos(s.slot).x, screwPos(s.slot).y, '#f4c451', 10); showToast('锁已打开，再点一次拆下'); });
    return;
  }
  // 满盒还硬拆 = 失误，扣 1 步。这是本作的主要难度来源：盲目连点会把自己点死。
  if (game.boxes[s.color] >= 3) {
    const pp = screwPos(s.slot);
    game.steps--; feedback('bad');
    floatText(pp.x, pp.y - 34, '-1 步', '#c05a4a');
    showToast(`${COLORS[s.color].name}盒已满，先点盒子打包（这次空拆扣 1 步）`, '#a85443');
    if (game.steps <= 0) failLevel('步数用完了');
    return;
  }
  // 槽位规则：要开一个新颜色的槽，但槽位已被别的颜色占满 → 必须先打包或用「加槽」。
  // 生锈螺丝第一次只是刮锈，不进盒，因此不受槽位限制。
  if (!s.rust && game.boxes[s.color] === 0 && occupiedColors().length >= slotLimit()) {
    feedback('bad');
    showToast('槽位满了：先点满 3 颗的盒子打包，或用「加槽」', '#a85443');
    floatText(screwPos(s.slot).x, screwPos(s.slot).y - 34, '无空槽', '#c05a4a');
    return;
  }
  const p = screwPos(s.slot);
  game.steps--; game.hintId = -1;
  if (s.rust) {
    s.rust = false; feedback('screw'); burst(p.x, p.y, '#ad7c50', 15); floatText(p.x, p.y - 32, '锈层脱落', '#714b37');
  } else {
    s.removed = true; game.boxes[s.color]++;
    const bp = boxPos(s.color); flyers.push({ sx: p.x, sy: p.y, tx: bp.x + bp.w / 2, ty: bp.y + 30, color: COLORS[s.color].hex, t: 0 });
    feedback('screw'); burst(p.x, p.y, COLORS[s.color].hex, 8); floatText(p.x, p.y - 32, '-1 步', '#fff');
    if (!activeScrews().length && remaining() > 0) {
      game.activeLayer++; rotation = 0; burst(210, 350, '#e9f5d9', 35); showToast(`第 ${game.activeLayer} 层已露出`);
      feedback('pack');
    }
  }
  if (remaining() === 0) { finishBoard(); return; }
  if (game.steps <= 0) failLevel('步数用完了');
}
function packBox(i) {
  if (!game || game.ended || modal) return;
  if (game.boxes[i] < 3) { showToast('集满 3 颗就能打包'); return; }
  const p = boxPos(i);
  game.boxes[i] = 0; burst(p.x + p.w / 2, p.y + 20, COLORS[i].hex, 20);
  floatText(p.x + p.w / 2, p.y, '打包完成', COLORS[i].dark); feedback('pack');
  if (remainingOfColor(i) === 0) {
    showToast(`${COLORS[i].name}已全部收完，收集点撤走`, COLORS[i].dark);
    burst(p.x + p.w / 2, p.y + p.h / 2, COLORS[i].hex, 18);
    if (remaining() === 0) finishBoard();
  }
}
function useTool(tool) {
  if (!game || game.ended || game.used[tool]) return;
  requestReward(tool, () => {
    game.used[tool] = 1;
    if (tool === 'add') { game.steps += 5; showToast('已增加 5 步'); floatText(368, 92, '+5', '#d78d28'); }
    if (tool === 'slot') { game.slotBonus++; showToast(`槽位 +1，本关现在 ${slotLimit()} 个槽位`, '#2f8d6d'); floatText(368, 120, '+1 槽', '#2f8d6d'); }
    if (tool === 'hint') {
      const s = activeScrews().find(v => !v.locked && game.boxes[v.color] < 3) || activeScrews()[0];
      if (s) { game.hintId = s.id; showToast('光圈标出了推荐螺丝'); }
    }
    if (tool === 'magnet') {
      const candidates = activeScrews().filter(s => !s.locked);
      if (!candidates.length) { showToast('当前层都锁住了'); return; }
      const counts = {}; candidates.forEach(s => { (counts[s.color] = counts[s.color] || []).push(s); });
      const occ = occupiedColors().length, canOpen = occ < slotLimit();
      const allowed = Object.keys(counts).filter(c => game.boxes[c] > 0 || canOpen);
      if (!allowed.length) { showToast('槽位已满，先打包再用磁铁'); return; }
      const group = allowed.map(c => counts[c]).sort((a, b) => b.length - a.length)[0].slice(0, 3);
      group.forEach((s, idx) => {
        s.removed = true;
        // 与手动拆完全等价：入盒、满 3 自动打包，保持每色 3 的倍数守恒，不留零头
        game.boxes[s.color]++;
        if (game.boxes[s.color] >= 3) game.boxes[s.color] = 0;
        const p = screwPos(s.slot); setTimeout(() => burst(p.x, p.y, COLORS[s.color].hex, 12), idx * 80);
      });
      feedback('pack'); showToast(`磁铁拆走了 ${group.length} 颗${COLORS[group[0].color].name}螺丝`);
      if (!activeScrews().length && remaining() > 0) game.activeLayer++;
      if (remaining() === 0) finishBoard();
    }
  });
}
function rewardCoins() { return 30 + Math.max(0, game.steps) * 10; }
function finishBoard() {
  // 收尾：板上拆空后，盒中螺丝全部打包飞走、收集点清零，再结算，
  // 避免"螺丝拆完了盒子还挂着几颗不消"的观感问题。
  for (let i = 0; i < game.boxes.length; i++) {
    if (game.boxes[i] > 0) {
      const p = boxPos(i); burst(p.x + p.w / 2, p.y + 20, COLORS[i].hex, 16);
    }
    game.boxes[i] = 0;
  }
  feedback('pack');
  // 不直接进结算：先播"零件飞散 → 机械复位"的揭晓演出，再弹星级。
  flyers = []; floaters = []; particles = [];
  game.reveal = { t: 0 };
  burst(210, 360, '#f5d98a', 40);
  track('board_clear', { level: game.data.level });
}
function winLevel() {
  if (game.settled) return; game.settled = true; game.ended = true;
  const level = game.data.level, reward = rewardCoins();
  const stars = starsFor(game.data, game.steps, game.used);
  const need3 = starRules(game.data).need3;
  const usedTool = !!(game.used.magnet || game.used.hint || game.used.add || game.used.slot);
  const note = stars === 3
    ? (need3 > 0 ? `剩余 ${game.steps} 步，达成 3★ 条件` : '全程未用道具，干净通关')
    : (game.used.revive ? '本关复活通关，最高 1 星'
      : (usedTool ? '使用过道具，本关 2★' : `再剩 ${need3 - game.steps} 步即可 3★`));
  save.coins += reward; save.unlocked = Math.max(save.unlocked, Math.min(50, level + 1)); save.best = Math.max(save.best, level);
  save.stars[level] = Math.max(save.stars[level] || 0, stars);
  const part = game.data.drop; save.parts[part.id] = (save.parts[part.id] || 0) + 1;
  persist(); track('level_win', { level, coins: reward, stars }); track('collect', { item_id: part.id, rarity: part.rarity });
  feedback('win'); burst(210, 290, '#f5bd45', 50);
  modal = { type: 'win', reward, stars, part, level, note };
}
function failLevel(reason) {
  if (game.ended) return; game.ended = true; track('level_fail', { level: game.data.level, steps_left: game.steps });
  sound('bad'); modal = { type: 'fail', reason };
}
function requestReward(placement, callback) {
  track('rewarded_click', { placement });
  if (save.noAds && ['magnet', 'hint', 'add', 'slot', 'unlock'].includes(placement)) { callback(); return; }
  if (!A.isNative) {
    modal = { type: 'ad', placement, callback, end: Date.now() + 2200 };
    return;
  }
  modal = { type: 'ad_loading', placement };
  A.showRewardedAd(AD_UNIT).then(result => {
    modal = null;
    if (result.success) {
      track(result.noFill ? 'rewarded_no_fill' : 'rewarded_complete', { placement });
      if (!result.noFill) track('rewarded_imp', { placement });
      callback();
    } else showToast('视频未看完，本次不发放奖励', '#a85443');
  });
}
function signIn() {
  if (save.lastSign === dayKey()) { showToast('今天已经签过到了'); return; }
  save.signStreak = save.lastSign === dayKey(-86400000) ? save.signStreak + 1 : 1;
  save.lastSign = dayKey(); const reward = 100 + Math.min(6, save.signStreak - 1) * 50;
  save.coins += reward; persist(); modal = { type: 'sign', reward, streak: save.signStreak }; feedback('win');
}

function drawModal() {
  if (!modal) return;
  modalHotspots = []; ctx.fillStyle = '#102c30a8'; ctx.fillRect(0, 0, W, H);
  if (modal.type === 'ad' || modal.type === 'ad_loading') {
    box(48, 245, 324, 330, 28, '#fff');
    gear(210, 318, 43, '#8bc7ac', 10, 15);
    txt('激励视频模拟', 210, 390, 23, '#214e4e', 'center', 800);
    if (modal.type === 'ad_loading') txt('正在连接平台广告…', 210, 431, 14, '#789087', 'center');
    else {
      const left = Math.max(0, (modal.end - Date.now()) / 1000);
      txt(`奖励将在 ${left.toFixed(1)} 秒后发放`, 210, 431, 14, '#789087', 'center');
      box(82, 470, 256, 9, 5, '#d8e5dc'); box(82, 470, 256 * (1 - left / 2.2), 9, 5, '#f2b541');
      txt('正式上线时替换为真实激励视频', 210, 518, 11, '#8a9b93', 'center');
    }
    return;
  }
  if (modal.type === 'win') {
    box(35, 154, 350, 570, 30, '#fff');
    txt('拆解完成', 210, 202, 29, '#225353', 'center', 900);
    txt('★'.repeat(modal.stars) + '☆'.repeat(3 - modal.stars), 210, 248, 32, '#f1b33e', 'center', 800);
    txt(modal.note || '', 210, 283, 11, '#8a9a92', 'center');
    gear(210, 352, 52, '#8ac7ab', 12, 18); drawPart(modal.part, 210, 352, 28, true);
    txt(modal.part.name, 210, 420, 20, '#285653', 'center', 800); txt(`${modal.part.rarity}零件 · 已放入图鉴`, 210, 446, 12, '#7b9188', 'center');
    coin(161, 486, 15); txt(`+${modal.reward}`, 185, 487, 22, '#bb7a22', 'left', 900);
    button('double', 64, 527, 292, 50, game.used.double ? '已领取双倍' : '看视频双倍金币', { fill: '#edf4e9', size: 15, disabled: !!game.used.double });
    button('next', 64, 594, 292, 60, modal.level >= 50 ? '回到主页' : '下一关', { fill: '#f3b942', size: 20 });
    button('win_home', 64, 667, 292, 36, '返回主页', { fill: '#fff', color: '#779087', size: 13 });
    return;
  }
  if (modal.type === 'fail') {
    box(43, 240, 334, 370, 28, '#fff'); screwIcon(210, 307, 34, '#a5b4aa', 0.4);
    txt('差一点就松开了', 210, 378, 25, '#285250', 'center', 900); txt(modal.reason, 210, 414, 14, '#7e9189', 'center');
    button('revive', 70, 453, 280, 55, game.used.revive ? '本关已复活过' : '看视频复活 +5 步', { fill: '#f3b942', disabled: !!game.used.revive });
    button('retry', 70, 525, 280, 45, '再试一次', { fill: '#edf3eb', size: 15 });
    return;
  }
  if (modal.type === 'pause') {
    box(43, 228, 334, 388, 28, '#fff'); txt('工坊歇一会儿', 210, 291, 26, '#285250', 'center', 900);
    txt('当前进度保留在本次关卡中', 210, 332, 13, '#7e9189', 'center');
    button('resume', 70, 380, 280, 58, '继续拆解', { fill: '#f3b942', size: 19 });
    button('retry', 70, 457, 280, 48, '重新开始', { fill: '#edf3eb', size: 15 });
    button('pause_home', 70, 524, 280, 48, '返回主页', { fill: '#edf3eb', size: 15 });
    return;
  }
  if (modal.type === 'part') {
    box(54, 236, 312, 374, 28, '#fff'); drawPart(modal.part, 210, 330, 60, true);
    txt(modal.part.name, 210, 425, 25, '#285250', 'center', 900); txt(modal.part.rarity, 210, 462, 14, '#c28632', 'center', 800);
    txt(`累计收集 × ${save.parts[modal.part.id]}`, 210, 497, 13, '#7e9189', 'center');
    button('close', 84, 538, 252, 44, '收好了', { fill: '#edf3eb', size: 15 }); return;
  }
  if (modal.type === 'sign') {
    box(54, 248, 312, 344, 28, '#fff'); coin(210, 327, 46);
    txt('签到成功', 210, 404, 25, '#285250', 'center', 900); txt(`连续 ${modal.streak} 天 · 金币 +${modal.reward}`, 210, 445, 14, '#8a762f', 'center');
    button('close', 84, 514, 252, 46, '领取', { fill: '#f3b942' }); return;
  }
  if (modal.type === 'rank') {
    box(40, 188, 340, 474, 28, '#fff'); txt('本机挑战记录', 210, 240, 25, '#285250', 'center', 900);
    txt('不上传成绩，不伪造好友数据', 210, 274, 12, '#81948b', 'center');
    txt(save.best, 210, 363, 68, '#e1a336', 'center', 900); txt('最高通关', 210, 414, 14, '#6c887d', 'center');
    txt(`总星数  ${Object.values(save.stars).reduce((a, b) => a + b, 0)} / 150`, 210, 467, 16, '#315d58', 'center', 700);
    button('close', 76, 574, 268, 48, '继续挑战', { fill: '#f3b942' }); return;
  }
  if (modal.type === 'info') {
    box(42, 220, 336, 400, 26, '#fff'); txt(modal.title, 66, 270, 23, '#285250', 'left', 900);
    const lines = modal.lines || []; lines.forEach((line, i) => txt(line, 66, 323 + i * 34, 13, '#667f76'));
    button('close', 76, 548, 268, 44, '知道了', { fill: '#edf3eb' }); return;
  }
  if (modal.type === 'interstitial') {
    box(48, 250, 324, 340, 28, '#fff'); gear(210, 330, 45, '#a9c9b7', 10, 16);
    txt('工坊补给时间', 210, 408, 24, '#285250', 'center', 900);
    txt('插屏广告模拟 · 间隔不少于 90 秒', 210, 449, 12, '#7d9188', 'center');
    button('interstitial_close', 82, 510, 256, 48, '关闭并返回主页', { fill: '#edf3eb', size: 15 }); return;
  }
  if (modal.type === 'delete') {
    box(42, 264, 336, 304, 26, '#fff'); txt('删除本机存档？', 210, 322, 24, '#a45145', 'center', 900);
    txt('关卡、金币与图鉴都会清空', 210, 367, 14, '#7d8e87', 'center');
    button('delete_confirm', 72, 420, 276, 48, '确认删除', { fill: '#f7dfd7', color: '#a45145' });
    button('close', 72, 490, 276, 44, '取消', { fill: '#edf3eb' });
  }
}

function draw(dt) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#102a2d'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(view.dpr * view.scale, 0, 0, view.dpr * view.scale, view.dpr * view.x, view.dpr * view.y);
  hotspots = [];
  if (screen === 'splash') {
    background(); gear(210, 335, 78, '#86c5aa', 12, 26); screwIcon(210, 318, 38, '#f2b844', -0.4);
    txt('螺丝大作战', 210, 465, 38, '#173f43', 'center', 900); txt('MINT WORKSHOP', 210, 505, 12, '#628b7e', 'center', 800);
    const p = Math.min(1, (Date.now() - startedAt) / 1200); box(85, 570, 250, 10, 5, '#bfd7ca'); box(85, 570, 250 * p, 10, 5, '#efb23f');
    txt('健康游戏忠告：适度游戏益脑，沉迷游戏伤身', 210, 792, 10, '#7e958c', 'center');
    if (p >= 1) screen = 'home';
  } else if (screen === 'home') drawHome();
  else if (screen === 'levels') drawLevels();
  else if (screen === 'collection') drawCollection();
  else if (screen === 'shop') drawShop();
  else if (screen === 'settings') drawSettings();
  else if (screen === 'game' && game) drawGame(dt);
  drawEffects(dt);
  if (toast && toast.until > Date.now() && !modal) {
    ctx.font = '500 13px sans-serif'; const tw = Math.min(360, ctx.measureText(toast.text).width + 40);
    box((W - tw) / 2, 752, tw, 42, 21, toast.color); txt(toast.text, 210, 773, 13, '#fff', 'center', 600);
  }
  drawModal();
}
function update(dt) {
  if (screen === 'game' && game && game.reveal) {
    game.reveal.t += dt;
    if (game.reveal.t > 2.3) { game.reveal = null; winLevel(); }
    return;
  }
  if (modal && modal.type === 'ad' && Date.now() >= modal.end) {
    const cb = modal.callback, placement = modal.placement; modal = null;
    track('rewarded_complete', { placement }); track('rewarded_imp', { placement }); cb();
  }
  if (screen === 'game' && game && !game.ended && !modal && game.data.timeLimit) {
    game.timeLeft -= dt; if (game.timeLeft <= 0) { game.timeLeft = 0; failLevel('时间到了'); }
  }
}
function loop() {
  const now = Date.now(), dt = Math.min(0.05, (now - lastTime) / 1000); lastTime = now;
  update(dt); draw(dt);
  if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(loop);
  else if (canvas.requestAnimationFrame) canvas.requestAnimationFrame(loop);
}

function logical(x, y) { return { x: (x - view.x) / view.scale, y: (y - view.y) / view.scale }; }
function inverseBoard(x, y) {
  const dx = x - 210, dy = y - 376, c = Math.cos(-rotation), s = Math.sin(-rotation);
  return { x: 210 + dx * c - dy * s, y: 376 + dx * s + dy * c };
}
A.bindInput({
  touchStart(x, y) {
    const p = logical(x, y); pointer = { startX: p.x, startY: p.y, x: p.x, y: p.y, moved: 0, rotation };
  },
  touchMove(x, y) {
    if (!pointer || modal) return;
    const p = logical(x, y), dx = p.x - pointer.startX, dy = p.y - pointer.startY;
    pointer.moved = Math.max(pointer.moved, Math.hypot(dx, dy)); pointer.x = p.x; pointer.y = p.y;
    if (screen === 'levels') { mapScroll = Math.max(-130, Math.min(30, mapScroll + dy - (pointer.lastDy || 0))); pointer.lastDy = dy; }
    if (screen === 'game' && pointer.startY > 190 && pointer.startY < 560 && pointer.moved > 8) rotation = Math.max(-0.13, Math.min(0.13, pointer.rotation + dx * 0.0012));
  },
  touchEnd(x, y) {
    if (!pointer) return;
    const p = logical(x, y), moved = pointer.moved; pointer = null;
    if (moved > 12) return;
    if (screen === 'game' && !modal && p.x > 30 && p.x < 390 && p.y > 190 && p.y < 560) {
      const q = inverseBoard(p.x, p.y); p.x = q.x; p.y = q.y;
    }
    const list = modal ? modalHotspots : hotspots;
    for (let i = list.length - 1; i >= 0; i--) {
      const h = list[i];
      if (p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h) { handle(h.id, h.data); return; }
    }
  }
});
function goHome() { screen = 'home'; modal = null; game = null; particles = []; flyers = []; }
function goHomeWithAd() {
  if (save.noAds || Date.now() - (save.lastInterstitial || 0) < 90000) { goHome(); return; }
  if (!A.isNative) { modal = { type: 'interstitial' }; return; }
  A.showInterstitialAd(INTERSTITIAL_AD_UNIT).then(shown => {
    if (shown) { save.lastInterstitial = Date.now(); persist(); track('interstitial_show', { scene: 'win_home' }); }
    goHome();
  });
}
function handle(id, data) {
  if (game && game.reveal) return; // 揭晓演出期间锁输入，避免误点
  sound('click');
  if (id === 'back') { goHome(); return; }
  if (id === 'settings') { screen = 'settings'; return; }
  if (id === 'start') { startLevel(save.unlocked); return; }
  if (id === 'levels') { screen = 'levels'; mapScroll = 0; return; }
  if (id === 'level') { startLevel(data); return; }
  if (id === 'collection') { screen = 'collection'; return; }
  if (id === 'part') { modal = { type: 'part', part: data }; return; }
  if (id === 'rank') { modal = { type: 'rank' }; return; }
  if (id === 'sign') { signIn(); return; }
  if (id === 'screw') { unscrew(data); return; }
  if (id === 'box') { packBox(data); return; }
  if (id === 'tool') { useTool(data); return; }
  if (id === 'pause') { modal = { type: 'pause' }; return; }
  if (id === 'resume') { modal = null; return; }
  if (id === 'retry') { startLevel(game.data.level); return; }
  if (id === 'pause_home') { goHome(); return; }
  if (id === 'win_home') { goHomeWithAd(); return; }
  if (id === 'interstitial_close') {
    save.lastInterstitial = Date.now(); persist(); track('interstitial_show', { scene: 'win_home' }); goHome(); return;
  }
  if (id === 'next') { if (modal.level >= 50) goHome(); else startLevel(modal.level + 1); return; }
  if (id === 'revive') {
    requestReward('revive', () => { game.used.revive = 1; game.steps += 5; game.ended = false; modal = null; showToast('复活成功，继续拆解'); }); return;
  }
  if (id === 'double') {
    const winModal = modal, baseReward = winModal.reward;
    requestReward('double', () => {
      game.used.double = 1; save.coins += baseReward; winModal.reward = baseReward * 2;
      modal = winModal; persist(); showToast('双倍金币已到账'); feedback('win');
    }); return;
  }
  if (id === 'close') { modal = null; return; }
  if (id === 'buy_noads' || id === 'buy_coin') { showToast('支付接口待配置，预览版不发起扣款'); return; }
  if (id === 'sound' || id === 'vibration') { save[id] = !save[id]; persist(); return; }
  if (id === 'privacy' || id === 'terms' || id === 'minor') {
    modal = { type: 'info', title: id === 'privacy' ? '隐私政策摘要' : (id === 'terms' ? '用户协议摘要' : '未成年人保护'),
      lines: id === 'minor' ? ['适龄提示：8+', '不设置诱导消费与强制广告点击', '家长应合理安排游戏时长', '正式上架前接入平台防沉迷能力'] : ['本 MVP 仅保存本机游戏进度', '不采集姓名、手机号与精确位置', '正式版需在隐私政策中列明 SDK', '删除存档入口位于设置页面'] }; return;
  }
  if (id === 'delete_save') { modal = { type: 'delete' }; return; }
  if (id === 'delete_confirm') { save = freshSave(); persist(); goHome(); showToast('本机存档已删除'); return; }
  if (id === 'shop') { screen = 'shop'; return; }
}
// 顶栏金币区域同时是商城入口，使用透明热区避免遮挡文字。
const originalDrawHome = drawHome;
drawHome = function () { originalDrawHome(); hit(hotspots, 'shop', 290, 24, 106, 40); };
loop();
if (typeof window !== 'undefined') window.addEventListener('beforeunload', () => track('session_end', { duration: Date.now() - startedAt }));
