// 旧脚本加载清单一致性检查：防止 HTML、构建、sim 与测试各自漂移。
const fs = require('fs');
const path = require('path');
const { ROOT, manifest, legacyFiles } = require('./legacy-loader');

const problems = [];
function check(cond, message) {
  if (!cond) problems.push(message);
}

check(manifest.schemaVersion === 1, 'manifest schemaVersion 必须为 1');
const roles = manifest.core.map(function (x) { return x.role; });
check(roles.join(',') === 'data,art,icons,rules,engine', 'core 角色顺序必须为 data→art→icons→rules→engine');

const listed = manifest.core.concat(manifest.extensions).map(function (x) { return x.file; });
check(new Set(listed).size === listed.length, 'core/extensions 中存在重复文件');
for (const file of listed) check(fs.existsSync(path.join(ROOT, file)), '清单文件不存在：' + file);

const excluded = manifest.excluded.map(function (x) { return x.file; });
const extDir = path.dirname(manifest.extensions[0].file);
const actualExt = fs.readdirSync(path.join(ROOT, extDir)).filter(function (f) { return /^wxcs3-ext-.*\.js$/.test(f); }).sort()
  .map(function (f) { return extDir + '/' + f; });
const expectedExt = manifest.extensions.map(function (x) { return x.file; }).concat(excluded).sort();
check(JSON.stringify(actualExt) === JSON.stringify(expectedExt),
  'wxcs3-ext-* 文件与 manifest 不一致；actual=' + actualExt.join(',') +
  ' expected=' + expectedExt.join(','));
for (const file of excluded) check(listed.indexOf(file) < 0, '排除模板不能进入生产清单：' + file);

for (const profile of Object.keys(manifest.profiles)) {
  const files = legacyFiles(profile);
  check(new Set(files).size === files.length, 'profile ' + profile + ' 包含重复脚本');
  for (const file of files) check(listed.indexOf(file) >= 0, 'profile ' + profile + ' 引用未登记脚本：' + file);
}
const profileExclusions = manifest.profileExclusions || {};
for (const profile of Object.keys(profileExclusions)) {
  check(!!manifest.profiles[profile], 'profileExclusions 指向未知 profile：' + profile);
  for (const file of profileExclusions[profile]) {
    check(listed.indexOf(file) >= 0, 'profile ' + profile + ' 排除了未登记脚本：' + file);
  }
}

const html = fs.readFileSync(path.join(ROOT, manifest.html), 'utf8');
const htmlFiles = [];
const re = /<script\s+src="([^"]+)"><\/script>/g;
let m;
while ((m = re.exec(html))) {
  if (/wxcs3-[^/]+\.js$/.test(m[1])) htmlFiles.push(m[1]);
}
const full = legacyFiles('full');
const htmlDir = path.dirname(manifest.html);
const expectedHtml = full.map(function (file) {
  return path.relative(htmlDir, file).split(path.sep).join('/');
});
check(JSON.stringify(htmlFiles) === JSON.stringify(expectedHtml),
  'HTML 脚本顺序与 manifest 不一致；actual=' + htmlFiles.join(',') +
  ' expected=' + expectedHtml.join(','));
check(htmlFiles.indexOf('wxcs3-ext-demo.js') < 0 &&
  htmlFiles.every(function (file) { return file.indexOf('wxcs3-ext-demo.js') < 0; }),
  'HTML 不能引用扩展模板 demo');

if (problems.length) {
  console.log('✗ 旧脚本 manifest 检查失败：');
  problems.forEach(function (p) { console.log('  - ' + p); });
  process.exit(1);
}
console.log('✔ 旧脚本 manifest 一致：' + manifest.core.length + ' core + ' +
  manifest.extensions.length + ' extensions，demo 已排除，HTML 顺序一致');
