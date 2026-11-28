# 我的个人网站

**Python 3.12+ · Node.js 20.19+ · TypeScript strict · MIT · GitHub Pages**

**在线站点**：[xinyang-gao.github.io](https://xinyang-gao.github.io/) · **仓库**：[Xinyang-Gao/xinyang-gao.github.io](https://github.com/Xinyang-Gao/xinyang-gao.github.io) · **许可证**：[MIT](LICENSE)

---

## 目录

1. 项目速览 —— 这个站点是什么、有什么特性
2. 快速开始 —— 安装、开发、构建、质量门禁
3. 技术栈与版本锁定 —— 依赖真源与锁文件
4. 构建管线 —— 三步构建、增量机制、命令行
5. 产物压缩（HTML / JS / CSS） —— 压缩策略、安全边界、校验与调试
6. 目录结构 —— 骨架与关键文件
7. 前端架构 —— SPA、路由、数据流、性能
8. 数据格式规范 —— 文章 / 作品 / 友链 / 更新日志 / 图库
9. 开发与扩展 —— 加页面、加生成器、改 Vite、调试
10. 部署与 CI —— 作业、门禁、离线策略
11. 许可证

---

## 1. 项目速览

仓库里没有后端服务：Python 在构建期把 Markdown、作品元数据、友链与更新日志编译成 HTML / RSS / sitemap / JSON，Vite 把 TypeScript 打包成浏览器可直接运行的 ESM，最后统一压缩 `dist/` 并交给 GitHub Pages。评论、访问统计、天气、农历等能力来自外部服务，不占用站点自身的运行时。

**特性一览**

- **内容即源码**：文章写在 `src/assets/source/<分类>/*.md`，Frontmatter 描述标题、日期、标签、封面；隐藏标签的文章不进列表 / RSS / 统计，但仍生成页面。
- **客户端 SPA**：原生 History API + 自研 Router，无刷新切换、滚动位置恢复、内存页面缓存（LRU）、页面资源按需加载与卸载；不支持 View Transitions 时自动降级。
- **独立页面**：图库 `/gallery/` 不加载 `main.js`，有自己的 Vite 入口，不挂导航栏与页脚。
- **零框架 UI**：主题、导航、图片查看器、弹窗、音乐播放器、滚动揭示等全部由 TypeScript + 原生 CSS 实现。
- **离线与缓存**：Service Worker 按资源类型使用 Cache First / Stale-While-Revalidate / Network First，`DataService` 负责内存缓存与并发去重。
- **产物全链路压缩**：HTML、JS、CSS 在构建期分别由 html-minifier-terser、Terser、Lightning CSS 压缩，并附带可校验的压缩报告（见第 5 章）。
- **可复现构建**：Python 用 `uv.lock`、Node 用 `package-lock.json`，CI 与本地共用 `.python-version` / `.nvmrc`。
- **自动化部署**：push 到 `main` 触发构建 + 静态门禁 + 产物校验 + Pages 部署；PR 只验证不部署。

---

## 2. 快速开始

### 2.1 前置条件

| 工具 | 版本来源 | 说明 |
|------|----------|------|
| Python | `.python-version`（3.12+） | 内容侧构建 |
| uv | CI 用 `astral-sh/setup-uv` | 按 `uv.lock` 精确还原 Python 依赖 |
| Node.js | `.nvmrc` | `^20.19.0 \|\| >=22.12.0`，见 `package.json#engines` |
| Git | 含子模块支持 | `src/works` 是独立仓库，克隆时需要 `--recurse-submodules` |

```bash
git clone --recurse-submodules https://github.com/Xinyang-Gao/xinyang-gao.github.io.git
cd xinyang-gao.github.io
```

### 2.2 安装与开发

```bash
# 1) 依锁文件还原依赖（CI 用完全相同的两条命令）
uv sync --frozen --all-groups   # Python：含 dev 组的 ruff
npm ci                          # Node：按 package-lock.json

# 2) 激活虚拟环境，之后 python / ruff 都来自 .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate

# 3) 开发预览（Vite dev server，serve src/public + TS 源码，支持 HMR）
npm run dev

# 4) 发布前干净全量构建（唯一发布入口）
npm run build -- --clean
```

### 2.3 常用命令

| 命令 | 作用 |
|------|------|
| `npm run dev` | 开发服务器 |
| `npm run build` | **完整构建**：内容侧 → 前端侧 → 产物压缩 |
| `npm run build -- --clean` | 清空 `dist` 后全量重建（发布前推荐） |
| `npm run build -- --offline` | 离线构建，跳过友链头像等网络请求 |
| `npm run build:content` | 只跑内容侧（HTML / RSS / sitemap / JSON / 静态资源） |
| `npm run build:frontend` | 只跑前端（TS 打包 + JS/CSS 压缩）；**不含 HTML 压缩**，属中间态 |
| `npm run minify` | 单独重跑产物压缩（幂等，可对已压缩 `dist` 再执行） |
| `npm run verify:minified` | 校验压缩报告、页面完整性、资源引用与压缩态 |
| `npm run typecheck` | `tsc --noEmit`（strict，`tsconfig.json`） |
| `npm run lint` | Biome 检查 `src/js` 与 `scripts` |
| `npm run lint:py` | Ruff 检查 `builder/` 与 `run.py` |
| `npm run format:check` | Biome 格式检查 |
| `npm run check` | 一次性跑完上面四项静态门禁 |

> `MINIFY=0 npm run build` 会让 Vite 回到默认压缩并跳过第三步，产出的 `dist` 等价于「引入压缩改造之前」的构建产物，方便做体积与内容保真对照；**这种 `dist` 不要部署**。

### 2.4 质量门禁

CI 的门禁链按顺序如下，任一步失败即停止部署：

| 阶段 | 检查 |
|------|------|
| 构建前 | `ruff` → `tsc --noEmit` → `biome check`（三项静态门禁）；本地 `npm run check` 额外包含格式检查 |
| 构建前 | 友链主题色缓存覆盖校验（缺一条即快速失败，提示本地补跑） |
| 构建后 | `npm run verify:minified` —— 压缩有效性、页面关键内容、资源断链、语法回归 |
| 构建后 | `Smoke check dist` —— 关键产物存在、robots 绝对 Sitemap、sitemap 不含 404 页、index 有 OG / canonical、favicon 体积、`.well-known` 非空、压缩报告存在、HTML 无注释 |

---

## 3. 技术栈与版本锁定

### 3.1 技术栈

| 层级 | 技术 | 说明 |
|------|------|------|
| 构建系统 | Python 3.12+ / `run.py` | Markdown 解析、数据聚合、HTML / RSS / sitemap / JSON 生成 |
| Markdown | `markdown` + `pymdown-extensions` | Frontmatter、Admonition、任务列表、选项卡、代码高亮、KaTeX 前端渲染 |
| 数据 | `PyYAML` / `json` | 文章 Frontmatter、作品元数据、友链 JSON |
| 友链主题色 | `requests` + `Pillow` | 下载头像提取主色调，写入 `friend_colors.json` |
| 前端语言 | TypeScript（strict） | 交互逻辑、路由、页面管理器、UI 组件；少量传统模块为 JavaScript |
| 前端构建 | Vite | 多入口打包、TS 编译、CSS 管线；dev 时 serve `src/public` + HMR |
| **JS 压缩** | **Terser** | Vite 构建期 `compress` + `mangle`（缩短局部变量名）+ 去注释；静态脚本由产物压缩脚本处理 |
| **CSS 压缩** | **Lightning CSS** | Vite 插件压缩 `src/css/**` 并合并 `core.css`；其余 CSS 由产物压缩脚本处理 |
| **HTML 压缩** | **html-minifier-terser** | 去注释、折叠空白、压缩内联 `<script>` / `<style>` |
| 路由 | 原生 History API + 自研 Router | SPA 无刷新导航、滚动恢复、LRU 页面缓存 |
| 样式 | 原生 CSS + CSS 变量 | `core/` / `components/` / `pages/` 分层，明暗主题自动切换，统一断点（768 为 JS/CSS 契约点） |
| 状态与缓存 | 单例 + 内存缓存 + Service Worker | `DataService` 60s TTL + 并发去重；SW 负责持久化与离线 |
| 图表 / 评论 / 统计 | Chart.js / Twikoo / vercount | 统计仪表板、评论、PV/UV；均为外部服务或按需加载 |
| 其它组件 | 自研图片查看器、APlayer、弹窗 | 无第三方框架依赖 |
| 部署 | GitHub Actions + GitHub Pages | 构建 / 部署拆成两个作业 |

### 3.2 版本锁定

| 文件 | 作用 |
|------|------|
| `.python-version` | Python 版本（`setup-python` 的 `python-version-file`） |
| `.nvmrc` | Node.js 版本（`setup-node` 的 `node-version-file`） |
| `pyproject.toml` | Python 依赖真源：`[project].dependencies` 与 dev 组（含固定版本的 `ruff`） |
| `uv.lock` | Python 精确锁文件（版本 / wheel / sha256），CI 用 `uv sync --frozen --all-groups` |
| `package.json` | Node 依赖与脚本；`devDependencies` 含 `terser`、`html-minifier-terser`、`lightningcss`、`typescript`、`vite`、`@biomejs/biome` |
| `package-lock.json` | Node 精确锁文件，CI 用 `npm ci` |

Python 生产依赖：`markdown`、`pyyaml`、`requests`、`pillow`、`python-dateutil`、`packaging`、`pymdown-extensions`；dev 组锁定 `ruff==0.17.4`。项目不再使用 `pip` / `requirements.txt`。

---

## 4. 构建管线

### 4.1 三步构建

`npm run build` 由 `scripts/build.mjs` 串行编排，任一步失败即中止：

```mermaid
flowchart LR
    A[Markdown / 元数据 / 模板 / 静态资源] --> B[1. python run.py]
    B --> C[HTML · RSS · sitemap · JSON · dist 静态资源]
    C --> D[2. vite build]
    D --> E[多入口 ESM bundles · Terser 压缩 JS · Lightning CSS 压缩合并 CSS]
    E --> F[3. scripts/minify-assets.mjs]
    F --> G[HTML / 静态 CSS / 静态 JS 压缩 · minify-report.json]
    G --> H[可部署的 dist/]
```

| 步骤 | 负责 | 写入 `dist` 的内容 |
|------|------|--------------------|
| 1. 内容侧 | `run.py` + `builder/` | 文章页、列表页、`nojs.html` / `offline.html`、RSS、sitemap、`json/*`、`assets/*`、`works/*`、`src/public/*` 原样文件 |
| 2. 前端侧 | `vite build` + `scripts/css-pipeline.mts` | `js/entry/*`、`js/pages/*`、`js/chunk/*`、`js/data/sw.js`、`css/**`（含合并的 `core.css`） |
| 3. 产物压缩 | `scripts/minify-assets.mjs` | 原地压缩 HTML / 静态 CSS / 静态 JS，并写 `json/minify-report.json` |

两个关键约定：`build.emptyOutDir: false`（Vite 不能清空 Python 已写好的产物），`build.copyPublicDir: false`（`src/public` 由 Python 同步并渲染 `{{SITE_URL}}` 占位符，Vite 若再复制会覆盖渲染结果）。干净构建请走 `npm run build -- --clean`。

### 4.2 增量构建

- `.build_state.json` 记录每个生成器的输入哈希、静态资源哈希与 `_version`；格式或哈希算法升级时自动退化为全量构建。
- 哈希统一使用 **BLAKE2b(128bit)**；静态资源哈希由 `STATIC_ASSET_RULES` 自动派生，新增规则无需维护清单。
- 前端源码 `src/js/` / `src/css/` 不计入内容侧哈希——它们由 Vite 独立构建，改动不该触发 HTML / RSS 重生成。
- 所有文本 / JSON 产物统一 LF 换行，避免 Windows 与 CI 产物抖动。
- `--force` 忽略增量判断全量重建；`--force-colors` 只强制刷新友链主题色。

### 4.3 内容侧 CLI 与环境变量

```bash
python run.py                 # 增量内容构建
python run.py --force         # 忽略增量，全量重建
python run.py --force-colors  # 仅强制重算友链主题色
python run.py --targets friend_colors   # 只跑指定生成器
python run.py --offline       # 跳过所有网络请求
python run.py --ci            # CI 模式：纯文本日志 + 严格模式
python run.py --no-strict     # 宽容模式（默认失败即中止）
python run.py --no-parallel / --workers 6
python run.py --dry-run       # 只打印执行计划
python run.py --list          # 列出生成器
```

> 不带 `uv run` 前缀时请先 `source .venv/bin/activate`；CI 使用 `uv run --no-sync npm run build`。

| 环境变量 | 作用 |
|----------|------|
| `CI` / `GITHUB_ACTIONS` | 自动开启 CI 模式；`build.mjs` 会给内容侧追加 `--ci` |
| `NO_COLOR` / `FORCE_COLOR` / `LOG_LEVEL` | 日志着色与级别 |
| `BUILD_WORKERS` / `FRIEND_COLOR_WORKERS` | 并行线程数、友链头像并发数 |
| `FRIEND_AVATAR_CACHE_DIR` | 头像字节缓存目录（CI 离线不使用） |
| `SKIP_NETWORK` | 等价于 `--offline`；CI 设为 `true` |
| `MINIFY` | 设为 `0` / `false` 时让 Vite 回到默认 minify 并跳过第三步，产出改造前等价基线（仅本地对照用） |

---

## 5. 产物压缩（HTML / JS / CSS）

### 5.1 为什么压缩的是 `dist/`，不是源码

源码必须保持可读、可 `tsc` 类型检查、可 Biome lint、可 code review。直接压缩 `src/**/*.ts` 会破坏模块导出与类型信息，也会让增量构建和调试失去意义。因此策略是：**源码原样维护，压缩全部发生在构建产物上**，并把压缩做成构建管线里可验证、可跳过、可报告的一步。

### 5.2 三类产物的压缩分工

| 产物 | 工具 | 处理内容 | 不处理的例外 |
|------|------|----------|--------------|
| HTML | html-minifier-terser | 移除注释、折叠空白、压缩内联 `<script>`（Terser）与 `<style>`（clean-css）、短 doctype | `<pre>` / `<textarea>` / 数据脚本（JSON-LD）内容原样保留；含非法 HTML 的历史页面自动降级为正则兜底 |
| JS（Vite bundles） | Terser（`vite.config.mts` 的 `build.minify: 'terser'`） | 多轮 `compress`（死代码消除、常量折叠）、`mangle` 缩短局部变量名、去注释（保留 `/*! LICENSE */`） | `mangle.toplevel: false`，见下方说明 |
| JS（静态脚本） | Terser（`scripts/minify-assets.mjs`） | 作品页 `work-js.js` 等：同一套 `compress` + `mangle` 配置 | 第三方 `*.min.js`（APlayer / vercount / browser.global）已预压缩且带许可证，跳过二次 mangle 以免破坏 UMD 全局导出 |
| CSS | Lightning CSS | `dist/css/**` 由 Vite 插件压缩并合并 `core.css`；作品页 `work-style.css` 等由产物压缩脚本压缩 | —— |

**关键安全边界**

- **多 chunk ESM 不能改顶层名字**：Vite 把代码拆成多个 chunk，chunk 之间的 `import` / `export` 名称由 Rollup 生成并互相引用。因此 `mangle.toplevel` 保持 `false`，只缩短局部变量名；否则单独改写某个 chunk 的顶层符号会让跨 chunk 引用断掉。
- **保守折叠空白**：`conservativeCollapse: true` 保留标签之间的单个空格，避免中英文与内联元素被粘连；`caseSensitive` / `keepClosingSlash` 保护内联 SVG 属性。
- **保留必要注释**：`/*! LICENSE */` 与 `<!--! ... -->` 保留，其余注释移除。
- **非法 HTML 自动兜底**：个别历史文章 / 作品页正文里存在 `<2026年寒假>` 这类裸尖括号文本，严格 HTML 解析器会报 Parse Error。此时 `scripts/minify-options.mjs` 自动切换为"删注释 + 折叠空白（保护 `pre` / `script` / `style`）"的正则兜底压缩，不阻断构建；报告里的 `fallbacks` 会列出这些文件。
- **`code_analysis.json` 的口径**：它由内容侧在压缩前生成，反映源文件规模并供页脚 / 统计页展示「代码行数」；压缩后的真实体积请看 `minify-report.json`，二者不要混用。

### 5.3 落地文件

| 文件 | 职责 |
|------|------|
| `vite.config.mts` | `build.minify: 'terser'`（`MINIFY=0` 时回到默认）+ `terserOptions`（`module: true`、`compress.passes: 2`、`mangle.toplevel: false`、保留许可注释） |
| `scripts/minify-options.mjs` | 压缩参数的单一真源：Terser / html-minifier-terser 配置、Lightning CSS 封装、HTML 兜底压缩；压缩与校验共用同一套规则 |
| `scripts/minify-assets.mjs` | 遍历 `dist/` 处理 HTML / 静态 JS / 静态 CSS，跳过 Vite 产物与预压缩第三方库，写 `dist/json/minify-report.json` |
| `scripts/verify-minified.mjs` | 校验压缩有效性、页面关键内容、资源断链、压缩态与语法 |
| `scripts/build.mjs` | 把第三步串入 `npm run build`；`MINIFY=0` 可跳过 |
| `package.json` | 新增 `terser` / `html-minifier-terser` 依赖与 `minify`、`verify:minified` 命令；`license` 对齐为 MIT |
| `.github/workflows/static.yml` | 新增 `Verify minified output` 步骤，冒烟检查加入压缩报告与 HTML 无注释断言 |

### 5.4 报告与校验

`dist/json/minify-report.json` 记录本次压缩的 `groups`（HTML / JS / CSS 各自的文件数、压缩前后字节、节省比例）、`total`、`skipped`（Vite 产物 / 预压缩库）、`fallbacks`、`failed` 以及逐文件明细。`npm run verify:minified` 会：

1. 确认三类产物都有压缩记录、无失败项、压缩后没有变大；
2. 检查 `index.html` 已去注释 / 无标签缩进，且 OG、canonical、JSON-LD（可解析）、入口脚本都还在；
3. 检查所有 HTML 引用的本地 `/js`、`/css` 路径存在；
4. 每类抽样再压缩一次，体积变化不超过 2% 即视为已处于压缩态（兼容 Terser 多轮压缩不是逐字节幂等的特性，也支持对已压缩 `dist` 重复运行）；
5. 复检被压缩过的 JS / CSS 仍能被 Terser / Lightning CSS 解析。

CI 是冷构建，报告会显示真实节省；本地重复运行 `npm run minify` 时节省接近 0（`idempotentRun: true`），校验改由第 4 项判定，不会误报。

### 5.5 效果与调试

压缩是构建管线的默认行为，`npm run build` 自动完成，`npm run verify:minified` 负责校验。想看逐文件效果时直接读 `dist/json/minify-report.json`（`groups` / `total` / `skipped` / `fallbacks` / `failed`）——它随每次构建刷新，比文档里写死的数字可靠。

换用 Terser 的主要目的不是再抠一点体积（Vite 默认压缩对打包后的 ESM 已经很紧凑），而是把「缩短变量名、多轮死代码消除、注释策略」变成显式可配置、可验证、可跳过的一步。

```bash
MINIFY=0 npm run build -- --clean   # 产出改造前等价基线（Vite 默认压缩、HTML 未压缩）
npm run minify                       # 对已有 dist 单独重跑第三步（幂等）
npm run verify:minified              # 校验当前 dist 是否处于压缩态
cat dist/json/minify-report.json     # 查看逐文件压缩明细
```

> 注意：`MINIFY=0` 的 `dist` 没有 `minify-report.json`，此时 `npm run verify:minified` 会按预期报错——它只用于对照，不应进入部署流程。

---

## 6. 目录结构

下面是主要骨架；文件较多，完整清单以仓库为准（尤其 `src/js/ui/`、`src/css/`、`src/works/`）。

```txt
xinyang-gao.github.io
├─ .github/workflows/static.yml       # CI：构建 / 校验 / 部署
├─ builder/                           # Python 内容侧：加载、引擎、生成器
│  ├─ generators/
│  │  ├─ aggregated.py                # 统计 / RSS / sitemap / 列表页 / 静态资源同步
│  │  ├─ friend_colors.py             # 友链头像主色提取
│  │  └─ base.py
│  ├─ static_assets.py                # 声明式静态资源规则（AssetRule）
│  ├─ input_loader.py / engine.py / config.py / common.py / build_context.py
│  └─ seo.py
├─ scripts/
│  ├─ build.mjs                       # 统一构建编排（三步）
│  ├─ css-pipeline.mts                # Vite 插件：Lightning CSS 压缩 + core.css 合并
│  ├─ minify-options.mjs              # 压缩参数单一真源 + 兜底压缩
│  ├─ minify-assets.mjs               # dist 产物压缩 + 压缩报告
│  └─ verify-minified.mjs             # 压缩产物校验
├─ src/
│  ├─ assets/
│  │  ├─ source/<分类>/*.md           # 文章源（Markdown + Frontmatter）
│  │  ├─ friends.json / friend_colors.json / gallery.json
│  │  ├─ gallery/ · svg/ · avatar.webp
│  ├─ public/                         # 原样发布到 dist/（约定式，加文件即可发布）
│  │  ├─ js/vendor/*.min.js           # APlayer / vercount / browser.global
│  │  ├─ .well-known/ · robots.txt · BingSiteAuth.xml · favicon.ico
│  ├─ css/{core,components,pages}/*.css
│  ├─ js/
│  │  ├─ core/ · data/ · entry/ · pages/ · router/ · ui/ · vendor/
│  │  └─ data/sw.js                   # Service Worker（独立 Vite 入口）
│  ├─ templates/*.html                # 首页 / 404 / 子目录页 / 图库 / 页脚片段
│  └─ works/                          # Git 子模块：作品页 + metadata.json
├─ dist/                              # 构建产物（部署目录，.gitignore 忽略）
│  └─ json/minify-report.json         # 压缩报告
├─ run.py · vite.config.mts · tsconfig.json · biome.json · pyproject.toml
├─ uv.lock · package.json · package-lock.json
├─ .python-version · .nvmrc · .gitmodules · CNAME · CHANGELOG.md
└─ README.md · LICENSE
```

静态资源规则（`builder/static_assets.py`）统一管理「原样复制」：目录规则递归复制、glob 规则保持通配根结构、单文件规则可重命名（如 `about.html` → `about/index.html`）；文本产物支持 `{{SITE_URL}}` 占位符。新增一类资源只需追加一条 `AssetRule`，生成器代码不用改。

---

## 7. 前端架构

前端是**无框架的客户端 SPA**，模块化 + 资源生命周期管理是两条主线。

```mermaid
flowchart TB
    subgraph 启动
        A[main.ts] --> B[AppInitializer]
        B --> C[主题 / 导航 / 页脚 / 卡片 / 背景]
        B --> D[LoadingOverlayManager]
        D --> E[版本检测与数据预加载]
    end
    subgraph 路由
        E --> F[enableAjaxNavigation]
        F --> G[router.ts: 拦截同源链接]
        G --> H[fetch → DOMParser → 提取 #router-view]
        H --> I[替换 DOM + 加载新页面资源]
        I --> J[PageManagerRegistry.create → init / destroy]
    end
    subgraph 数据
        E --> K[DataService: 60s 内存缓存 + 并发去重]
        K --> L[Service Worker 持久化缓存]
        K --> M[/json/* 接口]
    end
    subgraph 交互
        C --> N[主题 / 导航 / 图片查看器 / 弹窗]
        J --> O[首页 / 列表 / 文章 / 时间线 / 统计 / 友链 / 关于]
        O --> P[Twikoo · vercount · Chart.js · APlayer]
    end
```

### 7.1 模块职责（节选）

| 路径 | 职责 |
|------|------|
| `src/js/entry/main.ts` | 入口，启动 `AppInitializer`，暴露 `fetchAndReplaceContent` 等全局 API |
| `src/js/core/app-initializer.ts` | 分阶段编排：基础设施 → 页面骨架 → 空闲任务 → 收尾 |
| `src/js/router/router.ts` | 拦截同源链接、History API、`popstate`、锚点、滚动恢复、LRU 页面缓存、资源动态加载 / 卸载 |
| `src/js/core/page-manager.ts` | 页面管理器基类，`init` / `destroy` 契约，基于 `DisposableStack` 管理资源 |
| `src/js/core/data-service.ts` | 单例数据服务：60s TTL、并发去重、强制刷新、失败降级到过期缓存 |
| `src/js/core/theme-controller.ts` | 主题单一数据源（`auto` / `light` / `dark`） |
| `src/js/pages/` | 各页面管理器：`home-manager` / `search-render` / `article` / `timeline` / `stats-manager` / `friends-manager` / `about` / `gallery` 等 |
| `src/js/ui/` | 导航栏、信息卡、天气 / 农历、天空背景、图片查看器、弹窗、Tooltip、滚动揭示 |
| `src/js/data/sw.js` | Service Worker：静态资源 Cache First、JSON Stale-While-Revalidate、HTML Network First、Navigation Preload |

### 7.2 页面切换与生命周期

1. 点击同源链接 → `router.ts` 拦截，查内存页面缓存，未命中则 `fetch`。
2. 用 `DOMParser` 解析 HTML，提取 `#router-view`、`<body>` 里的脚本与样式表。
3. 带转场动画替换 DOM，卸载旧页面资源，加载新页面资源。
4. `PageManagerRegistry` 创建对应页面管理器，先 `destroy` 旧的、再 `init` 新的。
5. 从 `history.state` 或锚点恢复滚动位置，触发 `ajax:navigation` 事件。

每个页面管理器在 `init` 绑定事件 / 加载数据 / 渲染 DOM，在 `destroy` 清理事件、定时器、Observer、AbortController，避免切页泄漏。

### 7.3 性能策略

| 优化点 | 实现 |
|--------|------|
| 懒加载 | 图片 `IntersectionObserver`、组件动态 `import()` |
| 缓存 | 内存 60s TTL + Service Worker 离线缓存 |
| 渲染 | 列表按 `requestAnimationFrame` 分批渲染（每批 20 项）、`DocumentFragment` |
| 代码分割 | Vite 多入口 + 路由动态 import 自动切 chunk |
| 滚动 | `ScrollDispatcher` 单监听 + rAF 节流，`passive` 监听 |
| 动画 | `transform` / `opacity` 触发 GPU 合成 |
| 资源清理 | `DisposableStack` 集中释放 |
| **传输体积** | **HTML / JS / CSS 构建期压缩（见第 5 章）** |

---

## 8. 数据格式规范

### 8.1 文章 Frontmatter（YAML）

```yaml
---
title: 文章标题
date: 2026-05-24
description: 简介
author: 高新炀
tag: [随笔, 生活]
category: 随笔                 # 可选，默认使用所在子目录名
last_updated: 2026-06-01        # 可选，缺省时按内容哈希自动维护
cover: /assets/cover.webp       # 可选，列表项封面 / 背景图
---
```

- `date` 支持 `YYYY-MM-DD` 或 `YYYY年MM月DD日`；`tag` 可为数组或逗号分隔字符串。
- 带 `隐藏` 标签的文章不进列表 / RSS / 统计，但仍生成 HTML 到 `.hidden/`。
- 列表项按「作者 · 字数 · 阅读时长 · 发布于 xx · 更新于 xx」一行展示，缺失日期整体省略。

### 8.2 作品元数据（`src/works/<作品名>/metadata.json`）

```json
{
  "title": "作品标题",
  "date": "2026-01-01",
  "description": "描述",
  "author": "高新炀",
  "tag": ["工具", "游戏"],
  "link": "https://example.com",
  "cover": "/assets/work.webp",
  "archived": false
}
```

`link` 留空时为站内作品，目录约定：`index.html`、`work-style.css`、`work-js.js`、可选 `data.json`、`metadata.json`（构建期使用，不发布）。样式与脚本一律外链，站内资源用 `/works/<作品名>/` 开头的绝对路径。`cover` / `archived` 可选，`archived` 支持 `true` / `"true"` / `1` / `"yes"`。

### 8.3 友链（`src/assets/friends.json`）

```json
{
  "friends": [
    { "name": "站点名称", "link": "https://example.com", "desc": "描述", "avatar": "https://example.com/avatar.png" }
  ]
}
```

主题色由 `friend_colors.py` 提取并写入 `src/assets/friend_colors.json`（`链接 → [R,G,B]`），随仓库提交；CI 校验缓存覆盖后完全离线构建。

### 8.4 统计 JSON（`dist/json/statistics.json`）

| 字段 | 说明 |
|------|------|
| `version` / `last_updated` | 来自更新日志的最新版本与日期 |
| `total_articles` / `total_works` | 文章 / 作品总数 |
| `total_word_count` | 总字数 |
| `article_tags` / `article_categories` / `work_tags` | `[{name, count}, ...]`，按次数降序 |
| `total_update_days` | 有更新的日期天数 |

### 8.5 更新日志（根目录 `CHANGELOG.md`）

遵循 [Keep a Changelog 1.1.0](https://keepachangelog.com/zh-CN/1.1.0/)：版本标题 `## [8.45.6] - 2026-09-27`（回滚版本追加 `[YANKED]`），变动小节 `### 新增 / 变更 / 弃用 / 移除 / 修复 / 安全`，条目为 0 缩进的 `- 描述`。`## [Unreleased]` 构建时忽略。解析结果写入 `dist/json/version.json`（索引）与 `dist/json/version/version-N.json`（分片），供时间线与加载遮罩使用。

### 8.6 图库（`src/assets/gallery.json`）

文件会同时发布为 `/assets/gallery.json` 与 `/json/gallery.json`，图库页读取后者。

```json
{
  "updated": "2026-11-08",
  "items": [
    {
      "id": "sample-01",
      "url": "/assets/gallery/sample-01.webp",
      "title": "晨雾里的第一束光",
      "description": "把清晨的薄雾与暖色一起收进画面。",
      "date": "2026-11-08",
      "width": 800,
      "height": 600,
      "tags": ["风景", "晨光"]
    }
  ]
}
```

`url` 必填（空条目跳过）；`title` 同时作为 `<img>` 的 `alt`；`width` / `height` 强烈建议填写，可在图片加载前算准卡片高度、避免布局跳动；`updated` 只是备注，页面不消费。仓库自带的 8 条示例与 `sample-*.webp` 可替换后删除。

---

## 9. 开发与扩展

### 9.1 添加新页面

1. 在 `src/templates/` 创建模板（含 `#navbar-placeholder`、`#footer-placeholder`、`#router-view` 等占位）。
2. 在 `builder/static_assets.py` 的 `PAGE_TEMPLATES` 注册「模板名 → 子目录」，构建时自动输出 `dist/<子目录>/index.html`。
3. 需要动态初始化时，在 `src/js/pages/` 新建页面管理器（推荐继承 `PageBase`，实现 `mount()` / `unmount()`）。
4. 在 `router.ts` 的 `registerDefaultPages()` 用 `PageManagerRegistry.register(pattern, factory)` 注册。
5. 在 `navbar-manager.ts` 的 `NAV_LINKS` 加链接，重新构建。

**独立页面**：图库 `/gallery/` 不加载 `main.js`，没有导航 / 页脚 / SPA 接管，在 `vite.config.mts` 里有独立入口 `js/pages/gallery`。瀑布流按「最高图优先投进最矮列」分配，列数随宽度分 2/3/4/5/6 档；可调 CSS 变量在 `src/css/pages/gallery.css` 顶部（`--gallery-gap` / `--gallery-gutter` / `--gallery-radius` / `--gallery-overlay`）。

### 9.2 自定义生成器

继承 `OutputGenerator` 并在 `run.py` 注册即可：

```python
from builder.generators.base import OutputGenerator
from builder.build_context import BuildContext

class MyGenerator(OutputGenerator):
    name = "mygen"
    inputs = {"articles", "works"}
    outputs = [Path("dist/myfile.json")]

    def generate(self, context: BuildContext, force: bool) -> bool:
        # 使用 context.articles / context.works 生成产物
        return True
```

```python
engine.register(MyGenerator())
```

### 9.3 改前端构建 / 压缩配置

- 入口与输出路径集中在 `vite.config.mts`：`rollupOptions.input` 声明所有被 HTML 硬编码引用的入口，`entryFileNames` / `chunkFileNames` 固定文件名（不带 hash，缓存靠 `?v=` 与 SW）。
- `emptyOutDir` / `copyPublicDir` 必须为 `false`，原因见 4.1。
- CSS 由 `scripts/css-pipeline.mts` 压缩合并；JS 由 `terserOptions` 压缩；HTML 与其余静态资源由 `scripts/minify-assets.mjs` 压缩，参数集中在 `scripts/minify-options.mjs`。
- 新增压缩规则后，记得同步 `scripts/verify-minified.mjs` 的校验逻辑；`scripts/` 下的脚本都纳入 Biome 检查。
- `tsconfig.json` 只检查 `src/js/**`，`vite.config.mts` 依赖 Node 类型，故意不纳入以免污染 DOM 全局类型。

### 9.4 调试技巧

- 日志：`builder/common.py` 提供 `log_info/warning/error`，`LOG_LEVEL=DEBUG` 看细节。
- 数据缓存：`DataService` 内存 60s；持久化在 SW 的 Cache Storage；设置类数据在 `localStorage`。
- 性能：`core/core.ts` 的 `PerformanceMonitor` 记录关键操作，超过 100ms 告警。
- Service Worker：Chrome DevTools → Application 面板手动注销 / 更新。
- 压缩问题：先 `MINIFY=0 npm run build -- --clean` 看未压缩产物，再对照 `dist/json/minify-report.json` 的 `failed` / `fallbacks`。

---

## 10. 部署与 CI

### 10.1 自动化部署

`.github/workflows/static.yml` 在 push 到 `main`、PR、手动触发时运行，拆成两个作业：

| 作业 | 职责 |
|------|------|
| `build` | 检出（含子模块）→ `uv sync --frozen --all-groups` / `npm ci` → 三项静态门禁 → 友链主题色缓存校验 → 离线 `npm run build` → `npm run verify:minified` → 冒烟检查 → 上传 `dist` 为 Pages artifact（PR 跳过上传） |
| `deploy` | `actions/deploy-pages` 发布 artifact（PR 跳过） |

要点：

- **完全离线**：`friend_colors.json` 随代码提交，CI 先校验覆盖全部友链，再以 `SKIP_NETWORK=true` 构建，不抓头像、不依赖外部站点。
- **不跑 `--force`**：CI 每次全新检出，本来就是全量构建；`--force` 只会额外触发头像重抓。
- **严格模式**：GitHub Actions 自动注入 `CI=true`，`build.mjs` 给内容侧追加 `--ci`；任一步失败即中止。
- **隐藏文件**：`upload-pages-artifact` 默认排除点文件，上传时显式开 `include-hidden-files: true` 以保留 `.well-known/` 验证文件。
- **版本来源**：Python / Node 版本分别取自 `.python-version` / `.nvmrc`；Actions 版本已统一升级（checkout@v7、setup-python@v6、setup-node@v6、setup-uv@v7、upload-pages-artifact@v5、configure-pages@v6、deploy-pages@v5）。
- **PR 只验证**：不上传 artifact、不部署，节省 runner 时间。

### 10.2 手动构建与部署

```bash
uv sync --frozen --all-groups
npm ci
source .venv/bin/activate
npm run build -- --clean
npm run verify:minified
```

`dist/` 可直接上传到任意静态托管平台（GitHub Pages、Netlify、Vercel 等）。发布前建议 `--clean`，避免旧文件残留；使用自定义域名时确认 `CNAME`；使用 Twikoo 时确认各页面的 `envId` 指向自己的云函数。

---

## 11. 许可证

- **代码**：[MIT License](LICENSE)（`package.json#license` 已与之一致）
- **文章内容**：CC BY-NC-ND 4.0（除特别声明外）

---

*本文档持续更新，以项目最新代码为准。*  
*维护者：高新炀*  
*最后更新：2026-11-28*
