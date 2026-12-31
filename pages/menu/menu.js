const store = require('../../utils/store.js');
const L = require('../../utils/logic.js');

Page({
  data: {
    q: '',
    cat: 'all',
    chips: [],
    list: [],
    cartCount: 0,
    sumText: '还没选菜',
    sumHint: '点卡片右下角 ＋ 加入',
    sheet: '',
    cartRows: [],
    cartTotal: 0,
    note: '',
    detail: null,
    toastMsg: '',
    toastOn: false,
    showTop: false
  },

  onLoad() {
    // 用 rpx 换算阈值：下滑约 700rpx 出现，回退到 620rpx 内隐藏（滞回，防临界抖动）
    let width = 375;
    try {
      width = wx.getSystemInfoSync().windowWidth || 375;
    } catch (e) {}
    const rpx = width / 750;
    this.topShowAt = 700 * rpx;
    this.topHideAt = 620 * rpx;
    this.topShown = false;
  },

  onPageScroll(e) {
    const st = (e && e.scrollTop) || 0;
    let next = this.topShown;
    if (!next && st > this.topShowAt) next = true;
    else if (next && st < this.topHideAt) next = false;
    if (next !== this.topShown) {
      this.topShown = next;
      this.setData({ showTop: next });
    }
  },

  backToTop() {
    this.topShown = false;
    this.setData({ showTop: false });
    wx.pageScrollTo({ scrollTop: 0, duration: 280 });
  },

  onShow() {
    const st = store.get();
    this.setData({ q: '', cat: st.cat || 'all' });
    this.refresh();
  },

  // 顶部下拉：立刻和云端同步一次（家人新加的菜/订单）
  onPullDownRefresh() {
    const stop = () => {
      try {
        this.refresh();
      } catch (e) {}
      wx.stopPullDownRefresh();
    };
    try {
      Promise.resolve(store.sync()).then(stop, stop);
    } catch (e) {
      stop();
    }
  },

  /* ---------- 渲染 ---------- */
  refresh() {
    const st = store.get();

    // 分类 chips：只显示有菜的
    const counts = {};
    st.dishes.forEach(function (d) {
      counts[d.type] = (counts[d.type] || 0) + 1;
    });
    const chips = L.TYPE_ORDER.filter(function (t) {
      return t === 'all' || counts[t];
    }).map(function (t) {
      return {
        key: t,
        label: t === 'all' ? '全部 ' + st.dishes.length : L.TYPES[t] + ' ' + counts[t]
      };
    });

    // 菜品卡
    const q = String(this.data.q || '').trim();
    let list = st.dishes.slice();
    if (this.data.cat !== 'all') {
      list = list.filter(function (d) {
        return d.type === this.data.cat;
      }.bind(this));
    }
    if (q) {
      list = list.filter(function (d) {
        if (d.name.indexOf(q) >= 0) return true;
        return (d.lines || []).some(function (l) {
          return String(l.n).indexOf(q) >= 0;
        });
      });
    }

    const vm = list.map(function (d) {
      const lines = d.lines || [];
      const count = st.cart[d.id] || 0;
      return {
        id: d.id,
        name: d.name,
        img: L.dishImage(d),
        typeText: L.TYPES[d.type] || '其他',
        tagClass: 't-' + (L.TYPES[d.type] ? d.type : 'other'),
        matCount: lines.length,
        mats: lines.slice(0, 2).map(function (l) {
          return { n: l.n, i: L.libIcon(st.lib, l.n) };
        }),
        more: lines.length > 2 ? '等 ' + lines.length + ' 样' : '',
        count: count
      };
    });

    // 底部合计
    const ids = Object.keys(st.cart);
    let total = 0;
    ids.forEach(function (id) {
      total += Number(st.cart[id]) || 0;
    });
    const names = ids
      .map(function (id) {
        const d = st.dishes.filter(function (x) {
          return x.id === id;
        })[0];
        return d ? d.name : '';
      })
      .filter(Boolean);

    this.setData({
      chips: chips,
      list: vm,
      cartCount: total,
      sumText: total ? '已选 ' + total + ' 份' : '还没选菜',
      sumHint: total
        ? names.slice(0, 2).join('、') + (names.length > 2 ? ' 等' : '')
        : '点卡片右下角 ＋ 加入'
    });

    if (this.data.sheet === 'cart') this.buildCart();
  },

  buildCart() {
    const st = store.get();
    const rows = Object.keys(st.cart)
      .map(function (id) {
        const d = st.dishes.filter(function (x) {
          return x.id === id;
        })[0];
        if (!d) return null;
        const lines = d.lines || [];
        return {
          id: d.id,
          name: d.name,
          qty: st.cart[id],
          img: L.dishImage(d),
          sub: (L.TYPES[d.type] || '其他') + ' · ' + lines.length + ' 种材料',
          mats: lines.slice(0, 3).map(function (l) {
            return { n: l.n, i: L.libIcon(st.lib, l.n) };
          })
        };
      })
      .filter(Boolean);

    let total = 0;
    rows.forEach(function (r) {
      total += Number(r.qty) || 0;
    });
    this.setData({ cartRows: rows, cartTotal: total });
  },

  detailVM(id) {
    const st = store.get();
    const d = st.dishes.filter(function (x) {
      return x.id === id;
    })[0];
    if (!d) return null;
    const lines = d.lines || [];
    return {
      id: d.id,
      name: d.name,
      img: L.dishImage(d),
      typeText: L.TYPES[d.type] || '其他',
      tagClass: 't-' + (L.TYPES[d.type] ? d.type : 'other'),
      count: st.cart[d.id] || 0,
      lines: lines.map(function (l) {
        return {
          n: l.n,
          i: L.libIcon(st.lib, l.n),
          qt: Number(l.q) > 0 ? L.fmt(l.q) + (l.u || '') : '适量'
        };
      })
    };
  },

  /* ---------- 交互 ---------- */
  onSearch(e) {
    this.setData({ q: e.detail.value });
    this.refresh();
  },

  onCat(e) {
    const key = e.currentTarget.dataset.key;
    const st = store.get();
    st.cat = key;
    store.save();
    this.setData({ cat: key });
    this.refresh();
  },

  add(e) {
    const id = e.currentTarget.dataset.id;
    const st = store.get();
    st.cart[id] = (st.cart[id] || 0) + 1;
    store.save();
    this.refresh();
    if (this.data.sheet === 'dish' && this.data.detail && this.data.detail.id === id) {
      this.setData({ detail: this.detailVM(id) });
    }
  },

  minus(e) {
    const id = e.currentTarget.dataset.id;
    const st = store.get();
    st.cart[id] = (st.cart[id] || 0) - 1;
    if (st.cart[id] <= 0) delete st.cart[id];
    store.save();
    this.refresh();
    if (this.data.sheet === 'dish' && this.data.detail && this.data.detail.id === id) {
      this.setData({ detail: this.detailVM(id) });
    }
  },

  openDish(e) {
    const id = e.currentTarget.dataset.id;
    const vm = this.detailVM(id);
    if (!vm) return;
    this.setData({ detail: vm, sheet: 'dish' });
  },

  openCart() {
    this.buildCart();
    this.setData({ sheet: 'cart' });
  },

  closeSheet() {
    this.setData({ sheet: '' });
  },

  noop() {},

  onNote(e) {
    this.setData({ note: e.detail.value });
  },

  clearCart() {
    const st = store.get();
    st.cart = {};
    store.save();
    this.refresh();
    this.buildCart();
    this.toast('已清空');
  },

  submit() {
    const st = store.get();
    const items = Object.keys(st.cart)
      .map(function (id) {
        const d = st.dishes.filter(function (x) {
          return x.id === id;
        })[0];
        if (!d) return null;
        return {
          dishId: d.id,
          name: d.name,
          type: d.type,
          qty: st.cart[id],
          lines: (d.lines || []).map(function (l) {
            return { n: l.n, q: l.q, u: l.u };
          })
        };
      })
      .filter(Boolean);

    if (!items.length) {
      this.toast('购物车是空的');
      return;
    }

    const order = {
      no: L.orderNo(),
      ts: Date.now(),
      note: String(this.data.note || '').trim(),
      items: items
    };

    st.orders.unshift(order);
    st.cart = {};
    store.save();

    this.setData({ note: '', sheet: '' });
    this.refresh();
    wx.navigateTo({ url: '/pages/result/result?orderNo=' + order.no });
  },

  /* ---------- toast ---------- */
  toast(msg) {
    const that = this;
    this.setData({ toastMsg: msg, toastOn: true });
    clearTimeout(this._tt);
    this._tt = setTimeout(function () {
      that.setData({ toastOn: false });
    }, 1800);
  }
});
