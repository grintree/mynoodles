const store = require('../../utils/store.js');
const L = require('../../utils/logic.js');
const uploader = require('../../utils/upload.js');

const TYPE_KEYS = ['meat', 'vegetable', 'soup', 'staple', 'other'];
const TYPE_LABELS = TYPE_KEYS.map(function (k) {
  return L.TYPES[k];
});
const CATS = ['蔬菜', '肉类', '蛋奶', '调味', '干货', '其他'];
const UNITS = ['个', '根', '瓣', '块', '棵', '把', '片', '克', '毫升', '勺'];

let rowSeq = 0;

Page({
  data: {
    // 列表（按分类折叠）
    dishQ: '',
    libQ: '',
    dishGroups: [],
    libGroups: [],
    dishCount: 0,
    libCount: 0,
    dishHit: 0,
    libHit: 0,

    sheet: '',
    // 新增菜品
    typeLabels: TYPE_LABELS,
    typeIndex: 0,
    dishName: '',
    dishImg: '',       // 已选封面预览（本地临时路径或云 fileID）
    dishLocal: false,  // 当前 dishImg 是否为待上传的本地新图
    rows: [],
    // 材料分类选择弹层
    matPickerShow: false,
    matPickIdx: -1,
    pickCats: [],      // [{ cat, items: [{name, i, ch}] }]
    pickItems: [],     // 当前分类下的材料
    matCat: '',
    // 新增材料
    cats: CATS,
    units: UNITS,
    catIndex: 0,
    unitIndex: 0,
    ingName: '',
    ingImg: '',
    ingLocal: false,
    uploading: false,
    toastMsg: '',
    toastOn: false
  },

  onLoad() {
    // 折叠状态：默认全收起。搜索时用另一份临时展开表
    this.dishOpen = {};
    this.libOpen = {};
    this.dishOpenQ = {};
    this.libOpenQ = {};
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    const st = store.get();
    this.buildDishes(st);
    this.buildLib(st);
    this.setData({
      dishCount: st.dishes.length,
      libCount: st.lib.length
    });
  },

  /* ================= 菜品分组 ================= */
  buildDishes(st) {
    const q = String(this.data.dishQ || '').trim();
    const that = this;
    const map = {};
    let hit = 0;

    st.dishes.forEach(function (d) {
      const lines = d.lines || [];
      if (q) {
        const inName = d.name.indexOf(q) >= 0;
        const inMat = lines.some(function (l) {
          return String(l.n).indexOf(q) >= 0;
        });
        if (!inName && !inMat) return;
      }
      hit++;
      const k = TYPE_KEYS.indexOf(d.type) >= 0 ? d.type : 'other';
      if (!map[k]) map[k] = [];
      map[k].push({
        id: d.id,
        name: d.name,
        img: L.dishImage(d),
        sub: lines.length ? lines.length + ' 种材料' : '无材料',
        mats: lines.slice(0, 3).map(function (l) {
          return { n: l.n, i: L.libIcon(st.lib, l.n) };
        })
      });
    });

    const groups = TYPE_KEYS.filter(function (k) {
      return !!map[k];
    }).map(function (k) {
      return {
        key: k,
        label: L.TYPES[k],
        count: map[k].length,
        open: q ? that.dishOpenQ[k] !== false : !!that.dishOpen[k],
        items: map[k]
      };
    });

    this.setData({ dishGroups: groups, dishHit: hit });
  },

  /* ================= 材料分组 ================= */
  buildLib(st) {
    const q = String(this.data.libQ || '').trim();
    const that = this;
    const order = [];
    const map = {};
    let hit = 0;

    st.lib.forEach(function (l) {
      if (q && l.name.indexOf(q) < 0) return;
      hit++;
      if (!map[l.cat]) {
        map[l.cat] = [];
        order.push(l.cat);
      }
      map[l.cat].push({
        name: l.name,
        unit: l.unit || '—',
        i: L.libIcon(st.lib, l.name)
      });
    });

    // 蔬菜 → 肉类 → 蛋奶 → 调味 → 干货 → 其他，其余分类排最后
    order.sort(function (a, b) {
      const ia = L.CAT_ORDER.indexOf(a);
      const ib = L.CAT_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });

    const groups = order.map(function (c) {
      return {
        cat: c,
        count: map[c].length,
        open: q ? that.libOpenQ[c] !== false : !!that.libOpen[c],
        items: map[c]
      };
    });

    this.setData({ libGroups: groups, libHit: hit });
  },

  /* ================= 折叠 / 搜索 ================= */
  toggleDishGroup(e) {
    const key = e.currentTarget.dataset.key;
    if (this.data.dishQ) {
      this.dishOpenQ[key] = this.dishOpenQ[key] === false;
    } else {
      this.dishOpen[key] = !this.dishOpen[key];
    }
    this.buildDishes(store.get());
  },

  toggleLibGroup(e) {
    const cat = e.currentTarget.dataset.cat;
    if (this.data.libQ) {
      this.libOpenQ[cat] = this.libOpenQ[cat] === false;
    } else {
      this.libOpen[cat] = !this.libOpen[cat];
    }
    this.buildLib(store.get());
  },

  onDishQ(e) {
    this.dishOpenQ = {};
    this.setData({ dishQ: e.detail.value });
    this.buildDishes(store.get());
  },

  onLibQ(e) {
    this.libOpenQ = {};
    this.setData({ libQ: e.detail.value });
    this.buildLib(store.get());
  },

  clearDishQ() {
    this.dishOpenQ = {};
    this.setData({ dishQ: '' });
    this.buildDishes(store.get());
  },

  clearLibQ() {
    this.libOpenQ = {};
    this.setData({ libQ: '' });
    this.buildLib(store.get());
  },

  toast(msg) {
    const that = this;
    this.setData({ toastMsg: msg, toastOn: true });
    clearTimeout(this._tt);
    this._tt = setTimeout(function () {
      that.setData({ toastOn: false });
    }, 1800);
  },

  closeSheet() {
    this.setData({ sheet: '' });
  },

  noop() {},

  /* ================= 新增菜品 ================= */
  newDish() {
    const st = store.get();
    if (!st.lib.length) {
      this.toast('材料库是空的，先加一样材料');
      return;
    }
    this.setData({
      sheet: 'dish',
      dishName: '',
      dishImg: '',
      dishLocal: false,
      uploading: false,
      typeIndex: 0,
      rows: [this.emptyRow()]
    });
  },

  chooseDishImg() {
    uploader
      .chooseImage()
      .then((path) => {
        this.setData({ dishImg: path, dishLocal: true });
      })
      .catch((e) => {
        if (e && e.cancelled) return;
        this.toast((e && e.message) || '选图失败');
      });
  },

  emptyRow() {
    return {
      k: 'r' + ++rowSeq,
      idx: -1,
      name: '',
      unit: '',
      icon: '',
      ch: '',
      qty: ''
    };
  },

  // 材料选择弹层：按分类组织材料（只含有材料的分类，按固定顺序排）
  buildPickCats(st) {
    const map = {};
    const order = [];
    st.lib.forEach(function (l) {
      if (!map[l.cat]) {
        map[l.cat] = [];
        order.push(l.cat);
      }
      map[l.cat].push({
        name: l.name,
        unit: l.unit || '',
        i: L.libIcon(st.lib, l.name),
        ch: String(l.name || '?').slice(0, 1)
      });
    });
    order.sort(function (a, b) {
      const ia = L.CAT_ORDER.indexOf(a);
      const ib = L.CAT_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    return order.map(function (c) {
      return { cat: c, items: map[c] };
    });
  },

  onDishName(e) {
    this.setData({ dishName: e.detail.value });
  },

  onTypeChange(e) {
    this.setData({ typeIndex: Number(e.detail.value) });
  },

  // 点击整行材料控件，打开分类选择弹层
  openMatPicker(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const st = store.get();
    const cats = this.buildPickCats(st);
    if (!cats.length) {
      this.toast('材料库是空的，先加一样材料');
      return;
    }
    const curName = this.data.rows[idx] && this.data.rows[idx].name;
    let active = '';
    if (curName) {
      const cur = st.lib.filter(function (l) {
        return l.name === curName;
      })[0];
      if (cur) active = cur.cat;
    }
    if (!active || !cats.some(function (c) { return c.cat === active; })) {
      active = cats[0].cat;
    }
    const activeCat = cats.filter(function (c) {
      return c.cat === active;
    })[0];
    this.setData({
      matPickerShow: true,
      matPickIdx: idx,
      pickCats: cats,
      matCat: active,
      pickItems: activeCat ? activeCat.items : []
    });
  },

  closeMatPicker() {
    this.setData({ matPickerShow: false, matPickIdx: -1 });
  },

  switchMatCat(e) {
    const cat = e.currentTarget.dataset.cat;
    const hit = this.data.pickCats.filter(function (c) {
      return c.cat === cat;
    })[0];
    this.setData({ matCat: cat, pickItems: hit ? hit.items : [] });
  },

  selectMat(e) {
    const name = e.currentTarget.dataset.name;
    const idx = this.data.matPickIdx;
    const st = store.get();
    const libIdx = st.lib.findIndex(function (l) {
      return l.name === name;
    });
    if (libIdx < 0 || idx < 0 || !this.data.rows[idx]) {
      this.closeMatPicker();
      return;
    }
    const lib = st.lib[libIdx];
    const rows = this.data.rows.slice();
    rows[idx] = Object.assign({}, rows[idx], {
      idx: libIdx,
      name: lib.name,
      unit: lib.unit || '',
      icon: L.libIcon(st.lib, lib.name),
      ch: String(lib.name || '?').slice(0, 1)
    });
    this.setData({ rows: rows, matPickerShow: false, matPickIdx: -1 });
  },

  onQtyInput(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const rows = this.data.rows.slice();
    rows[idx] = Object.assign({}, rows[idx], { qty: e.detail.value });
    this.setData({ rows: rows });
  },

  addRow() {
    const rows = this.data.rows.slice();
    rows.push(this.emptyRow());
    this.setData({ rows: rows });
  },

  delRow(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const rows = this.data.rows.slice();
    rows.splice(idx, 1);
    this.setData({ rows: rows });
  },

  async saveDish() {
    if (this.data.uploading) return;
    const name = String(this.data.dishName || '').trim();
    if (!name) {
      this.toast('菜名不能为空');
      return;
    }
    if (!this.data.dishImg) {
      this.toast('请先上传菜品封面图');
      return;
    }

    let img = this.data.dishImg;
    try {
      if (this.data.dishLocal) {
        this.setData({ uploading: true });
        wx.showLoading({ title: '上传封面中', mask: true });
        img = await uploader.uploadImage(img, 'dishes');
        wx.hideLoading();
        this.setData({ uploading: false, dishLocal: false, dishImg: img });
      }
    } catch (e) {
      wx.hideLoading();
      this.setData({ uploading: false });
      wx.showModal({
        title: '封面上传失败',
        content:
          '图片需要传到云存储才能在家人手机上显示。请确认云存储已开通、权限为所有用户可读后重试。\n' +
          ((e && e.message) || ''),
        showCancel: false
      });
      return;
    }

    const st = store.get();
    const seen = {};
    const lines = [];
    this.data.rows.forEach(function (r) {
      const n = String(r.name || '').trim();
      if (!n || seen[n]) return;
      seen[n] = 1;
      const q = parseFloat(r.qty);
      lines.push({ n: n, q: isNaN(q) ? null : q, u: r.unit || '' });
    });

    const type = TYPE_KEYS[this.data.typeIndex] || 'other';
    st.dishes.push({
      id: 'd' + Date.now(),
      name: name,
      type: type,
      detail: '',
      img: img,
      at: Date.now(), // 创建时间，云端合并时用来判断是否是删除后又加回来的
      lines: lines
    });
    store.save();

    // 加完自动展开它所在的分组，方便确认
    this.dishOpen[type] = true;
    this.setData({ sheet: '', uploading: false });
    this.refresh();
    this.toast('已添加「' + name + '」');
  },

  /* ================= 新增材料 ================= */
  newIng() {
    this.setData({
      sheet: 'ing',
      ingName: '',
      ingImg: '',
      ingLocal: false,
      uploading: false,
      catIndex: 0,
      unitIndex: 0
    });
  },

  onIngName(e) {
    this.setData({ ingName: e.detail.value });
  },

  chooseIngImg() {
    uploader
      .chooseImage()
      .then((path) => {
        this.setData({ ingImg: path, ingLocal: true });
      })
      .catch((e) => {
        if (e && e.cancelled) return;
        this.toast((e && e.message) || '选图失败');
      });
  },

  onCatChange(e) {
    this.setData({ catIndex: Number(e.detail.value) });
  },

  onUnitChange(e) {
    this.setData({ unitIndex: Number(e.detail.value) });
  },

  async saveIng() {
    if (this.data.uploading) return;
    const name = String(this.data.ingName || '').trim();
    if (!name) {
      this.toast('材料名不能为空');
      return;
    }
    if (!this.data.ingImg) {
      this.toast('请先上传材料图标');
      return;
    }
    const st0 = store.get();
    const dup = st0.lib.some(function (l) {
      return l.name === name;
    });
    if (dup) {
      this.toast('材料已存在');
      return;
    }

    let img = this.data.ingImg;
    try {
      if (this.data.ingLocal) {
        this.setData({ uploading: true });
        wx.showLoading({ title: '上传图标中', mask: true });
        img = await uploader.uploadImage(img, 'libs');
        wx.hideLoading();
        this.setData({ uploading: false, ingLocal: false, ingImg: img });
      }
    } catch (e) {
      wx.hideLoading();
      this.setData({ uploading: false });
      wx.showModal({
        title: '图标上传失败',
        content:
          '图片需要传到云存储才能在家人手机上显示。请确认云存储已开通、权限为所有用户可读后重试。\n' +
          ((e && e.message) || ''),
        showCancel: false
      });
      return;
    }

    const cat = CATS[this.data.catIndex] || '其他';
    const st = store.get();
    if (st.delLib && st.delLib[name]) delete st.delLib[name]; // 重新加回同名材料，先撤销删除记录
    st.lib.push({
      id: 'l' + Date.now(),
      name: name,
      cat: cat,
      unit: UNITS[this.data.unitIndex] || '个',
      img: img,
      at: Date.now()
    });
    store.save();

    this.libOpen[cat] = true;
    this.setData({ sheet: '', uploading: false });
    this.refresh();
    this.toast('已添加材料「' + name + '」');
  },

  /* ================= 删除 / 重置 ================= */
  delDish(e) {
    const id = e.currentTarget.dataset.id;
    const st = store.get();
    const d = st.dishes.filter(function (x) {
      return x.id === id;
    })[0];
    if (!d) return;
    const that = this;
    wx.showModal({
      title: '删除「' + d.name + '」？',
      content: '历史订单不受影响',
      confirmText: '删除',
      confirmColor: '#C0573C',
      success(res) {
        if (!res.confirm) return;
        const s = store.get();
        s.dishes = s.dishes.filter(function (x) {
          return x.id !== id;
        });
        delete s.cart[id];
        if (!s.delDish) s.delDish = {};
        s.delDish[id] = Date.now(); // 删除墓碑：别人手机上的旧数据不会把它复活
        store.save();
        that.refresh();
      }
    });
  },

  delIng(e) {
    const name = e.currentTarget.dataset.name;
    const that = this;
    wx.showModal({
      title: '删除材料「' + name + '」？',
      content: '已有菜品和历史订单里的用量不会变',
      confirmText: '删除',
      confirmColor: '#C0573C',
      success(res) {
        if (!res.confirm) return;
        const s = store.get();
        s.lib = s.lib.filter(function (l) {
          return l.name !== name;
        });
        if (!s.delLib) s.delLib = {};
        s.delLib[name] = Date.now(); // 删除墓碑，同上
        store.save();
        that.refresh();
      }
    });
  },

  resetAll() {
    const that = this;
    wx.showModal({
      title: '恢复初始数据？',
      content: '会清空你加的菜品、材料和全部订单，回到 14 道菜的初始状态',
      confirmText: '恢复',
      confirmColor: '#C0573C',
      success(res) {
        if (!res.confirm) return;
        store.reset();
        const app = getApp();
        app.globalData.lastRandom = [];
        that.dishOpen = {};
        that.libOpen = {};
        that.dishOpenQ = {};
        that.libOpenQ = {};
        that.setData({ dishQ: '', libQ: '' });
        that.refresh();
        that.toast('已恢复初始数据');
      }
    });
  }
});
