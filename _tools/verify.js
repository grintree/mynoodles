/* 工程自检：图片是否齐全、WXML 标签是否闭合、主包体积是否超限 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let fail = 0;
function bad(msg) {
  fail++;
  console.log('  ✗ ' + msg);
}

/* ---------- 1. 图片资源 ---------- */
console.log('[1] 图片资源');
const { FOODS } = require(path.join(ROOT, 'utils', 'data.js'));
let missing = 0;
FOODS.forEach(function (f) {
  if (!fs.existsSync(path.join(ROOT, f.i.replace(/^\//, '')))) {
    missing++;
    bad('缺图: ' + f.n + ' -> ' + f.i);
  }
});
console.log('  食材图 ' + FOODS.length + ' 张，缺失 ' + missing);

for (let i = 1; i <= 14; i++) {
  const p = path.join(ROOT, 'img', 'dish', 'd' + i + '.jpg');
  if (!fs.existsSync(p)) bad('缺菜品图 d' + i);
}

const tabIcons = ['menu', 'menu-on', 'random', 'random-on', 'orders', 'orders-on', 'manage', 'manage-on'];
tabIcons.forEach(function (n) {
  if (!fs.existsSync(path.join(ROOT, 'img', 'icon', n + '.png'))) bad('缺 tab 图标 ' + n);
});

/* ---------- 2. WXML 里引用的图片 ---------- */
console.log('[2] WXML 内联图片引用');
function walk(dir, ext, out) {
  fs.readdirSync(dir).forEach(function (f) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) {
      if (f === '_tools' || f === 'docs' || f === 'node_modules') return;
      walk(p, ext, out);
    } else if (p.endsWith(ext)) out.push(p);
  });
  return out;
}
const wxmls = walk(ROOT, '.wxml', []);
wxmls.forEach(function (p) {
  const s = fs.readFileSync(p, 'utf8');
  const re = /src="(\/img\/[^"{}]+)"/g;
  let m;
  while ((m = re.exec(s))) {
    if (!fs.existsSync(path.join(ROOT, m[1].replace(/^\//, '')))) {
      bad(path.basename(p) + ' 引用不存在: ' + m[1]);
    }
  }
});

/* ---------- 3. WXML 标签闭合 ---------- */
console.log('[3] WXML 结构');
const VOID = ['image', 'input'];
wxmls.forEach(function (p) {
  let s = fs.readFileSync(p, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const re = /<(\/?)([a-zA-Z-]+)([^>]*?)(\/?)>/g;
  const stack = [];
  let m;
  let err = '';
  while ((m = re.exec(s))) {
    const close = m[1] === '/';
    const tag = m[2];
    const selfClose = m[4] === '/';
    if (close) {
      const top = stack.pop();
      if (top !== tag) {
        err = '闭合不匹配: 期望 </' + top + '> 实际 </' + tag + '>';
        break;
      }
    } else if (!selfClose && VOID.indexOf(tag) < 0) {
      stack.push(tag);
    }
  }
  if (!err && stack.length) err = '未闭合: ' + stack.join(',');
  if (err) bad(path.basename(p) + ' ' + err);
  else console.log('  ✓ ' + path.basename(p));
});

/* ---------- 4. 体积 ---------- */
console.log('[4] 主包体积');
function size(dir) {
  let total = 0;
  fs.readdirSync(dir).forEach(function (f) {
    const p = path.join(dir, f);
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      if (f === '_tools' || f === 'docs') return;
      total += size(p);
    } else {
      total += st.size;
    }
  });
  return total;
}
const total = size(ROOT);
console.log('  代码+图片合计 ' + (total / 1024).toFixed(0) + ' KB（上限 2048 KB）');
if (total > 2048 * 1024) bad('超过 2MB 主包上限');

console.log(fail ? '\n自检失败项: ' + fail : '\n全部通过');
process.exit(fail ? 1 : 0);
