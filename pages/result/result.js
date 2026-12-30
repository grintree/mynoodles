const store = require('../../utils/store.js');
const L = require('../../utils/logic.js');

const C = {
  bg: '#FAF7F5',
  card: '#FFFFFF',
  text: '#2B2320',
  sub: '#8A7C74',
  primary: '#C0573C',
  line: '#F0E8E3'
};

function fitText(ctx, text, maxWidth) {
  text = String(text == null ? '' : text);
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + '…').width > maxWidth) s = s.slice(0, -1);
  return s + '…';
}

Page({
  data: {
    empty: false,
    order: null,
    items: [],
    groups: [],
    count: 0,
    buyCount: 0,
    canvasW: 390,
    canvasH: 600,
    shareSheet: false,
    shareImg: ''
  },

  onLoad(options) {
    this.orderNo = options && options.orderNo ? options.orderNo : '';
  },

  onShow() {
    this.build();
  },

  build() {
    const st = store.get();
    const order = st.orders.filter(function (o) {
      return o.no === this.orderNo;
    }.bind(this))[0];

    if (!order) {
      this.setData({ empty: true });
      return;
    }

    const lines = L.aggregate(order.items, st.lib);
    const groups = L.groupByCat(lines).map(function (g) {
      return {
        cat: g.cat,
        lines: g.lines.map(function (l) {
          return { name: l.name, icon: L.libIcon(st.lib, l.name), qt: L.qtyText(l) };
        })
      };
    });

    let count = 0;
    const items = (order.items || []).map(function (i) {
      count += Number(i.qty) || 0;
      return {
        name: i.name,
        qty: i.qty,
        typeText: L.TYPES[i.type] || '其他'
      };
    });

    this.setData({
      empty: false,
      order: { no: order.no, note: order.note || '', time: L.timeText(order.ts) },
      items: items,
      groups: groups,
      count: count,
      buyCount: lines.length
    });
  },

  /* ================= 生成采购单长图 ================= */
  makeShare() {
    const st = store.get();
    const order = st.orders.filter(function (o) {
      return o.no === this.orderNo;
    }.bind(this))[0];
    if (!order) return;

    const lines = L.aggregate(order.items, st.lib);
    const groups = L.groupByCat(lines);

    const W = 390;
    const pad = 22;
    const rows = [];
    rows.push({ t: 'title', s: '备菜采购单' });
    rows.push({ t: 'small', s: order.no });
    rows.push({ t: 'small', s: L.fullTimeText(order.ts) });
    rows.push({ t: 'gap' });
    rows.push({ t: 'sec', s: '本次菜品' });
    (order.items || []).forEach(function (i) {
      rows.push({ t: 'line', a: i.name, b: '×' + i.qty });
    });
    if (order.note) rows.push({ t: 'line', a: '备注', b: order.note });
    rows.push({ t: 'gap' });
    rows.push({ t: 'sec', s: '需要采购' });
    groups.forEach(function (g) {
      rows.push({ t: 'sub', s: g.cat });
      g.lines.forEach(function (l) {
        rows.push({ t: 'line', a: l.name, b: L.qtyText(l) });
      });
    });
    rows.push({ t: 'gap' });
    rows.push({ t: 'small', s: '由家里的点菜本生成 · 家人手机之间自动同步' });

    const LH = { title: 34, small: 16, sec: 22, sub: 20, line: 21, gap: 10 };
    let h = pad * 2;
    rows.forEach(function (r) {
      h += LH[r.t] || 20;
    });

    wx.showLoading({ title: '生成中', mask: true });
    const that = this;
    this.setData({ canvasW: W, canvasH: h }, function () {
      wx.nextTick(function () {
        that.draw(W, h, rows, LH, pad);
      });
    });
  },

  draw(W, h, rows, LH, pad) {
    const that = this;
    const q = wx.createSelectorQuery().in(this);
    q.select('#shareCanvas')
      .fields({ node: true, size: true })
      .exec(function (res) {
        const cv = res && res[0] ? res[0].node : null;
        if (!cv) {
          wx.hideLoading();
          wx.showToast({ title: '画布没准备好，重试一次', icon: 'none' });
          return;
        }

        let dpr = 2;
        try {
          const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
          dpr = info.pixelRatio || 2;
        } catch (e) {
          dpr = 2;
        }

        cv.width = Math.round(W * dpr);
        cv.height = Math.round(h * dpr);
        const ctx = cv.getContext('2d');
        ctx.scale(dpr, dpr);

        // 背景与卡片
        ctx.fillStyle = C.bg;
        ctx.fillRect(0, 0, W, h);
        ctx.fillStyle = C.card;
        ctx.fillRect(pad - 10, pad - 10, W - (pad - 10) * 2, h - (pad - 10) * 2);

        let y = pad + 8;
        ctx.textBaseline = 'top';

        rows.forEach(function (r) {
          if (r.t === 'title') {
            ctx.fillStyle = C.text;
            ctx.font = 'bold 22px sans-serif';
            ctx.fillText(fitText(ctx, r.s, W - pad * 2), pad, y);
          } else if (r.t === 'small') {
            ctx.fillStyle = C.sub;
            ctx.font = '11px sans-serif';
            ctx.fillText(fitText(ctx, r.s, W - pad * 2), pad, y + 3);
          } else if (r.t === 'sec') {
            ctx.fillStyle = C.primary;
            ctx.font = 'bold 12px sans-serif';
            ctx.fillText(r.s, pad, y + 4);
            const w = ctx.measureText(r.s).width;
            ctx.fillStyle = C.line;
            ctx.fillRect(pad, y + 18, W - pad * 2, 1);
            void w;
          } else if (r.t === 'sub') {
            ctx.fillStyle = C.sub;
            ctx.font = 'bold 11px sans-serif';
            ctx.fillText(r.s, pad, y + 3);
          } else if (r.t === 'line') {
            ctx.font = '13px sans-serif';
            const bText = fitText(ctx, r.b, 120);
            const bWidth = ctx.measureText(bText).width;
            ctx.fillStyle = C.text;
            ctx.fillText(fitText(ctx, r.a, W - pad * 2 - bWidth - 16), pad, y + 3);
            ctx.textAlign = 'right';
            ctx.font = 'bold 13px sans-serif';
            ctx.fillText(bText, W - pad, y + 3);
            ctx.textAlign = 'left';
          }
          y += LH[r.t] || 20;
        });

        wx.canvasToTempFilePath({
          canvas: cv,
          fileType: 'png',
          success(res) {
            wx.hideLoading();
            that.setData({ shareImg: res.tempFilePath, shareSheet: true });
          },
          fail() {
            wx.hideLoading();
            wx.showToast({ title: '生成失败，再试一次', icon: 'none' });
          }
        });
      });
  },

  closeShare() {
    this.setData({ shareSheet: false });
  },

  noop() {},

  previewImg() {
    if (!this.data.shareImg) return;
    wx.previewImage({ urls: [this.data.shareImg] });
  },

  saveImg() {
    const path = this.data.shareImg;
    if (!path) {
      wx.showToast({ title: '还没生成图片', icon: 'none' });
      return;
    }
    wx.saveImageToPhotosAlbum({
      filePath: path,
      success() {
        wx.showToast({ title: '已保存到相册', icon: 'success' });
      },
      fail(err) {
        const msg = (err && err.errMsg) || '';
        if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
          wx.showModal({
            title: '需要相册权限',
            content: '允许访问相册后，才能把采购单存到手机里',
            confirmText: '去设置',
            success(res) {
              if (res.confirm) wx.openSetting();
            }
          });
        } else {
          wx.showToast({ title: '保存失败，可长按图片保存', icon: 'none' });
        }
      }
    });
  },

  goMenu() {
    wx.switchTab({ url: '/pages/menu/menu' });
  },

  onShareAppMessage() {
    const img = this.data.shareImg;
    const res = {
      title: this.data.order ? '备菜采购单 ' + this.data.order.no : '家里的点菜本',
      path: '/pages/menu/menu'
    };
    if (img) res.imageUrl = img;
    return res;
  }
});
