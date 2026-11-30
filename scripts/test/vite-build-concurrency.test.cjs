'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { test } = require('node:test');

const root = path.resolve(__dirname, '../..');

function runBuild(cwd, config = 'vite.portable.config.ts') {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [path.join(root, 'node_modules/vite/bin/vite.js'), 'build', '--config', config],
      {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk;
    });
    child.stderr.on('data', (chunk) => {
      output += chunk;
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve(output);
      else reject(new Error(`Vite build exited ${code}\n${output}`));
    });
  });
}

test(
  '两个便携构建并发写同一 dist-portable 时串行成功且只移除已内联入口',
  { timeout: 60_000 },
  async () => {
    const fixture = fs.mkdtempSync(path.join(root, 'apps/web/.wendao-build-test-'));
    const project = path.join(fixture, 'project');
    const web = path.join(project, 'apps/web');
    const write = (relative, data) => {
      const file = path.join(project, relative);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, data);
    };
    try {
      write('package.json', JSON.stringify({ version: '0.2.0' }));
      write('packages/content/package.json', JSON.stringify({ version: '0.2.0' }));
      fs.mkdirSync(path.join(project, 'scripts'), { recursive: true });
      fs.mkdirSync(path.join(web, 'public'), { recursive: true });
      fs.copyFileSync(
        path.join(root, 'scripts/build-lock.cjs'),
        path.join(project, 'scripts/build-lock.cjs'),
      );
      fs.copyFileSync(path.join(root, 'apps/web/vite.config.ts'), path.join(web, 'vite.config.ts'));
      fs.copyFileSync(path.join(root, 'apps/web/vite.shared.ts'), path.join(web, 'vite.shared.ts'));
      fs.copyFileSync(
        path.join(root, 'apps/web/vite.portable.config.ts'),
        path.join(web, 'vite.portable.config.ts'),
      );
      fs.copyFileSync(path.join(root, 'apps/web/public/sw.js'), path.join(web, 'public/sw.js'));
      write(
        'apps/web/index.html',
        '<!doctype html><html><head></head><body><div id="app"></div><script type="module" src="/src/main.ts"></script></body></html>',
      );
      write(
        'apps/web/src/main.ts',
        "import './style.css'; document.querySelector('#app')!.textContent = 'ready';",
      );
      write('apps/web/src/style.css', '#app { color: green; }');
      write('apps/web/public/keep.txt', 'shared public asset');

      await Promise.all([runBuild(web), runBuild(web)]);
      const dist = path.join(web, 'dist-portable');
      const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
      const info = JSON.parse(fs.readFileSync(path.join(dist, 'build-info.json'), 'utf8'));
      assert.match(html, /<script type="module">/);
      assert.match(html, /<style>/);
      assert.doesNotMatch(html, /src="\/?assets\//);
      assert.equal(fs.existsSync(path.join(dist, 'assets')), true);
      assert.deepEqual(fs.readdirSync(path.join(dist, 'assets')), []);
      assert.equal(fs.readFileSync(path.join(dist, 'keep.txt'), 'utf8'), 'shared public asset');
      assert.match(fs.readFileSync(path.join(dist, 'sw.js'), 'utf8'), new RegExp(info.buildId));
      assert.equal(fs.existsSync(path.join(web, '.wendao-build.lock')), false);
    } finally {
      fs.rmSync(fixture, { recursive: true, force: true });
    }
  },
);
