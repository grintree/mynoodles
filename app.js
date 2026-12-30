const store = require('./utils/store.js');

App({
  globalData: {
    lastRandom: [] // 随机页的结果，切 tab 不丢
  },

  onLaunch() {
    // 1. 先读本地缓存：没网、没云环境也能立刻用
    store.get();

    // 2. 云端数据回来（或别的手机改了数据）后，把所有已打开页面重新渲染一遍
    store.subscribe(function () {
      const pages = getCurrentPages() || [];
      pages.forEach(function (p) {
        if (p && typeof p.refresh === 'function') {
          try {
            p.refresh();
          } catch (e) {
            console.warn('page refresh fail', e);
          }
        }
      });
    });

    // 3. 连云：首次拉取 / 首次初始化云端数据
    store.init();
  },

  onShow() {
    // 从后台切回来补一次同步，把家人在这期间的改动拉下来
    store.sync();
  }
});
