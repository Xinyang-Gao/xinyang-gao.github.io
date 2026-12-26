/**
 * dist 分支发布：全量重置或增量覆盖。
 *
 *   restore                    增量构建前，把 dist 分支的产物与 .build_state.json
 *                              拉回本地，作为内容侧增量判断的基线
 *   publish  (DIST_MODE=full)  重置分支：全新 orphan 仓库、单次提交、强推
 *   publish  (incremental)     覆盖分支：在现有分支上提交变化的文件，普通推送
 *
 * 两种模式都要求 GH_TOKEN 是仓库所有者签发的 PAT（GITHUB_TOKEN 推送的提交
 * 不会触发 Pages 构建）。见 README 10.3。
 */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DIST = join(ROOT, 'dist');
const STATE = join(ROOT, '.build_state.json');
const BRANCH_STATE = '.build_state.json'; // 存于 dist 分支根，不进入站点产物
const SHA = (process.env.GITHUB_SHA ?? 'local').slice(0, 7);

function env(name) {
  const value = process.env[name];
  if (!value) throw new Error(`缺少环境变量 ${name}`);
  return value;
}

function repoUrl() {
  // DIST_BRANCH_REMOTE 可选：自托管或本地验证时指向别的远端，默认走 GitHub
  if (process.env.DIST_BRANCH_REMOTE) return process.env.DIST_BRANCH_REMOTE;
  return `https://x-access-token:${env('GH_TOKEN')}@github.com/${env('GITHUB_REPOSITORY')}.git`;
}

function cloneDir() {
  return process.env.DIST_BRANCH_DIR || join(tmpdir(), 'site-dist-branch');
}

function git(args, cwd) {
  execFileSync('git', args, { cwd, stdio: 'inherit' });
}

/** 相对路径 -> 绝对路径，排除 .git 与分支状态文件 */
function walk(dir) {
  const files = [];
  const visit = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const full = join(current, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile()) files.push(relative(dir, full).split(sep).join('/'));
    }
  };
  if (existsSync(dir)) visit(dir);
  return files;
}

/** 让 dst 的文件集合与 src 一致：覆盖同名、删除多余，keep 里的文件不动 */
function syncTree(src, dst, keep = new Set()) {
  const source = new Set(walk(src).filter((rel) => !keep.has(rel)));
  mkdirSync(dst, { recursive: true });

  for (const rel of walk(dst)) {
    if (source.has(rel) || keep.has(rel)) continue;
    rmSync(join(dst, rel));
  }
  for (const rel of source) {
    const from = join(src, rel);
    const to = join(dst, rel);
    mkdirSync(dirname(to), { recursive: true });
    if (!existsSync(to) || !readFileSync(from).equals(readFileSync(to))) {
      copyFileSync(from, to);
    }
  }
  // 删掉同步后留下的空目录，git 本来也不跟踪它们
  const prune = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git' || !entry.isDirectory()) continue;
      const full = join(dir, entry.name);
      prune(full);
      if (readdirSync(full).length === 0) rmSync(full, { recursive: true });
    }
  };
  prune(dst);
  return source.size;
}

function ensureClone() {
  const dir = cloneDir();
  if (existsSync(join(dir, '.git'))) return dir;
  rmSync(dir, { recursive: true, force: true });
  git(['clone', '--depth', '1', '--branch', 'dist', repoUrl(), dir]);
  return dir;
}

function restore() {
  const dir = ensureClone();
  const count = syncTree(dir, DIST, new Set([BRANCH_STATE]));
  if (existsSync(join(dir, BRANCH_STATE))) {
    copyFileSync(join(dir, BRANCH_STATE), STATE);
    console.log('[dist-branch] 已恢复 .build_state.json，内容侧可增量判断');
  } else {
    console.log('[dist-branch] 分支上没有构建状态，内容侧按全量生成');
  }
  console.log(`[dist-branch] 已恢复 dist 基线：${count} 个文件`);
}

function configureIdentity(cwd) {
  git(['config', 'user.name', 'github-actions[bot]'], cwd);
  git(['config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com'], cwd);
}

function writeState(dir) {
  if (existsSync(STATE)) copyFileSync(STATE, join(dir, BRANCH_STATE));
}

function publishFull() {
  const snap = mkdtempSync(join(tmpdir(), 'dist-snapshot-'));
  syncTree(DIST, snap);
  writeState(snap);
  git(['init', '-q', '-b', 'dist'], snap);
  configureIdentity(snap);
  git(['add', '-A'], snap);
  git(['commit', '-q', '-m', `chore: 重置 dist 分支（${SHA}）`], snap);
  git(['remote', 'add', 'origin', repoUrl()], snap);
  git(['push', '--force', '--quiet', 'origin', 'dist:refs/heads/dist'], snap);
  console.log(`[dist-branch] 已重置 dist 分支为 ${SHA} 的完整产物`);
}

function publishIncremental() {
  const dir = ensureClone();
  const count = syncTree(DIST, dir, new Set([BRANCH_STATE]));
  writeState(dir);
  git(['add', '-A'], dir);
  const status = execFileSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' });
  if (!status.trim()) {
    console.log('[dist-branch] 产物与分支一致，跳过推送');
    return;
  }
  configureIdentity(dir);
  git(['commit', '-q', '-m', `chore: 增量同步 dist 产物（${SHA}）`], dir);
  git(['push', '--quiet', 'origin', 'dist'], dir);
  console.log(`[dist-branch] 已把 ${count} 个产物覆盖到 dist 分支（普通提交，未重置）`);
}

const command = process.argv[2];
if (command === 'restore') {
  restore();
} else if (command === 'publish') {
  const mode = process.env.DIST_MODE ?? 'full';
  if (mode === 'incremental') publishIncremental();
  else publishFull();
} else {
  throw new Error('用法: node build/node/dist-branch.mjs restore|publish');
}
