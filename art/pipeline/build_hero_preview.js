/* 问道长生 · 英雄插画验收页生成器
   ------------------------------------------------------------
   产出 art/preview/hero_check.html —— 纯静态页，双击即开。
   本命 / 传道 / 法宝分组；交付图缺失时显示「缺图」与「待交付」。

   用法：node art/pipeline/build_hero_preview.js
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const MANIFEST = path.join(ROOT, 'art', 'pipeline', 'hero_manifest.json');
const OUT = path.join(ROOT, 'art', 'preview', 'hero_check.html');
const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const items = manifest.data;
if (!Array.isArray(items) || items.length !== 13) throw new Error('英雄 manifest 必须包含 13 项');

const GROUPS = [
  { key: 'natal', name: '本命主视觉', note: '768×768 · JPEG q82', count: 5 },
  { key: 'transmission', name: '仙道传道', note: '1320×570 · JPEG q80', count: 5 },
  { key: 'artifact', name: '高阶法宝', note: '640×640 · JPEG q82', count: 3 }
];
const CLASS_NAMES = { portrait: 'portrait', banner: 'banner', artifact: 'artifact' };
const deliveryDir = path.resolve(ROOT, manifest.delivery_dir);
const previewDir = path.dirname(OUT);
const esc = value => String(value == null ? '' : value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function imageUrl(key) {
  const relative = path.relative(previewDir, path.join(deliveryDir, key + '.jpg'));
  return relative.split(path.sep).map(encodeURIComponent).join('/');
}

function deliveredFile(item) {
  const file = path.join(deliveryDir, item.key + '.jpg');
  return fs.existsSync(file) && fs.statSync(file).isFile();
}

function card(item) {
  const d = item.delivery;
  if (!d || !CLASS_NAMES[d.class] || !Number.isInteger(d.width) || !Number.isInteger(d.height)) {
    throw new Error(item.key + ' 的交付规格无效');
  }
  const url = imageUrl(item.key);
  const file = path.join(deliveryDir, item.key + '.jpg');
  const exists = fs.existsSync(file) && fs.statSync(file).isFile();
  const status = exists ? '已交付' : '待交付';
  const image = exists
    ? `<img src="${esc(url)}" alt="${esc(item.title)}" loading="lazy" onerror="const box=this.parentNode;this.remove();box.classList.add('missing');box.querySelector('.placeholder').textContent='缺图';box.closest('.card').querySelector('.status').textContent='待交付';box.closest('.card').querySelector('.status').className='status pending'">`
    : '';
  const ratio = d.width + '/' + d.height;
  return `<article class="card ${esc(d.class)}">
  <div class="visual" style="aspect-ratio:${ratio}">
    ${image}<div class="placeholder">缺图</div><span class="status ${exists ? 'done' : 'pending'}">${status}</span>
  </div>
  <div class="title">${esc(item.title)}</div>
  <div class="key">${esc(item.key)}</div>
  <div class="spec">${esc(CLASS_NAMES[d.class])} · ${d.width}×${d.height} · JPEG q${esc(d.quality)}</div>
  <div class="subject">${esc(item.subject)}</div>
  ${exists ? `<a class="open" href="${esc(url)}" target="_blank" rel="noopener">打开交付原图</a>` : '<div class="open empty">等待 art/scenes 交付</div>'}
</article>`;
}

let body = '';
let delivered = 0;
for (const group of GROUPS) {
  const list = items.filter(item => item.group === group.key);
  if (list.length !== group.count) throw new Error(group.name + ' 应为 ' + group.count + ' 项，实际 ' + list.length);
  const done = list.filter(item => fs.existsSync(path.join(deliveryDir, item.key + '.jpg'))).length;
  delivered += done;
  body += `<section><h2>${group.name} <span>${done} / ${list.length} 已交付 · ${group.note}</span></h2><div class="grid">` +
    list.map(card).join('') + '</div></section>';
}
const keys = items.map(item => item.key);
if (new Set(keys).size !== 13 || items.some(item => !GROUPS.some(group => group.key === item.group))) {
  throw new Error('英雄键必须唯一，且只能属于 natal / transmission / artifact');
}

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>英雄插画验收页 · 13 张</title>
<style>
:root{--paper:#FAF6EE;--panel:#FFFEFB;--ink:#2F2B25;--muted:#7A736A;--edge:#E4DCCB;--jade:#5E9689;--gold:#A88446}
*{box-sizing:border-box}
body{margin:0;padding:20px;background:var(--paper);color:var(--ink);font:14px/1.6 "Microsoft YaHei","PingFang SC",sans-serif}
main{max-width:1320px;margin:0 auto}
h1{font-size:22px;margin:0 0 6px;letter-spacing:1px}
.subtitle{color:var(--muted);margin:0 0 14px}
.tip{background:var(--panel);border:1px solid var(--edge);border-radius:8px;padding:12px 14px;color:var(--muted);font-size:13px}
.tip b{color:var(--ink)}
h2{font-size:17px;margin:28px 0 12px;padding-bottom:7px;border-bottom:1px solid var(--edge);letter-spacing:1px}
h2 span{font-size:12px;font-weight:400;color:var(--muted);margin-left:8px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}
.card{background:var(--panel);border:1px solid var(--edge);border-radius:8px;padding:10px;min-width:0}
.card.banner{grid-column:1/-1;display:grid;grid-template-columns:minmax(320px,1.35fr) 1fr;grid-template-rows:auto auto auto 1fr auto;column-gap:16px}
.card.banner .visual{grid-row:1/6}
.visual{position:relative;overflow:hidden;border:1px solid var(--edge);border-radius:5px;background:var(--paper);min-height:90px}
.visual img{display:block;width:100%;height:100%;object-fit:cover}
.placeholder{display:none;position:absolute;inset:0;align-items:center;justify-content:center;color:#9A5A3C;font-size:14px;letter-spacing:2px}
.missing{background:repeating-linear-gradient(45deg,#F3EEE2,#F3EEE2 8px,#EDE6D6 8px,#EDE6D6 16px)}
.missing .placeholder{display:flex}
.status{position:absolute;right:8px;top:8px;padding:2px 8px;border-radius:999px;font-size:11px;background:var(--panel);box-shadow:0 1px 5px #0001}
.status.done{color:#417C6B}.status.pending{color:#9A5A3C}
.title{font-size:16px;font-weight:700;margin-top:9px}
.key{font:12px/1.6 Consolas,monospace;color:var(--jade);font-weight:700}
.spec{font-size:11px;color:var(--gold);margin:2px 0 5px}
.subject{font-size:12px;color:var(--muted);line-height:1.6;margin:4px 0 8px}
.open{display:inline-block;color:var(--jade);font-size:12px;text-decoration:none;border-bottom:1px solid var(--edge)}
.open:hover{text-decoration:underline}.open.empty{color:var(--muted);border:0}
@media(max-width:720px){body{padding:12px}.card.banner{display:block}.grid{grid-template-columns:1fr}h2 span{display:block;margin:2px 0 0}}
</style>
</head>
<body><main>
<h1>英雄插画验收页 · 13 张</h1>
<p class="subtitle">关键本命、仙道传道与高阶法宝 · heroes-01</p>
<div class="tip"><b>已交付 ${delivered} / 待交付 ${13 - delivered}。</b>分组读取 <b>${esc(manifest.delivery_dir)}/&lt;键名&gt;.jpg</b>，点击「打开交付原图」查看完整尺寸。<br>
本命与法宝使用方形构图；传道使用 21:9 横幅。斜纹框表示缺图，生成后重新运行本脚本即可更新状态。</div>
${body}
</main></body>
</html>`;

fs.mkdirSync(previewDir, { recursive: true });
fs.writeFileSync(OUT, html, 'utf8');
console.log('生成：' + OUT);
console.log('英雄插画 13 张（本命 5 / 传道 5 / 法宝 3），已交付 ' + delivered + ' / 待交付 ' + (13 - delivered));
