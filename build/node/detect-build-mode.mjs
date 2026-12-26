/**
 * 判断这次 CI 应该「增量发布」还是「重置 dist 分支后全量发布」。
 *
 * 规则刻意保守：只有改动全部落在内容白名单里才走增量；任何代码、构建脚本、
 * 配置、工作流或未知路径的改动都回到全量。dist 分支不存在、拿不到可靠的
 * 变更列表、手动指定 full 时同样是全量。
 *
 * 结果写到 GITHUB_OUTPUT（mode / reason / changed_count），供后续步骤的 if 使用。
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

/** 只影响内容、不会改变构建方式的路径 */
const CONTENT_PATHS = [
  /^src\/assets\/source\//, // 文章 Markdown
  /^src\/assets\/svg\//, // 站点图标
  /^src\/assets\/[^/]+\.(?:json|webp|png|jpe?g|gif|avif|svg|ico)$/, // 数据与图片素材
  /^src\/works(?:\/|$)/, // 作品子模块（指针或作品内容）
  /^CHANGELOG\.md$/, // 更新日志（时间线索引页依赖它）
];

function git(args) {
  try {
    // core.quotePath=false：中文文章/作品路径不能被转义成八进制，否则内容白名单会漏判
    return execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return null;
  }
}

function changedFiles() {
  const event = process.env.EVENT_NAME ?? '';
  if (event === 'push') {
    const before = process.env.EVENT_BEFORE ?? '';
    const after = process.env.EVENT_AFTER || process.env.GITHUB_SHA || 'HEAD';
    if (!before || /^0+$/.test(before)) return null; // 新分支，没有可比基线
    return git(['diff', '--name-only', before, after]);
  }
  if (event === 'workflow_dispatch') {
    return git(['diff', '--name-only', 'HEAD^', 'HEAD']);
  }
  return null; // PR 等事件不参与发布
}

function distBranchExists() {
  try {
    execFileSync('git', ['ls-remote', '--exit-code', '--heads', 'origin', 'dist'], {
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

function decide() {
  const requested = (process.env.INPUT_MODE ?? 'auto').toLowerCase();
  if (requested === 'full') return { mode: 'full', reason: '手动指定全量', count: 0 };
  if (requested === 'incremental') {
    return { mode: 'incremental', reason: '手动指定增量', count: 0 };
  }

  const files = changedFiles();
  if (!files) return { mode: 'full', reason: '无法取得可靠的变更列表', count: 0 };
  if (!files.length) return { mode: 'full', reason: '本次无变更文件', count: 0 };

  const codeChanges = files.filter((file) => !CONTENT_PATHS.some((re) => re.test(file)));
  if (codeChanges.length) {
    return {
      mode: 'full',
      reason: `代码或配置改动：${codeChanges.slice(0, 5).join(', ')}${codeChanges.length > 5 ? ' …' : ''}`,
      count: files.length,
    };
  }
  if (!distBranchExists()) {
    return { mode: 'full', reason: 'dist 分支尚不存在，首次发布', count: files.length };
  }
  return {
    mode: 'incremental',
    reason: `仅内容改动：${files.slice(0, 5).join(', ')}${files.length > 5 ? ' …' : ''}`,
    count: files.length,
  };
}

const result = decide();
const out = process.env.GITHUB_OUTPUT;
if (out) {
  appendFileSync(
    out,
    `mode=${result.mode}\nreason=${result.reason}\nchanged_count=${result.count}\n`,
  );
}
console.log(`[mode] ${result.mode} — ${result.reason}`);
