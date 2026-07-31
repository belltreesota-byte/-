#!/usr/bin/env node
/* =========================================================
   build.js — index.html と assets/ を 1枚の HTML にまとめる
   使い方: node build.js  →  dist/virtual-csuite.html を出力
   1ファイルなので、メール添付や共有ドライブ経由でもそのまま動きます。
   ========================================================= */
'use strict';

const fs = require('fs');
const path = require('path');

const root = __dirname;
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const cssHref = /<link rel="stylesheet" href="([^"]+)">/g;
const scriptSrc = /<script src="([^"]+)"><\/script>/g;

let html = read('index.html');

html = html.replace(cssHref, (_, href) =>
  '<style>\n' + read(href) + '\n</style>');

html = html.replace(scriptSrc, (_, src) =>
  '<script>\n' + read(src) + '\n</script>');

if (/href="assets|src="assets/.test(html)) {
  console.error('外部参照が残っています。インライン化に失敗しました。');
  process.exit(1);
}

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist', 'virtual-csuite.html');
fs.writeFileSync(out, html);
console.log('出力しました: ' + path.relative(root, out) +
  ' (' + Math.round(fs.statSync(out).size / 1024) + ' KB)');
