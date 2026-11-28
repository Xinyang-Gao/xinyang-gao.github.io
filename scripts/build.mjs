/**
 * 统一构建入口：内容侧（Python）+ 前端侧（Vite）+ 搜索索引。
 *
 * 过去是 `python run.py` 作为主进程、内部再 spawn `npm run build`，
 * 两套运行时互相嵌套。现在反转为主从关系，完整构建共四步：
 *   1. python run.py              生成 HTML / RSS / sitemap / JSON，同步 src/public
 *   2. vite build                 编译 TypeScript、Terser 压缩 JS、Lightning CSS 压缩合并 CSS
 *   3. scripts/minify-assets.mjs  压缩 Vite 覆盖不到的 HTML / 静态 CSS / 静态 JS，并注入 Pagefind 标注
 *   4. scripts/pagefind-build.mjs 生成动态内容的索引页，对最终 HTML 建索引并裁掉默认 UI
 *
 * 第 4 步必须排在压缩之后：索引读的是最终部署的 HTML，且 dist/pagefind/ 与
 * dist/_search/ 不该被压缩脚本二次处理。
 *
 * 前两步都写 dist，但互不覆盖：Python 负责文本产物与 publicDir 原样文件，
 * Vite 只写 dist/js 与 dist/css（emptyOutDir: false）。后两步原地改写 / 追加 dist 文本。
 *
 * GitHub Actions 会自动注入 CI=true，脚本据此给 Python 加 --ci 严格模式。
 * MINIFY=0 让 Vite 回到默认 minify 并跳过第 3、4 步，产出的 dist 等价于
 * 「引入压缩与搜索之前」的构建产物，可用于同轮次对照；CI 不设置该变量。
 *
 * 透传参数：`npm run build -- --clean` / `-- --offline` / `-- --no-parallel`
 * 会原样交给 `python run.py`，方便发布前做干净全量构建。
 */
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CI = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';

/** 只转发约定的内容侧开关，避免无关参数被误传给 Python */
const PASSTHROUGH = new Set(['--clean', '--offline', '--force', '--no-parallel', '--no-strict']);
const extra = process.argv.slice(2).filter((arg) => PASSTHROUGH.has(arg));

function run(command, args, label) {
  console.log(`\n=== ${label} ===`);
  const result = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit' });
  if (result.error) {
    console.error(`[build] ${label} 无法启动: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`[build] ${label} 失败（退出码 ${result.status}）`);
    process.exit(result.status || 1);
  }
}

// 1) 内容侧：HTML / RSS / sitemap / 统计 JSON / 静态资源
run(process.env.PYTHON || 'python', ['run.py', ...(CI ? ['--ci'] : []), ...extra], '内容构建');

// 2) 前端侧：TypeScript 打包 + Terser 压缩 JS + CSS 压缩合并。
//    直接调用 vite 的 bin 而不是 npm run，跨 Windows 无需处理 .cmd 后缀。
run(process.execPath, [resolve(ROOT, 'node_modules/vite/bin/vite.js'), 'build'], '前端构建');

// 3) 产物压缩 + Pagefind 标注；4) 搜索索引。
//    MINIFY=0 时整段跳过，方便本地对照调试未压缩的中间产物。
if (process.env.MINIFY === '0' || process.env.MINIFY === 'false') {
  console.log(
    '\n[build] 已跳过 Terser、产物压缩与 Pagefind 索引（MINIFY=0）：dist 为对照基线，请勿直接部署',
  );
} else {
  run(process.execPath, [resolve(ROOT, 'scripts/minify-assets.mjs')], '产物压缩');
  run(process.execPath, [resolve(ROOT, 'scripts/pagefind-prepare.mjs')], '搜索索引内容');
  // 站点路径、输出目录与排除选择器统一写在项目根的 pagefind.yml；
  // 包装脚本顺手裁掉 Pure JS API 用不到的默认 UI 资源。
  run(process.execPath, [resolve(ROOT, 'scripts/pagefind-build.mjs')], 'Pagefind 索引');
}

console.log('\n[build] 全部完成');
