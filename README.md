# 我的个人网站

**Python 3.12+ · Node.js 20.19+ · TypeScript strict · MIT · GitHub Pages**

**在线站点**：[xinyang-gao.github.io](https://xinyang-gao.github.io/) · **仓库**：[Xinyang-Gao/xinyang-gao.github.io](https://github.com/Xinyang-Gao/xinyang-gao.github.io) · **许可证**：[MIT](LICENSE)

---

## 目录

1. 项目速览 —— 这个站点是什么、有什么特性
2. 快速开始 —— 安装、开发、构建、质量门禁
3. 技术栈与版本锁定 —— 依赖真源与锁文件
4. 构建管线 —— Vite 单入口、增量机制、命令行、站内搜索
5. 产物压缩（HTML / JS / CSS） —— 压缩策略、注意事项、校验与调试
6. 目录结构 —— 骨架与关键文件
7. 前端架构 —— SPA、路由、数据流、性能
8. 数据格式规范 —— 文章 / 作品 / 友链 / 更新日志 / 图库
9. 开发与扩展 —— 加页面、加生成器、改 Vite、调试
10. 部署与 CI —— 作业、门禁、离线策略
11. 许可证

---

## 1. 项目速览

这个仓库里没有后端服务。构建以 `vite build` 为唯一入口：插件先调用 Python 把 Markdown、作品元数据、友链和更新日志转成 HTML、RSS、sitemap 和 JSON，Vite 自己把 TypeScript 打包成浏览器能直接用的 ESM，最后插件压缩 `dist/`、生成搜索索引并校验，交给 GitHub Pages。评论、访问统计、天气、农历用的是外部服务，站点本身不跑这些。

站点大致由这些部分组成：

- 文章放在 `src/assets/source/<分类>/*.md`，标题、日期、标签、封面写在 Frontmatter 里。标了「隐藏」的文章不进列表、RSS 和统计，但页面照常生成。
- 页面切换用原生 History API 和自己写的 Router，不刷新整页。滚动位置会记下来，页面有一层 LRU 缓存，切走时释放资源。浏览器不支持 View Transitions 就退回普通切换。
- 图库 `/gallery/` 是独立页面，不加载 `main.js`，有自己的 Vite 入口，也不挂导航栏和页脚。搜索同样独立：只按标题、备注、日期、标签过滤本页图片，不进全站索引。
- 主题、导航、图片查看器、弹窗、音乐播放器这些都用 TypeScript 和原生 CSS 写，没有引入前端框架。
- Service Worker 按资源类型分别用 Cache First、Stale-While-Revalidate、Network First。`DataService` 负责内存缓存和并发去重。
- 构建代码集中在 `build/`：Python 内容侧、Vite 插件、产物后处理各占一层，根目录只放配置文件。
- HTML、JS、CSS 在构建时分别用 html-minifier-terser、Terser、Lightning CSS 压缩，并生成一份可以校验的压缩报告（见第 5 章）。
- 站内搜索用 Pagefind，索引在构建期生成，浏览器端按需加载分片。输入框和结果列表是站点自己的样式，没用 Pagefind 自带的 UI；图库页另有一套不依赖索引的本地搜索。
- Python 依赖用 `uv.lock`、Node 依赖用 `package-lock.json` 锁住；CI 和本地都按 `.python-version` / `.nvmrc` 选版本。
- push 到 `main` 会触发构建、检查和 Pages 部署；PR 只检查、不部署。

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
npm run build:clean
```

### 2.3 常用命令

| 命令 | 作用 |
|------|------|
| `npm run dev` | 开发服务器 |
| `npm run build` | 完整构建（= `vite build`）：内容 → 前端 → 压缩 → 索引 → 校验 |
| `npm run build:clean` | 清空 `dist` 后全量重建（发布前推荐） |
| `SKIP_NETWORK=true npm run build` | 离线构建，跳过友链头像等网络请求 |
| `npm run build:content` | 只跑内容侧（HTML / RSS / sitemap / JSON / 静态资源） |
| `npm run minify` | 单独重跑产物压缩（幂等，可对已压缩 `dist` 再执行） |
| `npm run verify:minified` | 校验压缩报告、页面完整性、资源引用、压缩态与搜索索引 |
| `npm run build:search` | 只重建 Pagefind 索引（不重新压缩 HTML） |
| `npm run typecheck` | `tsc --noEmit`（strict，`tsconfig.json`） |
| `npm run lint` | Biome 检查 `src/js` 与 `build/node` |
| `npm run lint:py` | Ruff 检查 `build/python/` |
| `npm run format:check` | Biome 格式检查 |
| `npm run check` | 一次性跑完上面四项静态门禁 |

> `MINIFY=0 npm run build` 会让 Vite 回到默认 minify，并让 `finalizePlugin` 跳过压缩、搜索索引与校验。产出的 `dist` 等价于引入压缩与搜索之前的产物，方便对照；这种 `dist` 不要部署。

### 2.4 质量门禁

CI 的门禁链按顺序如下，任一步失败即停止部署：

| 阶段 | 检查 |
|------|------|
| 构建前 | `ruff`（`build/python`）→ `tsc --noEmit` → `biome check`（`src/js` + `build/node`）；本地 `npm run check` 额外包含格式检查 |
| 构建前 | 友链主题色缓存覆盖校验（缺一条即快速失败，提示本地补跑） |
| 构建后 | `npm run verify:minified` —— 压缩有效性、页面关键内容、资源断链、语法回归、搜索索引 |
| 构建后 | `Smoke check dist` —— 关键产物存在、robots 绝对 Sitemap、sitemap 不含 404 页、index 有 OG / canonical、favicon 体积、`.well-known` 非空、压缩报告存在、HTML 无注释、搜索索引与索引页齐全 |

---

## 3. 技术栈与版本锁定

### 3.1 技术栈

| 层级 | 技术 | 说明 |
|------|------|------|
| 构建编排 | Vite 8 / `build/node/plugins.mts` | `vite build` 是唯一入口；插件串起内容生成、前端编译与产物后处理 |
| 内容侧 | Python 3.12+ / `build/python/main.py` | Markdown 解析、数据聚合、HTML / RSS / sitemap / JSON 生成 |
| Markdown | `markdown` + `pymdown-extensions` | Frontmatter、Admonition、任务列表、选项卡、代码高亮、KaTeX 前端渲染 |
| 数据 | `PyYAML` / `json` | 文章 Frontmatter、作品元数据、友链 JSON |
| 友链主题色 | `requests` + `Pillow` | 下载头像提取主色调，写入 `friend_colors.json` |
| 前端语言 | TypeScript（strict） | 交互逻辑、路由、页面管理器、UI 组件；少量传统模块为 JavaScript |
| 前端构建 | Vite | 多入口打包、TS 编译、CSS 管线；dev 时 serve `src/public` + HMR |
| JS 压缩 | Terser | Vite 构建期 `compress` + `mangle`（缩短局部变量名）+ 去注释；静态脚本由产物压缩脚本处理 |
| CSS 压缩 | Lightning CSS | Vite 插件压缩 `src/css/**` 并合并 `core.css`；其余 CSS 由产物压缩脚本处理 |
| HTML 压缩 | html-minifier-terser | 去注释、折叠空白、压缩内联 `<script>` / `<style>` |
| 站内搜索 | Pagefind | 构建期对最终 HTML 建索引，浏览器端按需加载分片；只用它的 JS API，界面自己写 |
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
| `package.json` | Node 依赖与脚本；`devDependencies` 含 `terser`、`html-minifier-terser`、`lightningcss`、`pagefind`、`typescript`、`vite`、`@biomejs/biome` |
| `package-lock.json` | Node 精确锁文件，CI 用 `npm ci` |

Python 生产依赖：`markdown`、`pyyaml`、`requests`、`pillow`、`python-dateutil`、`packaging`、`pymdown-extensions`；dev 组锁定 `ruff==0.17.4`。项目不再使用 `pip` / `requirements.txt`。

---

## 4. 构建管线

### 4.1 Vite 单入口

`npm run build` 就是 `vite build`。`vite.config.mts` 里的插件链串起全部阶段，任一步失败即中止，不再有单独的 Node 编排脚本：

```mermaid
flowchart LR
    A[vite build] --> B[contentPlugin · buildStart]
    B --> C[Python 内容侧：HTML · RSS · sitemap · JSON · 静态资源]
    C --> D[Vite 自身：TS 打包 · Terser 压缩 JS · CSS 管线]
    D --> E[finalizePlugin · closeBundle]
    E --> F[产物压缩 → Pagefind 索引 → 产物校验]
    F --> G[可部署的 dist/]
```

| 阶段 | 负责 | 写入 `dist` 的内容 |
|------|------|--------------------|
| 内容（buildStart） | `build/node/plugins.mts` → `build/python/main.py` | 文章页、列表页、`nojs.html` / `offline.html`、RSS、sitemap、`json/*`、`assets/*`、`works/*`、`src/public/*` 原样文件；解析前先过一遍内容 schema |
| 前端（Vite 自身） | `vite.config.mts` + `build/node/css-pipeline.mts` | `js/entry/*`、`js/pages/*`、`js/chunk/*`、`js/data/sw.js`、`css/**`（含合并的 `core.css`） |
| 后处理（closeBundle） | `build/node/minify-assets.mjs` + `pagefind-*.mjs` + `verify-minified.mjs` | 压缩后的 HTML / CSS / JS、`minify-report.json`、`pagefind/`、`_search/` |

Python 只保留确实占优的部分：Markdown / Frontmatter 解析与 schema 校验、RSS / sitemap / JSON 聚合、更新日志分片、友链头像取色、模板占位符渲染、增量哈希与静态资源同步。前端打包、产物压缩、搜索索引与校验都在 Vite / Node 侧。

三个约定：

- `build.emptyOutDir: false`：Vite 不能清空 Python 已写好的产物。干净构建用 `npm run build:clean`（等价于 `npm run build --clean` 或 `BUILD_CLEAN=1 npm run build`，由 Python 的 `--clean` 清 `dist`），不要直接用 `vite build --emptyOutDir`——Vite 清目录的时机在内容构建之后。前两种写法跨平台可用，不依赖 shell 的环境变量前缀语法。
- `build.copyPublicDir: false`：`src/public` 由 Python 同步并渲染 `{{SITE_URL}}` 占位符，Vite 若再复制会覆盖渲染结果。
- 后处理排在 Vite 写完 JS / CSS 之后：Pagefind 读的是最终部署的 HTML，索引产物也不该被压缩脚本再处理一遍。

### 4.2 增量构建

- `.build_state.json` 记录每个生成器的输入哈希、静态资源哈希与 `_version`；格式或哈希算法升级时自动退化为全量构建。
- 哈希统一使用 **BLAKE2b(128bit)**；静态资源哈希由 `STATIC_ASSET_RULES` 自动派生，新增规则无需维护清单。
- 前端源码 `src/js/` / `src/css/` 不计入内容侧哈希——它们由 Vite 独立构建，改动不该触发 HTML / RSS 重生成。
- 所有文本 / JSON 产物统一 LF 换行，避免 Windows 与 CI 产物抖动。
- `--force` 忽略增量判断全量重建；`--force-colors` 只强制刷新友链主题色。
- CI 的增量模式会把 `dist` 分支的产物与 `.build_state.json` 拉回本地作基线，内容侧据此跳过未变的生成器；状态文件存在分支根，不进入站点产物。

### 4.3 内容侧 CLI 与环境变量

```bash
python build/python/main.py                 # 只跑内容侧（增量）
python build/python/main.py --force         # 忽略增量，全量重建
python build/python/main.py --force-colors  # 仅强制重算友链主题色
python build/python/main.py --targets friend_colors   # 只跑指定生成器
python build/python/main.py --offline       # 跳过所有网络请求
python build/python/main.py --ci            # CI 模式：纯文本日志 + 严格模式
python build/python/main.py --no-strict     # 宽容模式（默认失败即中止）
python build/python/main.py --no-parallel / --workers 6
python build/python/main.py --dry-run       # 只打印执行计划
python build/python/main.py --list          # 列出生成器
```

> 单独跑内容侧不会编译前端、也不会压缩或建索引；要完整产物请用 `npm run build`。
> 不带 `uv run` 前缀时请先 `source .venv/bin/activate`；CI 使用 `uv run --no-sync npm run build`。

| 环境变量 | 作用 |
|----------|------|
| `CI` / `GITHUB_ACTIONS` | 自动开启 CI 模式；`contentPlugin` 给内容侧追加 `--ci` |
| `NO_COLOR` / `FORCE_COLOR` / `LOG_LEVEL` | 日志着色与级别 |
| `BUILD_WORKERS` / `FRIEND_COLOR_WORKERS` | 并行线程数、友链头像并发数 |
| `FRIEND_AVATAR_CACHE_DIR` | 头像字节缓存目录（CI 离线不使用） |
| `SKIP_NETWORK` | 等价于 `--offline`；CI 设为 `true` |
| `BUILD_CLEAN` | 设为 `1` 时给内容侧追加 `--clean`；`npm run build --clean` 会由 npm 自动设置 `npm_config_clean`，效果相同 |
| `BUILD_ARGS` | 额外参数原样透传给内容侧，如 `BUILD_ARGS="--force --no-parallel" npm run build` |
| `MINIFY` | 设为 `0` / `false` 时 Vite 回到默认 minify，`finalizePlugin` 跳过压缩 / 索引 / 校验，产出对照基线（仅本地用） |

### 4.4 站内搜索

搜索用 [Pagefind](https://pagefind.app/)，只调用它的 `pagefind.search()`，界面是站点自己写的（`src/js/ui/site-search.ts` 与 `src/css/components/site-search.css`）。Pagefind 每次索引会附带生成一套默认 UI 文件，构建时会删掉，`dist/pagefind/` 里只留加载器、wasm 和索引分片。

搜索入口有四组，范围不完全一样：

| 入口 | 范围 |
|------|------|
| 导航栏放大镜（`Ctrl/Cmd + K`） | 文章正文、作品详情、时间线条目、首页等静态页；不含更新日志 |
| 文章页 / 作品页搜索框 | 只搜本页列表里的文章 / 作品，按标题、标签或日期匹配，和标签筛选、排序一起用 |
| 时间线页搜索框 | 默认与导航栏一致；勾选「搜索更新日志」后才把更新日志算进来 |
| 404 页搜索框 | 与导航栏一致 |

图库页 `/gallery/` 还有一套暂时与上面四组隔离的搜索：只读 `/json/gallery.json`，不调用 Pagefind，状态写在 `?gq=`，快捷键用 `/` 而不是 `Ctrl/Cmd + K`。详见 8.6。

文章列表、作品列表和时间线的条目是浏览器从 `/json/*.json` 渲染的，静态 HTML 里没有这些文字。构建时会读同一批 JSON，给每条内容生成一个 `dist/_search/*.html`（带 `noindex`，不进 sitemap）。每条索引页用 `data-pagefind-meta="target:..."` 记下真实地址，搜索结果按它跳转；同一地址被正文页和索引页同时命中时会去重。更新日志的条目也在这些索引页里，由前端按上面的范围过滤，所以只需要一份索引。

页面标注用 `data-pagefind-body`：站内只要有页面带这个属性，没标注的页面就不进索引。标注由 `build/node/pagefind-annotate.mjs` 在压缩前注入，`404`、`nojs`、`offline`、页脚片段和隐藏文章因此自动排除。`pagefind.yml` 放在项目根目录，写站点路径、输出目录和要排除的选择器。

搜索结果是普通 `<a>`，同源链接交给 Router 接管，点开不会整页刷新；外链作品在新标签打开。中文按 `<html lang="zh-CN">` 自动分词，Pagefind 不做词干还原，长词组可能召不准，搜短词更稳。`npm run dev` 下没有 `/pagefind/`，搜索框会提示索引未生成，跑一次 `npm run build` 即可。若站点加了严格 CSP，需要放行 `wasm-unsafe-eval` 和 `worker-src blob:`。

---

## 5. 产物压缩（HTML / JS / CSS）

### 5.1 为什么压缩的是 `dist/`，不是源码

源码要保持可读，才能过 `tsc`、Biome 和 code review。直接压缩 `src/**/*.ts` 会破坏模块导出和类型信息，增量构建和调试也会失效。所以源码原样维护，压缩只作用在 `dist/` 上，并且做成构建里可验证、可跳过、会出报告的一步。

### 5.2 三类产物的压缩分工

| 产物 | 工具 | 处理内容 | 不处理的例外 |
|------|------|----------|--------------|
| HTML | html-minifier-terser | 移除注释、折叠空白、压缩内联 `<script>`（Terser）与 `<style>`（clean-css）、短 doctype | `<pre>` / `<textarea>` / 数据脚本（JSON-LD）内容原样保留；含非法 HTML 的历史页面自动降级为正则兜底 |
| JS（Vite bundles） | Terser（`vite.config.mts` 的 `build.minify: 'terser'`） | 多轮 `compress`（死代码消除、常量折叠）、`mangle` 缩短局部变量名、去注释（保留 `/*! LICENSE */`） | `mangle.toplevel: false`，见下方说明 |
| JS（静态脚本） | Terser（`build/node/minify-assets.mjs`） | 作品页 `work-js.js` 等：同一套 `compress` + `mangle` 配置 | 第三方 `*.min.js`（APlayer / vercount / browser.global）已预压缩且带许可证，跳过二次 mangle 以免破坏 UMD 全局导出 |
| CSS | Lightning CSS | `dist/css/**` 由 Vite 插件压缩并合并 `core.css`；作品页 `work-style.css` 等由产物压缩脚本压缩 | —— |

几个需要注意的地方

- 多 chunk ESM 不能改顶层名字：Vite 把代码拆成多个 chunk，chunk 之间的 `import` / `export` 名称由 Rollup 生成并互相引用。因此 `mangle.toplevel` 保持 `false`，只缩短局部变量名；否则单独改写某个 chunk 的顶层符号会让跨 chunk 引用断掉。
- 保守折叠空白：`conservativeCollapse: true` 保留标签之间的单个空格，避免中英文与内联元素被粘连；`caseSensitive` / `keepClosingSlash` 保护内联 SVG 属性。
- 保留必要注释：`/*! LICENSE */` 与 `<!--! ... -->` 保留，其余注释移除。
- 非法 HTML 自动兜底：个别历史文章 / 作品页正文里存在 `<2026年寒假>` 这类裸尖括号文本，严格 HTML 解析器会报 Parse Error。此时 `build/node/minify-options.mjs` 自动切换为"删注释 + 折叠空白（保护 `pre` / `script` / `style`）"的正则兜底压缩，不阻断构建；报告里的 `fallbacks` 会列出这些文件。
- `code_analysis.json` 的口径：它由内容侧在压缩前生成，反映源文件规模并供页脚 / 统计页展示「代码行数」；压缩后的真实体积请看 `minify-report.json`，二者不要混用。

### 5.3 落地文件

| 文件 | 职责 |
|------|------|
| `vite.config.mts` | 构建总配置：挂载三个插件 + `build.minify: 'terser'`（`MINIFY=0` 时回到默认）+ `terserOptions` |
| `build/python/main.py` | 内容侧入口，由 `contentPlugin` 调用 |
| `build/python/builder/` | Python 生成器：输入加载、引擎、聚合、静态资源规则 |
| `build/node/minify-options.mjs` | 压缩参数的单一真源：Terser / html-minifier-terser 配置、Lightning CSS 封装、HTML 兜底压缩；压缩与校验共用同一套规则 |
| `build/node/minify-assets.mjs` | 遍历 `dist/` 处理 HTML / 静态 JS / 静态 CSS，跳过 Vite 产物与预压缩第三方库，写 `dist/json/minify-report.json` |
| `build/node/verify-minified.mjs` | 校验压缩有效性、页面关键内容、资源断链、压缩态与语法 |
| `build/node/plugins.mts` | `contentPlugin` / `finalizePlugin`：调用 Python、串联压缩与索引；`MINIFY=0` 跳过后处理 |
| `build/node/pagefind-annotate.mjs` | 压缩前往 HTML 注入 `data-pagefind-body` / `data-pagefind-meta` |
| `build/node/pagefind-prepare.mjs` | 从 JSON 生成 `dist/_search/` 索引页 |
| `build/node/pagefind-build.mjs` | 跑 Pagefind CLI，并删掉未使用的默认 UI |
| `build/node/pagefind-files.mjs` | 默认 UI 文件清单，构建与校验共用 |
| `pagefind.yml` | 站点路径、输出目录、排除选择器 |
| `package.json` | `terser` / `html-minifier-terser` / `pagefind` 依赖，以及 `minify`、`build:search`、`verify:minified` 命令；`license` 为 MIT |
| `.github/workflows/static.yml` | `Verify minified output` 步骤；冒烟检查加入压缩报告、HTML 无注释、搜索索引与面板样式的断言 |

### 5.4 报告与校验

`dist/json/minify-report.json` 记录本次压缩的 `groups`（HTML / JS / CSS 各自的文件数、压缩前后字节、节省比例）、`total`、`skipped`（Vite 产物 / 预压缩库）、`fallbacks`、`failed` 以及逐文件明细。`npm run verify:minified` 会：

1. 确认三类产物都有压缩记录、无失败项、压缩后没有变大；
2. 检查 `index.html` 已去注释 / 无标签缩进，且 OG、canonical、JSON-LD（可解析）、入口脚本都还在；
3. 检查所有 HTML 引用的本地 `/js`、`/css` 路径存在；
4. 每类抽样再压缩一次，体积变化不超过 2% 即视为已处于压缩态（兼容 Terser 多轮压缩不是逐字节幂等的特性，也支持对已压缩 `dist` 重复运行）；
5. 复检被压缩过的 JS / CSS 仍能被 Terser / Lightning CSS 解析；
6. 检查 `dist/pagefind/` 索引、页面标注、`dist/_search/` 索引页与搜索面板样式都在，且默认 UI 文件已被清理。

CI 是冷构建，报告会显示真实节省；本地重复运行 `npm run minify` 时节省接近 0（`idempotentRun: true`），校验改由第 4 项判定，不会误报。

### 5.5 效果与调试

压缩是构建管线的默认行为，`npm run build` 自动完成，`npm run verify:minified` 负责校验。想看逐文件效果时直接读 `dist/json/minify-report.json`（`groups` / `total` / `skipped` / `fallbacks` / `failed`）——它随每次构建刷新，比文档里写死的数字可靠。

换用 Terser 的主要目的不是再抠一点体积（Vite 默认压缩对打包后的 ESM 已经很紧凑），而是把「缩短变量名、多轮死代码消除、注释策略」变成显式可配置、可验证、可跳过的一步。

```bash
MINIFY=0 npm run build:clean   # 产出对照基线（Vite 默认压缩、HTML 未压缩、无搜索索引）
npm run minify                       # 对已有 dist 单独重跑产物压缩（幂等）
npm run verify:minified              # 校验当前 dist 是否处于压缩态
npm run build:search                 # 只重建搜索索引（不重跑压缩）
cat dist/json/minify-report.json     # 查看逐文件压缩明细
```

> 注意：`MINIFY=0` 的 `dist` 没有 `minify-report.json`，此时 `npm run verify:minified` 会按预期报错——它只用于对照，不应进入部署流程。

---

## 6. 目录结构

下面是主要骨架；文件较多，完整清单以仓库为准（尤其 `src/js/ui/`、`src/css/`、`src/works/`）。

```txt
xinyang-gao.github.io
├─ .github/workflows/static.yml       # CI：静态门禁 / 构建 / 部署
├─ build/                             # 构建系统（唯一入口是根下的 vite.config.mts）
│  ├─ python/                         # 内容侧：Python 占优的部分
│  │  ├─ main.py                      # 入口（由 contentPlugin 调用）
│  │  └─ builder/
│  │     ├─ generators/
│  │     │  ├─ aggregated.py          # 统计 / RSS / sitemap / 列表页 / 静态资源同步
│  │     │  ├─ friend_colors.py       # 友链头像主色提取
│  │     │  └─ base.py
│  │     ├─ static_assets.py          # 声明式静态资源规则（AssetRule）
│  │     ├─ content_schema.py          # 文章 / 作品 / 友链的构建期校验
│  │     ├─ input_loader.py / engine.py / config.py / common.py / build_context.py
│  │     └─ seo.py
│  ├─ node/                           # Vite 插件与产物后处理
│  │  ├─ plugins.mts                  # contentPlugin + finalizePlugin（构建总编排）
│  │  ├─ css-pipeline.mts            # Lightning CSS 压缩 + core.css 合并
│  │  ├─ minify-options.mjs          # 压缩参数单一真源 + 兜底压缩
│  │  ├─ minify-assets.mjs           # dist 产物压缩 + 压缩报告
│  │  ├─ detect-build-mode.mjs      # 按改动路径判断增量 / 全量
│  │  ├─ dist-branch.mjs            # dist 分支基线恢复、覆盖与重置
│  │  ├─ verify-minified.mjs         # 压缩与搜索产物校验
│  │  ├─ pagefind-annotate.mjs       # HTML 索引标注
│  │  ├─ pagefind-prepare.mjs        # 动态内容索引页
│  │  ├─ pagefind-build.mjs          # Pagefind CLI 包装 + 默认 UI 清理
│  │  └─ pagefind-files.mjs          # 默认 UI 文件清单
│  └─ tools/gen_mountains.py          # 独立工具：程序化生成山脉 SVG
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
│  ├─ js/chunk/*                      # 按需加载的页面 / 功能分片
│  ├─ json/minify-report.json         # 压缩报告
│  ├─ pagefind/                       # Pagefind 加载器、wasm 与索引分片
│  └─ _search/                        # 动态内容的可索引页面（noindex）
├─ vite.config.mts · tsconfig.json · biome.json · pyproject.toml · pagefind.yml
├─ uv.lock · package.json · package-lock.json
├─ .python-version · .nvmrc · .gitmodules · CNAME · CHANGELOG.md
└─ README.md · LICENSE
```

静态资源规则（`build/python/builder/static_assets.py`）统一管理「原样复制」：目录规则递归复制、glob 规则保持通配根结构、单文件规则可重命名（如 `about.html` → `about/index.html`）；文本产物支持 `{{SITE_URL}}` 占位符。新增一类资源只需追加一条 `AssetRule`，生成器代码不用改。

---

## 7. 前端架构

前端没有用框架，是一个客户端 SPA。代码按模块拆分，页面切换时统一创建和释放资源。

入口 `/js/entry/main.js` 只保留导航栏、主题、按钮这类 shell 必需的同步依赖；渐变天空、侧栏卡片、设置、UI 效果、加载遮罩、页脚 LOGO、隐私弹窗、错误弹窗以及各页面管理器
都由 `AppInitializer` 和 `router.ts` 按需 `import()`，Rollup 切成 `/js/chunk/*.js` 并改写引用。同一模块被多处引用时合并成一份分片缓存，`settings` 与 `ui-effects` 的相互引用也靠动态 import 打破循环。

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
| `src/js/pages/stats/{chart-registry,charts}.ts` | 统计图表注册表与 7 张图表的定义、读数摘要、降级数据 |
| `src/js/ui/navbar-manager.ts` | 导航栏 DOM、入场动画、标题替换、滚动状态、滑动指示器、移动菜单无障碍、SPA 复用 |
| `src/js/ui/` | 导航栏、信息卡、天气 / 农历、天空背景、图片查看器、弹窗、Tooltip、滚动揭示 |
| `src/js/ui/site-search.ts` | 导航栏、时间线页与 404 页共用的 Pagefind 搜索逻辑与结果面板 |
| `src/js/ui/site-info-card.ts` 与 `site-ambient-text.ts` | 侧栏信息卡，以及末尾「此刻」那段随天气 / 农历变化的文案 |
| `src/js/data/sw.js` | Service Worker：静态资源 Cache First、JSON Stale-While-Revalidate、HTML Network First、Navigation Preload |

**导航栏动效**：入场刻意等加载遮罩淡出后才由 `AppInitializer` 触发，遮罩盖着的阶段播完等于没播；容器用 `transition`（不用 `animation`，避免 fill-mode 锁住 `transform` 导致滚动隐藏失效），子元素交错入场只在 `.is-entering` 这 900ms 窗口内生效。激活项下划线是一条 `.nav-indicator`，由 `updateIndicator()` 量算 `offsetLeft` / `offsetWidth` 后滑动到位；CSS 加载、字体就绪、`ResizeObserver`、窗口 resize 和导航状态变化都会重算。导航状态观察器只响应导航项 / 容器的 `class` 变化，指示器的写入也做了幂等——否则会形成「写 class → 触发 observer → 再写 class」的自激循环。滚动显隐分两条曲线：收起快而顺、回场略带弹性，且只过渡合成属性；顶部热区唤回后有 1.5s 保护期，避免鼠标停在顶边时反复开合。

侧栏信息卡分三层：站点身份、一句话的近况、两个文字链出口，末尾才是「此刻」。原先三行带图标的「已运行 / 文章数 / 建站日」合成了一句话，数字是里面唯一加重的地方；两个出口也不再并排做成按钮。卡片里只留一条分隔线，其余靠留白分组，取值都来自 `core/variables.css`。

天气、农历、节气与季节由 `site-ambient-text.ts` 写成一段话，同一小时内文案稳定，跨小时才换说法。下雨、下雪、深夜以及一部分晴天会在末尾顺口问一句，给两个很小的选项；选完选项收起，在话尾接上一句回应。其余天气就只留一段话，不提问。选择只记在当前这组对话里，文案换了便重新开放，刷新页面也可以再选一次。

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
| 传输体积 | HTML / JS / CSS 构建期压缩（见第 5 章）；搜索索引按需加载分片 |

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

站内作品页连同 `work-style.css`、`work-js.js` 一起在构建期压缩。页面里非标签的裸尖括号写法（如 `<2026年寒假>`）会让严格 HTML 解析器报错，压缩链会先把它安全转义成实体，浏览器显示不变，这样历史作品页也能走完整压缩而不用退到兜底。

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

`url` 必填（空条目跳过）；`title` 同时作为 `<img>` 的 `alt`；`width` / `height` 强烈建议填写，可在图片加载前算准卡片高度、避免布局跳动；`updated` 只是备注，页面不消费。仓库自带的示例与 `sample-*.webp` 可替换后删除。

`url` 写的是完整图地址。瀑布流的预览图会在文件名与扩展名之间插一段 `.md`，向图床要中等图（`xxx.png` → `xxx.md.png`）；完整图只在点开查看器时请求，查看器的胶片条继续复用已经下载过的中等图。查询串与锚点原样保留，已经是 `.md.xxx` 的地址不会重复插入；若某张图没有中等版本，预览会退回 `url`。

图库页自带一个独立的搜索框：按 `title`、`description`、`date`、`tags` 做本地子串匹配，多个词用空格分隔、需要全部命中，中文不分词。它不调用 Pagefind，也不加载 `site-search.ts` / `site-search.css`；搜索词用 `history.replaceState` 同步到 `?gq=`，刷新或分享链接可以保留，`/` 聚焦、`Esc` 清空，刻意不占主站全站搜索的 `Ctrl/Cmd + K`。搜索栏放在 `<header>`，而 `data-pagefind-body` 由构建插件标在 `<main>` 上，所以这些控件不会混进全站索引。筛选后瀑布流只重排命中的卡片，图片节点全程复用；点开大图时查看器也只翻当前命中的图片。数据为空或加载失败时搜索栏一并收起，无结果会给一个可一键清空的空状态。

布局仍是「最高图优先投进最矮列」的瀑布流，列数随宽度分 2/3/4/5/6 档。头部与网格共用一条 `clamp(20px, 4vw, 56px)` 的留白线并一起居中到 1600px；卡片间距、圆角、字号、焦点环都取 `core/variables.css` 的既有 token，图片浮层在明暗主题下各用一套手挑深色。可调变量在 `src/css/pages/gallery.css` 顶部：`--gallery-gap` / `--gallery-gutter` / `--gallery-radius` / `--gallery-max-width`，以及 `--gallery-overlay*`。

### 8.7 内容 schema

`build/python/builder/content_schema.py` 在 `input_loader` 读取内容时做一次构建期校验，覆盖三类数据：文章 frontmatter、`src/works/<作品名>/metadata.json`、`src/assets/friends.json` 的每条友链。

校验的是「出现过的值类型对不对、必填字段在不在、日期格式对不对」，并顺手把值规整好：YAML 读出的 `date` 对象转成 `YYYY-MM-DD`，逗号分隔的 `tag` 字符串转成数组，`archived` 的多种写法统一成布尔。缺字段的默认值仍由后面的解析逻辑给，schema 不替它做决定。

文章必填 `title` / `date` / `author` / `tag`；作品必填 `description` / `author` / `date` / `tag`；友链四个字段都必填。日期只接受 `YYYY-MM-DD`（允许不补零）或 `YYYY年M月D日`，写错会直接报错，而不是被 `format_date_iso` 静默降级成「未指定日期」。未登记的字段只警告、不阻断。仓库根 `README.md` 是唯一允许没有 frontmatter 的文章。

问题会汇进内容侧的 failures：严格模式（默认，CI 下由 `--ci` 开启）让构建直接失败并列出 `文件: 字段: 原因`，宽容模式只记错误继续。这样「日期写错」「tag 里混进对象」「友链头像写成数组」都能在 push 前挡住。

### 8.8 统计仪表板

`src/templates/stats.html` 只放骨架，内容由 `stats-manager.ts` 拉取 4 份 JSON 后渲染成三段：**6 张主指标卡 → 7 张图表 → 3 张洞察卡 → 页脚**。图表定义在 `src/js/pages/stats/charts.ts`，通过 `chart-registry.ts` 自注册，管理器只管数据、布局与生命周期。

选型按「这张图要回答什么问题」来，而不是一律画饼：

| 图表 | 形式 | 理由 |
|------|------|------|
| 文章发布趋势 | 全宽折线 + 渐变面积 | 补齐首尾之间的空白月份，折线不会跳过空窗期误导；x 轴每年首月标年份 |
| 文章分类 / 热门文章标签 / 作品标签 | 横向条形（降序） | 18 类作品标签、13 种扩展名用饼图只会得到一堆辨认不出的碎片；横向条能排序、长标签不截断 |
| 文章字数分布 | 直方图（柱间无缝） | 与「分类比较」的条形图在视觉上区分；配色按区间递进 |
| 作品年份分布 | 柱状 | 少量年份、比较数量 |
| 代码资产构成 | 全宽横向条（合并原两张饼图） | 按非空行排序，悬停追加显示文件数；原先「文件分布」与「行数占比」两张图讲的是同一批扩展名 |

配色统一走 accent 单色阶，不再每张图配一套彩虹。容器固定高度 + `maintainAspectRatio: false`，canvas 由 Chart.js 按容器绘制，不用 `width` / `height` 硬编码拉伸变形；全宽图表独占一行，其余半行，`< 900px` 全改单列。每张卡片自带一句 `readout` 结论（如「峰值 <500 字（5 篇）· 篇均 3,195 字」），不必让读者自己数格子。

Chart.js 走 CDN，拿不到时不做空画布：注册表为每个图表提供 `fallback()`，`renderCharts()` 直接渲染成纯 HTML 条形榜，单张图渲染失败也退回同一份数据。主题切换会销毁并重建全部图表，`ChartColors` 随 `data-theme` 提供文字、网格、提示框底色。主指标从 10 张精简到 6 张，篇均字数、标签种类、阅读总时长等派生值移到洞察卡；「最长文章 TOP5」带序号与相对长度条。

---

## 9. 开发与扩展

### 9.1 添加新页面

1. 在 `src/templates/` 创建模板（含 `#navbar-placeholder`、`#footer-placeholder`、`#router-view` 等占位）。
2. 在 `build/python/builder/static_assets.py` 的 `PAGE_TEMPLATES` 注册「模板名 → 子目录」，构建时自动输出 `dist/<子目录>/index.html`。
3. 需要动态初始化时，在 `src/js/pages/` 新建页面管理器（推荐继承 `PageBase`，实现 `mount()` / `unmount()`）。
4. 在 `router.ts` 的 `registerDefaultPages()` 用 `PageManagerRegistry.register(pattern, factory)` 注册。
5. 在 `navbar-manager.ts` 的 `NAV_LINKS` 加链接，重新构建。

**独立页面**：图库 `/gallery/` 不加载 `main.js`，没有导航 / 页脚 / SPA 接管，在 `vite.config.mts` 里有独立入口 `js/pages/gallery`。瀑布流按「最高图优先投进最矮列」分配，列数随宽度分 2/3/4/5/6 档；搜索、布局与可调 CSS 变量见 8.6。

### 9.2 自定义生成器

继承 `OutputGenerator` 并在 `build/python/main.py` 注册即可：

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
- CSS 由 `build/node/css-pipeline.mts` 压缩合并；JS 由 `terserOptions` 压缩；HTML 与其余静态资源由 `build/node/minify-assets.mjs` 压缩，参数集中在 `build/node/minify-options.mjs`。
- 新增压缩规则后，记得同步 `build/node/verify-minified.mjs` 的校验逻辑；`build/node/` 下的脚本都纳入 Biome 检查。
- 搜索配置在项目根的 `pagefind.yml`。改索引范围时同步看 `build/node/pagefind-annotate.mjs`（哪些页面进索引）和 `build/node/pagefind-prepare.mjs`（动态内容落成索引页）。
- `tsconfig.json` 只检查 `src/js/**`，`vite.config.mts` 依赖 Node 类型，故意不纳入以免污染 DOM 全局类型。

### 9.4 调试技巧

- 日志：`build/python/builder/common.py` 提供 `log_info/warning/error`，`LOG_LEVEL=DEBUG` 看细节。
- 数据缓存：`DataService` 内存 60s；持久化在 SW 的 Cache Storage；设置类数据在 `localStorage`。
- 性能：`core/core.ts` 的 `PerformanceMonitor` 记录关键操作，超过 100ms 告警。
- Service Worker：Chrome DevTools → Application 面板手动注销 / 更新。
- 压缩问题：先 `MINIFY=0 npm run build:clean` 看未压缩产物，再对照 `dist/json/minify-report.json` 的 `failed` / `fallbacks`。
- 搜索没结果：确认跑过完整 `npm run build`（dev 下没有 `/pagefind/`），再看 `dist/pagefind/pagefind-entry.json` 里的语言和页数，以及 `dist/_search/` 是否生成。

---

## 10. 部署与 CI

### 10.1 自动化部署

`.github/workflows/static.yml` 在 push 到 `main`、PR、手动触发时运行，拆成两个作业：

| 作业 | 职责 |
|------|------|
| `build` | 检出（含子模块、完整历史）→ 检测构建模式 → 增量模式恢复 `dist` 分支基线 → `uv sync --frozen --all-groups` / `npm ci` → 三项静态门禁（Ruff 查 `build/python`、tsc、Biome 查 `src/js` + `build/node`）→ 友链主题色缓存校验 → 离线 `npm run build`（全量模式带 `BUILD_CLEAN=1`，插件链含压缩与索引）→ `npm run verify:minified` → 冒烟检查 → 发布到 `dist` 分支（PR 跳过发布） |
| `deploy` | 已停用（`if: false`），保留便于回滚；Pages 从 `dist` 分支发布 |

要点：

- 完全离线：`friend_colors.json` 随代码提交，CI 先校验覆盖全部友链，再以 `SKIP_NETWORK=true` 构建，不抓头像、不依赖外部站点。
- 不跑 `--force`：增量模式从 `dist` 分支恢复产物与构建状态，全量模式由 `BUILD_CLEAN=1` 清空 `dist` 重新构建；`--force` 只会额外触发头像重抓。
- **严格模式**：GitHub Actions 自动注入 `CI=true`，`contentPlugin` 给内容侧追加 `--ci`；任一步失败即中止。
- 隐藏文件：`.nojekyll` 关掉 Jekyll，`_search/`（索引页）与 `.well-known/`（域名验证文件）才能从分支正常发布；冒烟检查会确认这两处与 `CNAME` 都在。
- 两种发布模式：只改内容时基于分支基线增量构建、把新产物覆盖上去做普通提交；改代码 / 配置 / 工作流时清空产物、用 orphan 仓库单次强推重置分支。详见 10.3。
- `build` 作业单独开 `contents: write` 用于推分支，实际凭证是 Secret `DIST_PUSH_TOKEN`（fine-grained PAT，仅本仓库 `Contents: Read and write`）；`GITHUB_TOKEN` 产生的 commit 不会触发 Pages 构建。token 到期后推送会 403，记得更新 Secret。
- 版本来源：Python / Node 版本分别取自 `.python-version` / `.nvmrc`；Actions 版本已统一升级（checkout@v7、setup-python@v6、setup-node@v6、setup-uv@v7、upload-pages-artifact@v5、configure-pages@v6、deploy-pages@v5）。
- PR 只验证：不发布分支，节省 runner 时间。

### 10.2 手动构建与部署

```bash
uv sync --frozen --all-groups
npm ci
source .venv/bin/activate
npm run build:clean
npm run verify:minified
```

`dist/` 可直接上传到任意静态托管平台（GitHub Pages、Netlify、Vercel 等）。发布前建议 `--clean`，避免旧文件残留；使用自定义域名时确认 `CNAME`；使用 Twikoo 时确认各页面的 `envId` 指向自己的云函数。

### 10.3 产物分支与增量发布

仓库 Settings → Pages 的 Source 设为「Deploy from a branch」、分支 `dist`、目录 `/`，发布的就是这个分支。每次 push 到 `main` 并通过门禁后，CI 把 `dist/` 发布到该分支；旧的 `deploy` 作业用 `if: false` 停用，Pages 只能有一个发布源。

CI 按改动路径分两种模式，规则在 `build/node/detect-build-mode.mjs`：

| 模式 | 触发 | 行为 |
|------|------|------|
| 增量 | 只改了文章 Markdown、素材与数据 JSON、`src/works/`、`CHANGELOG.md` 等内容 | 先恢复 `dist` 分支的产物与 `.build_state.json` 作基线，再增量构建；`build/node/dist-branch.mjs` 把新产物覆盖到分支上做普通提交，产物没变化就跳过推送 |
| 全量 | 改了 `build/`、`src/js/`、`src/css/`、`src/templates/`、配置、工作流等，或首次发布、拿不准时 | 清空 `dist` 全量构建，用全新的 orphan 仓库单次提交强推，重置整个 `dist` 分支 |

判断刻意保守：不在内容白名单里的路径一律按全量处理。手动触发工作流时可选 `mode`（`auto` / `incremental` / `full`）覆盖自动判断。

产物里备好了从分支发布需要的两个根文件：`CNAME` 存自定义域 `gxy.cn.mt`，`.nojekyll` 让 GitHub Pages 跳过 Jekyll、保住 `_search/` 和 `.well-known/`。它们由 `src/public/` 同步进 `dist/`，冒烟检查会确认没丢。构建状态放在 `dist` 分支根的 `.build_state.json`，不进入站点产物。

推送用 Secret `DIST_PUSH_TOKEN`：在 Settings → Developer settings → Personal access tokens → Fine-grained tokens 生成，Resource owner 选 `Xinyang-Gao`，Repository access 只勾 `xinyang-gao.github.io`，Repository permissions 里把 `Contents` 设为 `Read and write`，然后存到仓库 Settings → Secrets and variables → Actions。`GITHUB_TOKEN` 产生的 commit 不会触发 Pages 构建，所以不能用它推送。若 CI 报 `Permission to ... denied to ...` 的 403，依次确认 PAT 没过期、Repository access 确实勾选了本仓库、`Contents` 是 `Read and write`；改完 token 权限不需要重新签发。

回滚到 Actions 部署：Settings → Pages 的 Source 改回 `GitHub Actions`，工作流里 `deploy` 的 `if` 改回 `github.event_name != 'pull_request'`、全局权限补上 `pages: write` 与 `id-token: write`、`GH_TOKEN` 改回 `${{ secrets.GITHUB_TOKEN }}`，再 push `main`。

增量模式下分支历史会逐次累积 commit，可以按 commit 回退；全量模式每次强推只有一个 commit，线上产物出问题时最快是回退 `main` 的源码提交后重跑工作流。想强制重发，在 Actions 手动 `Run workflow` 即可。

---

## 11. 许可证

- 代码：[MIT License](LICENSE)（`package.json#license` 已与之一致）
- 文章内容：CC BY-NC-ND 4.0（除特别声明外）

---

文档随代码更新，具体以仓库里的代码为准。  
*维护者：高新炀*  
*最后更新：2026-11-28*
