// -*- coding: utf-8 -*-
// 把原型 data.js 的 window.FOODS 转成小程序模块，并把图片路径改为包内路径
const fs = require('fs');

const src = 'C:\\Users\\123123\\Doubao\\chats\\2026-12-24\\new-chat-3\\点菜App\\data.js';
const dst = 'C:\\Users\\123123\\Doubao\\chats\\2026-12-24\\new-chat-3\\点菜App-小程序\\utils\\data.js';

let txt = fs.readFileSync(src, 'utf8');
txt = txt.replace('window.FOODS = ', 'const FOODS = ');
txt = txt.replace(/assets\/img\//g, '/img/');
txt = txt.replace(/\.webp"/g, '.jpg"');
txt = txt.trim() + '\n\nmodule.exports = { FOODS };\n';
fs.mkdirSync(require('path').dirname(dst), { recursive: true });
fs.writeFileSync(dst, '\ufeff' + txt, 'utf8');

// 校验
const mod = require(dst);
console.log('条数:', mod.FOODS.length);
console.log('首条:', JSON.stringify(mod.FOODS[0]));
console.log('末条:', JSON.stringify(mod.FOODS[mod.FOODS.length - 1]));
console.log('分类:', [...new Set(mod.FOODS.map(f => f.c))].join(' / '));
const bad = mod.FOODS.filter(f => !f.n || !f.i);
console.log('异常条目:', bad.length);
