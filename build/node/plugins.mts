/**
 * 构建总编排（Vite 插件）。
 *
 * 本项目以 `vite build` 为唯一构建入口，不再有单独的 Node 编排脚本：
 *
 *   buildStart  → Python 内容侧（build/python/main.py）
 *   Vite 自身   → TypeScript 打包、Terser 压缩 JS、CSS 管线
 *   closeBundle → 产物压缩 → Pagefind 索引 → 产物校验
 *
 * Python 保留确实占优的部分：Markdown / Frontmatter 解析、RSS / sitemap / JSON
 * 聚合、更新日志分片、友链头像取色、模板占位符渲染、增量哈希与静态资源同步。
 * 这些逻辑依赖 Python 生态且已经稳定，没必要为了"统一语言"重写一遍。
 *
 * 顺序约束：后处理必须排在 Vite 写完 JS / CSS 之后，因为压缩与索引读的是
 * 最终部署的 HTML；`dist/pagefind/`、`dist/_search/` 也不能被压缩脚本二次处理。
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const NODE_DIR = resolve(ROOT, 'build/node');
const PYTHON_MAIN = resolve(ROOT, 'build/python/main.py');
const DIST = resolve(ROOT, 'dist');

/** 只转发给 Python 的内容侧开关；其余参数交给 `BUILD_ARGS` 原样透传 */
const truthy = (value: string | undefined): boolean =>
  !!value && ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());

const CI = truthy(process.env.CI) || truthy(process.env.GITHUB_ACTIONS);
const OFFLINE = truthy(process.env.SKIP_NETWORK);
const SKIP_FINALIZE = ['0', 'false'].includes((process.env.MINIFY ?? '').toLowerCase());

/** 干净构建由 BUILD_CLEAN / `npm run build --clean` 触发，最终交给 Python 的 --clean */
const CLEAN = truthy(process.env.BUILD_CLEAN) || truthy(process.env.npm_config_clean);

interface Step {
  label: string;
  command: string;
  args: string[];
}

function run(step: Step): void {
  console.log(`\n=== ${step.label} ===`);
  const result = spawnSync(step.command, step.args, { cwd: ROOT, stdio: 'inherit' });
  if (result.error) {
    throw new Error(`[build] ${step.label} 无法启动: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`[build] ${step.label} 失败（退出码 ${result.status}）`);
  }
}

/** 把 BUILD_ARGS 里的开关去重后追加，避免重复 flag */
function withArgs(args: string[], extras: string[]): string[] {
  const out = [...args];
  for (const flag of extras) {
    if (!out.includes(flag)) out.push(flag);
  }
  return out;
}

/**
 * 内容侧：由 Vite 在 buildStart 阶段调用 Python。
 * `enforce: 'pre'` 确保它排在其它插件之前；Vite 自身不清 dist（emptyOutDir: false），
 * 所以 Python 的增量状态与 --clean 语义都能保持一致。
 */
export function contentPlugin(): Plugin {
  return {
    name: 'site:content',
    apply: 'build',
    enforce: 'pre',
    configResolved(config) {
      // Vite 8 在 buildStart 之后才准备 outDir；若让它自己清空 dist，
      // 会把 Python 刚生成的全部 HTML 一起删掉。干净构建统一走 Python 的 --clean。
      if (config.build.emptyOutDir) {
        throw new Error(
          '[build] 不要使用 vite build --emptyOutDir：清空时机在内容构建之后。' +
            ' 干净构建请用 npm run build:clean',
        );
      }
    },
    buildStart() {
      const passthrough = (process.env.BUILD_ARGS ?? '').trim().split(/\s+/).filter(Boolean);
      const extras = [...passthrough];
      if (CLEAN) extras.push('--clean');
      if (OFFLINE) extras.push('--offline');
      if (CI) extras.push('--ci');

      run({
        label: '内容构建（Python）',
        command: process.env.PYTHON || 'python',
        args: withArgs([PYTHON_MAIN], extras),
      });

      // 干净构建时 Python 会重建它负责的目录；Vite 稍后写入 js/ css/，
      // 这里先把父目录备好，避免跨平台下出现 ENOENT。
      mkdirSync(resolve(DIST, 'js'), { recursive: true });
      mkdirSync(resolve(DIST, 'css'), { recursive: true });
    },
  };
}

/**
 * 后处理：压缩 → 动态内容索引页 → Pagefind 索引 → 校验。
 * MINIFY=0 时整段跳过，用于产出改造前等价的对照基线（不要部署）。
 */
export function finalizePlugin(): Plugin {
  return {
    name: 'site:finalize',
    apply: 'build',
    enforce: 'post',
    closeBundle() {
      if (SKIP_FINALIZE) {
        console.log('\n[build] 已跳过产物压缩、搜索索引与校验（MINIFY=0）：此 dist 仅用于对照');
        return;
      }

      const steps: Step[] = [
        {
          label: '产物压缩',
          command: process.execPath,
          args: [resolve(NODE_DIR, 'minify-assets.mjs')],
        },
        {
          label: '搜索索引内容',
          command: process.execPath,
          args: [resolve(NODE_DIR, 'pagefind-prepare.mjs')],
        },
        {
          label: 'Pagefind 索引',
          command: process.execPath,
          args: [resolve(NODE_DIR, 'pagefind-build.mjs')],
        },
        {
          label: '产物校验',
          command: process.execPath,
          args: [resolve(NODE_DIR, 'verify-minified.mjs')],
        },
      ];
      for (const step of steps) run(step);

      console.log('\n[build] 全部完成');
    },
  };
}
