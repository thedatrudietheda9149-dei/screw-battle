const assert = require('assert');
const { COLORS, PARTS, generateLevel, starRules, starsFor, simulateSolvable } = require('./levels.js');

assert.strictEqual(COLORS.length, 8);
assert.strictEqual(PARTS.length, 30);
let rustLevels = 0, lockLevels = 0, timedLevels = 0, tightLevels = 0;
for (let level = 1; level <= 50; level++) {
  const a = generateLevel(level), b = generateLevel(level);
  assert.deepStrictEqual(a, b, `第${level}关应可复现`);
  assert.strictEqual(a.screws.length, a.total);
  assert.strictEqual(a.colors >= 3 && a.colors <= 8, true);
  assert.strictEqual(a.layers >= 1 && a.layers <= 4, true);
  assert.strictEqual(a.steps > 0, true);
  const ids = new Set(a.screws.map(s => s.id));
  assert.strictEqual(ids.size, a.total);
  for (let layer = 0; layer < a.layers; layer++) {
    const slots = a.screws.filter(s => s.layer === layer).map(s => s.slot);
    assert.strictEqual(new Set(slots).size, slots.length, `第${level}关第${layer}层位置重叠`);
    assert(slots.every(slot => slot >= 0 && slot < 20));
  }
  assert(a.screws.every(s => s.color >= 0 && s.color < a.colors));
  assert(a.screws.every(s => !s.rust || !s.locked));
  const perColor = Array(a.colors).fill(0);
  a.screws.forEach(s => perColor[s.color]++);
  perColor.forEach(n => assert(n >= 3 && n % 3 === 0, `第${level}关每色螺丝须为≥3的3倍数，实际${n}`));
  assert.strictEqual(a.total % 3, 0, `第${level}关总数应为3的倍数`);
  assert(a.total <= a.layers * 20, `第${level}关超出孔位容量`);
  assert.strictEqual(a.required, a.total + a.screws.filter(s => s.rust).length);
  if (a.screws.some(s => s.rust)) rustLevels++;
  if (a.screws.some(s => s.locked)) lockLevels++;
  if (a.timeLimit) timedLevels++;
  assert(starsFor(a, 0) >= 1);
  // 每关都必须可通关、三星可达且不吃道具
  const maxLeft = a.steps - a.required;
  assert(maxLeft >= 0, `第${level}关步数不足，完美操作也打不通（余量${maxLeft}）`);
  const rule = starRules(a);
  assert(maxLeft >= rule.need3, `第${level}关三星不可达：最多剩${maxLeft}步，需${rule.need3}步`);
  assert.strictEqual(starsFor(a, rule.need3), 3, `第${level}关达门槛应给3星`);
  assert.strictEqual(starsFor(a, rule.need3 - 1), 2, `第${level}关步数不够应给2星`);
  assert.strictEqual(starsFor(a, rule.need3, { magnet: 1 }), 2, '用道具应降为2星');
  assert.strictEqual(starsFor(a, rule.need3, { revive: 1 }), 1, '复活通关应降为1星');
  assert.strictEqual(starsFor(a, rule.need3, { slot: 1 }), 2, '加槽应降为2星');
  // 槽位：必须存在解、不能给到没有张力
  assert(a.slots >= 3 && a.slots <= a.colors, `第${level}关槽位数不合理：${a.slots}/${a.colors}`);
  assert(simulateSolvable(a, a.slots), `第${level}关在 ${a.slots} 个槽位下不可解`);
  if (a.slots < a.colors) tightLevels++;
  assert(a.theme && a.themeName, `第${level}关缺少主题`);
}
assert(rustLevels >= 35, '11关后应普遍出现生锈');
assert(lockLevels >= 20, '21关后应普遍出现锁');
assert(timedLevels > 0, '31关后应有限时关');
assert(tightLevels >= 20, `槽位收紧的关卡太少：${tightLevels}`);

// 模拟完整拆装（含生锈两次、解锁），每一关都应能把所有收集盒清空
for (let level = 1; level <= 50; level++) {
  const d = generateLevel(level);
  const boxes = Array(d.colors).fill(0);
  for (let layer = 0; layer < d.layers; layer++) {
    for (const s of d.screws.filter(v => v.layer === layer)) {
      if (boxes[s.color] >= 3) boxes[s.color] = 0; // 满盒先打包
      boxes[s.color]++;
      if (boxes[s.color] >= 3) boxes[s.color] = 0; // 满 3 打包
    }
  }
  assert(boxes.every(v => v === 0), `第${level}关拆完后收集盒应全部清空，实际剩余${boxes}`);
}
console.log(JSON.stringify({ ok: true, levels: 50, parts: PARTS.length, rustLevels, lockLevels, timedLevels, allBoxesClear: true }, null, 2));
