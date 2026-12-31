/**
 * 云同步合并逻辑自检（不连云端，纯 node 跑）
 *   node _tools\test_sync.js
 */
const path = require('path');
const M = require(path.join(__dirname, '..', 'cloudfunctions', 'diancai', 'merge.js'));

const T = Date.now(); // 用真实时间基准，和线上时间戳同量级
const MIN = 60 * 1000;

let pass = 0;
let fail = 0;

function ok(name, cond, extra) {
  if (cond) {
    pass++;
    console.log('  ✓ ' + name);
  } else {
    fail++;
    console.log('  ✗ ' + name + (extra ? '  → ' + JSON.stringify(extra) : ''));
  }
}

function base(extra) {
  return Object.assign(
    {
      dishes: [
        { id: 'd1', name: '可乐鸡翅', type: 'meat', lines: [{ n: '鸡翅', q: 8, u: '个' }] },
        { id: 'd2', name: '红烧肉', type: 'meat', lines: [] }
      ],
      lib: [
        { id: 'l1', name: '鸡翅', cat: '肉类', unit: '个' },
        { id: 'l2', name: '五花肉', cat: '肉类', unit: '克' }
      ],
      orders: [],
      staple: false,
      daily: null,
      delDish: {},
      delLib: {},
      delOrder: {},
      resetAt: 0,
      updatedAt: T - 100 * MIN
    },
    extra || {}
  );
}

function names(state) {
  return state.dishes.map(function (d) {
    return d.name;
  });
}

console.log('\n[1] 首次推送：云端为空');
{
  const a = base({
    dishes: base().dishes.concat([{ id: 'dA', name: '手撕包菜', type: 'vegetable', lines: [] }]),
    updatedAt: T - 60 * MIN
  });
  const r = M.merge(null, a, T);
  ok('原样接受客户端数据', r.dishes.length === 3 && names(r).indexOf('手撕包菜') >= 0);
}

console.log('\n[2] 两台手机各加一道菜，再互相推送');
{
  const a = base({
    dishes: base().dishes.concat([{ id: 'dA', name: '手撕包菜', type: 'vegetable', lines: [] }]),
    updatedAt: T - 50 * MIN
  });
  const cloud1 = M.merge(base(), a, T);
  ok('A 的菜进去了', names(cloud1).indexOf('手撕包菜') >= 0);

  const b = base({
    dishes: base().dishes.concat([{ id: 'dB', name: '干煸豆角', type: 'vegetable', lines: [] }]),
    updatedAt: T - 40 * MIN
  });
  const cloud2 = M.merge(cloud1, b, T);
  ok('A 的菜没被 B 的旧数据冲掉', names(cloud2).indexOf('手撕包菜') >= 0);
  ok('B 的菜也进去了', names(cloud2).indexOf('干煸豆角') >= 0);
  ok('一共 4 道', cloud2.dishes.length === 4, names(cloud2));
}

console.log('\n[3] A 删了菜，B 拿旧数据再推，不能复活');
{
  const tomb = {};
  tomb.d2 = T - 30 * MIN;
  const a = base({
    delDish: tomb,
    dishes: [{ id: 'd1', name: '可乐鸡翅', type: 'meat', lines: [] }],
    updatedAt: T - 30 * MIN
  });
  const cloud1 = M.merge(base(), a, T);
  ok('d2 被删掉', names(cloud1).indexOf('红烧肉') < 0, names(cloud1));

  const b = base({ updatedAt: T - 20 * MIN }); // B 手里还有 d2
  const cloud2 = M.merge(cloud1, b, T);
  ok('B 推送后 d2 依然不在', names(cloud2).indexOf('红烧肉') < 0, names(cloud2));
  ok('d1 还在', names(cloud2).indexOf('可乐鸡翅') >= 0);
}

console.log('\n[4] 两台手机各下一单，订单合并去重并按时间倒序');
{
  const a = base({
    orders: [{ no: 'A1', ts: T - 90 * MIN, note: '', items: [{ name: '可乐鸡翅', qty: 1, lines: [] }] }],
    updatedAt: T - 50 * MIN
  });
  const cloud1 = M.merge(base(), a, T);
  const b = base({
    orders: [
      { no: 'B1', ts: T - 30 * MIN, note: '少放辣', items: [{ name: '红烧肉', qty: 2, lines: [] }] },
      { no: 'A1', ts: T - 90 * MIN, note: '', items: [{ name: '可乐鸡翅', qty: 1, lines: [] }] }
    ],
    updatedAt: T - 20 * MIN
  });
  const cloud2 = M.merge(cloud1, b, T);
  ok('两单都在，且没重复', cloud2.orders.length === 2, cloud2.orders.map((o) => o.no));
  ok('新的在前', cloud2.orders[0].no === 'B1');
  ok('备注保留', cloud2.orders[0].note === '少放辣');
}

console.log('\n[5] 恢复初始数据：后点的整体覆盖');
{
  const resetState = base({ dishes: [], lib: [], orders: [], resetAt: T - 10 * MIN, updatedAt: T - 10 * MIN });
  const cloud1 = base({
    orders: [{ no: 'X1', ts: T - 40 * MIN, note: '', items: [] }],
    updatedAt: T - 40 * MIN
  });
  const cloud2 = M.merge(cloud1, resetState, T);
  ok('旧数据全部丢弃', cloud2.dishes.length === 0 && cloud2.orders.length === 0);

  const old = base({
    orders: [{ no: 'X2', ts: T - 5 * MIN, note: '', items: [] }],
    updatedAt: T - 5 * MIN
  });
  const cloud3 = M.merge(cloud2, old, T);
  ok('重置前的老数据推不回来', cloud3.dishes.length === 0 && cloud3.orders.length === 0, names(cloud3));
}

console.log('\n[6] 材料删了又加回来');
{
  const tomb = {};
  tomb['五花肉'] = T - 30 * MIN;
  const del = base({
    lib: [{ id: 'l1', name: '鸡翅', cat: '肉类', unit: '个' }],
    delLib: tomb,
    updatedAt: T - 30 * MIN
  });
  const cloud1 = M.merge(base(), del, T);
  ok('五花肉被删', cloud1.lib.some((l) => l.name === '五花肉') === false);

  // 用户重新加回同名材料：at 晚于墓碑时间
  const readd = base({
    updatedAt: T - 10 * MIN,
    delLib: {},
    lib: [
      { id: 'l1', name: '鸡翅', cat: '肉类', unit: '个' },
      { id: 'l9', name: '五花肉', cat: '肉类', unit: '克', at: T - 10 * MIN }
    ]
  });
  const cloud2 = M.merge(cloud1, readd, T);
  ok('撤销墓碑后能回来', cloud2.lib.some((l) => l.name === '五花肉') === true, cloud2.lib.map((l) => l.name));
}

console.log('\n[7] 超限裁剪订单');
{
  const many = [];
  for (let i = 0; i < 400; i++) {
    many.push({ no: 'N' + i, ts: T - 400 * MIN + i * 1000, note: '', items: [{ name: '可乐鸡翅', qty: 1, lines: [] }] });
  }
  const r = M.merge(null, base({ orders: many, updatedAt: T }), T);
  ok('最多留 ' + M.ORDER_CAP + ' 单', r.orders.length === M.ORDER_CAP, r.orders.length);
  ok('留下的是最新的', r.orders[0].no === 'N399');
}

console.log('\n[8] 体积超限时丢最旧订单');
{
  const many = [];
  for (let i = 0; i < 200; i++) {
    many.push({
      no: 'S' + i,
      ts: T - 200 * MIN + i * 1000,
      note: '备注'.repeat(20),
      items: [{ name: '红烧肉', qty: 1, lines: [{ n: '五花肉', q: 500, u: '克' }] }]
    });
  }
  const r = M.trimToSize(M.merge(null, base({ orders: many, updatedAt: T }), T), 20 * 1024);
  const size = Buffer.byteLength(JSON.stringify(r), 'utf8');
  ok('压到 20KB 以内', size <= 20 * 1024, size);
  ok('保留的是最新几单', r.orders[0].no === 'S199', r.orders[0] && r.orders[0].no);
}

console.log('\n[9] A 删了订单，B 拿旧订单再推，不能复活');
{
  const o1 = { no: 'O1', ts: T - 90 * MIN, note: '', items: [{ name: '可乐鸡翅', qty: 1, lines: [] }] };
  const tomb = {};
  tomb.O1 = T - 30 * MIN;

  // 云端原本有 O1；A 推送“订单为空 + O1 删除墓碑”
  const cloud1 = M.merge(
    base({ orders: [o1], updatedAt: T - 60 * MIN }),
    base({ orders: [], delOrder: tomb, updatedAt: T - 30 * MIN }),
    T
  );
  ok('O1 被删掉', cloud1.orders.length === 0, cloud1.orders.map((o) => o.no));
  ok('订单墓碑保留', !!cloud1.delOrder.O1, cloud1.delOrder);

  // B 手里还有 O1 的旧数据，稍后推送
  const cloud2 = M.merge(cloud1, base({ orders: [o1], updatedAt: T - 20 * MIN }), T);
  ok('B 推送后 O1 依然不在', cloud2.orders.some((o) => o.no === 'O1') === false, cloud2.orders.map((o) => o.no));

  // 墓碑在两台手机合并时取并集，不丢失
  const cloud3 = M.merge(
    base({ delOrder: { X: T - 10 * MIN } }),
    base({ delOrder: { O1: T - 30 * MIN } }),
    T
  );
  ok('不同订单的墓碑会合并', !!cloud3.delOrder.X && !!cloud3.delOrder.O1, cloud3.delOrder);
}

console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
