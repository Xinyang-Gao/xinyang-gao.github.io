/**
 * 产物压缩：处理 Vite 负责不到的 HTML / CSS / JS。
 *
 * 构建由 vite.config.mts 的插件链驱动（唯一入口 `vite build`）：
 *   contentPlugin (buildStart)   → Python 内容侧
 *   Vite 自身                    → TS 打包 + Terser 压缩 JS + CSS 管线
 *   finalizePlugin (closeBundle) → 本脚本压缩产物 → Pagefind 索引 → 校验
 *
 * 本脚本读的是最终部署的 HTML，因此必须排在 Vite 写完 JS / CSS 之后。
 *
 * 分工：
 *   · HTML（Python 生成器、模板页、works 子页面）→ html-minifier-terser
 *     压缩前先由 build/node/pagefind-annotate.mjs 注入 data-pagefind-body / meta；
 *     去注释、折叠空白、压缩内联 <script>/<style>；保守折叠保留必要空格，
 *     <pre>/<textarea> 与 JSON-LD 等数据脚本原样保留。含非法 HTML 的历史页面
 *     自动降级到 build/node/minify-options.mjs 的正则兜底压缩。
 *   · JS（works 的 work-js.js 等静态复制脚本）→ Terser
 *     compress（多轮死代码消除）+ mangle（局部变量名缩短）+ 去注释；
 *     Vite 产出的多 chunk ESM 由 vite.config.mts 的 terserOptions 压缩，
 *     这里不重复处理，避免破坏跨 chunk 的 import/export 名称。
 *   · CSS（works 的 work-style.css 等）→ Lightning CSS（minify: true）
 *     dist/css/** 已由 build/node/css-pipeline.mts 压缩合并，跳过。
 *   · 第三方 *.min.js / *.min.css 已是发布态且带许可证注释，跳过二次 mangle。
 *
 * 源码（src/**）保持可读、可类型检查、可 lint；压缩只作用于 dist/。
 * 每次运行会写 dist/json/minify-report.json，供 npm run verify:minified 校验。
 * 脚本幂等：对已压缩产物再次运行不会产生额外变化（报告里 idempotentRun=true）。
 */
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compressCss, compressHtml, compressJs } from './minify-options.mjs';
import { GENERATED_DIRS, annotateHtml } from './pagefind-annotate.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DIST = join(ROOT, 'dist');
const REPORT = join(DIST, 'json', 'minify-report.json');

/** Vite 自己压缩的产物路径，与 vite.config.mts 的 entryFileNames / chunkFileNames 对应 */
const VITE_JS = /^js\/(entry|pages|chunk)\//;
const VITE_CSS = /^css\//;

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

/** dist 内的 posix 风格相对路径 */
function relOf(file) {
  return relative(DIST, file).split(sep).join('/');
}

function classify(rel, kind) {
  // dist/pagefind/（索引分片、wasm、加载器）与 dist/_search/（索引专用页）
  // 由后续步骤生成且已是发布态，重复运行本脚本时不能二次压缩。
  if (GENERATED_DIRS.test(rel)) return 'generated';
  if (kind === 'html') return 'process';
  if (kind === 'css') {
    if (VITE_CSS.test(rel)) return 'vite';
    if (rel.endsWith('.min.css')) return 'pre-minified';
    return 'process';
  }
  if (VITE_JS.test(rel) || rel === 'js/data/sw.js') return 'vite';
  if (rel.endsWith('.min.js')) return 'pre-minified';
  return 'process';
}

function makeGroup() {
  return { processed: 0, before: 0, after: 0, saved: 0, ratio: 0 };
}

function finishGroup(group) {
  group.saved = group.before - group.after;
  group.ratio = group.before ? Number((group.saved / group.before).toFixed(4)) : 0;
}

async function main() {
  if (!statSync(DIST, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error('dist/ 不存在，请先运行 npm run build');
  }

  const groups = { html: makeGroup(), js: makeGroup(), css: makeGroup() };
  const files = [];
  const skipped = [];
  const fallbacks = [];
  const sanitized = [];
  const failed = [];

  const candidates = walk(DIST).filter((file) =>
    ['.html', '.js', '.css'].includes(extname(file).toLowerCase()),
  );

  for (const file of candidates.sort()) {
    const rel = relOf(file);
    const kind = extname(file).toLowerCase().slice(1);
    const action = classify(rel, kind);

    if (action !== 'process') {
      skipped.push({ file: rel, reason: action });
      continue;
    }

    const source = readFileSync(file, 'utf8');
    const before = Buffer.byteLength(source, 'utf8');
    try {
      let output;
      let strategy;
      if (kind === 'html') {
        // 标注在压缩前注入：最终产物是「带 data-pagefind-* 的压缩态」，
        // 报告字节数准确，幂等复检也不会因为属性位置变化而误判。
        const result = await compressHtml(annotateHtml(rel, source));
        output = result.code;
        strategy = result.strategy;
        if (strategy === 'regex-fallback') fallbacks.push(rel);
        if (result.sanitized) sanitized.push(rel);
      } else if (kind === 'css') {
        output = compressCss(source, rel);
      } else {
        output = await compressJs(source);
      }

      const after = Buffer.byteLength(output, 'utf8');
      if (output !== source) writeFileSync(file, output, 'utf8');
      groups[kind].processed += 1;
      groups[kind].before += before;
      groups[kind].after += after;
      const entry = { file: rel, kind, before, after, saved: before - after };
      if (strategy && strategy !== 'html-minifier-terser') entry.strategy = strategy;
      files.push(entry);
    } catch (error) {
      // 保留原始文件，不部署"半压缩"产物；失败会在 verify 步骤里让 CI 红
      failed.push({
        file: rel,
        kind,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  for (const kind of Object.keys(groups)) finishGroup(groups[kind]);
  const total = makeGroup();
  for (const kind of Object.keys(groups)) {
    total.processed += groups[kind].processed;
    total.before += groups[kind].before;
    total.after += groups[kind].after;
  }
  finishGroup(total);

  const report = {
    schema: 1,
    generatedAt: new Date().toISOString(),
    // 重复运行（dist 已是压缩态）时节省接近 0，verify 会改查压缩态而非节省量
    idempotentRun: total.processed > 0 && Math.abs(total.saved) <= total.before * 0.001,
    strategy: {
      html: 'html-minifier-terser (removeComments + collapseWhitespace + minifyJS/minifyCSS)',
      htmlFallback: 'regex fallback (removeComments + collapseWhitespace only)',
      pagefind: 'data-pagefind-body / data-pagefind-meta injected before HTML minify',
      css: 'lightningcss transform (minify: true)',
      js: 'terser (compress passes:2 + mangle + drop comments)',
      jsBundles: 'vite build with build.minify="terser"',
    },
    groups,
    total,
    skipped,
    fallbacks,
    sanitized,
    failed,
    files,
  };
  mkdirSync(dirname(REPORT), { recursive: true });
  writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  const fmt = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
  console.log(
    `[minify] HTML ${groups.html.processed} 个: ${fmt(groups.html.before)} → ${fmt(groups.html.after)} (-${(groups.html.ratio * 100).toFixed(1)}%)`,
  );
  console.log(
    `[minify] JS   ${groups.js.processed} 个: ${fmt(groups.js.before)} → ${fmt(groups.js.after)} (-${(groups.js.ratio * 100).toFixed(1)}%)`,
  );
  console.log(
    `[minify] CSS  ${groups.css.processed} 个: ${fmt(groups.css.before)} → ${fmt(groups.css.after)} (-${(groups.css.ratio * 100).toFixed(1)}%)`,
  );
  console.log(
    `[minify] 合计 ${total.processed} 个文件，节省 ${fmt(total.saved)} (-${(total.ratio * 100).toFixed(1)}%)；跳过 ${skipped.length} 个（Vite 产物 / 预压缩库 / Pagefind 生成物）`,
  );
  if (fallbacks.length) {
    console.log(
      `[minify] ${fallbacks.length} 个历史页面含非法 HTML，已用正则兜底压缩: ${fallbacks.join(', ')}`,
    );
  }
  console.log(`[minify] 报告: ${relative(ROOT, REPORT)}`);

  if (failed.length) {
    for (const item of failed) console.error(`[minify] 压缩失败: ${item.file} — ${item.error}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`[minify] 执行失败: ${error instanceof Error ? error.stack : error}`);
  process.exitCode = 1;
});
