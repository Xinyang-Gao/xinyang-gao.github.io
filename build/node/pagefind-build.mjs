/**
 * 运行 Pagefind CLI，并裁掉它自带的默认 UI 资源。
 *
 * 本站只调用 pagefind.search() 的 JS API，界面由 src/css/components/site-search.css
 * 自己画。Pagefind 每次索引都会顺手生成一整套 pagefind-ui / modular-ui /
 * component-ui / highlight 文件，我们一个都不引用，留在 dist 里只是白占带宽，
 * 也容易让人误以为搜索框用的是默认皮肤。这里在索引完成后删掉。
 *
 * 保留：pagefind.js、pagefind-worker.js、wasm、index/、fragment/、
 * pagefind-entry.json、*.pf_meta —— 这些是纯 JS API 运行时必需的。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_UI_FILES } from './pagefind-files.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DIST = join(ROOT, 'dist');
const BUNDLE = join(DIST, 'pagefind');

/** 从包清单解析 CLI 入口，避免 Windows 下 .cmd 后缀问题 */
function pagefindCli() {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'node_modules/pagefind/package.json'), 'utf8'));
  const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.pagefind;
  if (!bin) throw new Error('pagefind 包缺少 bin 入口，请检查 npm ci 是否完整');
  return join(ROOT, 'node_modules/pagefind', bin);
}

function indexStats() {
  const entry = join(BUNDLE, 'pagefind-entry.json');
  if (!existsSync(entry)) return '索引清单缺失';
  const data = JSON.parse(readFileSync(entry, 'utf8'));
  const languages = Object.entries(data.languages ?? {})
    .map(([lang, info]) => `${lang}: ${info.page_count} 页`)
    .join(' / ');
  const fragments = existsSync(join(BUNDLE, 'fragment'))
    ? readdirSync(join(BUNDLE, 'fragment')).length
    : 0;
  return `${languages || '无语言索引'}，${fragments} 个分片`;
}

function main() {
  const result = spawnSync(process.execPath, [pagefindCli()], { cwd: ROOT, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);

  const removed = [];
  for (const name of DEFAULT_UI_FILES) {
    const file = join(BUNDLE, name);
    if (!existsSync(file)) continue;
    rmSync(file);
    removed.push(name);
  }

  console.log(`[pagefind] 索引完成：${indexStats()}`);
  console.log(
    removed.length
      ? `[pagefind] 已移除 ${removed.length} 个未使用的默认 UI 文件`
      : '[pagefind] 无默认 UI 文件需要清理',
  );
}

main();
