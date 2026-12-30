/**
 * 纯计算逻辑：不含任何 wx.* 调用，页面与页面之间共用。
 * 规则与 H5 原型完全一致：
 *  - 材料按「名称 + 归一化单位」双键合并，用量留空算「适量」
 *  - 随机按类型凑数，菜品不足时返回缺哪几道
 *  - 下单只乘一次份数（下单时把每道菜的材料按份数展开后汇总）
 */
const { FOODS } = require('./data.js');

const TYPES = { meat: '荤菜', vegetable: '素菜', soup: '汤品', staple: '主食', other: '其他' };
const TYPE_ORDER = ['all', 'meat', 'vegetable', 'soup', 'staple', 'other'];
const CAT_ORDER = ['蔬菜', '肉类', '蛋奶', '调味', '干货', '其他'];

const ICON = {};
FOODS.forEach(function (f) {
  ICON[f.n] = f.i;
});
const ICON_KEYS = Object.keys(ICON);
const DEFAULT_ICON = FOODS.length ? FOODS[0].i : '';

/** 只有按名字真匹配到才返回图片，匹配不到返回空串（新增材料表单用来判断是否变亮） */
function matchIcon(name) {
  const key = String(name == null ? '' : name).trim();
  if (!key) return '';
  if (ICON[key]) return ICON[key];
  for (let i = 0; i < ICON_KEYS.length; i++) {
    const k = ICON_KEYS[i];
    if (key.indexOf(k) >= 0 || k.indexOf(key) >= 0) return ICON[k];
  }
  return '';
}

/**
 * 按名字取内置食材图标。匹配不到时返回空串，不再用默认大葱硬填——
 * 新增材料要求上传自己的图标，历史无图数据由界面显示中性占位底色。
 */
function iconOf(name) {
  return matchIcon(name);
}

/**
 * 材料图标统一入口：优先用该材料自己上传的 img（云存储 fileID 或本地路径），
 * 其次才按名字匹配内置食材库。lib 为材料库数组。
 */
function libIcon(lib, name) {
  const key = String(name == null ? '' : name);
  if (Array.isArray(lib)) {
    for (let i = 0; i < lib.length; i++) {
      const it = lib[i];
      if (it && it.name === key && it.img) return it.img;
    }
  }
  return matchIcon(key);
}

/** 菜品封面：优先菜品自己上传的图，其次按第一样材料/菜名匹配内置图，都没有返回空 */
function dishImage(dish) {
  if (!dish) return '';
  if (dish.img) return dish.img;
  const first = dish.lines && dish.lines.length ? dish.lines[0].n : '';
  return matchIcon(first || dish.name);
}

function fmt(v) {
  const r = Math.round(Number(v) * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

function normUnit(u) {
  if (!u) return '';
  const t = String(u).trim().toLowerCase();
  if (['g', '克', 'gram'].indexOf(t) >= 0) return '克';
  if (['kg', '千克', '公斤'].indexOf(t) >= 0) return '千克';
  if (['ml', '毫升'].indexOf(t) >= 0) return '毫升';
  if (['l', '升'].indexOf(t) >= 0) return '升';
  return String(u).trim();
}

function catOfIng(lib, name) {
  for (let i = 0; i < lib.length; i++) {
    if (lib[i].name === name) return lib[i].cat;
  }
  return '其他';
}

/**
 * 汇总采购材料
 * @param {Array} items [{ name, type, qty, lines:[{n,q,u}] }]
 * @param {Array} lib   材料库，用来决定分类
 */
function aggregate(items, lib) {
  const map = {};
  const list = [];

  items.forEach(function (it) {
    const qty = Number(it.qty) > 0 ? Number(it.qty) : 1;
    (it.lines || []).forEach(function (l) {
      const name = String(l.n || '').trim();
      if (!name) return;
      const unit = normUnit(l.u);
      const key = name + '|' + (unit || '-');
      const per = Number(l.q);
      const total = per > 0 ? per * qty : null;

      if (map[key]) {
        const b = map[key];
        if (total !== null) b.qty = (b.qty || 0) + total;
        else b.taste = true;
        if (b.from.indexOf(it.name) < 0) b.from.push(it.name);
      } else {
        const row = {
          name: name,
          unit: unit,
          qty: total,
          taste: total === null,
          from: [it.name],
          cat: catOfIng(lib, name)
        };
        map[key] = row;
        list.push(row);
      }
    });
  });

  list.sort(function (a, b) {
    const ia = CAT_ORDER.indexOf(a.cat);
    const ib = CAT_ORDER.indexOf(b.cat);
    if (ia !== ib) return ia - ib;
    return a.name.localeCompare(b.name, 'zh');
  });

  return list;
}

function qtyText(line) {
  let t = '';
  if (line.qty) t += fmt(line.qty) + (line.unit || '');
  if (line.taste) t += (t ? ' + ' : '') + '适量';
  return t || '适量';
}

/** 采购清单按分类分组，返回 [{ cat, lines }] */
function groupByCat(lines) {
  const order = [];
  const bucket = {};
  lines.forEach(function (l) {
    if (!bucket[l.cat]) {
      bucket[l.cat] = [];
      order.push(l.cat);
    }
    bucket[l.cat].push(l);
  });
  return order.map(function (c) {
    return { cat: c, lines: bucket[c] };
  });
}

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

function orderNo() {
  const d = new Date();
  const stamp =
    d.getFullYear() +
    pad2(d.getMonth() + 1) +
    pad2(d.getDate()) +
    pad2(d.getHours()) +
    pad2(d.getMinutes()) +
    pad2(d.getSeconds());
  const rnd = Math.floor(Math.random() * 65536).toString(16).toUpperCase();
  return 'ORD' + stamp + ('0000' + rnd).slice(-4);
}

function padStart(s, n, ch) {
  s = String(s);
  while (s.length < n) s = ch + s;
  return s;
}

function timeText(ts) {
  const d = new Date(ts);
  return (
    d.getMonth() + 1 + '月' + d.getDate() + '日 ' + padStart(d.getHours(), 2, '0') + ':' + padStart(d.getMinutes(), 2, '0')
  );
}

function fullTimeText(ts) {
  const d = new Date(ts);
  return (
    d.getFullYear() +
    '/' +
    pad2(d.getMonth() + 1) +
    '/' +
    pad2(d.getDate()) +
    ' ' +
    pad2(d.getHours()) +
    ':' +
    pad2(d.getMinutes())
  );
}

function todayKey() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

const RULES = [
  { key: 'fourDishesOneSoup', title: '四菜一汤', sub: '2 荤 2 素 1 汤', badge: '4+1', need: [['meat', 2], ['vegetable', 2], ['soup', 1]] },
  { key: 'threeDishesOneSoup', title: '三菜一汤', sub: '1 荤 2 素 1 汤', badge: '3+1', need: [['meat', 1], ['vegetable', 2], ['soup', 1]] },
  { key: 'oneMeatOneVegetable', title: '一荤一素', sub: '1 荤 1 素', badge: '1+1', need: [['meat', 1], ['vegetable', 1]] }
];

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

/**
 * 按规则随机
 * @returns {Object} { ok:true, dishes:[] } 或 { ok:false, msg:'...' }
 */
function tryGenerate(state, ruleKey, withStaple) {
  const rule = RULES.filter(function (r) {
    return r.key === ruleKey;
  })[0];
  if (!rule) return { ok: false, msg: '规则不存在' };

  const picked = [];
  const used = {};
  const lack = [];

  rule.need.forEach(function (pair) {
    const type = pair[0];
    const count = pair[1];
    const pool = state.dishes.filter(function (d) {
      return d.type === type && !used[d.id];
    });
    if (pool.length < count) {
      lack.push(TYPES[type] + '还差' + (count - pool.length) + '道');
    } else {
      shuffle(pool)
        .slice(0, count)
        .forEach(function (d) {
          picked.push(d);
          used[d.id] = 1;
        });
    }
  });

  if (lack.length) {
    return { ok: false, msg: '菜品数量不够：' + lack.join('，') + '。请先到「管理」里加菜。' };
  }

  if (withStaple) {
    const pool = state.dishes.filter(function (d) {
      return d.type === 'staple' && !used[d.id];
    });
    if (pool.length) picked.push(pool[Math.floor(Math.random() * pool.length)]);
  }

  return { ok: true, dishes: picked };
}

module.exports = {
  TYPES: TYPES,
  TYPE_ORDER: TYPE_ORDER,
  CAT_ORDER: CAT_ORDER,
  FOODS: FOODS,
  RULES: RULES,
  matchIcon: matchIcon,
  iconOf: iconOf,
  libIcon: libIcon,
  dishImage: dishImage,
  fmt: fmt,
  normUnit: normUnit,
  aggregate: aggregate,
  qtyText: qtyText,
  groupByCat: groupByCat,
  orderNo: orderNo,
  timeText: timeText,
  fullTimeText: fullTimeText,
  todayKey: todayKey,
  tryGenerate: tryGenerate
};
