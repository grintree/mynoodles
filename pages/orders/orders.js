const store = require('../../utils/store.js');
const L = require('../../utils/logic.js');

Page({
  data: {
    list: [],
    sub: ''
  },

  onShow() {
    this.refresh();
  },

  // 下拉手动同步：切前台之外，给家人一个立刻拉取最新订单的动作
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

  refresh() {
    const st = store.get();
    const dishes = st.dishes;

    const list = st.orders.map(function (o) {
      const items = o.items || [];
      const thumbs = items.slice(0, 6).map(function (i, ti) {
        let d = null;
        if (i.dishId) {
          d = dishes.filter(function (x) {
            return x.id === i.dishId;
          })[0];
        }
        if (!d) {
          d = dishes.filter(function (x) {
            return x.name === i.name;
          })[0];
        }
        return { idx: ti, i: d ? L.dishImage(d) : L.libIcon(st.lib, i.name) };
      });

      let count = 0;
      items.forEach(function (i) {
        count += Number(i.qty) || 0;
      });

      return {
        no: o.no,
        time: L.timeText(o.ts),
        thumbs: thumbs,
        dishes: items
          .map(function (i) {
            return i.name + (Number(i.qty) > 1 ? '×' + i.qty : '');
          })
          .join('、'),
        note: o.note || '',
        countText: count + ' 份 · ' + L.aggregate(items, st.lib).length + ' 项采购'
      };
    });

    this.setData({
      list: list,
      sub: st.orders.length ? '共 ' + st.orders.length + ' 单' : ''
    });
  },

  openShare(e) {
    const no = e.currentTarget.dataset.no;
    wx.navigateTo({ url: '/pages/result/result?orderNo=' + no });
  },

  del(e) {
    const no = e.currentTarget.dataset.no;
    const that = this;
    wx.showModal({
      title: '删除这一单？',
      content: '只会删掉这条记录，菜品和材料不受影响',
      confirmText: '删除',
      confirmColor: '#C0573C',
      success(res) {
        if (!res.confirm) return;
        const st = store.get();
        st.orders = st.orders.filter(function (o) {
          return o.no !== no;
        });
        // 删除墓碑：否则云端/另一台手机上的旧订单会在合并时把它带回来
        if (!st.delOrder) st.delOrder = {};
        st.delOrder[no] = Date.now();
        store.save();
        that.refresh();
      }
    });
  },

  goMenu() {
    wx.switchTab({ url: '/pages/menu/menu' });
  }
});
