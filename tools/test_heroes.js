// 英雄插画批次结构测试：不修改真实源图/交付图。
// 用法：node tools/test_heroes.js
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { spawnSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PYTHON = process.env.PYTHON || 'python';
let passed = 0;

function test(name, fn) {
  fn();
  passed++;
  console.log('  ✔ ' + name);
}

function runNode(file, args) {
  const result = spawnSync(process.execPath, [path.join(ROOT, file), ...args], {
    cwd: ROOT, encoding: 'utf8', windowsHide: true
  });
  assert.strictEqual(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
}

console.log('=== 英雄插画批次 ===');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'art/pipeline/hero_manifest.json'), 'utf8'));
test('manifest 固定 13 项、键唯一、三组数量为 5/5/3', function () {
  assert.strictEqual(manifest.data.length, 13);
  assert.strictEqual(new Set(manifest.data.map(item => item.key)).size, 13);
  for (const group of ['natal', 'transmission', 'artifact']) {
    const count = manifest.data.filter(item => item.group === group).length;
    assert.strictEqual(count, group === 'artifact' ? 3 : 5);
  }
});
test('结构校验命令通过', function () {
  assert.match(runNode('art/pipeline/check_heroes.js', ['--structure-only']), /结构自检通过/);
});
test('预览页包含三组、13 张卡片与缺图/待交付状态', function () {
  runNode('art/pipeline/build_hero_preview.js', []);
  const html = fs.readFileSync(path.join(ROOT, 'art/preview/hero_check.html'), 'utf8');
  for (const name of ['本命主视觉', '仙道传道', '高阶法宝']) assert(html.includes(name));
  assert.strictEqual((html.match(/<article class="card /g) || []).length, 13);
  assert(html.includes('placeholder">缺图</div>'));
  assert(html.includes('待交付'));
});
test('Python 规格、逐项 class 压缩与旧批次隔离', function () {
  // 仅在系统临时目录生成最小像素夹具，验证后自动删除。
  const script = String.raw`
import importlib.util
import json
import os
import tempfile
from PIL import Image

spec = importlib.util.spec_from_file_location("compress_art", "art/pipeline/compress_art.py")
pipeline = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pipeline)
manifest = pipeline.load_hero_manifest()
assert len(manifest["data"]) == 13
assert pipeline.CLASSES["portrait"] == {"w": 768, "h": 768, "q": 82, "crop": True}
assert pipeline.CLASSES["artifact"] == {"w": 640, "h": 640, "q": 82, "crop": False}
assert len(pipeline.KEYS) == 33 and len(pipeline.RITUAL_KEYS) == 19
hero_keys = {item["key"] for item in manifest["data"]}
assert not hero_keys.intersection(pipeline.KEYS)
assert not hero_keys.intersection(pipeline.RITUAL_KEYS)
with tempfile.TemporaryDirectory(prefix="hero-pipeline-") as out:
    for item in manifest["data"]:
        cls = item["delivery"]["class"]
        want = (pipeline.CLASSES[cls]["w"], pipeline.CLASSES[cls]["h"])
        src = os.path.join(out, item["key"] + ".png")
        dst = os.path.join(out, item["key"] + ".jpg")
        with Image.new("RGB", (96, 96), (180, 210, 200)) as image:
            image.save(src, "PNG")
        assert pipeline.compress_one(src, dst, cls) is not None
        with Image.open(dst) as image:
            assert image.format == "JPEG" and image.size == want, item["key"]
    bad = json.loads(json.dumps(manifest))
    bad["data"][0]["delivery"]["class"] = "banner"
    bad_file = os.path.join(out, "bad.json")
    with open(bad_file, "w", encoding="utf-8") as handle:
        json.dump(bad, handle)
    try:
        pipeline.load_hero_manifest(bad_file)
    except ValueError:
        pass
    else:
        raise AssertionError("manifest class/规格不一致时必须拒绝")
print("python hero pipeline ok")
`;
  const result = spawnSync(PYTHON, ['-c', script], {
    cwd: ROOT, encoding: 'utf8', windowsHide: true
  });
  assert.strictEqual(result.status, 0, result.stderr || result.stdout);
});

console.log('\n结果：' + passed + ' 项通过');
