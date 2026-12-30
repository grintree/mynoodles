/**
 * 图片选择与云存储上传
 *
 * 菜品封面、材料图标只在本机选图时是临时路径（别的手机访问不到），
 * 必须上传到云存储拿到 fileID，再把 fileID 存进数据，家人手机才能显示。
 *
 * 云存储权限需在控制台设为「所有用户可读」，否则另一台手机打不开图。
 */
const CONF = require('./cloudconfig.js');

let inited = false;

function ensureCloud() {
  if (inited) return;
  if (typeof wx === 'undefined' || !wx.cloud || typeof wx.cloud.init !== 'function') {
    throw new Error('当前基础库不支持云能力');
  }
  const opt = { traceUser: true };
  if (CONF.ENV_ID) opt.env = CONF.ENV_ID;
  wx.cloud.init(opt);
  inited = true;
}

// 从相册/相机选一张压缩图，返回本地临时路径（仅用于预览）
function chooseImage() {
  return new Promise(function (resolve, reject) {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: function (res) {
        const file = res && res.tempFiles && res.tempFiles[0];
        if (file && file.tempFilePath) resolve(file.tempFilePath);
        else reject(new Error('没有拿到图片'));
      },
      fail: function (err) {
        // 用户取消不算错误，调用方按静默处理
        const msg = (err && err.errMsg) || '';
        if (/cancel/i.test(msg)) reject({ cancelled: true });
        else reject(new Error(msg || '选择图片失败'));
      }
    });
  });
}

function rand() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

// 上传本地图片到云存储，folder 例如 'dishes' / 'libs'，返回 fileID
function uploadImage(localPath, folder) {
  return new Promise(function (resolve, reject) {
    try {
      ensureCloud();
    } catch (e) {
      reject(e);
      return;
    }
    if (!localPath) {
      reject(new Error('没有待上传的图片'));
      return;
    }
    const m = /\.([a-zA-Z0-9]{2,4})$/.exec(localPath.split('?')[0]);
    const ext = m ? m[1].toLowerCase() : 'jpg';
    const dir = folder === 'libs' ? 'libs' : 'dishes';
    // PG 环境要求 cloudPath 第一段为 Bucket 名：{bucket}/dishes/xxx.jpg
    const bucket = CONF.BUCKET || 'default';
    const cloudPath = bucket + '/' + dir + '/' + rand() + '.' + ext;

    wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: localPath,
      success: function (res) {
        if (res && res.fileID) resolve(res.fileID);
        else reject(new Error('上传成功但未返回 fileID'));
      },
      fail: function (err) {
        const msg = (err && (err.errMsg || err.message)) || '上传失败';
        reject(new Error(msg));
      }
    });
  });
}

module.exports = {
  chooseImage: chooseImage,
  uploadImage: uploadImage
};
