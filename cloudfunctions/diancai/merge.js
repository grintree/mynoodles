/**
 * 合并规则（纯函数，不依赖 wx-server-sdk，方便在本地 node 里直接测）
 *
 * 把「云端已有」和「客户端上传」两份状态合成一份：
 *  - dishes 按 id 合并，同 id 以后上传的为准；删除时间晚于条目创建时间（at）的，合并后不再出现
 *  - lib 按 name 合并，同上（删了同名材料又加回来，新加的 at 更晚，能保留）
 *  - orders 按 no 合并，时间倒序，只留最近 ORDER_CAP 单；delOrder 墓碑里的单号不再保留
 *  - staple / daily 以后上传的为准（daily 取更晚的那一天）
 *  - resetAt 大的赢：谁后点「恢复初始数据」，就整体用谁的数据，另一边的旧数据全部丢弃
 *  - 购物车 cart 不参与同步，由各手机自己保存
 */
const ORDER_CAP = 200;
const TOMB_TTL = 60 * 24 * 3600 * 1000; // 墓碑保留 60 天

function toNum(v) {
  const n = Number(v);
  return isFinite(n) && n > 0 ? n : 0;
}

function txt(v, max) {
  return String(v == null ? '' : v).slice(0, max);
}

function sanitizeDish(d) {
  if (!d || !d.id || !d.name) return null;
  const lines = (Array.isArray(d.lines) ? d.lines : [])
    .slice(0, 40)
    .map(function (l) {
      if (!l || !l.n) return null;
      const q = Number(l.q);
      return { n: txt(l.n, 20), q: isFinite(q) ? q : null, u: txt(l.u, 6) };
    })
    .filter(Boolean);
  return {
    id: txt(d.id, 40),
    name: txt(d.name, 30),
    type: txt(d.type, 12) || 'other',
    detail: txt(d.detail, 200),
    img: txt(d.img, 500), // 云存储 fileID 可能较长
    at: toNum(d.at), // 创建时间：删除墓碑只压在它之前创建的条目上
    lines: lines
  };
}

function sanitizeLib(l) {
  if (!l || !l.name) return null;
  return {
    id: txt(l.id, 40),
    name: txt(l.name, 20),
    cat: txt(l.cat, 12) || '其他',
    unit: txt(l.unit, 6),
    img: txt(l.img, 500), // 自定义材料图标（云存储 fileID）；老数据可能为空，靠名字匹配内置图
    at: toNum(l.at) // 同名材料被删后重新加回来，靠这个时间戳区分新老
  };
}

function sanitizeOrder(o) {
  if (!o || !o.no) return null;
  const items = (Array.isArray(o.items) ? o.items : [])
    .slice(0, 60)
    .map(function (i) {
      if (!i || !i.name) return null;
      const qty = Number(i.qty);
      return {
        dishId: txt(i.dishId, 40),
        name: txt(i.name, 30),
        type: txt(i.type, 12) || 'other',
        qty: isFinite(qty) ? qty : 1,
        lines: (Array.isArray(i.lines) ? i.lines : []).slice(0, 40).map(function (l) {
          const q = Number(l && l.q);
          return {
            n: txt(l && l.n, 20),
            q: isFinite(q) ? q : null,
            u: txt(l && l.u, 6)
          };
        })
      };
    })
    .filter(Boolean);
  return {
    no: txt(o.no, 40),
    ts: toNum(o.ts),
    note: txt(o.note, 100),
    items: items
  };
}

function sanitizeState(s) {
  const src = s && typeof s === 'object' ? s : {};
  return {
    dishes: (Array.isArray(src.dishes) ? src.dishes : []).map(sanitizeDish).filter(Boolean),
    lib: (Array.isArray(src.lib) ? src.lib : []).map(sanitizeLib).filter(Boolean),
    orders: (Array.isArray(src.orders) ? src.orders : [])
      .map(sanitizeOrder)
      .filter(Boolean)
      .sort(function (a, b) {
        return b.ts - a.ts;
      })
      .slice(0, ORDER_CAP),
    staple: !!src.staple,
    daily: src.daily && src.daily.day ? { day: txt(src.daily.day, 10), ids: (Array.isArray(src.daily.ids) ? src.daily.ids : []).slice(0, 20).map(function (x) { return txt(x, 40); }) } : null,
    delDish: pickTs(src.delDish),
    delLib: pickTs(src.delLib),
    delOrder: pickTs(src.delOrder),
    resetAt: toNum(src.resetAt),
    updatedAt: toNum(src.updatedAt)
  };
}

function pickTs(map) {
  const out = {};
  if (!map || typeof map !== 'object') return out;
  Object.keys(map).forEach(function (k) {
    const ts = toNum(map[k]);
    if (ts) out[txt(k, 40)] = ts;
  });
  return out;
}

function unionTs(a, b) {
  const out = {};
  [a, b].forEach(function (m) {
    Object.keys(m || {}).forEach(function (k) {
      const ts = toNum(m[k]);
      if (ts > (out[k] || 0)) out[k] = ts;
    });
  });
  return out;
}

function pruneTs(map, now) {
  const out = {};
  Object.keys(map || {}).forEach(function (k) {
    if (now - map[k] < TOMB_TTL) out[k] = map[k];
  });
  return out;
}

function pickDaily(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return String(b.day) >= String(a.day) ? b : a;
}

function merge(cur, inc, now) {
  const inc2 = sanitizeState(inc);
  if (!cur) return inc2;
  const cur2 = sanitizeState(cur);
  const clock = toNum(now) || Date.now();

  // 「恢复初始数据」谁后点，就整体听谁的
  if (inc2.resetAt > cur2.resetAt) return inc2;
  if (cur2.resetAt > inc2.resetAt) return cur2;

  const delDish = unionTs(cur2.delDish, inc2.delDish);
  const delLib = unionTs(cur2.delLib, inc2.delLib);
  const delOrder = unionTs(cur2.delOrder, inc2.delOrder);

  const dishes = {};
  cur2.dishes.forEach(function (d) {
    dishes[d.id] = d;
  });
  inc2.dishes.forEach(function (d) {
    dishes[d.id] = d;
  });

  const lib = {};
  cur2.lib.forEach(function (l) {
    lib[l.name] = l;
  });
  inc2.lib.forEach(function (l) {
    lib[l.name] = l;
  });

  const orders = {};
  cur2.orders.concat(inc2.orders).forEach(function (o) {
    orders[o.no] = o;
  });

  return {
    dishes: Object.keys(dishes)
      .filter(function (id) {
        const del = delDish[id];
        return !(del && del > (dishes[id].at || 0)); // 删除时间晚于创建时间才算删掉
      })
      .map(function (id) {
        return dishes[id];
      }),
    lib: Object.keys(lib)
      .filter(function (name) {
        const del = delLib[name];
        return !(del && del > (lib[name].at || 0));
      })
      .map(function (name) {
        return lib[name];
      }),
    orders: Object.keys(orders)
      .filter(function (no) {
        // 删除时间晚于下单时间才算删掉；订单号不会复用，正常恒为删除
        const del = delOrder[no];
        return !(del && del > (orders[no].ts || 0));
      })
      .map(function (no) {
        return orders[no];
      })
      .sort(function (a, b) {
        return b.ts - a.ts;
      })
      .slice(0, ORDER_CAP),
    staple: inc2.staple,
    daily: pickDaily(cur2.daily, inc2.daily),
    delDish: pruneTs(delDish, clock),
    delLib: pruneTs(delLib, clock),
    delOrder: pruneTs(delOrder, clock),
    resetAt: Math.max(cur2.resetAt, inc2.resetAt),
    updatedAt: Math.max(cur2.updatedAt, inc2.updatedAt)
  };
}

/* 超限时丢掉最旧的订单，云数据库单条记录上限 512KB */
function trimToSize(state, maxBytes) {
  const limit = maxBytes || 400 * 1024;
  let size = Buffer.byteLength(JSON.stringify(state), 'utf8');
  if (size <= limit) return state;
  const orders = state.orders.slice();
  while (orders.length && size > limit) {
    orders.pop();
    size = Buffer.byteLength(JSON.stringify(Object.assign({}, state, { orders: orders })), 'utf8');
  }
  state.orders = orders;
  return state;
}

module.exports = {
  ORDER_CAP: ORDER_CAP,
  TOMB_TTL: TOMB_TTL,
  sanitizeState: sanitizeState,
  merge: merge,
  trimToSize: trimToSize
};
