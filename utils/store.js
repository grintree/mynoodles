/**
 * 状态仓库 = 本地缓存 + 云端同步（微信云开发）
 *
 * 读写策略：
 *  1. 所有页面继续用同步的 get() / save()，界面零改动、断网照常用。
 *  2. save() 先写本地（wx.setStorageSync），再把整份数据防抖推到云函数，云端做合并后回传最新状态。
 *  3. 启动时先本地渲染，再异步拉云端；云端更新则替换本地并通知页面刷新（app.js 订阅）。
 *
 * 同步范围：菜品、材料、订单、主食开关、今日建议、删除墓碑、恢复初始数据时间。
 * 不参与同步：购物车 cart（各手机各点各的）、分类筛选 cat（纯界面状态）。
 */
const CONF = require('./cloudconfig.js');

const KEY = 'diancai_v1';
const GROUP = CONF.GROUP || 'family';
const CLOUD_FN = 'diancai';
const ORDER_CAP = 200; // 云端只保留最近 200 单，避免文档超限

const SEED_LIB = [
  ['大葱', '蔬菜', '根'], ['生姜', '蔬菜', '块'], ['大蒜', '蔬菜', '瓣'], ['小米辣', '蔬菜', '个'],
  ['香菜', '蔬菜', '把'], ['花椒', '调味', '克'], ['八角', '调味', '个'], ['桂皮', '调味', '块'],
  ['香叶', '调味', '片'], ['食用盐', '调味', '克'], ['白砂糖', '调味', '克'], ['冰糖', '调味', '克'],
  ['生抽', '调味', '毫升'], ['老抽', '调味', '毫升'], ['香醋', '调味', '毫升'], ['料酒', '调味', '毫升'],
  ['蚝油', '调味', '勺'], ['食用油', '调味', '毫升'], ['香油', '调味', '毫升'], ['黑胡椒', '调味', '克'],
  ['淀粉', '干货', '克'], ['鸡蛋', '蛋奶', '个'], ['西红柿', '蔬菜', '个'], ['土豆', '蔬菜', '个'],
  ['西兰花', '蔬菜', '棵'], ['鸡翅', '肉类', '个'], ['五花肉', '肉类', '克'], ['北豆腐', '蛋奶', '块']
];

const SEED_DISHES = [
  ['可乐鸡翅', 'meat', [['鸡翅', 8, '个'], ['生抽', 30, '毫升'], ['白砂糖', 20, '克'], ['大葱', 1, '根']]],
  ['红烧肉', 'meat', [['五花肉', 500, '克'], ['冰糖', 30, '克'], ['生抽', 40, '毫升'], ['生姜', 1, '块']]],
  ['青椒肉丝', 'meat', [['五花肉', 200, '克'], ['大蒜', 3, '瓣'], ['生抽', 15, '毫升']]],
  ['西红柿炒蛋', 'vegetable', [['西红柿', 2, '个'], ['鸡蛋', 3, '个'], ['食用油', 30, '毫升'], ['食用盐', 3, '克']]],
  ['酸辣土豆丝', 'vegetable', [['土豆', 2, '个'], ['小米辣', 3, '个'], ['香醋', 15, '毫升'], ['食用油', 20, '毫升']]],
  ['蒜蓉西兰花', 'vegetable', [['西兰花', 1, '棵'], ['大蒜', 4, '瓣'], ['食用油', 15, '毫升']]],
  ['麻婆豆腐', 'vegetable', [['北豆腐', 1, '块'], ['花椒', 3, '克'], ['小米辣', 2, '个'], ['淀粉', 10, '克']]],
  ['清炒时蔬', 'vegetable', [['西兰花', 1, '棵'], ['食用盐', 2, '克'], ['食用油', 15, '毫升']]],
  ['西红柿鸡蛋汤', 'soup', [['西红柿', 1, '个'], ['鸡蛋', 2, '个'], ['食用盐', 2, '克'], ['香油', 5, '毫升']]],
  ['紫菜蛋花汤', 'soup', [['鸡蛋', 2, '个'], ['食用盐', 2, '克'], ['香油', 3, '毫升']]],
  ['玉米排骨汤', 'soup', [['五花肉', 300, '克'], ['生姜', 1, '块'], ['食用盐', 3, '克']]],
  ['米饭', 'staple', []],
  ['蛋炒饭', 'staple', [['鸡蛋', 2, '个'], ['大葱', 1, '根'], ['食用油', 20, '毫升']]],
  ['葱花面', 'staple', [['大葱', 1, '根'], ['生抽', 15, '毫升'], ['香油', 5, '毫升']]]
];

function seedState() {
  return {
    dishes: SEED_DISHES.map(function (row, i) {
      return {
        id: 'd' + (i + 1),
        name: row[0],
        type: row[1],
        detail: '',
        img: '/img/dish/d' + (i + 1) + '.jpg',
        lines: row[2].map(function (l) {
          return { n: l[0], q: l[1], u: l[2] };
        })
      };
    }),
    lib: SEED_LIB.map(function (l, i) {
      return { id: 'l' + (i + 1), name: l[0], cat: l[1], unit: l[2] };
    }),
    cart: {}, // dishId -> 份数（只在本机，不上云）
    orders: [],
    staple: false,
    cat: 'all',
    daily: null,
    delDish: {}, // 删除墓碑：菜品 id -> 删除时间，防止别的手机上旧数据把它复活
    delLib: {}, // 删除墓碑：材料名 -> 删除时间
    delOrder: {}, // 删除墓碑：订单单号 no -> 删除时间，防止已删订单被云端合并回来
    resetAt: 0, // 上次「恢复初始数据」的时间，云端据此整体覆盖
    updatedAt: 0,
    rev: 0
  };
}

let state = null;

// ---------- 同步运行时状态 ----------
let cloudReady = false;
let initPromise = null;
let pending = false; // 有本地改动还没推上去
let chain = Promise.resolve();
let pushTimer = null;
let retry = 0;
let lastErr = null;
let lastToastAt = 0;
let subs = [];
let lastStamp = '';

function writeLocal() {
  try {
    wx.setStorageSync(KEY, state);
  } catch (e) {
    // 存储写满等异常不影响界面继续用
    console.warn('save fail', e);
  }
}

function load() {
  let raw = null;
  try {
    raw = wx.getStorageSync(KEY);
  } catch (e) {
    raw = null;
  }
  state = raw && raw.dishes && raw.lib ? raw : seedState();
  // 兼容旧数据缺字段
  if (!state.cart) state.cart = {};
  if (!state.orders) state.orders = [];
  if (typeof state.staple !== 'boolean') state.staple = false;
  if (!state.cat) state.cat = 'all';
  if (!state.delDish) state.delDish = {};
  if (!state.delLib) state.delLib = {};
  if (!state.delOrder) state.delOrder = {};
  if (typeof state.resetAt !== 'number') state.resetAt = 0;
  if (typeof state.updatedAt !== 'number') state.updatedAt = 0;
  if (typeof state.rev !== 'number') state.rev = 0;
  return state;
}

function get() {
  if (!state) load();
  return state;
}

/* ==================== 写入 ==================== */

function save() {
  const st = get();
  st.updatedAt = Date.now();
  writeLocal();
  pending = true;
  schedulePush(500);
}

function reset() {
  state = seedState();
  state.resetAt = Date.now();
  state.updatedAt = Date.now();
  writeLocal();
  pending = true;
  schedulePush(0);
  return state;
}

/* ==================== 云同步 ==================== */

function callCloud(action, data) {
  return new Promise(function (resolve, reject) {
    if (!cloudReady) {
      reject(new Error('云端未就绪'));
      return;
    }
    const payload = Object.assign({ action: action, group: GROUP }, data || {});
    wx.cloud.callFunction({
      name: CLOUD_FN,
      data: payload,
      success: function (res) {
        const r = res && res.result;
        if (r && r.ok === true) resolve(r);
        else reject(new Error((r && r.msg) || '云函数返回异常'));
      },
      fail: function (err) {
        reject(new Error((err && (err.errMsg || err.message)) || '云函数调用失败'));
      }
    });
  });
}

function cloudPayload() {
  const st = get();
  return {
    dishes: st.dishes,
    lib: st.lib,
    orders: st.orders,
    staple: st.staple,
    daily: st.daily,
    delDish: st.delDish,
    delLib: st.delLib,
    delOrder: st.delOrder,
    resetAt: st.resetAt,
    updatedAt: st.updatedAt
  };
}

function applyRemote(remote, rev) {
  if (!remote || !remote.dishes || !remote.lib) return;
  const st = get();
  const cart = st.cart || {};
  const cat = st.cat || 'all';

  state = {
    dishes: remote.dishes,
    lib: remote.lib,
    orders: remote.orders || [],
    staple: !!remote.staple,
    daily: remote.daily || null,
    delDish: remote.delDish || {},
    delLib: remote.delLib || {},
    delOrder: remote.delOrder || {},
    resetAt: Number(remote.resetAt) || 0,
    updatedAt: Number(remote.updatedAt) || 0,
    rev: Number(rev) || 0,
    cart: cart,
    cat: cat
  };

  // 购物车里指向已被删掉的菜品的项清掉（别的手机上删了这道菜）
  Object.keys(state.cart).forEach(function (id) {
    const alive = state.dishes.some(function (d) {
      return d.id === id;
    });
    if (!alive) delete state.cart[id];
  });

  writeLocal();
  notify();
}

function notify() {
  const st = get();
  const stamp = st.rev + '|' + st.updatedAt;
  if (stamp === lastStamp) return;
  lastStamp = stamp;
  const list = subs.slice();
  for (let i = 0; i < list.length; i++) {
    try {
      list[i]();
    } catch (e) {
      console.warn('sub fail', e);
    }
  }
}

function errText(e) {
  const msg = String((e && (e.errMsg || e.message)) || e || '');
  if (/FunctionName|could not be found|not found|找不到|未部署|FUNCTIONS_NOTFOUND/i.test(msg)) {
    return '云函数未部署，请右键上传';
  }
  if (/env|environment|环境|未开通|invalid scope|100003/i.test(msg)) {
    return '云环境未开通或环境ID有误';
  }
  if (/timeout|network|网络|disconnect|offline/i.test(msg)) {
    return '网络异常，稍后自动重试';
  }
  if (/collection|database|permission|denied|权限/i.test(msg)) {
    return '数据库异常，请看云函数日志';
  }
  return '云端暂不可用，数据已存本地';
}

function noteErr(e) {
  lastErr = e || null;
  // 完整错误打到 Console，方便定位（调试器 → Console，搜 [diancai]）
  console.warn('[diancai] 同步失败：', e);
  const now = Date.now();
  if (now - lastToastAt < 60000) return; // 一分钟内只提示一次，别刷屏
  lastToastAt = now;
  try {
    wx.showToast({ title: errText(e), icon: 'none', duration: 2200 });
  } catch (e2) {
    // ignore
  }
}

function schedulePush(delay) {
  if (!CONF.ENABLE_CLOUD) return;
  if (pushTimer) return;
  pushTimer = setTimeout(function () {
    pushTimer = null;
    enqueue(pushOnce);
  }, typeof delay === 'number' ? delay : 500);
}

function scheduleRetry() {
  retry++;
  if (retry > 5) return; // 先放弃，等下次改动或回到前台再试
  schedulePush(Math.min(30000, 2000 * retry));
}

function enqueue(fn) {
  chain = chain
    .then(function () {
      return fn();
    })
    .catch(function (e) {
      lastErr = e || null;
    });
  return chain;
}

function pushOnce() {
  if (!pending) return Promise.resolve();
  if (!cloudReady) return Promise.resolve();

  const snapshot = JSON.parse(JSON.stringify(cloudPayload()));
  pending = false;

  return callCloud('push', { state: snapshot }).then(
    function (r) {
      retry = 0;
      lastErr = null;
      if (!r || !r.state) return;
      const st = get();
      if (st.updatedAt <= snapshot.updatedAt) {
        // 推送期间本机没再改动，直接采用合并结果
        applyRemote(r.state, r.rev);
      } else {
        // 推送期间又改了，先记下版本号，继续推
        state.rev = Number(r.rev) || 0;
        writeLocal();
        pending = true;
        schedulePush(800);
      }
    },
    function (e) {
      pending = true;
      noteErr(e);
      scheduleRetry();
      throw e;
    }
  );
}

function pullOnce() {
  if (!cloudReady) return Promise.resolve();

  return callCloud('pull', {}).then(
    function (r) {
      retry = 0;
      lastErr = null;
      if (!r || !r.state || !r.state.dishes) {
        // 云端还没有数据：把本机这份当初始数据推上去
        pending = true;
        return pushOnce();
      }
      const st = get();
      if (st.updatedAt > Number(r.state.updatedAt || 0)) {
        // 本机改得更晚（离线期间改过），推上去让云端合并
        pending = true;
        return pushOnce();
      }
      applyRemote(r.state, r.rev);
      return null;
    },
    function (e) {
      noteErr(e);
      throw e;
    }
  );
}

function boot() {
  if (!CONF.ENABLE_CLOUD) return Promise.resolve();
  if (typeof wx === 'undefined' || !wx.cloud || typeof wx.cloud.init !== 'function') return Promise.resolve();
  try {
    const opt = { traceUser: true };
    if (CONF.ENV_ID) opt.env = CONF.ENV_ID;
    wx.cloud.init(opt);
    cloudReady = true;
    console.log('[diancai] 云初始化完成，环境：' + (CONF.ENV_ID || '默认环境') + '，家庭组：' + GROUP);
  } catch (e) {
    cloudReady = false;
    noteErr(e);
    return Promise.resolve();
  }
  return pullOnce();
}

/* 启动：先保证本地能用，再连云。返回的 Promise 在首次拉取结束后 resolve。 */
function init() {
  if (initPromise) return initPromise;
  get(); // 同步读出本地缓存，界面立刻可渲染
  initPromise = enqueue(boot);
  return initPromise;
}

/* 回到前台 / 想手动催一次同步 */
function sync() {
  if (!initPromise) return init();
  return enqueue(function () {
    if (!cloudReady) return boot();
    if (pending) return pushOnce();
    return pullOnce();
  });
}

/* 云端状态变化时的回调，返回取消订阅函数 */
function subscribe(fn) {
  if (typeof fn !== 'function') return function () {};
  subs.push(fn);
  return function () {
    subs = subs.filter(function (x) {
      return x !== fn;
    });
  };
}

function status() {
  const st = get();
  return {
    cloud: cloudReady,
    pending: pending,
    rev: st.rev,
    updatedAt: st.updatedAt,
    error: lastErr ? String(lastErr.message || lastErr.errMsg || lastErr) : ''
  };
}

module.exports = {
  KEY: KEY,
  get: get,
  save: save,
  reset: reset,
  seedState: seedState,
  init: init,
  sync: sync,
  subscribe: subscribe,
  status: status
};
