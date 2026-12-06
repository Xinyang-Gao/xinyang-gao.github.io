/**
 * 压缩产物校验：确认 dist/ 里的 HTML / JS / CSS 确实被压缩且未被压坏。
 *
 * 检查项：
 *   1. minify-report.json 存在、三类产物都有处理记录、无失败项；
 *   2. HTML 去注释、无标签缩进、OG/canonical/JSON-LD/入口脚本仍在，JSON-LD 仍是合法 JSON；
 *   3. HTML 引用的本地 /js、/css 资源都存在（压缩不改文件名，断链即失败）；
 *   4. 抽样把每个类别的产物再压缩一次，体积变化不超过 2%（即已处于压缩态）；
 *   5. 被压缩过的 JS/CSS 仍能被引擎解析（语法回归保护）；
 *   6. Pagefind 索引、页面标注、动态内容索引页与搜索面板样式都已产出。
 *
 * CI 里是冷构建，报告会显示实际节省；本地对已压缩 dist 重复运行 npm run minify 时
 * 节省为 0（报告 idempotentRun=true），此时靠第 4 项判断是否仍是压缩态，不会误判。
 *
 * 由 CI 在构建后调用：npm run verify:minified
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform as transformCss } from 'lightningcss';
import { minify as minifyJs } from 'terser';
import { compressCss, compressHtml, compressJs } from './minify-options.mjs';
import { GENERATED_DIRS } from './pagefind-annotate.mjs';
import { DEFAULT_UI_FILES } from './pagefind-files.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DIST = join(ROOT, 'dist');
const REPORT = join(DIST, 'json', 'minify-report.json');

const errors = [];
const notes = [];

function fail(message) {
  errors.push(message);
}

function note(message) {
  notes.push(message);
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function relOf(file) {
  return relative(DIST, file).split(sep).join('/');
}

function readReport() {
  if (!existsSync(REPORT)) {
    fail('缺少 dist/json/minify-report.json：产物压缩步骤未执行');
    return null;
  }
  try {
    return JSON.parse(readFileSync(REPORT, 'utf8'));
  } catch (error) {
    fail(`minify-report.json 无法解析: ${error.message}`);
    return null;
  }
}

function checkReport(report) {
  if (!report) return;
  if (report.failed?.length) {
    for (const item of report.failed) fail(`压缩失败: ${item.file} — ${item.error}`);
  }
  for (const kind of ['html', 'js', 'css']) {
    const group = report.groups?.[kind];
    if (!group) {
      fail(`报告缺少 ${kind} 分组`);
      continue;
    }
    if (group.processed < 1) fail(`${kind} 分组没有已压缩文件`);
    if (group.after < 1) fail(`${kind} 分组产物为空`);
    if (group.after > group.before) fail(`${kind} 压缩后反而变大，请检查压缩配置`);
  }
  if (report.fallbacks?.length) {
    note(`正则兜底压缩: ${report.fallbacks.length} 个含非法 HTML 的历史页面`);
  }
  note(
    `报告: HTML ${report.groups?.html?.processed ?? 0} / JS ${report.groups?.js?.processed ?? 0} / CSS ${report.groups?.css?.processed ?? 0} 个文件，${report.idempotentRun ? '重复运行（已是压缩态）' : '冷构建'}`,
  );
}

function checkIndexHtml() {
  const file = join(DIST, 'index.html');
  if (!existsSync(file)) {
    fail('缺少 dist/index.html');
    return;
  }
  const html = readFileSync(file, 'utf8');
  for (const needle of [
    'property="og:title"',
    'rel="canonical"',
    'application/ld+json',
    '/js/entry/main.js',
    '<!doctype html>',
  ]) {
    if (!html.includes(needle)) fail(`index.html 缺少关键内容: ${needle}`);
  }
  if (html.includes('<!--')) fail('index.html 仍含 HTML 注释，removeComments 未生效');
  if (/^\s{2,}</m.test(html)) fail('index.html 仍含标签缩进，空白折叠未生效');

  const ld = html.match(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/i);
  if (!ld) {
    fail('index.html 缺少 JSON-LD 脚本');
  } else {
    try {
      JSON.parse(ld[1]);
    } catch (error) {
      fail(`JSON-LD 不是合法 JSON: ${error.message}`);
    }
  }
}

/** 搜索索引：构建最后一步的产物必须齐全，页面标注也要落地 */
function checkSearchIndex() {
  const loader = join(DIST, 'pagefind', 'pagefind.js');
  const entry = join(DIST, 'pagefind', 'pagefind-entry.json');
  if (!existsSync(loader)) fail('缺少 dist/pagefind/pagefind.js：搜索索引未生成');
  if (!existsSync(entry)) fail('缺少 dist/pagefind/pagefind-entry.json：索引清单未生成');
  if (!existsSync(join(DIST, 'css', 'components', 'site-search.css'))) {
    fail('缺少 dist/css/components/site-search.css：搜索面板样式未产出');
  }
  // 自定义 UI 的回归保护：Pagefind 默认皮肤不应混进部署产物
  for (const name of DEFAULT_UI_FILES) {
    if (existsSync(join(DIST, 'pagefind', name))) {
      fail(`dist/pagefind/${name} 未被清理：搜索应保持自定义 UI`);
    }
  }

  const indexHtml = join(DIST, 'index.html');
  if (existsSync(indexHtml) && !readFileSync(indexHtml, 'utf8').includes('data-pagefind-body')) {
    fail('index.html 缺少 data-pagefind-body 标注');
  }

  const searchDir = join(DIST, '_search');
  const pages = existsSync(searchDir)
    ? readdirSync(searchDir).filter((name) => name.endsWith('.html'))
    : [];
  if (!pages.length) {
    fail('dist/_search/ 为空：动态内容的索引页未生成');
  } else {
    const sample = readFileSync(join(searchDir, pages[0]), 'utf8');
    if (!sample.includes('data-pagefind-body')) fail('索引页缺少 data-pagefind-body');
    if (!sample.includes('data-pagefind-meta="target:')) fail('索引页缺少 target 元数据');
  }
  note(`搜索索引: ${pages.length} 个索引专用页，Pagefind 加载器与清单就位`);
}

function checkLocalAssets() {
  const htmlFiles = walk(DIST).filter(
    (f) => extname(f).toLowerCase() === '.html' && !GENERATED_DIRS.test(relOf(f)),
  );
  const seen = new Set();
  let missing = 0;
  for (const file of htmlFiles) {
    const html = readFileSync(file, 'utf8');
    const refs = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/gi)].map((m) => m[1]);
    for (const raw of refs) {
      if (!raw.startsWith('/') || raw.startsWith('//')) continue;
      const pathname = raw.split(/[?#]/, 1)[0];
      if (!/\.(?:js|css)$/i.test(pathname)) continue;
      const target = join(DIST, pathname.replace(/^\//, ''));
      if (seen.has(target)) continue;
      seen.add(target);
      if (!existsSync(target)) {
        fail(`${relOf(file)} 引用的本地资源不存在: ${pathname}`);
        missing += 1;
      }
    }
  }
  note(`HTML 本地资源引用: 检查 ${seen.size} 个 /js、/css 路径，缺失 ${missing} 个`);
}

async function recompress(code, kind, rel) {
  if (kind === 'html') return (await compressHtml(code)).code;
  if (kind === 'css') return compressCss(code, rel);
  return compressJs(code);
}

async function checkIdempotence(report) {
  const samples = new Map();
  for (const item of report?.files ?? []) {
    if (!samples.has(item.kind)) samples.set(item.kind, []);
    const list = samples.get(item.kind);
    if (list.length < 3) list.push(item);
  }
  let checked = 0;
  for (const [kind, items] of samples) {
    for (const item of items) {
      const file = join(DIST, item.file);
      if (!existsSync(file)) {
        fail(`报告中的文件已丢失: ${item.file}`);
        continue;
      }
      const code = readFileSync(file, 'utf8');
      try {
        const again = await recompress(code, kind, item.file);
        // Terser 多轮压缩对个别文件不是逐字节幂等（会再内联一层死代码、
        // 重新分配 mangle 名字），但体积几乎不变；未压缩产物再压一次会明显缩小。
        // 因此用"体积变化不超过 2%"判定是否已处于压缩态。
        const ratio = again.length / Math.max(code.length, 1);
        if (ratio > 1.02 || ratio < 0.98) {
          const percent = ((1 - ratio) * 100).toFixed(1);
          fail(`${item.file} 仍处于未压缩态（再次压缩体积变化 ${percent}%）`);
        }
        checked += 1;
      } catch (error) {
        fail(`${item.file} 压缩态复检失败: ${error.message}`);
      }
    }
  }
  note(`压缩态幂等复检: ${checked} 个文件（每类最多 3 个）`);
}

async function checkSyntax(report) {
  const processed = new Set((report?.files ?? []).map((item) => item.file));
  const all = walk(DIST).filter((f) => ['.js', '.css'].includes(extname(f).toLowerCase()));
  let checked = 0;

  for (const file of all) {
    const rel = relOf(file);
    const kind = extname(file).toLowerCase().slice(1);
    // 第三方预压缩库、Vite bundle 与 Pagefind 生成物不重复做语法解析
    // （后两者由各自构建步骤保证，且 wasm 加载器不是本项目源码）
    if (
      GENERATED_DIRS.test(rel) ||
      rel.endsWith('.min.js') ||
      rel.endsWith('.min.css') ||
      !processed.has(rel)
    ) {
      continue;
    }
    const code = readFileSync(file, 'utf8');
    try {
      if (kind === 'js') {
        const module = /(^|\n)\s*(import|export)\s/m.test(code);
        await minifyJs(code, {
          module,
          compress: false,
          mangle: false,
          format: { comments: true },
        });
      } else {
        transformCss({ filename: rel, code: Buffer.from(code, 'utf8'), minify: false });
      }
      checked += 1;
    } catch (error) {
      fail(`${rel} 压缩后无法解析: ${error.message}`);
    }
  }
  note(`压缩后语法复检: ${checked} 个 JS/CSS 文件`);
}

async function main() {
  if (!statSync(DIST, { throwIfNoEntry: false })?.isDirectory()) {
    fail('dist/ 不存在，请先运行 npm run build');
  } else {
    const report = readReport();
    checkReport(report);
    checkIndexHtml();
    checkSearchIndex();
    checkLocalAssets();
    await checkIdempotence(report);
    await checkSyntax(report);
  }

  for (const line of notes) console.log(`[verify] ${line}`);
  if (errors.length) {
    for (const line of errors) console.error(`[verify] ✗ ${line}`);
    console.error(`[verify] 校验失败：${errors.length} 个问题`);
    process.exitCode = 1;
  } else {
    console.log('[verify] 压缩产物校验通过');
  }
}

main().catch((error) => {
  console.error(`[verify] 执行异常: ${error instanceof Error ? error.stack : error}`);
  process.exitCode = 1;
});
