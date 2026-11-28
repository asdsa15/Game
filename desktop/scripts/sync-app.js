// 把 mobile/dist 的单文件产物搬进 desktop/app，供 Electron 直接 file:// 加载。
//
// 为什么复制而不是直接指向 ../mobile/dist：
//   打包后 app 目录是 asar 里的一份只读副本，跨目录相对路径会失效；
//   复制一次，dev 与打包后用同一套路径解析，少一类排查。
// 为什么只搬 index.html 与 icons：
//   sw.js / manifest 是 PWA 的东西，file:// 下用不到，搬过去只是徒增 404。

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.dirname(__dirname);                 // desktop/
const SRC = path.join(ROOT, '..', 'mobile', 'dist');  // mobile/dist/
const DST = path.join(ROOT, 'app');
const PROJECT = path.join(ROOT, '..');
const legacyManifest = JSON.parse(
  fs.readFileSync(path.join(PROJECT, 'tools', 'legacy-manifest.json'), 'utf8'),
);

const COPY_FILES = ['index.html'];
const COPY_DIRS = ['icons'];

/* v10.3 P1：产物新鲜度闸门。
   2026-11-18 踩过：exe 打包于 23:15，而 preload/main/页面在 23:52~00:01 才改完，
   于是发出去的包里没有 IO 桥、没有菜单，页面也是旧的 —— 全程无任何提示。
   sync 时比对「dist 的 mtime」与「源码最大 mtime」，产物更旧就中止。 */
function sourceFiles() {
  const out = legacyManifest.core.concat(legacyManifest.extensions).map(function (item) {
    return path.join(PROJECT, item.file);
  });
  out.push(path.join(PROJECT, legacyManifest.html));
  out.push(path.join(PROJECT, 'mobile', 'mobile.css'));
  out.push(path.join(PROJECT, 'tools', 'legacy-manifest.json'));
  return out.filter(function (f) { return fs.existsSync(f); });
}

function assertFresh() {  const entry = path.join(SRC, 'index.html');
  const distM = fs.statSync(entry).mtimeMs;
  const stale = sourceFiles().filter(function (f) { return fs.statSync(f).mtimeMs > distM; });
  if (!stale.length) return;
  console.error('✗ 产物已过期：下列源码比 mobile/dist/index.html 新');
  stale.forEach(function (f) {
    console.error('    - ' + path.relative(PROJECT, f));
  });
  console.error('  先执行：python mobile/build.py（再回来 npm run sync）');
  process.exit(1);
}

/* 2026-11-26 审查 R2：版本号一致性闸门。
   现状曾出现「文档 v11 / 存档 10.2 / npm 10.2.0 / 安装包 10.3」四套号，
   谁也不知道发布的是哪一版。这里把可机检的三处钉在一起：
   1) package.json 主版本 == README 头部「功能版本 vNN」；
   2) pack 脚本里的 --app-version == package.json version；
   3) rules.js 的 SAVE_VER 必须出现在产出的 index.html 里（证明 dist 是本次源码打的）。 */
function assertVersions() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const readme = fs.readFileSync(path.join(PROJECT, 'README.md'), 'utf8');
  const fm = readme.match(/功能版本\s*v(\d+)/);
  const major = String(pkg.version).split('.')[0];
  const problems = [];
  if (!fm) problems.push('README 头部找不到「功能版本 vNN」声明');
  else if (fm[1] !== major) problems.push('package.json 主版本 ' + major + ' ≠ README 功能版本 v' + fm[1]);

  const pack = (pkg.scripts && pkg.scripts.pack) || '';
  const av = pack.match(/--app-version=([0-9.]+)/);
  if (av && av[1] !== pkg.version) problems.push('pack 的 --app-version ' + av[1] + ' ≠ package.json ' + pkg.version);

  const rulesFile = legacyManifest.core.find(function (item) { return item.role === 'rules'; }).file;
  const rules = fs.readFileSync(path.join(PROJECT, rulesFile), 'utf8');
  const sv = rules.match(/SAVE_VER\s*=\s*'([^']+)'/);
  const dist = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  const svHit = new RegExp("SAVE_VER\\s*=\\s*'" + (sv ? sv[1] : '') + "'").test(dist);
  if (sv && !svHit) {
    problems.push('dist 里找不到 SAVE_VER=' + sv[1] + '，产物可能不是本次源码打的');
  }
  if (problems.length) {
    console.error('✗ 版本号不一致：');
    problems.forEach(function (x) { console.error('    - ' + x); });
    process.exit(1);
  }
  console.log('版本一致：功能 v' + major + ' ｜ 包 ' + pkg.version + ' ｜ 存档 ' + (sv ? sv[1] : '?'));
}

function cpFile(from, to) {  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function cpDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const s = path.join(from, name);
    const d = path.join(to, name);
    if (fs.statSync(s).isDirectory()) cpDir(s, d);
    else cpFile(s, d);
  }
}

function main() {
  if (!fs.existsSync(path.join(SRC, 'index.html'))) {
    console.error('缺少 mobile/dist/index.html，先执行：python mobile/build.py');
    process.exit(1);
  }
  assertFresh();
  assertVersions();

  fs.rmSync(DST, { recursive: true, force: true });
  fs.mkdirSync(DST, { recursive: true });

  for (const f of COPY_FILES) cpFile(path.join(SRC, f), path.join(DST, f));

  /* 桌面壳给页面补一条 CSP：页面本身是内联脚本，所以只放 unsafe-inline，不放 unsafe-eval。
     Electron 没 CSP 会在控制台刷一条红色安全警告；补上之后控制台干净，外链也一并掐掉。 */
  const entry = path.join(DST, 'index.html');
  let html = fs.readFileSync(entry, 'utf8');
  const CSP = '<meta http-equiv="Content-Security-Policy" content="' +
    "default-src 'self' data: blob:; " +
    "script-src 'self' 'unsafe-inline'; " +
    "style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data: blob:; " +
    "font-src 'self' data:; " +
    "connect-src 'self' data: blob:; " +
    "object-src 'none'; base-uri 'none'" +
    '">';
  if (!html.includes('Content-Security-Policy')) {
    html = html.replace('<head>', '<head>' + CSP, 1);
    fs.writeFileSync(entry, html, 'utf8');
  }
  for (const d of COPY_DIRS) {
    const from = path.join(SRC, d);
    if (fs.existsSync(from)) cpDir(from, path.join(DST, d));
  }

  const bytes = fs.statSync(path.join(DST, 'index.html')).size;
  console.log('已同步 app/index.html　' + (bytes / 1024).toFixed(1) + ' KB');
}

main();