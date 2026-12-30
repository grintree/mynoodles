/* 业务规则自测：不依赖微信环境，直接跑纯逻辑 */
const path = require('path');
const ROOT = path.join(__dirname, '..');
const L = require(path.join(ROOT, 'utils', 'logic.js'));
const store = require(path.join(ROOT, 'utils', 'store.js'));

let fail = 0;
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) {
    fail++;
    console.log('  ✗ ' + name + ' 得到 ' + JSON.stringify(got) + ' 期望 ' + JSON.stringify(want));
  } else {
    console.log('  ✓ ' + name);
  }
}

const st = store.seedState();
console.log('[种子数据]');
eq('菜品数', st.dishes.length, 14);
eq('材料数', st.lib.length, 28);
eq('每道菜都有图', st.dishes.every(function (d) { return !!d.img; }), true);

console.log('\n[图标]');
eq('精确命中 土豆', L.iconOf('土豆'), '/img/veg-01.jpg');
eq('包含命中 青椒', L.iconOf('青椒丝'), '/img/veg-17.jpg');
eq('未命中不再用默认图硬填，返回空', L.iconOf('不存在的菜'), '');
eq('matchIcon 未命中返回空', L.matchIcon('不存在的菜'), '');
eq('libIcon 优先用材料自定义图', L.libIcon([{ name: '土豆', img: 'cloud://custom/tudou.png' }], '土豆'), 'cloud://custom/tudou.png');
eq('libIcon 无自定义时走内置匹配', L.libIcon([{ name: '土豆' }], '土豆'), '/img/veg-01.jpg');
eq('libIcon 未知材料返回空', L.libIcon([], '外星菜'), '');

console.log('\n[材料合并]');
// 西红柿炒蛋 x2 + 西红柿鸡蛋汤 x1：西红柿 2个*2 + 1个 = 5个；鸡蛋 3*2 + 2 = 8个
const items = [
  { name: '西红柿炒蛋', type: 'vegetable', qty: 2, lines: [{ n: '西红柿', q: 2, u: '个' }, { n: '鸡蛋', q: 3, u: '个' }, { n: '食用油', q: 30, u: '毫升' }] },
  { name: '西红柿鸡蛋汤', type: 'soup', qty: 1, lines: [{ n: '西红柿', q: 1, u: '个' }, { n: '鸡蛋', q: 2, u: '个' }, { n: '香油', q: null, u: '毫升' }] }
];
const agg = L.aggregate(items, st.lib);
const xhs = agg.filter(function (a) { return a.name === '西红柿'; })[0];
const jd = agg.filter(function (a) { return a.name === '鸡蛋'; })[0];
const xy = agg.filter(function (a) { return a.name === '香油'; })[0];
eq('西红柿合并数量', xhs.qty, 5);
eq('西红柿来源计数', xhs.from.length, 2);
eq('鸡蛋合并数量', jd.qty, 8);
eq('用量为空的算适量', xy.taste, true);
eq('适量文字', L.qtyText(xy), '适量');
eq('数量文字', L.qtyText(xhs), '5个');

console.log('\n[单位归一化]');
eq('g -> 克', L.normUnit('g'), '克');
eq('ml -> 毫升', L.normUnit('ML'), '毫升');
eq('个 保持', L.normUnit('个'), '个');
// 同名不同单位不合并
const agg2 = L.aggregate([
  { name: 'A', type: 'meat', qty: 1, lines: [{ n: '五花肉', q: 200, u: '克' }] },
  { name: 'B', type: 'meat', qty: 1, lines: [{ n: '五花肉', q: 1, u: '块' }] }
], st.lib);
eq('同名单不同单位分开', agg2.length, 2);

console.log('\n[随机]');
const r1 = L.tryGenerate(st, 'threeDishesOneSoup', false);
eq('三菜一汤成功', r1.ok, true);
eq('三菜一汤数量', r1.dishes.length, 4);
eq('三菜一汤类型分布', r1.dishes.map(function (d) { return d.type; }).sort(), ['meat', 'soup', 'vegetable', 'vegetable']);
const ids = r1.dishes.map(function (d) { return d.id; });
eq('不重复', new Set(ids).size, ids.length);

const r2 = L.tryGenerate(st, 'threeDishesOneSoup', true);
eq('带主食数量', r2.dishes.length, 5);
eq('带主食里含主食', r2.dishes.some(function (d) { return d.type === 'staple'; }), true);

// 菜不够时的提示
const poor = store.seedState();
poor.dishes = poor.dishes.filter(function (d) { return d.type !== 'soup'; });
const r3 = L.tryGenerate(poor, 'threeDishesOneSoup', false);
eq('缺汤时失败', r3.ok, false);
eq('缺汤提示', r3.msg.indexOf('汤品还差1道') >= 0, true);

console.log('\n[订单号 / 时间]');
const no = L.orderNo();
eq('订单号前缀', no.slice(0, 3), 'ORD');
eq('订单号长度', no.length, 21);
eq('时间格式', L.timeText(new Date(2026, 11, 30, 9, 5).getTime()), '12月30日 09:05');

console.log(fail ? '\n失败 ' + fail + ' 项' : '\n全部通过');
process.exit(fail ? 1 : 0);
