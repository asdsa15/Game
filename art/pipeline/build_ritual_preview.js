/* 问道长生 · 仪式插画验收页生成器
   ------------------------------------------------------------
   产出 art/preview/ritual_check.html —— 纯静态页，双击即开。
   分组展示 19 张缩略图、标题、键名与主体；展开可看完整尺寸预览。
   图片路径相对 ../scenes/，file:// 打开无需本地服务器。

   用法：
     node art/pipeline/build_ritual_preview.js
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const MANIFEST = path.join(ROOT, 'art', 'pipeline', 'ritual_manifest.json');
const OUT = path.join(ROOT, 'art', 'preview', 'ritual_check.html');
const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const items = manifest.data;
if (!Array.isArray(items) || items.length !== 19) throw new Error('仪式 manifest 必须包含 19 项');

const GROUPS = [
  { key: 'break', name: '仙道破境', count: 6 },
  { key: 'pillar', name: '神道破柱', count: 8 },
  { key: 'trib', name: '五类天劫', count: 5 }
];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const missing = 'onerror="this.style.display=\'none\';this.parentNode.classList.add(\'miss\');this.parentNode.querySelector(\'span\').textContent=\'缺图\'"';

function card(item) {
  const url = '../scenes/' + encodeURIComponent(item.key) + '.jpg';
  const status = fs.existsSync(path.join(ROOT, 'art', 'scenes', item.key + '.jpg')) ? '已交付' : '待交付';
  return `<article class="card">
  <div class="thumb"><a href="${url}" target="_blank" rel="noopener"><img src="${url}" alt="${esc(item.title)}" loading="lazy" ${missing}></a><span>${status}</span></div>
  <div class="title">${esc(item.title)}</div>
  <div class="key">${esc(item.key)}</div>
  <div class="subject">${esc(item.subject)}</div>
  <details><summary>完整尺寸预览 · 1320×570</summary>
    <div class="full"><a href="${url}" target="_blank" rel="noopener"><img src="${url}" width="1320" height="570" alt="${esc(item.title)}完整尺寸" loading="lazy" ${missing}></a><span>${status}</span></div>
  </details>
</article>`;
}

let body = '';
for (const group of GROUPS) {
  const list = items.filter(function (i) { return i.group === group.key; });
  if (list.length !== group.count) throw new Error(group.name + ' 应为 ' + group.count + ' 张，实际 ' + list.length);
  body += `<section><h2>${group.name} <span>${list.length} 张</span></h2><div class="grid">` +
    list.map(card).join('') + '</div></section>';
}

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>仪式插画验收页 · 19 张</title>
<style>
:root{--paper:#FAF6EE;--panel:#FFFEFB;--ink:#2F2B25;--muted:#7A736A;--edge:#E4DCCB;--jade:#5E9689}
*{box-sizing:border-box}
body{margin:0;padding:20px;background:var(--paper);color:var(--ink);font:14px/1.6 "Microsoft YaHei","PingFang SC",sans-serif}
main{max-width:1320px;margin:0 auto}
h1{font-size:22px;margin:0 0 6px;letter-spacing:1px}
h2{font-size:17px;margin:28px 0 12px;padding-bottom:7px;border-bottom:1px solid var(--edge);letter-spacing:1px}
h2 span{font-size:12px;font-weight:400;color:var(--muted);margin-left:8px}
.tip{background:var(--panel);border:1px solid var(--edge);border-radius:8px;padding:12px 14px;color:var(--muted);font-size:13px}
.tip b{color:var(--ink)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
.card{background:var(--panel);border:1px solid var(--edge);border-radius:8px;padding:10px}
.thumb{aspect-ratio:1320/570;overflow:hidden;border:1px solid var(--edge);border-radius:5px;background:var(--paper)}
.thumb a,.full a{display:block;width:100%;height:100%}
.thumb img{display:block;width:100%;height:100%;object-fit:cover}
.title{font-size:16px;font-weight:700;margin-top:9px}
.key{font:12px/1.6 Consolas,monospace;color:var(--jade);font-weight:700}
.subject{font-size:12px;color:var(--muted);line-height:1.6;margin:5px 0 8px}
details{border-top:1px dashed var(--edge);padding-top:7px;font-size:12px;color:var(--muted)}
summary{cursor:pointer}
.full{margin-top:8px;background:var(--paper);border:1px solid var(--edge);min-height:60px}
.full img{display:block;width:100%;height:auto}
.miss{position:relative;background:repeating-linear-gradient(45deg,#F3EEE2,#F3EEE2 8px,#EDE6D6 8px,#EDE6D6 16px)}
.miss span{display:block;position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#9A5A3C;font-size:13px}
</style>
</head>
<body><main>
<h1>仪式插画验收页 · 19 张</h1>
<div class="tip"><b>破境 6 / 破柱 8 / 天劫 5。</b>缩略图与「完整尺寸预览」均读取 <b>art/scenes/&lt;键名&gt;.jpg</b>，点击图片可在新标签页查看原图。<br>
验收：1320×570、水墨淡彩、青金淡彩、米白宣纸、主体不贴边、无文字无印章无 UI；斜纹框表示图片尚未交付。</div>
${body}
</main></body>
</html>`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, html, 'utf8');
console.log('生成：' + OUT);
console.log('仪式插画 ' + items.length + ' 张（破境 6 / 破柱 8 / 天劫 5）');
