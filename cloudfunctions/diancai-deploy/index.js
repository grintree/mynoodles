/**
 * 云函数 diancai：家里的点菜本的共享数据存取
 *
 * 运行环境：CloudBase 云函数 V2（PG 模式），Node.js 24。
 *  - 依赖 @cloudbase/node-sdk 4.x，不再使用 wx-server-sdk 的自动密钥。
 *  - 函数配置里必须打开「API Key 设置」，运行时会注入 CLOUDBASE_APIKEY，
 *    SDK 通过 SYMBOL_CURRENT_ENV 自动读取 TCB_ENV / CLOUDBASE_APIKEY。
 *  - 数据库走 PG Document（pgdoc）：需先在腾讯云控制台启用 pgdoc 并创建集合 diancai_state。
 *
 * 客户端只发 pull / push 两个动作；集合权限设为最严格，小程序不直连数据库，全部经本函数。
 */
const tcb = require('@cloudbase/node-sdk');
const M = require('./merge.js');

const app = tcb.init({ env: tcb.SYMBOL_CURRENT_ENV });
const db = app.database();

const COLL = 'diancai_state';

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

async function readDoc(id) {
  try {
    const r = await db.collection(COLL).doc(id).get();
    // doc().get() 的 data 是单条文档对象；个别版本返回数组，做个兼容
    const data = r && r.data;
    if (Array.isArray(data)) return data[0] || null;
    return data || null;
  } catch (e) {
    const msg = String((e && (e.errMsg || e.message)) || e);
    console.warn('[diancai] readDoc 失败（按无文档处理）：', msg);
    return null;
  }
}

async function push(id, group, incoming, openid) {
  if (!incoming || !Array.isArray(incoming.dishes) || !Array.isArray(incoming.lib)) {
    throw new Error('state 结构不对');
  }

  let lastErr = null;
  for (let i = 0; i < 3; i++) {
    const cur = await readDoc(id);
    const merged = M.trimToSize(M.merge(cur ? cur.state : null, incoming, Date.now()));
    const rev = toInt(cur && cur.rev) + 1;
    const data = {
      group: group,
      rev: rev,
      state: merged,
      updatedAt: Date.now(),
      lastWriter: openid
    };

    if (cur && (cur._id || cur.id)) {
      await db
        .collection(COLL)
        .doc(id)
        .update({ data: data });
      return { state: merged, rev: rev };
    }

    try {
      await db
        .collection(COLL)
        .add({ data: Object.assign({ _id: id }, data) });
      return { state: merged, rev: rev };
    } catch (e) {
      lastErr = e;
      const msg = String((e && (e.errMsg || e.message)) || e);
      // 集合没建时重试也没用，直接给出可操作的提示
      if (/collection .*not (exist|found)|集合不存在|DATABASE_COLLECTION_NOT_EXIST|RESOURCE_NOT_FOUND/i.test(msg)) {
        throw new Error('集合 diancai_state 不存在，请先在云开发控制台创建该集合');
      }
      // 并发下别的请求刚好建好文档，再来一轮
      if (i === 2) throw e;
    }
  }
  throw lastErr || new Error('写入失败，请重试');
}

exports.main = async (event, context) => {
  const ev = event || {};
  const action = String(ev.action || 'pull');
  const group =
    String(ev.group || 'family')
      .replace(/[^\w-]/g, '')
      .slice(0, 40) || 'family';
  const id = 'g_' + group;
  const openid = pickOpenid(context);

  try {
    if (action === 'push') {
      const res = await push(id, group, ev.state, openid);
      return { ok: true, state: res.state, rev: res.rev };
    }

    const doc = await readDoc(id);
    if (!doc || !doc.state) return { ok: true, state: null, rev: 0 };
    return { ok: true, state: doc.state, rev: toInt(doc.rev) };
  } catch (e) {
    console.error('[diancai] 云函数错误：', e);
    return {
      ok: false,
      msg: String((e && (e.errMsg || e.message)) || e)
    };
  }
};
