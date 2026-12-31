/**
 * 端到端同步自检：用假的 wx（内存 storage + 假云函数）把 utils/store.js 完整跑一遍
 *   node _tools\test_store_sync.js
 */
const path = require('path');
const M = require(path.join(__dirname, '..', 'cloudfunctions', 'diancai', 'merge.js'));

const STORE = path.join(__dirname, '..', 'utils', 'store.js');
const cloudDoc = { state: null, rev: 0 };

let pass = 0;
let fail = 0;
function ok(name, cond, extra) {
  if (cond) {
    pass++;
    console.log('  ✓ ' + name);
  } else {
    fail++;
    console.log('  ✗ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : ''));
  }
}

let current = null; // 当前“手里拿着哪台手机”

function makeDevice(name) {
  const dev = { name: name, mem: {} };
  dev.wx = {
    getStorageSync: function (k) {
      return dev.mem[k] ? JSON.parse(dev.mem[k]) : '';
    },
    setStorageSync: function (k, v) {
      dev.mem[k] = JSON.stringify(v);
    },
    showToast: function () {},
    cloud: {
      init: function () {},
      callFunction: function (opt) {
        const d = opt.data || {};
        setTimeout(function () {
          try {
            if (d.action === 'push') {
              const merged = M.merge(cloudDoc.state, d.state, Date.now());
              cloudDoc.state = merged;
              cloudDoc.rev = cloudDoc.rev + 1;
              opt.success({ result: { ok: true, state: merged, rev: cloudDoc.rev } });
            } else {
              opt.success({ result: { ok: true, state: cloudDoc.state, rev: cloudDoc.rev } });
            }
          } catch (e) {
            opt.fail({ errMsg: String(e) });
          }
        }, 0);
      }
    }
  };

  delete require.cache[require.resolve(STORE)];
  global.wx = dev.wx;
  dev.store = require(STORE);
  return dev;
}

function use(dev) {
  current = dev;
  global.wx = dev.wx;
}

function sleep(ms) {
  return new Promise(function (r) {
    setTimeout(r, ms);
  });
}

function names(st) {
  return st.dishes.map(function (d) {
    return d.name;
  });
}

(async function () {
  console.log('\n[1] 手机A 首次启动：云端没数据，把本地这份推上去');
  const A = makeDevice('A');
  use(A);
  await A.store.init();
  await sleep(200);
  ok('云端建好文档', cloudDoc.state && cloudDoc.state.dishes.length === 14, cloudDoc.state && cloudDoc.state.dishes.length);
  ok('本机也是 14 道菜', A.store.get().dishes.length === 14);

  console.log('\n[2] 手机A 加一道菜 → 手机B 首次打开就能看到');
  use(A);
  const stA = A.store.get();
  stA.dishes.push({ id: 'dX1', name: '手撕包菜', type: 'vegetable', lines: [], at: Date.now() });
  A.store.save();
  await sleep(1500);

  const B = makeDevice('B');
  use(B);
  await B.store.init();
  await sleep(200);
  ok('B 看到 A 加的菜', names(B.store.get()).indexOf('手撕包菜') >= 0, names(B.store.get()));
  ok('B 的购物车是空的（购物车不共享）', Object.keys(B.store.get().cart).length === 0);

  console.log('\n[3] 手机B 下单 → 手机A 回前台就能看到这一单');
  use(B);
  const stB = B.store.get();
  stB.orders.unshift({ no: 'B001', ts: Date.now(), note: '少放辣', items: [{ name: '手撕包菜', qty: 1, lines: [] }] });
  B.store.save();
  await sleep(1500);

  use(A);
  await A.store.sync();
  await sleep(200);
  const ordersA = A.store.get().orders;
  ok('A 看到 B 的订单', ordersA.length === 1 && ordersA[0].no === 'B001', ordersA.map((o) => o.no));
  ok('备注也同步了', ordersA[0].note === '少放辣');

  console.log('\n[4] 手机A 的购物车不受影响，且能在原处继续点菜');
  use(A);
  const stA2 = A.store.get();
  stA2.cart[stA2.dishes[0].id] = 2;
  A.store.save();
  await sleep(1200);
  use(B);
  await B.store.sync();
  await sleep(200);
  ok('B 的购物车没有被 A 的购物车覆盖', Object.keys(B.store.get().cart).length === 0, B.store.get().cart);
  ok('B 仍看到 15 道菜', B.store.get().dishes.length === 15, B.store.get().dishes.length);

  console.log('\n[5] 手机A 删一道菜 → 手机B 同步后也不再有');
  use(A);
  const target = A.store.get().dishes.filter(function (d) { return d.name === '手撕包菜'; })[0];
  const sA3 = A.store.get();
  sA3.dishes = sA3.dishes.filter(function (d) { return d.id !== target.id; });
  sA3.delDish = sA3.delDish || {};
  sA3.delDish[target.id] = Date.now();
  A.store.save();
  await sleep(1500);

  use(B);
  await B.store.sync();
  await sleep(200);
  ok('B 上这道菜消失了', names(B.store.get()).indexOf('手撕包菜') < 0, names(B.store.get()));

  console.log('\n[5b] 手机A 删订单 → 自己不复活，B 同步后也删除');
  use(A);
  const sAOrder = A.store.get();
  ok('删除前 A 有 B001 这单', sAOrder.orders.some((o) => o.no === 'B001'), sAOrder.orders.map((o) => o.no));
  sAOrder.orders = sAOrder.orders.filter((o) => o.no !== 'B001');
  sAOrder.delOrder = sAOrder.delOrder || {};
  sAOrder.delOrder.B001 = Date.now();
  A.store.save();
  await sleep(1500);
  ok('A 删除后本地没有 B001', A.store.get().orders.some((o) => o.no === 'B001') === false);
  await A.store.sync(); // 再拉一次云端合并结果，验证不会“一秒复活”
  await sleep(300);
  ok('A 同步后 B001 仍未复活', A.store.get().orders.some((o) => o.no === 'B001') === false, A.store.get().orders.map((o) => o.no));

  use(B);
  await B.store.sync();
  await sleep(300);
  ok('B 同步后 B001 也被删除', B.store.get().orders.some((o) => o.no === 'B001') === false, B.store.get().orders.map((o) => o.no));

  console.log('\n[6] 手机B 断网也能改，联网后补推');
  use(B);
  const goodCloud = global.wx.cloud;
  global.wx.cloud = { init: function () {}, callFunction: function (o) { o.fail({ errMsg: 'network error' }); } };
  const sB2 = B.store.get();
  sB2.dishes.push({ id: 'dB2', name: '离线加的菜', type: 'vegetable', lines: [], at: Date.now() });
  B.store.save();
  await sleep(1500);
  ok('断网时本地照样能改', names(B.store.get()).indexOf('离线加的菜') >= 0);
  ok('失败被记下来了', B.store.status().error.length > 0, B.store.status());
  global.wx.cloud = goodCloud;
  await B.store.sync();
  await sleep(1200);

  use(A);
  await A.store.sync();
  await sleep(200);
  ok('恢复网络后 A 收到离线期间加的菜', names(A.store.get()).indexOf('离线加的菜') >= 0, names(A.store.get()));

  console.log('\n[7] 「恢复初始数据」整体覆盖，老数据推不回来');
  use(A);
  A.store.reset();
  await sleep(1500);
  use(B);
  await B.store.sync();
  await sleep(200);
  ok('B 也被重置成 14 道菜', B.store.get().dishes.length === 14, B.store.get().dishes.length);
  ok('订单清空', B.store.get().orders.length === 0);

  console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
  process.exit(fail ? 1 : 0);
})();
