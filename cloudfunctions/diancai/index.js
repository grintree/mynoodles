/**
 * 云函数 diancai：家里的点菜本的共享数据存取
 *
 * 运行环境：CloudBase 云函数（PG 模式 / pgdoc），Node.js 20/24。
 *  - 依赖 @cloudbase/node-sdk 4.x。
 *  - 函数配置里需要注入 CLOUDBASE_APIKEY（V2「API Key 设置」）；
 *    V1/兼容运行时通常自带 TCB_ENV 与密钥，可直接运行。
 *  - 数据库走 PG Document（pgdoc）：需启用 pgdoc 并创建集合 diancai_state。
 *
 * 两个关键兼容点：
 *  1. pgdoc 的 _id 是平台生成的 ObjectId，不能用自定义 'g_family' 当主键，
 *     统一用普通字段 group='family' 区分家庭，取真实 _id 后再更新。
 *  2. @cloudbase/node-sdk 4.x 服务端的 add(doc) / update(doc) 直接传字段对象，
 *     不像 wx-server-sdk 要包 { data }。早期误包一层会把业务字段嵌进 data，
 *     读取时用 unwrapDoc 兼容这种历史文档。
 *
 * 客户端只发 pull / push；集合权限设为最严格，小程序不直连数据库，全部经本函数。
 */
const tcb = require('@cloudbase/node-sdk');
const M = require('./merge.js');

// 优先用运行时注入的环境变量；都没有时用本家庭环境 ID 兜底。
const FALLBACK_ENV = 'give-me-delicious-d6d9fg319756fb';
const envId =
  process.env.TCB_ENV ||
  process.env.CLOUDBASE_ENV_ID ||
  process.env.ENV_ID ||
  FALLBACK_ENV;
const app = tcb.init({ env: envId });
const db = app.database();

const COLL = 'diancai_state';
const GROUP_DEFAULT = 'family';
const QUERY_LIMIT = 100; // 家庭单组，正常只有 1 条；上限仅为兜底

function toInt(v) {
  const n = parseInt(v, 10);
  return isFinite(n) && n > 0 ? n : 0;
}

function pickOpenid(context) {
  try {
    if (app && typeof app.getWXContext === 'function') {
      const w = app.getWXContext() || {};
      if (w.OPENID) return w.OPENID;
    }
  } catch (e) {
    // 非微信网关调用时没有 WX 上下文，忽略
  }
  if (context) {
    return (
      context.OPENID ||
      context.openId ||
      (context.userInfo && context.userInfo.openId) ||
      ''
    );
  }
  return '';
}

/* ---------------- 文档读取与归一化 ---------------- */

function docIdOf(d) {
  return d && (d._id || d.id) ? String(d._id || d.id) : '';
}

// 本函数写入的快照一定带 state 对象
function isStateDoc(d) {
  return !!(d && d.state && typeof d.state === 'object');
}

// 兼容早期误写成 { _id, data: { group, state, ... } } 的嵌套文档：
// 顶层没有 state/group、但 data 里有时，把内层业务对象摊平，并保留真实 _id。
function unwrapDoc(d) {
  if (!d || typeof d !== 'object') return d;
  const nested = d.data;
  const needUnwrap =
    nested &&
    typeof nested === 'object' &&
    !isStateDoc(d) &&
    (isStateDoc(nested) || !!nested.group);
  if (!needUnwrap) return d;

  const out = Object.assign({}, nested);
  if (d._id != null && out._id == null) out._id = d._id;
  if (d.id != null && out.id == null) out.id = d.id;
  return out;
}

function normalizeDbError(e) {
  const msg = String((e && (e.errMsg || e.message)) || e);
  if (/collection .*not (exist|found)|集合不存在|DATABASE_COLLECTION_NOT_EXIST|RESOURCE_NOT_FOUND|relation .*does not exist|undefined_table/i.test(msg)) {
    return new Error('集合 diancai_state 不存在（或未启用 pgdoc），请先在文档型数据库中创建该集合');
  }
  return e;
}

// 家庭集合数据量很小，直接全量读取后在内存按 group 过滤，
// 避免 where 字段在不同驱动 / 嵌套结构下的查询差异。
async function listDocs(group) {
  let rows;
  try {
    const r = await db.collection(COLL).limit(QUERY_LIMIT).get();
    rows = Array.isArray(r && r.data) ? r.data : [];
  } catch (e) {
    throw normalizeDbError(e);
  }
  return rows
    .map(unwrapDoc)
    .filter(function (d) {
      return d && (!d.group || d.group === group);
    });
}

function orderByTime(docs) {
  return docs.slice().sort(function (a, b) {
    const ta = Number(a && a.updatedAt) || 0;
    const tb = Number(b && b.updatedAt) || 0;
    if (ta !== tb) return ta - tb; // 旧 -> 新，按时间演进顺序 fold
    return (Number(a && a.rev) || 0) - (Number(b && b.rev) || 0);
  });
}

function maxRev(docs) {
  return docs.reduce(function (m, d) {
    return Math.max(m, toInt(d && d.rev));
  }, 0);
}

// 选最新的一条作为主文档（后续更新它）
function pickPrimary(docs) {
  if (!docs.length) return null;
  return orderByTime(docs)[docs.length - 1];
}

// 把多条历史快照按时间顺序合并；incoming 存在时（push）最后并入本次上传。
// pull 时 incoming 传 null，不能把空 state 当新数据 merge，否则会清掉开关位。
function foldDocs(docs, incoming, now) {
  let base = null;
  orderByTime(docs).forEach(function (d) {
    if (isStateDoc(d)) base = M.merge(base, d.state, now);
  });
  if (incoming) base = M.merge(base, incoming, now);
  if (!base) return null;
  return M.trimToSize(base);
}

async function removeDocs(ids) {
  for (const id of ids) {
    try {
      await db.collection(COLL).doc(id).remove();
    } catch (e) {
      // 清理失败不影响主流程：旧快照仍会在下次被 fold，合并不产生重复
      console.warn('[diancai] 清理重复文档失败：', id, e && (e.message || e.errMsg));
    }
  }
}

/* ---------------- pull / push ---------------- */

async function pull(group) {
  const all = await listDocs(group);
  const docs = all.filter(isStateDoc);
  if (!docs.length) return { state: null, rev: 0 };
  const merged = foldDocs(docs, null, Date.now());
  if (!merged) return { state: null, rev: maxRev(docs) };
  return { state: merged, rev: maxRev(docs) };
}

async function push(group, incoming, openid) {
  if (!incoming || !Array.isArray(incoming.dishes) || !Array.isArray(incoming.lib)) {
    throw new Error('state 结构不对');
  }

  const now = Date.now();
  const all = await listDocs(group);
  const docs = all.filter(isStateDoc); // 只合并/更新本函数写入的快照
  const merged = foldDocs(docs, incoming, now);
  const rev = maxRev(docs) + 1;
  const payload = {
    group: group,
    rev: rev,
    state: merged,
    updatedAt: now,
    lastWriter: openid
  };

  const primary = pickPrimary(docs);
  const primaryId = docIdOf(primary);

  // 注意：node-sdk 4.x 直接传字段对象，不要再包 { data }。
  if (primaryId) {
    await db.collection(COLL).doc(primaryId).update(payload);
  } else {
    await db.collection(COLL).add(payload);
  }

  // 其余重复快照的内容已经 fold 进 merged，安全删除；手动杂项不在 docs 内，不会被删
  const extraIds = docs
    .map(docIdOf)
    .filter(function (id) {
      return id && id !== primaryId;
    });
  if (extraIds.length) await removeDocs(extraIds);

  return { state: merged, rev: rev, deduped: extraIds.length };
}

function friendlyError(e) {
  const msg = String((e && (e.errMsg || e.message)) || e || '未知错误');
  if (/permission|denied|unauthorized|403|forbidden|apikey|api key|CLOUDBASE_APIKEY|auth/i.test(msg)) {
    return '数据库访问被拒绝，请检查函数的 API Key / 权限配置：' + msg;
  }
  return msg;
}

exports.main = async (event, context) => {
  const ev = event || {};
  const action = String(ev.action || 'pull');
  const group =
    String(ev.group || GROUP_DEFAULT)
      .replace(/[^\w-]/g, '')
      .slice(0, 40) || GROUP_DEFAULT;
  const openid = pickOpenid(context);

  try {
    if (action === 'push') {
      const res = await push(group, ev.state, openid);
      return { ok: true, state: res.state, rev: res.rev, deduped: res.deduped };
    }

    const res = await pull(group);
    return { ok: true, state: res.state, rev: res.rev };
  } catch (e) {
    console.error('[diancai] 云函数错误：', e);
    return { ok: false, msg: friendlyError(e) };
  }
};

// 导出纯函数便于本地测试
exports._internals = {
  listDocs: listDocs,
  foldDocs: foldDocs,
  pickPrimary: pickPrimary,
  maxRev: maxRev,
  docIdOf: docIdOf,
  isStateDoc: isStateDoc,
  unwrapDoc: unwrapDoc
};
