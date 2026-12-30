const store = require('../../utils/store.js');
const L = require('../../utils/logic.js');

const app = getApp();

function dishVM(d) {
  return {
    id: d.id,
    name: d.name,
    img: L.dishImage(d),
    typeText: L.TYPES[d.type] || '其他'
  };
}

Page({
  data: {
    dailyNames: '',
    dailyMeta: '',
    hasDaily: false,
    rules: [],
    staple: false,
    result: [],
    toastMsg: '',
    toastOn: false
  },

  onShow() {
    this.refresh();
  },

  /* 今日建议：同一天固定，换一批才更新 */
  ensureDaily(st) {
    const day = L.todayKey();
    if (!st.daily || st.daily.day !== day || !st.daily.ids || !st.daily.ids.length) {
      const r = L.tryGenerate(st, 'threeDishesOneSoup', false);
      st.daily = { day: day, ids: r.ok ? r.dishes.map(function (d) { return d.id; }) : [] };
      store.save();
    }
  },

  refresh() {
    const st = store.get();
    this.ensureDaily(st);

    // 今日建议展示
    let daily = (st.daily.ids || [])
      .map(function (id) {
        return st.dishes.filter(function (d) {
          return d.id === id;
        })[0];
      })
      .filter(Boolean);

    if (daily.length < 2) {
      const r = L.tryGenerate(st, 'oneMeatOneVegetable', false);
      daily = r.ok ? r.dishes : [];
    }

    const lastRandom = app.globalData.lastRandom || [];

    this.setData({
      hasDaily: daily.length > 0,
      dailyNames: daily.length
        ? daily.map(function (d) { return d.name; }).join(' · ')
        : '还没有足够的菜',
      dailyMeta: daily.length
        ? daily.map(function (d) { return L.TYPES[d.type] || '其他'; }).join(' + ')
        : '先去「管理」里加几道菜',
      rules: L.RULES.map(function (r) {
        return { key: r.key, title: r.title, sub: r.sub, badge: r.badge };
      }),
      staple: !!st.staple,
      result: lastRandom.map(dishVM)
    });
  },

  toast(msg) {
    const that = this;
    this.setData({ toastMsg: msg, toastOn: true });
    clearTimeout(this._tt);
    this._tt = setTimeout(function () {
      that.setData({ toastOn: false });
    }, 2000);
  },

  addDishes(list) {
    if (!list || !list.length) {
      this.toast('没有可加入的菜');
      return;
    }
    const st = store.get();
    list.forEach(function (d) {
      st.cart[d.id] = (st.cart[d.id] || 0) + 1;
    });
    store.save();
    this.toast('已加入 ' + list.length + ' 道菜到购物车');
  },

  /* ---------- 今日建议 ---------- */
  dailyAdd() {
    const st = store.get();
    const list = (st.daily.ids || [])
      .map(function (id) {
        return st.dishes.filter(function (d) {
          return d.id === id;
        })[0];
      })
      .filter(Boolean);
    this.addDishes(list);
  },

  dailyReroll() {
    const st = store.get();
    const r = L.tryGenerate(st, 'threeDishesOneSoup', false);
    if (!r.ok) {
      this.toast(r.msg);
      return;
    }
    st.daily = { day: L.todayKey(), ids: r.dishes.map(function (d) { return d.id; }) };
    store.save();
    this.refresh();
    this.toast('换了一批');
  },

  /* ---------- 规则随机 ---------- */
  onRule(e) {
    const key = e.currentTarget.dataset.rule;
    const st = store.get();
    const r = L.tryGenerate(st, key, !!st.staple);
    if (!r.ok) {
      app.globalData.lastRandom = [];
      this.refresh();
      this.toast(r.msg);
      return;
    }
    app.globalData.lastRandom = r.dishes;
    this.refresh();
    this.toast('随机出 ' + r.dishes.length + ' 道菜');
  },

  reroll() {
    this.onRule({ currentTarget: { dataset: { rule: 'threeDishesOneSoup' } } });
  },

  randomAddAll() {
    this.addDishes(app.globalData.lastRandom || []);
  },

  onToggleStaple() {
    const st = store.get();
    st.staple = !st.staple;
    store.save();
    this.refresh();
  },

  goMenu() {
    wx.switchTab({ url: '/pages/menu/menu' });
  }
});
