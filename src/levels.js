/* 关卡、主题、图鉴与数值。所有随机均由关卡号决定，重开同一关布局一致。 */
const COLORS = [
  { id: 'red', name: '赤红', hex: '#ef6258', dark: '#b83b3b' },
  { id: 'blue', name: '霁蓝', hex: '#4b8ee8', dark: '#2860ad' },
  { id: 'green', name: '青绿', hex: '#51b884', dark: '#26805a' },
  { id: 'yellow', name: '暖黄', hex: '#f1bd45', dark: '#b27a1d' },
  { id: 'purple', name: '雾紫', hex: '#a77ade', dark: '#7047a9' },
  { id: 'cyan', name: '湖青', hex: '#43bcc4', dark: '#247e8a' },
  { id: 'orange', name: '橙金', hex: '#ee8b45', dark: '#ae5428' },
  { id: 'pink', name: '桃粉', hex: '#e77da5', dark: '#a94670' }
];

/* 每 10 关一个主题：改变背景、板面配色与通关揭晓的物件，低成本做出"每关不重样"的观感。 */
const THEMES = [
  { id: 'workshop', name: '机械工坊', bg: ['#dff4e9', '#f8f2df'], board: ['#8ac8ae', '#a9c5b1', '#d4ba83', '#9fbfc1'], emblem: 'gear', caption: '工坊主控台' },
  { id: 'garden', name: '春日花园', bg: ['#e6f7e4', '#fdf7e2'], board: ['#9ed3a6', '#b6d9a5', '#e0d29a', '#a8cfc0'], emblem: 'flower', caption: '花园喷泉' },
  { id: 'kitchen', name: '深夜厨房', bg: ['#ffefe0', '#fff8ec'], board: ['#e9b98a', '#e6c79c', '#d9a97e', '#e8cfae'], emblem: 'pot', caption: '一口老汤锅' },
  { id: 'space', name: '太空舱', bg: ['#e3e9fb', '#f5f1ff'], board: ['#9fb2dd', '#b3bde6', '#a9a3d6', '#c3c8ea'], emblem: 'planet', caption: '舱外行星环' },
  { id: 'harbor', name: '旧海港', bg: ['#dff1f7', '#f7f4e6'], board: ['#8fbfcf', '#a9cbd6', '#d9c8a3', '#9ec4bd'], emblem: 'anchor', caption: '港口的锚' }
];

function themeFor(level) {
  return THEMES[Math.floor((Math.max(1, level) - 1) / 10) % THEMES.length];
}

const PART_NAMES = [
  '初心齿轮', '折叠扳手', '十字起子', '微型轴承', '弹簧组', '六角螺母',
  '铜制铆钉', '机械蛙眼', '涡轮叶片', '迷你链条', '蒸汽阀', '防滑钳',
  '摆钟游丝', '金属万向节', '微型活塞', '蓝光灯芯', '机油滤芯', '传动皮带',
  '信号天线', '机械手掌', '回旋飞轮', '精密卡尺', '铁皮心脏', '液压关节',
  '螺纹钻头', '光感透镜', '陶瓷保险丝', '星轨齿轮', '永动机芯', '工坊核心'
];

const PARTS = PART_NAMES.map((name, i) => ({
  id: `part_${String(i + 1).padStart(2, '0')}`,
  name,
  rarity: i >= 27 ? '传说' : (i >= 15 ? '稀有' : '普通'),
  shape: i % 6
}));

function rng(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function band(level) {
  // slack：通关所需的额外余量。PRD 原设定为负数（步数少于需求），但那样
  // 第 21 关起即使全程完美也必然打不通，三星更不可能达成，所以改为
  // "刚好够用 + 少量余量"，越往后余量越小，容错越紧。
  if (level <= 10) return { colors: 3, min: 12, max: 20, layers: 2, slack: 2 };
  if (level <= 20) return { colors: 4, min: 20, max: 28, layers: 2, slack: 1 };
  if (level <= 30) return { colors: 5, min: 28, max: 36, layers: 3, slack: 1 };
  if (level <= 40) return { colors: 6, min: 36, max: 46, layers: 3, slack: 0 };
  return { colors: level >= 46 ? 8 : 7, min: 46, max: 60, layers: 4, slack: 0 };
}

/**
 * 槽位模拟器：用"优先已有颜色、否则占空槽"的贪心策略走一遍整关。
 * 只要能走通，就说明这一关在给定槽位数下是可解的（玩家用同样策略也能过）。
 * 走不通就返回 false，交给 generateLevel 自动加槽位，保证不存在必死关卡。
 */
function simulateSolvable(level, slots) {
  const screws = level.screws.map(s => ({ layer: s.layer, color: s.color, rust: s.rust, locked: s.locked, removed: false }));
  const boxes = Array(level.colors).fill(0);
  let layer = 0, guard = 0;
  for (;;) {
    if (guard++ > 8000) return false;
    const active = screws.filter(s => s.layer === layer && !s.removed);
    if (!active.length) {
      if (screws.every(s => s.removed)) return true;
      layer++;
      if (layer > level.layers) return true;
      continue;
    }
    const occupied = boxes.filter(v => v > 0).length;
    let pick = active.find(s => boxes[s.color] > 0);
    if (!pick) {
      if (occupied >= slots) return false; // 槽位被占满且没有同色可继续 → 死局
      pick = active.find(s => boxes[s.color] === 0);
    }
    if (!pick) return false;
    if (pick.locked) { pick.locked = false; continue; } // 解锁不消耗盒位
    if (pick.rust) { pick.rust = false; continue; }     // 生锈要拧两次
    pick.removed = true;
    boxes[pick.color]++;
    if (boxes[pick.color] >= 3) boxes[pick.color] = 0;
  }
}

function generateLevel(level) {
  const random = rng(level * 971 + 20261128);
  const cfg = band(level);
  const target = Math.floor(cfg.min + random() * (cfg.max - cfg.min + 1));
  // 每种颜色的螺丝都是 3 的倍数（每色至少 3 颗），保证每个收集盒都能
  // 集满 3 颗打包清空，不会出现"板上拆完、盒里还剩 1~2 颗永远凑不满"。
  const groups = Math.max(cfg.colors, Math.round(target / 3));
  const colorGroups = Array(cfg.colors).fill(1);
  for (let extra = groups - cfg.colors; extra > 0; extra--) {
    colorGroups[Math.floor(random() * cfg.colors)]++;
  }
  const colorPool = [];
  colorGroups.forEach((g, color) => { for (let k = 0; k < g * 3; k++) colorPool.push(color); });
  for (let i = colorPool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [colorPool[i], colorPool[j]] = [colorPool[j], colorPool[i]];
  }
  const total = colorPool.length;
  let layers = 1;
  if (level > 3) layers = Math.min(cfg.layers, 1 + Math.floor(random() * cfg.layers));
  if (level >= 11) layers = Math.max(2, layers);
  if (level >= 31) layers = Math.max(3, layers);
  layers = Math.min(4, Math.max(layers, Math.ceil(total / 20))); // 单层最多 20 个孔位
  const layerCounts = Array(layers).fill(Math.floor(total / layers));
  for (let i = 0; i < total % layers; i++) layerCounts[i]++;
  const screws = [];
  let id = 0;
  layerCounts.forEach((count, layer) => {
    const slots = Array.from({ length: 20 }, (_, i) => i);
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    for (let i = 0; i < count; i++) {
      const rust = level >= 11 && random() < Math.min(0.32, 0.16 + level * 0.004);
      const locked = level >= 21 && !rust && random() < Math.min(0.22, 0.08 + level * 0.003);
      screws.push({
        id, color: colorPool[id], layer,
        slot: slots[i], rust, locked, removed: false, unlocking: false
      });
      id++;
    }
  });
  const required = total + screws.filter(s => s.rust).length;
  const steps = required + cfg.slack;
  const timed = level >= 31 && level % 3 === 1;

  // 槽位：颜色少时等于颜色数（宽松），颜色多时故意少给 1~2 个，制造"先打包再拆"的取舍。
  const wanted = cfg.colors <= 4 ? cfg.colors : Math.max(4, cfg.colors - (level >= 41 ? 2 : 1));
  const probe = { colors: cfg.colors, layers, screws };
  let slots = wanted;
  while (slots < cfg.colors && !simulateSolvable(probe, slots)) slots++;

  const theme = themeFor(level);
  return {
    level, total, layers, colors: cfg.colors, screws, steps, required,
    slots, theme: theme.id, themeName: theme.name,
    timeLimit: timed ? Math.max(85, Math.round(required * 2.2)) : 0,
    drop: PARTS[(level * 7 + Math.floor(level / 3)) % PARTS.length],
    tip: level === 1 ? '点螺丝拆下，同色满 3 颗点盒子打包' :
      (level === 11 ? '生锈螺丝要拧两次，注意剩余步数' :
      (level === 21 ? '带锁螺丝需先解锁，不会消耗步数' :
      (timed ? '本关限时，先处理已满的颜色盒' : '')))
  };
}

/**
 * 星级规则：
 * 3★ = 不用道具、不复活，且剩余步数达到本关余量的约 2/3（余量为 0 的关卡即"干净通关"）；
 * 2★ = 用了磁铁/提示/+5步/加槽 道具，或步数不够余量门槛；
 * 1★ = 复活通关。
 */
function starRules(data) {
  const slack = Math.max(0, data.steps - data.required);
  const need3 = slack > 0 ? Math.max(1, Math.round(slack * 0.66)) : 0;
  return {
    slack,
    need3,
    label: need3 > 0 ? `3★ 剩余 ≥${need3} 步` : '3★ 不用道具通关'
  };
}

function starsFor(data, stepsLeft, used) {
  used = used || {};
  if (used.revive) return 1;
  if (used.magnet || used.hint || used.add || used.slot) return 2;
  return stepsLeft >= starRules(data).need3 ? 3 : 2;
}

module.exports = { COLORS, PARTS, THEMES, themeFor, generateLevel, starRules, starsFor, simulateSolvable };
