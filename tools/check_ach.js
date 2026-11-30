// 成就可达性静态检查：找出测试读取、但游戏从未写入的 tally 键。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const { manifest } = require('./legacy-loader');

const ARCHIVED = {
  takeXianji: '需要「夺仙基」玩法（击败他人后夺取其仙基）',
  relic: '需要「上古遗迹发现」玩法（舆图浮现遗迹、入内探查）',
  killMortals: '需要「凡人杀戮」场景（现无凡人战斗单位）',
  bloodRite: '需要「血祭」玩法（献 99 绝材的祭祀流程）',
  quanbingLost: '需要「权柄被夺」事件（本命权柄可被外力剥夺）',
  nameBorrow: '需要「自定庙号」玩法（现庙号由系统随机生成，撞不上真君名）',
};

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

function collectWrittenTallyKeys(source) {
  const gcode = stripComments(source);
  const written = new Set();
  const assignment = '(?:\\+\\+|--|(?:[+\\-*/%&|^]|<<|>>|\\?\\?|\\|\\||&&)?=(?!=|>))';
  const patterns = [
    new RegExp('\\bbump\\(\\s*[\'\"]([a-zA-Z_][\\w]*)[\'\"]', 'g'),
    new RegExp('\\bt\\.([a-zA-Z_][\\w]*)\\s*' + assignment, 'g'),
    new RegExp('\\btly\\(\\)\\.([a-zA-Z_][\\w]*)\\s*' + assignment, 'g'),
    new RegExp('\\btally\\.([a-zA-Z_][\\w]*)\\s*' + assignment, 'g'),
    /\b(?:markIn|bumpIn)\(\s*['"]([a-zA-Z_][\w]*)['"]/g,
  ];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(gcode))) written.add(match[1]);
  }
  return written;
}

function readKeysOf(src) {
  const keys = new Set();
  const patterns = [
    /\(\s*s\.tally\s*\|\|\s*\{\}\s*\)\s*\.\s*([a-zA-Z_][\w]*)/g,
    /s\.tally\s*\.\s*([a-zA-Z_][\w]*)/g,
    /tally\s*\|\|\s*\{\}\s*\)\s*\.\s*([a-zA-Z_][\w]*)/g,
  ];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(src))) keys.add(match[1]);
  }
  return keys;
}

function analyzeAchievements(achievements, source, archived = ARCHIVED) {
  const written = collectWrittenTallyKeys(source);
  const problems = [];
  const skipped = [];
  for (const achievement of achievements) {
    let src = '';
    try {
      src = achievement.test.toString();
    } catch {
      src = '';
    }
    if (!src) {
      problems.push({ id: achievement.id, name: achievement.name, why: '没有 test 函数' });
      continue;
    }
    const missing = [...readKeysOf(src)].filter((key) => {
      if (written.has(key)) return false;
      // “从未发生过”型条件要求键不写入，不能误报为死条件。
      return !new RegExp('\\b' + key + '\\b[^;]{0,40}===\\s*0').test(src);
    });
    if (!missing.length) continue;
    const unarchived = missing.filter((key) => !archived[key]);
    if (unarchived.length) {
      problems.push({
        id: achievement.id,
        name: achievement.name,
        why: '计数器从未被写入：' + unarchived.join('、'),
      });
    } else {
      skipped.push({ id: achievement.id, name: achievement.name, keys: missing });
    }
  }
  return { written, problems, archived: skipped };
}

function main() {
  const w = {};
  const dataFile = manifest.core.find((item) => item.role === 'data').file;
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, dataFile), 'utf8'), {
    window: w,
    G: w,
    Math,
    Object,
    Array,
    JSON,
    String,
    Number,
  });
  const achievements = w.WXCS3_DATA.ACHIEVEMENTS;
  const engineFile = manifest.core.find((item) => item.role === 'engine').file;
  const gcode = [engineFile]
    .concat(manifest.extensions.map((item) => item.file))
    .map((file) => fs.readFileSync(path.join(ROOT, file), 'utf8'))
    .join('\n');
  const result = analyzeAchievements(achievements, gcode);

  console.log('=== 成就可达性静态检查 ===');
  console.log('成就总数：' + achievements.length);
  console.log('游戏内被写入过的 tally 键：' + [...result.written].sort().join(' '));
  console.log('');
  if (!result.problems.length) {
    console.log('✔ 没有未归档的死条件。');
  } else {
    console.log('✘ 发现 ' + result.problems.length + ' 条未归档的死条件（应修）：');
    result.problems.forEach((problem) => {
      console.log('  · [' + problem.id + '] ' + problem.name + ' —— ' + problem.why);
    });
  }
  if (result.archived.length) {
    console.log('\n--- 已归档：' + result.archived.length + ' 条，依赖尚未建立的玩法（不算缺陷） ---');
    result.archived.forEach((item) => {
      const why = item.keys.map((key) => ARCHIVED[key])[0];
      console.log('  · [' + item.id + '] ' + item.name + ' —— ' + why);
    });
  }
  console.log(
    '\n可达统计：' +
      (achievements.length - result.archived.length - result.problems.length) +
      ' 可达 / ' + result.archived.length + ' 归档 / ' + result.problems.length +
      ' 待修，共 ' + achievements.length + ' 条。',
  );

  console.log('\n=== 附加检查：依赖具体数值的条件 ===');
  const numeric = [];
  for (const achievement of achievements) {
    const src = achievement.test.toString();
    const pattern = />=\s*(\d{7,})/g;
    let match;
    while ((match = pattern.exec(src))) {
      numeric.push({ id: achievement.id, name: achievement.name, n: Number(match[1]) });
    }
  }
  if (!numeric.length) console.log('✔ 没有超过七位数的硬阈值。');
  else {
    numeric.forEach((item) => {
      console.log('  · [' + item.id + '] ' + item.name + ' 需要 ≥ ' + item.n.toLocaleString('en-US'));
    });
    console.log('  以上请对照上限表人工确认（信众上限最高 300 万）。');
  }
  process.exitCode = result.problems.length ? 1 : 0;
}

if (require.main === module) main();

module.exports = { analyzeAchievements, collectWrittenTallyKeys, readKeysOf };
