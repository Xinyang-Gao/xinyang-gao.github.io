# 更新日志

本站所有值得注意的变动都记录在本文件中。

本文件格式基于 [Keep a Changelog 1.1.0](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循[语义化版本规范](https://semver.org/lang/zh-CN/)。

变动类型：

- **新增** —— 新添加的功能
- **变更** —— 对现有功能的改动
- **弃用** —— 即将移除、暂不支持的功能
- **移除** —— 已移除的功能
- **修复** —— 缺陷修复
- **安全** —— 安全相关的改进

## [8.81.0] - 2026-12-26

### 变更

- 导航栏动画：入场改由加载遮罩淡出后触发（此前遮罩盖着时已播完，用户看不到），容器 `transition` + 子元素 `.is-entering` 交错窗口；激活下划线改成单一滑动指示器，随 CSS 加载、字体就绪、容器尺寸与导航状态重算；收起与回场分用两条曲线、只过渡合成属性，顶部热区唤回后加 1.5s 保护期避免抖动
- 统计页图表重做：8 张精简为 7 张，分类 / 标签 / 代码资产改用降序横向条（替代饼图与环形图），趋势补齐空白月份，两张代码图合并；统一 accent 单色阶、固定容器高度 + `maintainAspectRatio: false`、全宽 / 半宽栅格，每卡自带读数结论
- 统计页信息层级：主指标 10 张精简为 6 张，派生值移入洞察卡，最长文章 TOP5 带序号与相对长度条；CDN 不可用时按注册表 `fallback()` 渲染纯 HTML 条形榜，不再留空白画布
- README 7.1 补充导航栏动效与观察器约束，新增 8.8 说明统计仪表板的图表选型、布局与降级

### 修复

- 导航状态观察器只响应导航项 / 容器的 `class` 变化，且指示器写入幂等，避免「写 class → 触发 observer → 再写 class」的自激循环把主线程占死；导航栏容器不再常驻 `will-change: transform`

## [8.80.0] - 2026-12-26

### 新增

- 内容 schema：`build/python/builder/content_schema.py` 在构建期校验文章 frontmatter、作品 `metadata.json` 与友链字段，规整日期 / 标签 / 布尔值；问题汇入内容侧 failures，严格模式直接让构建失败，仓库根 README 是唯一允许无 frontmatter 的文章
- README 新增 8.7 说明校验口径，4.1 / 6 / 7 同步到现状

### 变更

- 入口包瘦身：`AppInitializer` 与 `router.ts` 把渐变天空、侧栏卡片、设置、UI 效果、加载遮罩、页脚 LOGO、隐私 / 错误弹窗、首页管理器等改成按需 `import()`，Rollup 切成 `/js/chunk/*.js`；`/js/entry/main.js` 从 167.6 kB 降到 47.9 kB，两条 `INEFFECTIVE_DYNAMIC_IMPORT` 警告随之消失
- `window.refreshScrollReveal` 保留同步签名、内部按需加载；导航后刷新与空闲任务的模块从已缓存的分片取回，不新增请求

### 修复

- `static.yml` 的 `DIST_BRANCH_DIR` 用到 `runner.temp`，原先写在作业级 `env` 导致 `Unrecognized named-value: 'runner'`；下移到 `Restore dist baseline` 与 `Publish dist branch` 两个步骤的 `env`，作业级不再声明

## [8.79.0] - 2026-12-26

### 新增

- CI 支持增量发布：`build/node/detect-build-mode.mjs` 按改动路径判断模式，`build/node/dist-branch.mjs` 恢复基线并发布。只改文章、作品、素材等内容时增量构建、把新产物覆盖到 `dist` 分支；改代码 / 配置 / 工作流或首次发布时清空产物、重置分支全量构建
- 手动触发工作流可选 `mode`（auto / incremental / full）覆盖自动判断
- 压缩链可安全处理历史作品页里非标签的裸尖括号写法，转义后走完整 HTML 压缩，不再退到正则兜底；报告新增 `sanitized` 列表

### 修复

- `src/works/寒假作业管理/index.html` 的 `<2026年寒假>` 改成实体写法，页面能完整压缩

### 文档

- README 4.2 / 6 / 8.2 / 10.1 / 10.3 同步到分支发布与增量构建口径

## [8.78.0] - 2026-12-13

### 新增

- CI 在门禁通过后把 `dist/` 作为完整快照推到 `dist` 分支：orphan 仓库单次提交强推，历史始终只有一个 commit，旧产物不会残留；Pages 暂仍由 `deploy` 作业发布 artifact
- `src/public/` 加入 `CNAME` 与空的 `.nojekyll`，随产物发布到根目录，为将来把 Pages 切到「从分支发布」备好自定义域与跳过 Jekyll 的开关；冒烟检查加了对应断言

### 变更

- `build` 作业单独开 `contents: write` 用于推分支；镜像推送排在 artifact 上传之后，临时仓库不会混进部署包

## [8.77.0] - 2026-12-12

### 新增

- 图库预览图向图床请求中等图：在文件名与扩展名之间插一段 `.md`（`xxx.png` → `xxx.md.png`），完整图只在点开查看器时加载，查看器胶片条复用中等图；中等图缺失时预览退回原图
- 侧栏「此刻」文案在下雨、下雪、深夜以及部分晴天会接一句疑问和两个小选项；选完选项收起，在话尾接上一句回应，其余天气只留一段话

### 变更

- 侧栏信息卡按层级重排：三行带图标的字段合成一句话，两个并排按钮改成文字链，头像移到左上与站名同行，卡片里只留一条分隔线
- 天气、农历、节气与季节揉成一整段话，不再分成三段分段排版；提醒的语气放软，同一小时内文案保持稳定
- 清掉侧栏卡片旧区块在样式表和断点里已经失效的规则；关于页与页脚复用的社交链接、技术栈标签样式保留

## [8.76.0] - 2026-12-06

### 新增

- 图库页 `/gallery/` 增加独立搜索：按标题、备注、日期、标签本地过滤，多词需全部命中；支持 `?gq=` 分享链接、`/` 聚焦、`Esc` 清空、一键清空与无结果空状态
- 图库头部补上说明文字、总数与「返回小站」链接；搜索栏与标题左右分栏，窄屏堆叠
- 筛选后瀑布流只重排命中的卡片，图片节点复用；大图查看器只翻当前命中的图片

### 变更

- 图库搜索与全站搜索隔离：不调用 Pagefind、不加载 `site-search.ts` / `site-search.css`、不占用 `Ctrl/Cmd + K`；控件放在 `<header>`，全站索引只标 `<main>`
- 图库头部与网格对齐到同一条留白线并居中到 1600px；卡片间距、圆角、字号与焦点环统一取 `core/variables.css` 的既有 token
- 图片浮层改为明暗各一套的手挑深色，去掉文字阴影；状态提示改成与列表页一致的空状态卡片

## [8.75.0] - 2026-12-06

### 变更

- 样式值统一取自 `src/css/core/variables.css` 的既有 token 阶：字号、圆角、字重、阴影不再有离群值；标签的 lg / md / sm 仍保持三档
- 次要文字改用 `--text-secondary`。原先「主文字 + 透明度」在浅色主题下低于 WCAG AA 4.5:1，改用后浅色 5.21:1、暗色 7.34:1；层级交给字号和字重
- 结果类型徽标改用 `--accent-hover`，搜索高亮文字回到主文字色，避开临界对比度
- 时间线、友链页写死的主色改用 `rgba(var(--accent-rgb), …)`，暗色模式不再残留浅色主题的红
- 新增 `--shadow-focus` / `--shadow-focus-strong`：焦点环跟随主题强调色，搜索输入框、结果项与圆形按钮的键盘焦点都有可见指示
- 结果面板按 14 / 8 / 4 的既有间距阶排布，外层间距大于内层
- 文章 / 作品列表的空结果改为与其它页面一致的空状态卡片

## [8.74.0] - 2026-12-06

### 新增

- 构建系统改为以 Vite 为唯一入口：`npm run build` 即 `vite build`，`build/node/plugins.mts` 的 contentPlugin / finalizePlugin 串起内容生成、前端编译、产物压缩、搜索索引与校验
- `npm run build:clean` 提供跨平台的干净全量构建（等价于 `npm run build --clean`，由 Python 的 `--clean` 清 `dist`）

### 变更

- 构建代码统一收进 `build/`：Python 内容侧（`build/python/`）、Vite 插件与产物后处理（`build/node/`）、独立工具（`build/tools/`）；根目录只留配置
- Python 保留 Markdown 解析、RSS / sitemap / JSON 聚合、更新日志分片、友链取色、模板占位符与增量哈希；产物路径与 `dist/` 结构不变
- 项目根目录定位改用 `parents[3]`，不再依赖工作目录；静态资源拷贝在元数据不可写时降级，避免容器环境下 `copystat` 失败中断构建
- Ruff、Biome、CI 门禁与 README 的目录结构、命令与构建章节同步到新路径
- 删除 `deprecated/` 历史归档

### 移除

- `scripts/build.mjs`：构建编排职责并入 Vite 插件
- `npm run build:frontend`：完整构建已由 `npm run build` 统一承担

## [8.73.0] - 2026-11-28

### 新增

- 集成 Pagefind 站内搜索：导航栏放大镜支持文章正文、作品详情、时间线条目与静态页面，不含更新日志
- 时间线页增加单独搜索框，默认范围与导航栏一致，勾选「搜索更新日志」后才检索更新日志
- 404 页增加搜索栏，范围与导航栏一致
- 文章页与作品页保留原先的关键词搜索框，只搜各自列表里的文章 / 作品
- 构建期把文章、作品与更新日志的时间线条目落成可索引的静态页面，更新日志可被检索
- 搜索支持键盘上下选择、Enter 打开、Esc 关闭与 Ctrl/Cmd + K 唤起，外链结果在新标签打开
- 构建时裁掉 Pagefind 自带的默认 UI 资源，只保留纯 JS API 所需的加载器与索引分片

### 变更

- 构建管线在压缩之后追加搜索索引步骤，产物新增 dist/pagefind/ 与 dist/_search/
- 压缩与校验脚本跳过 Pagefind 生成物，避免重复压缩破坏索引
- CI 冒烟检查加入搜索索引与搜索面板样式断言
- README 补上站内搜索说明，并把文字改得更平实

## [8.72.0] - 2026-11-28

### 变更

- 压缩 HTML

## [8.71.3] - 2026-11-28

### 变更

- 更新 twikoo 版本（2.0.17 -> 2.0.18）

## [8.71.2] - 2026-11-22

### 变更

- 微调欢迎覆盖层与首页的样式

## [8.71.1] - 2026-11-14

### 变更

- 优化 tooltip 样式
- 使图库页载入主站图片查看器

## [8.71.0] - 2026-11-08

### 新增

- **全宽瀑布流图库页 `/gallery/`**（暂不接入导航栏、页脚与 sitemap）
  - `src/templates/gallery.html` 只引 `core.css` + `pages/gallery.css`，
    **不加载 `main.js`**，因此没有导航栏、页脚、侧边栏、音乐播放器与加载遮罩，
    也不被 SPA 路由接管；容器占满视口宽度，不套 `.container` / 两栏布局
  - `src/js/pages/gallery.ts` 用「最高图优先投进最矮列」（LPT）分配卡片：
    卡片高度 = 列宽 ÷ 宽高比；随后把较矮列等比放大一点（上限 1.22 倍，
    cover 只轻微裁切）补齐列底，避免大片空洞。列数按容器宽度分
    2 / 3 / 4 / 5 / 6 档且不超过 `ceil(图片数 / 2)`，
    列数不变时只更新高度、复用图片 DOM 不重排
  - 宽高比优先取 JSON 的 `width` / `height`（零额外请求），缺失时才发一次
    带 4 秒超时的图片探测；图片用 `aspect-ratio` 提前占位、`loading="lazy"`，
    加载失败显示占位文案，不会让列高塌陷
  - hover / 键盘 focus 在图片下半部分渐显标题、简介、日期与标签；
    触屏（无 hover）时信息常显但精简为标题 + 日期（实测浮层仅占卡片 40% 高）；
    支持 `prefers-reduced-motion`
  - 数据来自 `src/assets/gallery.json` → `/json/gallery.json`，字段见 README 7.6；
    附带 8 张不同比例的示例图 `src/assets/gallery/sample-*.webp`（合计约 53 KB）
  - 主题通过读同一个 `localStorage` 键 + `prefers-color-scheme` 跟随主站，
    不 import 任何站点模块，打包体积与主包隔离
  - `vite.config.mts` 新增独立入口 `js/pages/gallery`；
    `static_assets.py` 的 `PAGE_TEMPLATES` 新增 `gallery.html` → `gallery/`

## [8.70.1] - 2026-11-08

### 变更

- **网站信息卡头部换成头像**：`site-info-card.ts` 的 `.profile-header` 原本是
  「高新炀的小站」标题 + 「写点东西，做点东西」简介，现替换为
  `/assets/avatar.webp` 的方形圆角图片
  - 复用 `core/layout.css` 中已有的 `.profile-avatar-wrapper` / `.profile-avatar`
    样式：`--radius-md`(10px) 圆角、`--border-color` 边框、`--shadow-sm` 阴影、
    `object-fit: cover`，以及卡片 hover 时的轻微放大 + accent 光环
  - 响应式尺寸沿用原有断点（100 / 110 / 120 / 130px），视觉与站点其它卡片一致
  - `width` / `height` / `alt` / `decoding="async"` 齐备，避免布局抖动；
    `app-initializer.ts` 已有的头像 preload 正好覆盖这个首屏位置
  - 移除随之失效的 `.profile-name` / `.profile-bio` 样式与 5 处响应式覆盖

## [8.70.0] - 2026-11-08

### 变更

- **Python 依赖改用 uv + `uv.lock`，删除 `requirements.txt`**
  - 依赖真源收敛到 `pyproject.toml` 的 `[project].dependencies`，精确版本 /
    wheel / sha256 由新增的 `uv.lock` 锁定；CI 用 `uv sync --frozen --all-groups`
    严格还原，不再 `pip install -r requirements.txt`
  - `astral-sh/setup-uv@v7` 固定 uv `0.13.7` 并开启 `enable-cache`
    （按 `uv.lock` 做缓存键），`setup-python` 的 pip 缓存配置一并移除
  - **ruff 固定 `0.17.4`**：放进 PEP 735 dev 依赖组并锁进 `uv.lock`，
    CI 改用 `uv run --no-sync ruff check builder run.py`，不再每次拉最新版；
    `npm run lint:py` 同步改为 `uv run ruff check builder run.py`
  - `uv run --no-sync npm run build` 把 `.venv/bin` 加进 PATH，编排脚本里的
    `python` 才会解析到装好依赖的解释器

- **CI 主构建彻底离线，友链颜色只在本地生成**
  - `src/assets/friend_colors.json` 随代码提交：本地跑一次 `npm run build`
    就会为新增友链抓色并写回；CI 构建前逐条校验缓存覆盖全部友链，
    缺一条即 `::error::` 快速失败并提示本地补跑
  - 构建步骤设 `SKIP_NETWORK=true`，内容侧不再抓头像、不访问任何外部站点，
    部署不受友链站点可用性影响，也不会静默写入兜底灰
  - 移除 `Restore avatar cache` 步骤与 `FRIEND_AVATAR_CACHE_DIR` 环境变量
    （CI 不再抓头像，字节缓存已无意义）；`FriendColorsGenerator` 的注释同步更新

- **PR 不再上传 Pages artifact**
  - `Upload artifact` 加 `if: github.event_name != 'pull_request'`，
    与已有的 `deploy` 跳过条件对齐

- **GitHub Actions 一次性升级到当前大版本**（2026-11 逐个核实）
  | Action | 旧 | 新 |
  |---|---|---|
  | `actions/checkout` | v4 | v7 |
  | `actions/setup-python` | v5 | v6 |
  | `actions/setup-node` | v4 | v6 |
  | `astral-sh/setup-uv` | — | v7 |
  | `actions/upload-pages-artifact` | v3 | v5 |
  | `actions/configure-pages` | v5 | v6 |
  | `actions/deploy-pages` | v5 | v5（已是最新） |
  - `setup-python` 去掉 `cache: 'pip'` / `cache-dependency-path`；
    `setup-node` 保留显式 `cache: 'npm'`
  - **`upload-pages-artifact` v4 起默认排除隐藏文件**：站点有 `.well-known/`
    验证文件，上传时显式设 `include-hidden-files: true`，冒烟检查新增
    `dist/.well-known` 非空断言
  - `checkout@v7` 的 fork PR 行为变更只作用于 `pull_request_target` /
    `workflow_run`，本工作流的普通 `pull_request` 不受影响

## [8.69.0] - 2026-11-08

### 变更

- **构建编排反转：Python 不再是主进程**
  - 过去 `python run.py` 内部 spawn `npm run build`，两套运行时互相嵌套；
    现在新增 `scripts/build.mjs` 作为统一入口，`npm run build` 依次执行
    `python run.py`（内容侧）→ `vite build`（前端侧），任一步失败即中止
  - CI 由 `python run.py --ci` 改为 `npm run build`；GitHub Actions 自动注入的
    `CI=true` 由编排脚本识别并给内容侧追加 `--ci` 严格模式
  - 新增 `npm run build:content` / `npm run build:frontend` 便于单独调试
  - 移除已失去意义的 `--no-frontend` CLI 参数与 `BuildConfig.skip_frontend`

- **CSS 构建交给 Vite（Lightning CSS）**
  - 新增 `scripts/css-pipeline.mts` 插件：压缩 `src/css/**/*.css` 输出 `dist/css/**`，
    并按层叠顺序合并 6 个 core 文件为 `dist/css/core.css`。产物路径与旧流程完全一致，
    HTML `<link>` 与 JS 动态注入的 `/css/components/*.css` 无需改动
  - 删除 Python 侧 `_copy_and_minify_css` / `_bundle_core_css` / `rcssmin` 依赖；
    `requirements.txt` 与 `pyproject.toml` 同步移除
  - 增量判断从「前端哈希」改为「静态资源哈希」：只跟踪 `STATIC_ASSET_RULES` 覆盖的
    原样复制源，`src/js` / `src/css` 的改动不再触发内容侧重新生成 HTML / RSS / JSON

- **移除 `rollup-plugin-copy`**
  - `src/js/vendor/*.min.js` 迁到 `src/public/js/vendor/`，由
    `builder/static_assets.py` 既有规则复制到 `dist/js/vendor/`
  - `vite.config.mts` 设 `publicDir: 'src/public'`（dev 时直接 serve），
    同时设 `build.copyPublicDir: false`：避免 Vite 用原样文件覆盖 Python 渲染的
    `robots.txt`（其中的 `{{SITE_URL}}` 必须是绝对地址）
  - 重新生成 `package-lock.json`：连带移除 `rollup-plugin-copy` 的整条传递依赖
    （`fs-extra` / `glob` / `array-union` 等），lockfile 包数 118 → 73，`npm ci` 少装 45 个包

- **构建脚本纳入质量门禁**
  - `scripts/build.mjs` / `scripts/css-pipeline.mts` 加入 Biome 检查范围，
    `npm run lint` / `format` / `format:check` 同时覆盖 `src/js` 与 `scripts`
  - `npm run build -- --clean` / `-- --offline` 等参数透传给内容侧，
    发布前干净全量构建只需一条命令
  - 清理 `builder/common.py` 中不再使用的 `CSS_SRC_DIR` / `JS_SRC_DIR` 常量

## [8.68.1] - 2026-11-07

### 修复

- **CI `npm run lint` 失败**：`globals.d.ts` 的 `APlayer` 构造签名与 `position()` 签名、
  `global-music-player.ts` 的 `setLyricsPosition` 超过 Biome `lineWidth: 100`，
  按 `biome check --write` 的期望格式折行；现 `biome check` / `format` / `lint` 三项均通过

### 变更

- **同步 `Xinyang-Gao/APlayer` 新版 `APlayer.min.js`**
  - 全屏卡片放大：宽度 560 → 760px，封面 132 → 200px，标题 17 → 22px，作者 13 → 15px，
    窄屏下封面 96 → 120px；歌词区与控件区随之舒展
  - 歌词移除「按形态 / 主题切换字体颜色」的条件逻辑与颜色选择器，
    改为 `mix-blend-mode: difference` 与底板自动反色（浅底深字 / 深底浅字 / 彩色底补色），
    并加深色描边兜底；设置菜单只保留字号调节
  - 歌词字号不再按形态缩放，浮层与卡片内完全一致

## [8.68.0] - 2026-11-01

### 变更

- **音乐播放器换成改版分支 `Xinyang-Gao/APlayer`（Vue 3 重写）**
  - 拖拽、缩放、自动折叠、桌面歌词、主题适配全部下沉到 `APlayer.min.js` 内部，
    不再依赖站点侧的覆盖样式与运行时补丁
  - `global-music-player.ts` 从 520 行精简到只剩「加载 + 实例化 + 暴露接口」
    （原 `aplayer-override-style` 覆盖表、拖拽补丁、折叠补丁全部移除）
  - 播放器直接消费站点 CSS 变量 `--surface-color` / `--accent-color` /
    `--radius-xl` / `--shadow-md`，浅色与深色主题自动跟随

### 新增

- **播放器双形态**
  - `widget` 左下角悬浮小卡（默认，空闲自动折叠）
  - `full` 居中全屏卡片：左侧封面、右侧上方标题作者、右侧下方歌词、底部控件
  - 两种形态各自记住位置，拖拽后互不干扰
- **播放器显隐控制**：隐藏时音频继续播放；状态不写入 localStorage，刷新后自动恢复可见
- **背景外观调节**：悬浮卡与全屏卡各自独立的不透明度（30%~100%）与模糊度（0~24px），
  玻璃效果由 `::before` 承载，文字与控件不跟着变淡
- **桌面歌词默认停在屏幕正下方居中**，拖动后可一键复位
- **外部控制接口 `window.__musicPlayer`**：`mode()` / `visible()` / `style()` /
  `lyrics()` / `position()` / `lyricsPosition()`，播放器未就绪时调用只告警不抛错
- `globals.d.ts` 补齐 `APlayerOptions` / `APlayerInstance` / `PlayerAppearance` /
  `MusicPlayerController` 类型

## [8.67.0] - 2026-10-31

### 变更

- 网站信息卡的「此刻」文案：加长、改诗意、合并农历

### 新增

- **`lunar-service.ts`：农历查询（UAPI `/api/v1/misc/lunartime`）**
  - 与天气、每日一言同一提供商。不传 `ts` / `timezone`，默认当前时间 +
    Asia/Shanghai
  - 缓存**当天有效**（跨日失效），比天气的 30 分钟宽松得多 —— 农历一天才变一次
  - 宽容解析：节气字段在不同版本里叫法不一（`jieqi` / `solar_term` / `term`），
    逐个尝试；结构不对就整份作废，不让脏数据卡住
  - 闰月统一在中文月名上补「闰」（接口有时给了、有时没给）
  - 失败一律返回 null，文案退成公历日期句，月亮退回默认月牙
- **背景月亮按真实月相绘制**
  - 原来是写死的月牙 path，现在按农历日实时生成：整圆（暗面）+ 明暗界线
    椭圆弧（亮面），亮面椭圆横半径 = R·|cos(2πp)|
  - 暗面保留一层极淡轮廓（模拟"地照"）：全透明的话新月时月亮像凭空消失

### 修复

- **月相换算用 29.53（朔望月）会把十五算成凸月**
  - 29.53 天下十五的相位是 0.474，差一点点够不上满月 —— 于是"八月十五"
    画出来是个凸月，明显不对
  - 改用 **28 天**标定：初一 = 0（朔）、初八 = 0.25（上弦）、十五 = 0.5（望）、
    廿二 = 0.75（下弦），完全对齐农历常识
  - 实测亮面占比与重心：初一 0%、初四 11%（重心 0.78 靠右）、初八 50%（0.66）、
    十二 89%、十五 100%、十八 89%（0.46 靠左）、廿二 50%（0.34）、
    廿六 11%（0.21）、廿九 0%
- **明暗界线弧的 sweep flag 写反了**
  - `sweep2` 取 0 是细月牙、取 1 是胖于半圆，原判断正好反了 ——
    实测"初四"画成 89% 全亮的圆盘、"十五"反而是全黑
  - 修正后各相位形状全部正确（见上）
- **白天会描述看不见的月相**
  - 上午 9:30 说"下弦月半落"读着别扭 —— 大白天看不见月亮
  - 改为：黄昏 17 点后与凌晨 6 点前写月相，白天改说同属历法的干支月日
    （`农历九月廿二，丙午年属马，戊戌月戊寅日。`）
- 中午档的时段词"午后的光最是坦白"在 12:30 说"午后"不准，改为"日头正盛"

## [8.66.0] - 2026-10-25

### 修复

- **移动端整页横向溢出（最严重）**
  - 实测：手机 390px 下 `documentElement.scrollWidth` 达 **651**（多出 261px）、
    安卓 360px 下 651、平板 768px 下 `/about/` 达 798
  - **注意这不是"多个滚动条"这么轻**：`body { overflow-x: hidden }` 会传播到
    viewport，实际是把溢出内容**裁掉** —— 用户看到的是内容缺一块，比能滚动更糟
  - 三个真正的成因，逐个定位（隐藏 DOM 子树二分）：
    1. 页脚 `.footer-grid` 的 `1.2fr 1fr 1.6fr`
       —— 裸 `fr` 等价 `minmax(auto, 1fr)`，最小尺寸是 min-content，
       被列内长链接撑到 **444px**
    2. 页脚统计气泡 `.stats-popover-chart`：≤480px 断点里被写成 `left: 0`
       （本意"小屏防溢出"），但它相对 1/3 宽的**格子**定位，
       落在最右列时 right 顶到 **541px** —— 防溢出的代码反而造了溢出
    3. `/about/` 里程碑轨道在平板下把容器撑宽 30px
  - **全站 29 处 `grid-template-columns` 的裸 fr 已批量改为 `minmax(0, Nfr)`**
    （comments / footer / layout / about / article / friends / home / stats），
    这条规则已写进 variables.css 的断点规范注释，避免复发
  - 气泡在窄屏改为相对视口居中（fixed + translate），触屏（`@media (hover: none)`）
    直接不渲染 —— 触屏本就没有真正的 hover

- **触控目标过小**
  - 实测页脚 `license-link` 仅 **17px** 高、`nav-logo` 30px、`social-capsule` 23px
  - 移动端（<768px）批量补齐到 `min-height: 44px`（iOS HIG / Material 下限）
  - 用 `min-height + padding` 而非伪元素扩展命中区：这些元素紧密排列，
    伪元素的负 inset 会与相邻元素重叠，反而点错目标
  - 这段规则**必须放在 core 合并顺序的末位**（components.css 末尾）——
    写在 base.css 时会被后面 layout / 组件里更具体的尺寸规则盖掉，实测无效
  - 正文内联链接不在此列（WCAG 2.5.8 对行内文本链接有豁免，强行撑到 44px 会撕裂行距）

### 新增

- **响应式断点规范**（写在 `core/variables.css` 顶部注释）
  - 改动前全站有 **30 多种**断点值：480/481/600/640/767/768/900/1024/1120/
    1200/1280/1400/1600…，甚至 28px/36px 这种；且 JS 只有一个 768，CSS 与 JS 完全脱节
  - 媒体查询里不能用 CSS 变量，所以只能以**注释形式固定标准档位**：
    xs(<480) / sm(480) / md(640) / lg(768) / xl(1024) / 2xl(1280)
  - 明确 **768 是 JS 与 CSS 的唯一契约点**（`CONFIG.BREAKPOINTS.MOBILE`）
  - 已修正的配对边界：`max-width: 640px` ↔ `min-width: 641` 改为用 639 配对，
    页脚 900px 断点改为 1023px（与 1024 配对），消除 1px「无人区」
- **全面屏安全区适配**：`.navbar` 加 `env(safe-area-inset-top)`、
  页脚加 `inset-bottom`；前提是 viewport meta 含 `viewport-fit=cover`
  —— 原先 4 个模板/生成器漏了这项（about / contact / 文章页 / 静态镜像），已补齐

## [8.65.0] - 2026-10-25

### 变更

- **个人信息卡 → 网站信息卡**
  - `src/js/ui/personal-card.ts` 删除，新建 `site-info-card.ts`（容器 id 同步改为
    `site-info-card-container`，涉及 4 处模板 / 生成器）
  - 卡上不再有头像、姓名、简介、社交图标、技术栈 —— 那些讲的是「我是谁」，
    而这个卡片讲的是「这个站是什么」
  - 现在只有：站点名 + 一句定位、**「此刻」文案**、三条信息（已运行 N 天 /
    N 篇文章 · M 个作品 / 建站日期）、两个出口（关于我 · 留言板）
- **联系方式与技术栈迁往 `/about/`**
  - 新增「技术栈」与「联系方式」两个 section（放在技能树之后、GitHub 贡献之前）
  - 技术栈标签的样式从 `.profile-tags` 改名为 `.stack-tags`（跟着内容一起搬），
    新增 `.stack-note` / `.about-social` 排版

### 新增

- **`site-ambient-text.ts`：「此刻」文案生成器**
  - 把地理、天气、日期、季节揉成一句能读的话，而不是把字段罗列成表格
    （"城市：新乡 天气：晴 温度：18" 是数据，不是文案）
  - 变体按「年+月+日+小时」确定性挑选：同一小时文案稳定，跨小时才换说法 ——
    否则每次 SPA 重渲染都跳字，看着像坏了
  - 每种天气给 3 个说法，避免同一个"晴"重复十遍露出模板味
  - 应景提醒按天气优先于温度：下雨说带伞比说保暖有用；没有值得提醒的就留空，不硬凑
  - 实测文案：
    - `新乡的秋日中午，天气晴朗，18°C。`
    - `新乡的秋日中午，正下着雨，10°C。出门记得带伞。`
    - `北京的秋日中午，正飘着雪，-5°C。路上当心。`
    - `新乡的秋日中午，有些霾，8°C。记得戴口罩。`
  - **地名去掉行政后缀**：接口给的是「新乡市」，直接写进句子会变成
    "新乡市的秋日午后" —— 两个"的"连读很拗口。剥掉 市/区/县 后念着才顺
  - **拿不到天气时退成只说时令**（`秋日中午，适合慢下来读点什么。`），
    不写"天气：未知"这种把失败暴露给读者的话
  - 天气异步到达后自动更新文案（走 `subscribeWeather`，不轮询）；
    另有 60s 一次的检查处理跨小时，且只在文案真变了才写 DOM

### 修复

- 卡片重复渲染时会叠加天气订阅 —— 渲染时先 `unsubWeather?.()` 解绑再订阅；
  整点定时器是页面级单例（`ambientClockStarted`），不会随每次跳转再起一个。
  实测 SPA 软导航 4 次后 `#siteAmbientText` 仍只有 1 个

## [8.64.0] - 2026-10-25

### 优化

- **页面切换改用浏览器原生 View Transitions API**
  - 旧实现是手写高度动画：内容淡出 170ms → 卡片收缩 260ms → 换 DOM → 扩张 360ms，
    四段时序靠 `setTimeout` 串起来，全程占主线程，主线程一抖动就掉帧
  - 现在交给 `document.startViewTransition()`：合成器驱动，不占主线程，
    `#router-view` 前后尺寸不同时由浏览器自动 morph（就是原来的"卡片收缩与扩张"）
  - **CSS 关键一行**：`:root { view-transition-name: none }`。默认的整页快照会把
    天空、导航栏、页脚一起拍进去转场 —— 它们是跨页持久的，不该跟着闪。
    关掉之后只有 `#router-view` 参与，其余部分转场期间照常渲染（实测转场中
    天空与导航栏像素与切换前完全一致）
  - 动画时长：group 340ms（尺寸 / 位置插值）、旧内容淡出 160ms、
    新内容淡入 280ms + 80ms 延迟。实测三个动画的设定值都正确生效
  - **删掉了整套旧动画代码**：`morphSwap` / `fadeSwap` / `settle` /
    `wait` / `waitFrame` / `clamp`、四个时长常量、以及
    `.is-page-morphing` / `.is-content-muted` 两组 CSS

### 修复

- **滚动恢复必须塞进转场回调里同步做**（新增 `ScrollManager.restoreSync`）
  - `startViewTransition` 的回调一返回就捕获新快照，而原来的 `restore()` 把
    `scrollTo` 放进 `requestAnimationFrame` —— 那样新快照拍到的是**旧滚动位置**的
    视口，转场全程展示旧位置、快照一撤才跳到目标位置，等于跳两下
  - 实测：滚动到 1200px 后跳转，转场结束 `scrollY = 0`（原来靠"滚过 48px 就退化成
    纯渐变"绕开这个问题，现在不需要这个判断了）
- **转场被跳过时的 unhandled rejection**
  - 快速连点（上一次转场没结束就点下一个链接）时，`ready` / `updateCallbackDone` /
    `finished` **三个** promise 都会 reject；只处理 `finished` 会让前两个变成
    unhandled rejection，控制台刷 `Transition was skipped. New ViewTransition started`
  - 一并吞掉后实测：快速连点 3 次，最终页面内容长度 151986（与单次导航基线一致），
    控制台无报错。修复前是 27121（内容没渲染完）

### 降级

- 浏览器不支持，或用户偏好 `prefers-reduced-motion: reduce` → 直接同步换 DOM，
  不做动画（reduce 下"瞬间切换"符合规范）。实测两条路径导航均正常

## [8.63.0] - 2026-10-25

### 优化

- **Vite 从「只转译」切到「转译 + 打包」**
  - 以前 `output.preserveModules: true` 让 47 个模块原样输出，靠
    "源码路径 == 产物路径"这层巧合，使 HTML / Python 生成器里硬编码的
    `/js/pages/about.js` 之类成立，代价是首屏要发几十个 JS 请求
  - 改成真正打包后，必须显式声明这些入口并固定输出文件名（`entryFileNames: '[name].js'`），
    硬编码路径才继续有效。入口清单：

    | 入口 | 谁在引用 |
    |---|---|
    | `js/entry/main` | 所有页面 |
    | `js/pages/404` | `404.html` |
    | `js/pages/about` | `about.html` |
    | `js/pages/article` | 文章页（Python 生成器） |
    | `js/pages/timeline` | `timeline.html` |
    | `js/data/sw` | Service Worker（必须独立，不能与页面共享 chunk） |

  - 原先的 `js/standalone/404` 与 `js/ui/personal-card` 两个入口已移除：
    前者是历史命名、无引用（HTML 引的是 `js/pages/404.js`）；后者只被
    `app-initializer` 静态导入，会自动并入主包
  - 页面脚本（home-manager / search-render / stats-manager / friends-manager /
    image-viewer / twikoo-manager / privacy-content）由 router 动态 import，
    Rollup 自动切 chunk 并改写引用，无需声明
  - **实测（1440×900，本地静态服务）**：首屏 JS 请求 **38 → 13**（−66%），
    传输量 356.7 KB → 350.1 KB 基本持平；`dist/js` 文件数 50 → 23

### 说明

- 构建时两条 `INEFFECTIVE_DYNAMIC_IMPORT` 警告为预期行为，已在 `vite.config.mts`
  注明原因（settings ↔ ui-effects 相互引用，动态 import 用于打破循环依赖，
  改成静态 import 会产生真正的循环），不要"修"

## [8.62.1] - 2026-10-25

### 修复

- **CI 的 ruff 门禁失败**（`ruff check builder run.py`，6 处）
  - `builder/generators/aggregated.py`：
    - **E402（4 处）**：`from ..config import ...` 等 4 个模块级导入被错放在 `rfc822()`
      函数定义**之后**，只能移到顶部导入区
    - **I001**：`# 使用相对导入` 这条注释把导入块切成了两半，isort 无法合并排序，已删除
    - **UP031**：`rfc822()` 用 `%` 做位置格式化，10 个参数一旦顺序写错极难发现，
      改为 f-string（逐位对照验证：新旧实现在 5 组时间上输出完全一致）
  - 顺带清理 `tools/gen_mountains.py`（不在 CI 检查范围，但本地全仓库 `ruff check .` 会报）：
    I001 导入排序、E741 歧义变量名 `l` → `lag`
- 清理上一轮山脉重写遗留的 3 个未使用字段（`lastMountainY` / `lastMountainHeight` /
  `lastMountainHidden`）与一条重复注释，`npm run lint` 恢复零告警

## [8.62.0] - 2026-10-25

### 变更

- **山脉改为背景层，并加入远近视差**
  - 以前整座山锚在页脚的地表线上（`MOUNTAIN_PARALLAX = 0.92`），
    只在快滚到底时才露出来 —— 既"贴着页脚"，又因为只有单一视差而像一张贴在屏幕上的图
  - 现在是三层独立的背景层，各自定位 + 各自视差（见 `MOUNTAIN_LAYERS`）：

    | 层 | 剪影高度 | 山脚位置 | 视差 |
    |---|---|---|---|
    | far | 40% 视口 | 78% 视口 | 0.012 |
    | mid | 32% 视口 | 86% 视口 | 0.022 |
    | near | 24% 视口 | 94% 视口 | 0.035 |

    越远的山越高、山脚越高、走得越慢；越近的丘陵越低、走得越快。
    视差刻意比云朵（0.05 / 0.10 / 0.18）更小 —— 山比云远得多，该更慢才符合直觉
  - 实测三层峰顶分别落在视口 **37% / 63% / 83%**，谷底 58% / 75% / 91%，层次分明
  - **位移封顶**（`MOUNTAIN_MAX_DRIFT = 0.14` 视口高）：山是固定背景层，位移会随滚动一直累积，
    不封顶的话长页面上近景丘陵会一路爬到屏幕中间去
  - 山脚以下补了一段 160vh 的同色实心（`.sky-ridge-fill`）：视差把整层往上推时，
    不会从下边缘露出天空。实测各滚动位置视口底边始终为近景山色
  - 位置与高度只跟视口尺寸有关，所以在 build / resize 时算一次写进样式，滚动帧里只改 `transform`
  - 顺带移除已无用的 `surfaceTopDoc`、`MOUNTAIN_HEIGHT_RATIO`、`MOUNTAIN_FOOT_OVERLAP`
    与"整座山在视口下方就隐藏"的逻辑

## [8.61.0] - 2026-10-25

### 移除

- **回滚前景云层**（8.60.0 引入）：该层需要 `pointer-events: none`（否则正文点不了、选不中、滚不动），
  于是拿不到 `:hover`，只能靠 `pointermove` + `getBoundingClientRect` 按距离算淡出 ——
  既增加了常驻监听与每帧计算，视觉收益又有限，性价比不划算。已整体移除：
  - `sky-backdrop.ts`：`FrontCloudSpec`、`buildFrontClouds`、`applyFrontLayout`、`updateFrontHover`、
    `invalidateFrontRects`、`setSharedVar` 与指针事件监听
  - `sky-backdrop.css`：`.sky-front-clouds` 及其 `home` / `edge` 两套布局
  - `variables.css`：`--z-sky-front`
  - 云量分档的 CSS 选择器回到只对 `.sky-backdrop` 生效
  - 8.60.0 中修复的 `toCss()` 通道钳制（雪天 `dim > 1` 会算出 `rgb(270,270,270)`）与文档更新予以保留

### 变更

- **山脉改为不透明**
  - 原来三层山脊用 `rgba`（alpha 0.55 / 0.72 / 0.88 × 天气可见度）表达"远"和"被雾吃掉"，
    但半透明意味着**近景山盖不住它后面的远山与云**，层叠关系是错的
  - 现在"远"改成把山色向天色混合，"被水汽糊掉"改成可见度越低越向天色靠拢 ——
    视觉上一样是融入天色，物理上仍是实心，遮挡关系正确
  - 山脚的 `::after` 原来是渐变到 `transparent` 的"薄雾"，同样会让山脚透出后景，改为不透明纯色块
  - 实测：山体取色 `rgb(119, 91, 90)` 与 `--mountain-near` 完全一致，且山后（far/mid）的云有/无在山体区域不产生差异

### 优化

- 滚动性能
  - **视差不再写继承型 CSS 变量**：`--sky-scroll` / `--sky-ground` 挂在背景根元素上，改一次会让整棵子树
    （3 个云层 + 21 朵云 + 星空 + 日月 + 3 条山脊 + 阵风…约 40 个元素）全部重算样式。
    改为 JS 直接给 5 个消费者元素写 `transform` / `opacity`，失效范围缩到元素本身。
    同页面微基准（80 次写入 + 强制刷新）：写根变量 1.60ms → 直写 0.80ms
  - **山脉纵向位置改用 `transform` 而不是 `top`**：`top` 触发布局，`transform` 只走合成
  - **值没变就不写**：滚动位移与透明度变化小于阈值（0.1px / 0.001）时跳过写入；静止时一次都不写
  - **`--sky-ground` 量化到 3 位小数**：原来 4 位，几乎每帧都在变，白写样式
  - **移除每帧写 `--sky-star-alpha`**：它只在 rAF 循环里变化，滚动时写它是纯浪费
  - **缓存 `prefers-reduced-motion` 结果**：原来每帧调用 `matchMedia`，并不便宜
  - **避开 `String.toFixed`**：每帧十几次调用有成本，改为 `Math.round` 后直接拼接
  - **降低 blur 开销**：整层 `filter: blur` 是滚动时最贵的一项（实测占天空开销一半以上）。
    云层外扩从 `-26%` 收到 `-14%`（层面积 2.25 倍视口 → 1.8 倍），far 层 blur 1.4px → 1px、mid 0.5px → 0.35px，
    并在 `prefers-reduced-motion` 下直接 `filter: none`
  - **后台标签页暂停动画**：`.is-paused` 停掉云朵漂移与阵风的 CSS 动画（rAF 循环原本已停，动画没停）

> 说明：端到端滚动指标（RecalcStyle / Script / Layout 总耗时）在沙盒里噪声很大，
> 新旧版本差值落在波动范围内，无法给出可靠的百分比；上面的收益依据是同页面微基准与各改动的原理。

## [8.60.0] - 2026-10-25

### 新增

- **前景云层**：在内容**之上**新增一层云，给页面加空气感
  - 首页：云横向按序位均分铺开（纯随机曾挤在左侧，压不到中部的文字），纵向按奇偶分两条带，确保有一半落在抬头区所在的中段
  - 内页：云贴左右两侧，只压住内容块一点点（实测 1440 视口下压入 29–60px）
  - **指针靠近时淡出**：前景层必须 `pointer-events: none`（否则正文没法点、没法选、没法滚），拿不到 `:hover`，所以改成按指针到云外框的距离算淡出量（矩形内淡到 0.22，再给 80px 过渡带）。矩形带缓存、更新走 rAF 合帧
  - 接近页脚时与背景云一起退场（实测页脚处整层 opacity ≈ 0.001）
  - 配色、云量档位、滚动视差、云速与摆幅全部跟随天气/时段/设置（实测前景与背景云色一致）
  - 新增 `--z-sky-front: 20`：压得住正文卡片，又不会盖住导航栏（30）与弹窗

### 修复

- `toCss()` 没有把通道夹到 0–255：雪天的 `dim > 1`（雪面反照提亮）会算出 `rgb(270, 270, 270)` 这类越界值。浏览器虽会自己夹紧，但写入的不是合法颜色（过渡也可能不平滑）。已加钳制

## [8.59.0] - 2026-10-25

### 修复

- 首页页面管理器创建失败：`TypeError: Cannot set property className of #<SVGElement> which has only a getter`
  - 根因：Font Awesome Kit 默认开启 `autoReplaceSvg`，会把模板里的 `<i class="fas fa-sun" id="weatherIcon">` 替换成 `<svg>`；而 `SVGElement.className` 是**只读**的 `SVGAnimatedString`，在严格模式（ES module 本身就是）下赋值直接抛 TypeError，`HomeManager` 随之初始化失败
  - 而且就算改成 `setAttribute` 也换不掉图标 —— `<svg>` 里的图形路径是 FA 写死的，换 class 没用
  - 现改为**整个元素重建**：新建 `<i>` 后 `replaceWith`，由 FA 的 MutationObserver 转成对应图标；类名一律用 `setAttribute` 写入，即使宿主元素类型再变也不会复现
  - 实测：预先把 `#weatherIcon` 换成 `<svg>` 复现线上场景，页面无报错且图标正确（小雨 → `fa-cloud-drizzle`）

### 新增

- 背景天气从 7 档扩到 11 档，新增 **雾 / 霾 / 沙尘 / 大风**
  - **雾**：不降水，但水汽把远景整个吃掉——雾气铺到 88% 高、远山只剩 0.2 可见度。注意 `dim` 不降反升：雾散射光线，天色是"发白的灰"而不是"压暗的灰"
  - **霾**：与雾的区别是"黄"而不是"白"。新增 `tint` 字段，在抽色+压暗之后再染一层土黄——只靠向中性灰混合表达不出"黄"
  - **沙尘**：最浑的一档，新增 `dust` 降水形态：沙粒几乎不下落，被风横着推，带上下浮沉；云与天色一并染成沙黄
  - **大风**：新增 `gust` 倍率。天色变化不大，主要是"看得见风"——即使实测风级不到阵风阈值也刮气流线
  - 云朵此前不参与染色，会出现"黄天 + 灰白净云"，已一并修掉
- 天气图标码映射补全到和风全表：雨 300–318、雪 400–410、雾/霾/沙尘 500–515、风 200–213；首位兜底改为 3xx 雨 / 4xx 雪 / 5xx 浊 / 2xx 风
- 首页天气图标细分雨势：毛毛雨→`cloud-drizzle`、中雨→`cloud-rain`、暴雨→`cloud-showers-heavy`、阵雨→`cloud-sun-rain`、雨夹雪→`cloud-sleet`、冰雹/雷→`cloud-bolt`、霾雾→`smog`、沙尘/大风→`wind`

### 变更

- 天气档位白名单统一到 `sky-backdrop.ts` 导出的 `isSkyWeather` / `isSkyWeatherMode`。此前 `sky-backdrop` 与 `settings` 各存一份，新增档位时漏改一处就会被**静默退回 auto**（这次新增四档时正好踩到）

## [8.58.1] - 2026-10-25

### 修复

- RSS `pubDate` / `lastBuildDate` 不符合标准 RFC 822
  - 原写法 `dt.strftime("%a, %d %b %Y %H:%M:%S GMT")` 有两个问题：
    1. **`%a` / `%b` 依赖进程 locale** —— 中文 locale 下会输出「周四」「十月」，那就完全不是 RFC 822 了
    2. **时间被标成 GMT 但实际写的是本地时间** —— 订阅器会把它当 UTC 解析，时间错 8 小时
  - 现新增 `rfc822()`：星期/月份改用固定的英文缩写表（与 locale 无关），时区统一输出站点所在的东八区 `+0800`
  - 实测：35 条 pubDate 全部匹配 `^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} [+-]\d{4}$`，且全部可被 `email.utils.parsedate_to_datetime` 解析（订阅器的标准做法）

- RSS 条目排序错误：原来是按**格式化后的字符串**排序，而字符串以星期名开头，等于按星期名的字母序排
  - 现改为按时间戳排序。实测 35 条已严格按时间倒序（首条 2026-10-01，末条 2024-11-30）

### 变更

- 归档目录改用英文命名：`弃用文件夹/自定义鼠标/` → `deprecated/custom-cursor/`

## [8.58.0] - 2026-10-24

### 移除

- 自定义鼠标（自定义光标 + 鼠标特效）已从站点移除，代码归档到 `deprecated/custom-cursor/`，**不再参与构建与部署**
  - `src/js/ui/mouse-effects.ts`（1419 行，含 `MouseEffectManager` 长按连线/爆发粒子引擎与 `CustomCursor` 圆点+圆环光标）整体移入归档目录
  - 归档目录同时保留 `custom-cursor.css`（原 `components.css` 的自定义光标样式）与 `README.md`（含完整的恢复步骤）
  - 连带清理：
    - `src/js/ui/ui-effects.ts` — 移除 `CustomCursor` 的 import、实例管理（`refreshUIEffects` 中的创建/销毁）与末尾的重新导出
    - `src/js/core/core.ts` — 移除 `STORAGE_KEYS.CURSOR_ENABLED`
    - `src/js/data/settings.ts` — 移除「自定义光标」开关（SettingKey 类型、控件引用、初始化、事件绑定、面板 HTML）
    - `src/css/core/components.css` — 移除自定义光标样式块（`.custom-cursor` / `.custom-cursor-dot` / `body.custom-cursor-enabled`）
    - `src/css/core/variables.css` — 移除 `--z-cursor`
    - `src/js/data/privacy-content.ts` — 本地存储项「光标 / 揭示动画」改为「揭示动画」
    - `README.md` — 移除技术栈表格、目录树、架构图、`/js/ui/` 说明中的鼠标特效条目
  - 归档目录 `deprecated/` 位于仓库根目录，而 `tsconfig.json`（`src/js/**`）、`biome.json`（`src/js/**`）、Vite 入口均只扫描 `src/`，因此不会被编译、检查或打包

## [8.57.0] - 2026-10-24

### 变更

- 山脉轮廓改为**程序化生成**，不再是手写折线。生成算法（`tools/gen_mountains.py`，同参数可复现）：
  - **Musgrave 脊状多重分形**（8/7/6 个八度，q=2.0，Hurst 0.80–0.90，脊指数 p 1.3–1.7，gain 1.7–1.9）
    每个八度的细节乘上"上一层山脊的权重"，细部只长在山脊上、谷地保持平滑 —— 避免朴素叠加脊状噪声产出"各处孤立尖峰"的通病
  - **三层域扭曲**：山脊线弯曲，峰谷不等距
  - **非平稳包络**：多峰高斯 + 低频调制 + 底噪，山脉群非均匀分布且横向连续
  - **坡度各向异性**：整体倾斜 + 按平滑场做的剪切（直接用原始高度会让陡坡处采样坐标非单调，`np.interp` 会给出乱序垃圾）
  - **沟谷扣除**：在最深的若干个局部极小处扣高斯谷（深度 0.16–0.20 倍峰高）
  - **一维水流侵蚀**：`A^m · S^n` 汇流侵蚀，形成 V 形谷；侵蚀场先平滑，否则最大汇流点会被挖成针状凹坑、两侧留下近垂直的壁
  - **热力侵蚀 + Lipschitz 包络投影**：把剖面投影到"最大坡度 ≤ 休止角"的锥内。局部 talus 在均匀陡坡上净通量为零、需 O(L²) 轮才收敛，改用上下包络（前缀 min/max 累积，O(n)）取中值，精确且快
  - 实测指标：Hurst 0.79–0.83（真实地形区间）、最大坡度 11–13（≈2.0–2.4，无近垂直峭壁）、峰数 26/20/8、脊地面积占比 0.50–0.63（脊窄谷宽）
  - 输出为 Catmull-Rom 转三次贝塞尔（C1 连续），经 RDP 简化后共 159/124/99 个控制点

### 修复

- 快速上滚时山脚与地面之间偶尔露出天空色的缝（此前已修过坐标基准，但没解决滞后）
  - 根因：山脉是 fixed 元素、位置在 rAF 里更新，天然比随滚动移动的地面晚一帧；上滚时这一帧滞后把山脚"抬高"，露出一条缝（瞬时测量可达 500px+）
  - 现给山体容器补一段 120vh 的同色裙边（伪元素）。山体本来就应当一直填到地平线以下（地表线以下由地面盖住），所以放大裙边在语义上也更正确
  - 实测：正午/黄昏/夜晚/黎明四个时段、多种滚动步长下，接缝处像素采样均为连续的山体色，无天空色

## [8.56.1] - 2026-10-17

### 变更

- 更新 twikoo 版本（2.0.15 -> 2.0.17）

## [8.56.0] - 2026-10-18

### 变更

- 山脉轮廓重做：用 Catmull-Rom 样条转三次贝塞尔（C1 连续）生成
  - viewBox 从 `1200×400` 改为 `1200×660`：与容器实际渲染比例接近（横向约 1.27×、纵向约 1.2×），山体不再被纵向拉长成"陡峭的锯齿"
  - 远山高耸起伏大（峰顶 viewBox y≈45）、中层次之、近处是低缓丘陵
- 山脉高度从 `0.88×视口` 调为 `1.02×视口`：山脚锚在地表线上，山体向上延伸一屏多一点，于是地面在屏幕下边缘时最高的峰顶落在视口约 10–14% 处

### 修复

- 山脚与地面之间在滚动时偶尔露出一条天空色的缝
  - 根因有两处：一是山脉拿**地面元素顶边**当基准，而元素顶边到真正的土层顶边之间还隔着草丛与丘线的高度（视口 900px 时约 75px），山脚因此悬在半空；二是视差让山比地面走得慢，还没滚到地面时算出的山脚会**提前进入视口**
  - 现在改为锚在真正的地表线（`.ground-body` 顶边，取不到时按"土层占 56%、顶边在 44% 处"估算），并夹住山脚使其永远不低于地表线、再多压进 6px，接缝由地面的丘线盖住
  - 实测 1440×900 / 1280×720 / 390×844 三种视口全程滚动（41 个采样点）最大缝隙为 0px，山脚恒在地表线之下

## [8.55.0] - 2026-10-18

### 新增

- 天气：新增「阴 / 雪 / 雨夹雪」三档，与晴、多云、雨、雷暴并列，共 7 档
  - 阴（icon 104）：云量与雨/雪同级但**不降水**，天色更闷、日月与星星更弱
  - 雪（icon 4xx）：雪云是亮的而非乌的，所以 `dim > 1`（雪面反照把天提亮），降水画成缓慢飘落、带左右摆动的白色雪片
  - 雨夹雪（icon 404/405/406）：一半画雪片、一半画雨丝（按粒子下标奇偶分），雪片再慢一档，看得出"夹"的层次
  - 三者与雨共用同一个粒子池，切换天气不重建粒子（`precip: none|rain|snow|sleet` + `precipRate`）
- 风力：真实风级驱动云朵飘动速度，并决定要不要刮阵风
  - 风级 → 速度倍率：0–2 级保持默认，3 级 1.15×，5 级 1.6×，8 级 2.8×，9 级往上封顶 3×
  - 风大时云来回摆动的幅度也变大（默认 3% → 最大 7.2%），雨被吹得更斜（倾斜量随风级 0.26 → 0.85）
  - 蒲福 6 级及以上刮阵风：6 条横向气流线随机高度/速度掠过，可见度与速度随风级递增（减弱动效偏好下不显示）
  - **拿不到天气（请求失败/断网）时风力系数 = 1，云速就是设置里的默认值**，即改动前的手感
- 设置：新增「云朵飘动速度」（很慢 0.5× / 较慢 0.75× / 默认 1× / 较快 1.5× / 很快 2×），说明行会显示实际倍率与真实风力（如「×2.8 · 8级」）
  - 实际速度 = 设置值 × 风力系数
- 远景山脉：地面之上出现三层山脊剪影（大气透视，越远越高越淡）
  - 高度：地面顶边落在屏幕下边缘时，山脊顶端落在屏幕上边缘靠下一点（实测视口 900px 时山顶在 108px、山脚正对地面 900px）
  - 图层顺序：远景云 → 中景云 → **山脉** → 近景云，所以中景/远景的云在山后、近景的云在山前，允许云与山重叠
  - 山色由当前天色算出（黄昏的山是暖的、夜晚是墨蓝的），雨雪天被水汽糊掉一部分
  - 山脉比地面走得慢（视差 0.92）；整座山还在视口下方时直接隐藏，不参与合成

### 变更

- 云量分档改用 `data-cloud-tier`（1–4）驱动 CSS 显隐，不再逐个天气枚举，新增天气不用再改选择器
- 降水 canvas 类名 `.sky-rain` → `.sky-precip`，内部字段 `rain*` → `precip*`

### 修复

- 地面坐标缓存会过期（页脚异步插入、统计/标签渲染完、SPA 换页都会改变地面位置），导致山脉画在几百像素之外。现在用 `ResizeObserver` 观察文档高度变化自动重测

## [8.54.0] - 2026-10-18

### 变更

- 隐私政策不再有独立页面：`src/templates/privacy.html` 已删除，内容改为 TS 模块 `src/js/data/privacy-content.ts`
  - 弹窗里按需 `import()` —— 用户不点开就不下载、不解析（实测点击前 `privacy-content.js` 请求为 0，点击后才有）
  - 内容内置，不存在"取不到"的情况，因此移除了原先退回整页跳转的分支
  - 顺带更新了两处已过时的文案：本地存储项「背景图开关」→「天空时段 / 天气」；第三方服务移除 Bing 每日壁纸，UAPI 补上天气，并加注"天气按 IP 定位、本地缓存半小时"
- 页脚入口从 `<a href="/privacy/">` 改为 `<button type="button" data-privacy-dialog>`
  - 独立页面已不存在，留一个会 404 的链接反而是错的；新增 `.legal-link-button` 抹平按钮默认外观，与旁边的 legal-link 视觉一致并补了 `:focus-visible` 焦点环
- 构建：`builder/static_assets.py` 移除 `privacy.html` 映射，`builder/generators/aggregated.py` 的 sitemap 移除 `/privacy/` 条目

## [8.53.0] - 2026-10-18

### 变更

- 首页抬头区重排为四层主次，解决此前"天气块长成第二块内容、与时钟抢主角位"的问题
  - ① 时间：唯一的大字（约 77px，等宽细字重）→ ② 一行状态条（约 13px 次级灰）：日期 · 已运行时间 · 天气芯片，刻意压成一行 → ③ 站名（约 28px）→ ④ 欢迎语（主题色 + 分隔线）
  - 天气的城市 / 风向 / 湿度 / 更新时间不再单独占一行，收进天气芯片的悬停提示
- 天气预警提示改用站点自己的 tooltip（`data-tooltip`），不再依赖浏览器原生 `title`
- 页脚「隐私政策」从跳转页面改为就地弹窗（与「站点设置」同一套 detail-dialog 外壳）
  - 内容直接取自 `/privacy/`，不在两处各维护一份文案；会话内只解析一次，样式只注入一次
  - 保留 `href`：中键 / Ctrl+点击 / 无 JS 时仍能打开独立页面；取不到内容时自动退回整页跳转
  - 因 router 的 document 级点击监听不检查 `defaultPrevented`，链接加 `data-no-ajax` 并在处理函数里 `stopPropagation()`，避免弹窗开了页面也跳走

### 新增

- `src/js/ui/privacy-dialog.ts`：隐私政策弹窗的取数、解析与绑定

## [8.52.0] - 2026-10-18

### 新增

- 接入真实天气（UAPI `/api/v1/misc/weather`，与首页每日一言同一提供商）
  - 不传 `city` / `adcode`，由服务端按客户端 IP 自动定位；请求 `extended=true` 拿体感温度
  - 缓存 30 分钟（天气每整点 / 半点更新）：缓存新鲜时完全不发请求；并发调用共享同一个请求，不会打多次
  - 缓存只存展示所需字段（预警正文截断到 300 字），避免塞爆本地存储；缓存损坏 / 结构不符一律按"没有天气"处理
  - 单个请求 6 秒超时；超时 / 4xx / 5xx / 断网全部降级：背景退回晴天，首页天气条整块隐藏，不拿占位数据糊弄
- 首页：抬头区新增真实天气条 —— 天气现象 + 温度（温差 ≥2° 时附体感温度）为主，城市 · 区县 · 风向风力 · 湿度 · 更新时间为次；有气象预警时显示一枚描边胶囊，完整正文挂在 `title` 上
- 设置：天气选项新增「自动 · 真实天气」并设为默认
  - 自动模式下背景跟随真实天气，设置面板的说明会带出来源（如"多云（真实天气 · 新乡市多云）"）
  - 手动指定天气只影响背景，首页天气条始终显示真实气象信息

### 变更

- 天气 → 背景档位映射以 `weather_icon` 图标码为准（比自由文本的 `weather` 稳定），缺失时按文本兜底：雷 → 雷暴，雨/雪/冰雹 → 雨，阴/多云/雾/霾/沙尘 → 多云，晴 → 晴；3xx/4xx 雨、5xx 雾霾沙尘、2xx 风、302/303/304 与 209–213 雷暴

## [8.51.0] - 2026-10-18

### 新增

- 天空天气：晴（默认）/ 多云 / 雨 / 雷暴，可在设置面板「天空天气」切换
  - 天气不另起配色，而是在时段配色之上做后处理：向中性阴云灰混合 + 整体压暗。所以"雨天的黄昏"仍是黄昏，只是沉下去、抽掉饱和度，不会切成另一套主题
  - 云量分档：每朵云带 `data-min-weather`，晴天 8 朵 → 多云 12 → 雨 17 → 雷暴 21（乌云压顶），纯 CSS 显隐，切天气不重建 DOM
  - 云色随天气变沉（`rgb(236) → 172 → 117 → 81`）、填充更厚实、地平线雾气更浓
  - 雨：独立 canvas 绘制斜风雨丝，雨滴池按最大雨势一次建好，绘制时按雨势取前 N 个；雨势平滑逼近，切天气不会突然出现/消失
  - 雷暴：随机间隔 2.4–7.2s 打闪，整屏白闪（两亮一暗的抽搐）+ 随机位置的分叉折线 + 云层被瞬间照亮；后台标签页不打闪
  - 日月与星星按天气递减可见度（阴雨天被云遮住）
- 首页：抬头区新增「已运行 602 天 04:26:07」，每秒跳动
  - 与页脚共用 `Utils.getSiteAgeParts()`，两处算法不会各写一份

### 变更

- 首页抬头区排版优化：时钟为绝对主体，下面一行等宽小字并置「日期 · 已运行时间」（竖线分隔，运行时间的数字提亮），站名缩小一档并加宽字距，欢迎语上方加一道细分隔线，把"站点信息"与"对你的问候"分成两层
- 首页间距：第三屏不再占满一整屏（改为 `clamp(300px, 38vh, 460px)`），"半空 → 一言 → 地面"首尾相接
  - 半空到一言的间距从约 925px 降到约 175px，一言到地面约 155px，两者同屏可见，才是"悬浮在地面上空"

## [8.50.1] - 2026-10-17

### 变更

- 首页天空屏：时间、日期、站名、欢迎语移到屏幕正中（上下留白对称，抬头区正好落在视口中点）
  - 顺序不变：时间（主）→ 日期 → 站名 → 欢迎语，整体居中排布
- 导航栏：默认收起 —— 以导航栏上边缘为界收缩成一条线贴于屏幕顶部（保留一点空位）
  - 向上翻展开、向下滚收回；方向判定有 8px 累计阈值，触控板惯性滚动不会来回开合
  - 悬停、键盘聚焦、移动菜单打开、点击那条线都会展开，避免"收着就点不到"
  - 桌面与移动两套高度分别兜底，展开时不会出现矮一截的错位
- 首页地面屏：一言与地面的空位收紧（整屏内容贴底），二者间距从近一屏降到约 68px

### 移除

- 首页：日期前的绿色状态点（`.live-dot` 及其脉冲动画）与"继续下滑"提示（`.sky-scroll-cue`）

## [8.50.0] - 2026-10-17

### 新增

- 地面：新增全局地平线组件（`src/js/ui/ground.ts` + `src/css/core/ground.css`），把页面分成「地面上」与「地面下」
  - 起伏的丘线剪影 + 简笔勾线的草丛，沿用云朵那套描边为主的手绘语言；地表到地下渐变，地下色同时作为页脚底色
  - 高度压在 `clamp(120px, 19vh, 190px)`，只做分隔不抢内容；插在 `#router-view` 与 `#footer-placeholder` 之间，所有页面共用
  - 地面上留 `#ground-slot` 插槽：首页注入全站快捷导航（7 枚胶囊，当前页高亮），离开首页自动清空
- 首页：改为「天空 / 半空 / 地面」三段式滚动叙事，每屏约一屏高（优先 `svh`）
  - 第一屏（天空）：左上角抬头区 —— 实时时钟为主（等宽细字重，含日期与跳动状态点）、站名次之、随时间变化的欢迎语再次，文字带 `--sky-text-shadow` 保证在任意天色下可读
  - 第二屏（半空）：统计数字条与文章/作品标签悬浮在半空中，毛玻璃面板轻微上下漂浮
  - 第三屏（地面）：UAPI 每日一言悬浮在地面上空，地面本体与导航在其下方
  - 再往下即地面之下：页脚改穿土层色（`.global-footer` 让出背景）

### 移除

- 首页：不再渲染双栏布局、个人信息卡片与 `.container` 大卡片（`sidebar-profile` / `main-content-area` / `home-hero` 相关模板与样式一并移除）；其余页面保持「地面上卡片、地面下页脚」不变

### 变更

- 天空：离地进度改以真正的地面元素（`#site-ground`）为基准 —— 地面一进视口底部就开始退场，滚到视口上部时云朵/星空/日月已淡干净；地面顶边坐标做了缓存，滚动时不再每帧回流

## [8.49.0] - 2026-10-17

### 新增

- 背景：渐变天空取代 Bing 壁纸（`src/js/ui/sky-backdrop.ts` + `src/css/core/sky-backdrop.css`）
  - 天色按一天 11 个关键帧连续插值：深夜 → 黎明 → 清晨 → 正午 → 午后 → 黄昏 → 夜晚，天顶到地平线三段渐变，黄昏与黎明天顶留蓝紫、地平线一侧烧出暖橙
  - 简笔云朵分远 / 中 / 近三层，描边为主、填充只给一点；滚动时按不同速度视差上浮，近层最快，并各自缓慢横向漂移
  - 夜晚叠加会闪烁的星空（canvas 绘制，随天色平滑淡入淡出），另有沿弧线东升西落的太阳与月亮，日出日落时贴着地平线
  - 越接近页脚，云朵、星空、日月逐级上浮淡出（按页脚实际高度计算"离地进度"），给之后要做的地面留出位置
  - 主题切换时按比例缩放天色而非向灰色混合，避免黄昏的橙红被搅成灰褐
  - 天空开启时正文容器与个人卡片微微透出天色（`body.has-sky`，约 9%），整页随时间染上冷暖，正文对比度不受影响
  - 遵循 `prefers-reduced-motion`：关闭漂移与视差，只保留静态配色
- 设置：新增「天空时间」下拉（自动 / 黎明 / 清晨 / 正午 / 午后 / 黄昏 / 夜晚，默认自动跟随真实时间，每分钟平滑推进）与「天空背景」总开关，面板内实时显示当前生效时段

### 变更

- 导航：页面切换改为「卡片只收缩和扩张、内容只做渐变」
  - 旧实现整块内容 `scale(0.92)` 淡出，缩放会把文字一起压扁，看着像整页被抽走；现在容器高度先收到约四成（并夹在 120–360px）再张开到新内容高度，期间内容单独淡出 / 淡入
  - 已滚动到页面中段时自动退化为纯渐变——文档变矮会让浏览器夹取滚动位置，那下跳动比动画本身更显眼
  - 减弱动效偏好下同样走纯渐变

### 移除

- 背景：Bing 壁纸相关实现（`CONFIG.BACKGROUND_IMAGES`、`showBackgroundImage()` / `applyRandomBackgroundImage()`、`#bg-image-overlay` 样式、设置面板的「背景图片」开关）全部移除，站点不再下载数百 KB 的 UHD 壁纸

## [8.48.1] - 2026-10-17

### 变更

- 更新 twikoo 版本（2.0.12 -> 2.0.15）

## [8.48.0] - 2026-10-04

### 新增

- contact：卡片与页脚联系区同步新增网易云音乐、MC百科两枚入口（现共 9 枚，两处顺序一致）
  - `neteasecloudmusic.svg` → `music.163.com/#/user/home?id=12237308704`，`mcmod.svg` → `center.mcmod.cn/844981/`
  - 蒙版图形收进 `core/components.css` 的具名类：以后加平台 = 加一行 `--icon` + 标记里写类名，页脚与卡片共用
- ui：卡片技术栈标签改为「SVG + 文字」9 枚（Java / Python / HTML5 / JavaScript / TypeScript / Git / Vite / Scratch / CSS）
  - 图形走 `--icon`、品牌色走 `--icon-color`，蒙版本体复用 core 的 `.svg-icon`，胶囊结构与 hover 上浮动效不变
  - 配色按浅暗两种底都取可读值：JavaScript 用暗金 `#C9A227`（品牌黄 `#F7DF1E` 在浅色胶囊上糊成一片）
  - hover 反色时图标改跟随 `currentColor`，暗色主题下文字是深色也不会露馅
  - 绘画 / 轮滑 / Minecraft 无对应图标，保留为纯文字胶囊
- footer：开源致谢补三条图标素材来源，栏目标题改为「代码与图标素材来源」
  - `javascript.svg` → [MIT](https://spdx.org/licenses/MIT)、`git.svg` → [CC BY 3.0](https://spdx.org/licenses/CC-BY-3.0)、其余单色图标 → [Simple Icons](https://simpleicons.org/)（[CC0 1.0 Universal](https://github.com/simple-icons/simple-icons/blob/develop/LICENSE.md)），每条前面带一枚 0.95em 的蒙版图标

### 修复

- assets：`mcmod.svg` 补 `viewBox="0 0 1536 1536"` —— 没有 viewBox 的 SVG 当蒙版/图片使用时不会跟随容器缩放，在 16px 图标位上只会露出左上角一小块

## [8.47.3] - 2026-10-04

### 变更

- ui：个人信息卡片改为「身份档案卡」——摘要与出口，不再夹在关于页与页脚之间两头不靠
  - 正文那段自嘲长文换成 5 行 `.profile-info-item` 档案（在读学校 / 时区 / MBTI / 文章·作品数 / 建站日期）；该行样式本就写在 `layout.css`，此前只是被一段纯文字占着
  - 文章与作品数由 `dataService.getStatistics()` 填充，与页脚数据区同源同缓存；已知数字先同步出图，SPA 跳转时占位符不再闪现
  - 社交区补齐 CurseForge / Modrinth，与页脚 7 枚对齐；36 → 32px、间距 12 → 8px，侧栏最大宽 340px 时可单行
  - 底部新增「关于我 →」「留言板 →」两个出口，卡片由此成为关于页与页脚的索引，完整内容仍留在原处
  - SVG 蒙版图标基类上移到 `core/components.css`，页脚与卡片共用一份，颜色交给 `currentColor`（页脚取主题色，卡片跟随按钮前景色以便 hover 反白）
  - 原自嘲文案挪到关于页「个人简介」，那里原本正好写着「还没想好呢」

## [8.47.2] - 2026-10-04

### 新增

- footer：联系区新增 CurseForge 与 Modrinth 两个入口
  - 分别指向 `https://www.curseforge.com/members/gaoxinyang/projects` 与 `https://modrinth.com/user/GaoXinyang`
  - Font Awesome 未收录此二枚图标，改用 `src/assets/svg/curseforge.svg` / `modrinth.svg` 作 CSS 蒙版着色，尺寸、主题色与悬停动效同相邻 `<i>` 图标保持一致

### 变更

- works：作品卡片的归档提示改为右上角 45° 浅红横条「已归档」
  - 原先的胶囊标签（已归档 · 不再维护）由卡片内容区移出，改为压在右上角角平分线上的横条，两端由卡片圆角裁切（`.list-item.has-archived` 增加 `overflow: hidden`）
  - 选择器带上 `.list-item.has-archived` 以盖过 `.list-item.has-cover > *` 的 `position: relative`（同特异性后写者胜），带封面的归档卡片才会保持绝对定位
  - 构建期 SSR（`builder/generators/aggregated.py`）与前端渲染（`search-render.ts`）两处标记同源更新，鼠标悬停仍保留 `该作品已归档，不再维护` 提示

## [8.47.1] - 2026-10-04

### 移除

- 移除 Microsoft Clarity 行为统计集成
 - 删除 `js/core/clarity.ts`（Clarity 项目 ID `wnxwo9anpg` 的注入片段与 `window.clarity` 队列占位），`app-initializer` 相应删去初始化调用与 SPA 导航时的页面视图上报
 - 该第三方此前在未取得任何同意的情况下即加载，直接移除比补一层同意弹窗更彻底
 - 隐私政策的第三方服务列表撤下 Clarity 卡片；README 的技术栈表、目录树、架构图、模块职责表、启动阶段说明与第三方选型表共 6 处同步移除

## [8.47.0] - 2026-10-03

### 新增

- seo：构建期统一注入 canonical / Open Graph / Twitter Card / JSON-LD / RSS 自动发现
 - builder: 新增 `seo.py`（`seo_head_tags` / `json_ld_webpage`），文章页、文章与作品列表页、友链页共用同一套标签生成
 - templates: 7 个静态模板补齐上述标签；关于 / 留言板 / 时间线 / 文章 / 作品 / 友链六个一级页补上缺失的 meta description
 - 中文文件名在 canonical 与 sitemap 中统一百分号编码，两者形态一致
- sw：新增离线降级页 `/offline.html` —— 此前 Service Worker 预缓存与回退指向的地址从未被生成（线上 404），离线兜底一直是死代码；新页面自包含内联样式，离线时无需请求任何外部资源
- build：新增 `SITE_URL` 单点（`builder/common.py`），RSS、sitemap、robots、友链信息卡与静态模板共用；`src/public` 下的 `.html` / `.txt` / `.xml` 支持 `{{SITE_URL}}` 占位符，将来换域名只改一处
- ci：新增质量门禁与产物冒烟断言
 - typecheck: `tsconfig.json` 纳入版本库并从 `.gitignore` 移除，`tsc --noEmit` strict 全量校验（首次运行即暴露 35 个历史错误，已全部修完）
 - lint: biome（TS/JS 正确性规则）与 ruff（`builder/` 与 `run.py`）；另提供 `npm run check` 一条命令串行跑完四条门禁
 - smoke: 校验 17 个关键产物、robots 含绝对 Sitemap 地址、sitemap 不含 404 页面、index 含 OG 与 canonical、favicon 体积上限；`pull_request` 同样触发门禁但不部署
- css：core 四件套（variables / base / layout / components）按序合并为 `/css/core.css`，首页 CSS 请求 7 → 4、文章页 9 → 5；单文件照常产出，外部引用不受影响
- a11y：加载遮罩支持键盘关闭（Enter / Space / Escape），更新提示态设 `role="dialog"` 与 `aria-modal`
- repo：新增 `.gitattributes` 固定行尾（此前 42 个 CRLF / 3 个 LF 混用），biome formatter 统一 45 个源文件的格式

### 变更

- theme：浅色主题强调色 `#b45b63` → `#ab4f57`
 - 正文链接与加粗的对比度 4.10 → 4.75（WCAG AA 正文需 4.5），白色背景上 5.27；暗色主题本就达标，未改动
 - 新增 `--accent-hover` 令牌承载文字 hover（浅色取 accent-dark 5.51，暗色沿用原 accent-light 6.03），33 处硬编码旧色值同步更新；统计图表调色板首色跟随
- a11y：焦点指示由 18% 透明度光晕（对浅底 1.24，WCAG 1.4.11 需 3）改为 2px 实线 outline，并移除 10 处 `outline: none` 对全局焦点环的覆盖
- perf：KaTeX 改为按需注入 —— 在转换前的 Markdown 源上判定是否含公式（先剔除围栏 / 缩进 / 行内代码，避免把 PHP 的 `$var` 当成公式），全站仅 1 篇真含公式，20 篇中 19 篇不再加载三件套（约省 300KB / 页）
- sw：静态资源缓存策略 Cache First → Stale-While-Revalidate，`CACHE_VERSION` v6 → v7
 - 产物不带内容哈希，Cache First 会把访客锁死在首次缓存的 JS / CSS 上，只能靠手动改版本号强刷
- build：sitemap 排除指向 404 的 `/settings/`、补上遗漏的 `/privacy/`、排除 README 构建文档，priority 分层（首页 1.0 / 频道 0.8 / 文章 0.6），中文 URL 百分号编码
- types：四套并行的同构类型定义归一到 `types/data.ts` 唯一真源
 - core: `WorkItem` / `ArticleItem` / `WorksData` / `ArticlesData` 改为 re-export，既有导入路径不变
 - timeline: `BaseItem` 加两个空扩展 `Article` / `Work`、以及与 `VersionEntry` 同构的 `Version` / `Change` 全部改为别名
 - stats: `chart-registry` 的 `StatisticsData` / `ArticleItem` / `CodeAnalysisData` 改为引用；`site-state` 三个从未使用的 interface 移除
- ui：外链确认弹窗倒计时 6 → 3 秒，关闭按钮默认显示
 - Chrome 的瞬时用户激活只保留 5 秒，原「入场 650ms + 6 秒倒计时」的自动 `window.open` 必被弹窗拦截，表现为倒计时归零却毫无反应
 - 弹窗被拦截时降级为当前标签页导航，不再静默失败
- works：Google Fonts 改为 `media="print" onload` 非阻塞加载（国内访问不到，同步引用会阻塞渲染到超时）；Font Awesome 统一到 6.5.0（原有 6.0.0-beta3 / 6.0.0 / 6.4.0 / 6.5.0 四版并存）；《周总理，你在哪里》页面移除已失效（http / https 均 403）的背景图并以渐变兜底
- README：同步版本漂移（TypeScript 6.0.3 → 7.0.2、Vite 8.1.1 → 8.3.0、Twikoo 1.7.22 → 2.0.12），修正 `page-utils.ts` → `page-runtime.ts`、`standalone/404.ts` → `pages/404.ts`，补充质量门禁章节

### 修复

- 文章与 README 的目录不再把围栏代码块里的 `#` 注释、示例当作标题：此前它们会混进目录条目，并让其后所有真实标题的锚点错位
- ui: 自定义光标 `refresh()` 从未生效 —— 方法内解构的 `this.dot` / `this.ring` 并不存在（实际字段是私有 `#dot` / `#ring`），解构恒得 `undefined` 后在下一行早退
- ui: 加载遮罩在无 JS 或 JS 报错时是全屏黑屏，唯一的 noscript 提示还被遮罩自身的 `z-index: 999999` 盖住
 - 7 个整页模板各加 `<noscript>` 遮罩样式；noscript 横幅 z-index 提到 1000001
 - 遮罩新增单请求 6 秒超时与整体 8 秒硬兜底，弱网不再永久黑屏；`dismiss()` 幂等，点击 / 键盘 / 超时多方竞争只生效一次
 - 硬超时在进入「等待用户确认」态时解除，不会把用户正在读的更新提示强行关掉
- seo: favicon 由 205,086 字节（单条目 256×256 未压缩 BMP、无 alpha 通道）压缩到 10,254 字节，并在 head 显式声明 `rel="icon"`，不再让每个页面白付约 200KB
- build: 单篇 Markdown 解析失败只记一行日志后继续，CI 绿灯发布缺文章的站点
 - 收集失败列表并在**写入 articles.json 之前**抛出，避免增量缓存把「这些文章本来就不存在」固化；`--no-strict` 仍可宽容继续
- build: `_run_vite` 的 900 秒超时形同虚设 —— 读流无超时，`TimeoutExpired` 后 `Popen.__exit__` 仍会阻塞等待；改为读流独立线程 + 超时先 `proc.kill()` 再回收
- build: 删除源文件后 HTML 永久残留并继续被部署，隐藏标签来回切换会在 `articles/` 与 `articles/.hidden/` 各留一份；新增陈旧产物清理
- articles: README 被渲染成「未命名文章」—— 标题在 HTML 写盘之后才被改写，列表与页面标题对不上；改为写盘前确定
- articles: 「markdown 渲染测试」（作者含 DEEPSEEK-V3）对外可访问并以 0.9 的 priority 进入站点地图；打上隐藏标签走 noindex 通道
- fetch: 数据请求无超时、对 404 也无退避连打 2 次、`clearCache()` 连在途 Promise 一起清掉导致重复请求
 - `data-service` 统一 10 秒超时；router 加 12 秒超时与 `HttpStatusError`（4xx 不重试），重试改为 300ms 起的指数退避
- fetch: `page-runtime` 绕过 `dataService` 裸 fetch statistics.json，首屏同一份数据被请求两次
- a11y: 首页 `main` 上的 `aria-live` 让读屏每秒播报一次实时时钟；时钟加 `aria-hidden`，内层第二个 `<main>`（HTML 非法）降级为 `<section>`
- timeline: `<head>` 内同步加载 marked 阻塞页面解析（同页的 Font Awesome 已是 defer），补上 `defer`
- frontend: window 扩展（`fetchAndReplaceContent` / `scrollRevealInstance` / `APlayer` 等）无类型声明，只能靠 `(window as any)` 绕过；新建 `types/globals.d.ts` 统一收口，此前散落在 6 个文件的 `declare global` 一并收敛

## [8.46.0] - 2026-10-02

### 变更

- 网站更新日志更名为 `CHANGELOG.md` 并移动到仓库根目录，整体改写为 [Keep a Changelog 1.1.0](https://keepachangelog.com/zh-CN/1.1.0/) 格式：版本标题改为 `## [x.y.z] - YYYY-MM-DD`，条目按变动类型小节分组，文件头部新增 `[Unreleased]` 区块与变动类型说明
- 构建系统改为从仓库根目录读取 `CHANGELOG.md`：解析器按 `### 新增 / 变更 / 弃用 / 移除 / 修复 / 安全` 小节生成条目类型，`type` 由 Conventional Commits 前缀（`feat` / `fix` / …）变为中文小节名；该文件随静态资源规则原样发布到站点根
- 时间线的变更类型徽标按新的中文类型着色，同时保留对旧格式分片（`feat` / `fix` 等）的兼容

### 修复

- 若干缩进书写或缺少日期的版本块（v7.8.7、v7.0.0、v6.0.0-dev1~6、v4.2.0、v4.0.0、v3.0.0、v8.12.0-DEV.1/2）此前被并入相邻版本的描述，现在作为独立版本参与时间线与更新提示
- v6.0.0-dev1~3 的日期误写为 2024 年，已更正为 2026 年；重复的 `2025-10-22` 旧日志合并为一条

## [8.45.7] - 2026-09-30

### 变更

- 更新 twikoo 版本（2.0.9 -> 2.0.12）

## [8.45.6] - 2026-09-27

### 新增

- 支持点击页脚数据区打开统计页

### 修复

- 页脚数据区卡片中的图标显示完全不透明

## [8.45.5] - 2026-09-27

### 修复

- 首页 UAPI 的随机一言未工作

## [8.45.4] - 2026-09-27

### 修复

- frontend：修复外链拦截与跳转弹窗的一系列缺陷
 - jump-dialog: `querySelector('.avatar-img, .avatar-placeholder')` 只返回文档顺序的第一个元素，友链卡片里占位 div 排在 img 前面，头像照片被整段丢弃，弹窗永远只显示首字母；改为按选择器声明顺序逐个尝试，并跳过已隐藏 / 加载失败的候选
 - jump-dialog: 照片加载失败时才切换到首字母占位（占位默认行内隐藏），不再做「照片压在占位之上」的叠层——叠层缺样式时会变成上下各半、两边都看不全
 - jump-dialog: 原来先 `preventDefault()` 再校验字段，缺少 name 时直接 return，点击被吞掉、链接再也打不开；改为校验通过后才拦截，且 name 缺失时回退到主机名
 - ui-effects: 外链弹窗此前完全不传照片，链接内的头像 / 封面无法显示；现在会带上链接里可用的图片，并从锚点位置放大展开
 - ui-effects: 中键与 Ctrl / Cmd / Shift / Alt 组合点击不再被拦截（本意是新标签页打开），下载链接（`download`）同样放行
 - ui-effects: 弹窗标题不再直接取 `anchor.textContent`（图片链接拿不到名字、卡片链接会把整段描述塞进标题），改为 `data-jump-name` > `title` / `aria-label` > 卡片标题 > 图片 alt > 截断文本 > 主机名
 - ui-effects: 已被 `bindJumpTriggers` 接管的触发器会打上 `data-jump-bound`，替代原先从不生效的 `[data-friend-link="true"]` 判断，避免同一张卡片弹两次

## [8.45.3] - 2026-09-27

### 变更

- works：非归档作品统一目录结构与资源命名
- README 补充作品目录约定（文件命名、外链方式、编码要求）

## [8.45.2] - 2026-09-26

### 修复

- 修复无刷新导航不支持浏览器前进和后退

## [8.45.1] - 2026-09-26

### 变更

- footer：数据卡片右下角的装饰图标改为半透明（0.45，悬停 0.68），并抽出 `--footer-stat-icon-opacity` / `--footer-stat-icon-opacity-hover` 两个变量便于调整

### 修复

- footer：修复页脚“今日访问 / 累计访问”始终显示 0、趋势图一直转圈
 - router: 页脚由 fetch + innerHTML 注入，浏览器不会执行 innerHTML 写入的 `<script>`，fakeicp widget.js 从未运行；新增 reviveInjectedScripts() 按原属性重建脚本节点后替换占位节点，挂件得以正常拉取数据
 - router: 重建时保留 `data-site` / `data-target`，widget.js 仍可通过 document.currentScript 找到 `#footer-stats-widget` 容器

## [8.45.0] - 2026-09-26

### 新增

- articles：文章 frontmatter 新增可选字段 `cover`，填写后作为列表项背景图显示
- works：作品 `metadata.json` 新增可选字段 `cover`（卡片背景）与 `archived`（卡片右上角标记“已归档 · 不再维护”）

### 变更

- list：文章列表项的发布日期 / 更新日期并入元信息行（作者 · 字数 · 阅读时长 · 发布于 · 更新于），圆点分隔、窄屏自动换行，移除 `.article-dates-top-right`
 - common: 新增 `UNKNOWN_DATE_TEXT` 与 `is_known_date()`，缺失日期整块省略，作品卡片同理不再渲染“未指定日期”
- README 数据格式规范补充 `cover` / `archived` 字段说明

### 修复

- articles：修复文章列表所有条目都显示“发布于 未指定日期”
 - common: `format_date()` 的 strftime 漏了“月”字（`%Y年%m%d日`），`format_date_iso()` 无法反向解析，日期被统一降级成占位值，并随哈希缓存长期固化在 articles.json 里
 - input_loader: 日期改为先归一化成 ISO 再转展示格式，不再做「格式化 → 反解析」往返；缓存复用时若旧记录日期为占位值则重新解析，无需 `--force` 即可自愈

## [8.44.1] - 2026-09-26

### 变更

- 优化一些CSS

## [8.44.0] - 2026-09-26

### 新增

- 更新日志分片以减少每次加载的更新日志json大小

### 变更

- FA Kit 移入 `<head>` 并添加 defer

## [8.43.0] - 2026-09-26

### 变更

- frontend：消除滚动与导航期的重复计算与重复下载
 - article: 标题集合、TOC 条目、文档可滚动区间改为缓存，滚动回调不再每帧 querySelectorAll + getBoundingClientRect 全量扫描
 - article: 高亮项与进度百分比未变化时跳过 DOM 写入，滚动时绝大多数帧不再触碰样式
 - page-runtime: 拆出 showBackgroundImage()，已下载过壁纸时只恢复显示 —— 原来每次 SPA 导航都走 force 分支重新下载一张 Bing UHD 壁纸
 - mouse-effects: 守护用的 MutationObserver 收敛为只观察 body 直接子节点，不再监听整个 documentElement 子树
 - friends-manager: 页面不可见时跳过随机排序，避免后台标签页反复 replaceChildren 重排与头像重解码
 - page-runtime: 站点年龄计时器在 document.hidden 时暂停，回到前台立即补算
- frontend：收敛重复实现并补齐类型与异常兜底
 - core: 新增 safeSession / safeLocal 封装，全站 sessionStorage / localStorage 读写统一走它，无痕模式与配额超限不再抛异常中断流程
 - types/data: 补齐 search-render 引用的 Item 类型（此前该类型并不存在，实际退化为隐式 any），并移除相关的 (a as any) 断言
 - twikoo-manager / clarity: 两个 .ts 文件此前是纯 JS，补全参数类型与 window 全局声明
 - settings: 新增 getNumberSetting() 替换 getSetting(...) as number 的假类型（实际拿到的是字符串 "110"）；清理存储相关的函数补齐 try/catch
 - core: CONFIG.EXTERNAL_WHITELIST 与 ui-effects 的私有副本合并为唯一来源，合并时补回 travellings.cn 等此前遗漏的域名
 - image-manager: IS_DEV 改为复用 core 的实现，不再自己判断 hostname
 - router: stale 导航已插入的样式 / 脚本依旧登记到 activeStyleIds，否则下次 unload() 找不到它们，会永久泄漏在 head 中
 - router: 目标页已有在途请求时不再 abort 上一个控制器，否则会取消掉自己正要复用的 Promise
 - core: validateData 的 undefined > 0 改为显式判空；PerformanceMonitor 指标数组改为只保留最近 50 条
 - button-manager: 返回顶部阈值改为每次计算，窗口高度变化后不再沿用初始化时的旧值

### 修复

- frontend：修复多处影响正常使用与资源回收的缺陷
 - site-state: registerServiceWorker() 改为按 document.readyState 判定，原来无条件挂在 window load 上，而调用时 load 早已触发，生产环境 Service Worker 从未注册成功
 - article: 目录点击写入完整 HistoryState，原来的 pushState(null) 会让 router 的 popstate 走到 location.reload()，点目录后按返回键变成整页刷新
 - article: unmount() 恢复 body 的 overflow，侧边栏开启状态下做 SPA 导航会让新页面滚动永久锁死
 - image-manager: 图片被 a[href] 包裹时不再劫持点击，capture 阶段的 preventDefault + stopPropagation 会整条吞掉事件，导致外链确认弹窗与 SPA 导航失效
 - search-render: 新增 pickItems() 安全取列表，避免字段缺失时 [...data.works] 抛 TypeError；四处 handleSearch() 统一改走带 catch 的 runSearch()
 - stats-manager: Chart.js 加载失败不再 reject 中断 init()，改为布尔降级 + 10s 超时兜底，统计页不再静默空白
 - about: ResizeObserver 降级分支的 window resize 监听改由 DisposableStack 托管，页面销毁后不再持续触发里程碑重排
 - loading-overlay: 更新态的 3s 淡出定时器保存句柄，用户提前点击关闭时清理；点击监听改为幂等绑定
 - tooltip: hide() 的 4 段接力 setTimeout 登记到 hideAnimTimers，destroy() 与 hideImmediate() 现在能真正清掉它们
 - home-manager: 名言请求的 6s 超时定时器在 race 结束后清理；initHomePage() 改为 await init()，不再留下未处理的 Promise 拒绝

## [8.42.0] - 2026-09-26

### 变更

- builder：非构建资源改为声明式统一管理
 - 新增 static_assets.py：所有“原样复制”的资源由 AssetRule 声明（目录 / glob / 单文件），构建流程不再散落 shutil.copytree 与手工单文件复制
 - src/copy 更名为 src/public：站点根文件（favicon、robots、域名验证）放进即发布，无需改代码
 - src/assets/*.json 自动发布到 dist/json/，新增友链数据 / 主题色不再需要手写复制逻辑
 - 同步改为内容寻址增量复制（size + mtime / 哈希比对），未变化文件不重复写盘；默认排除 .git 等元数据
 - 前端哈希由静态资源规则自动派生，新增规则无需再维护哈希清单
 - friend_colors: 头像抓取失败时保留已有颜色，不再把已缓存的主题色“降级”为灰色
 - ci: 构建前校验 src/assets/friend_colors.json 缓存（缺失即失败），并用 actions/cache 复用头像字节，减少重复网络请求

## [8.41.1] - 2026-09-26

### 变更

- 在导航栏和页脚添加 GaoXinYang.svg 及动画

## [8.41.0] - 2026-09-26

### 变更

- builder：现代化构建系统并修复增量与跨平台缺陷
 - common: 移除 import 期创建目录的副作用，哈希升级为 BLAKE2b，产物统一 LF 换行，日志支持 NO_COLOR / CI
 - config: 新增 BuildConfig 统一承载 force / clean / skip_frontend / offline / strict / parallel 等开关
 - engine: 新增 BuildReport 汇总结果，--clean 清空 dist；修复聚合生成器 frontend_hash 未落盘导致每次都触发 Vite 的问题
 - aggregated: Vite 调用跨平台（npm.cmd + 引号转义）且失败默认中止构建，CSS 并行压缩且内容未变不重写
 - friend_colors: 头像抓取改为带重试的连接池 + 并发，失败降级为默认色，支持 --offline 离线模式
 - frontend: vite.config.mts 基于自身位置解析路径，补全 dev / preview 构建参数；package.json 增加 engines
 - ci: 工作流拆分为 build / deploy 两个作业，版本改用 .python-version / .nvmrc，去掉 --force 改用 --ci 严格模式

## [8.40.0] - 2026-09-26

### 新增

- 添加了一个 SVG 绘制动画组件

## [8.39.3] - 2026-09-26

### 新增

- 在页脚添加开源致谢

## [8.39.2] - 2026-09-25

### 变更

- 重写 github-contrib-graph 样式和 tooltip 使其适配网站

## [8.39.1] - 2026-09-25

### 变更

- 优化 tooltip 切换动画

## [8.39.0] - 2026-09-25

### 变更

- 重写关于页

## [8.38.2] - 2026-09-25

### 变更

- 移除页脚没什么作用的探索板块并替换为版权信息

## [8.38.1] - 2026-09-25

### 变更

- 简洁化隐私政策和404页

## [8.38.0] - 2026-09-25

### 新增

- image-viewer：新增 FLIP 打开/关闭动画并优化查看器性能

## [8.37.4] - 2026-09-24

### 变更

- mouse-effects：重构自定义光标以对齐 cursor-fx 3.0.0 并优化性能

## [8.37.3] - 2026-09-24

### 变更

- 更新 twikoo 版本（1.7.24 -> 2.0.9）并适配相应的类名变化
 - JS 大小减少约 20Kb
 - CSS 大小减少约 8Kb

## [8.37.2] - 2026-09-19

### 修复

- 计算最后更新时间未把代码更新计入

## [8.37.1] - 2026-09-19

### 新增

- 将网站页脚的流量计数显示从 [Vercount](https://www.vercount.one) 改为 [FakeICP](https://fakeicp.top)

### 变更

- 美化页脚布局

## [8.37.0] - 2026-09-19

### 变更

- 重构加载覆盖层，优化动画和布局

## [8.36.2] - 2026-09-18

### 变更

- 更新 twikoo 版本（1.7.22 -> 1.7.24）

### 修复

- 修复 theme-controller.ts 未导入 Utils 导致生产环境无法进入网站的 BUG

## [8.36.1] - 2026-09-12

### 变更

- 提升依赖版本
 - typescript 6.0.3 -> 7.0.2
 - vite 8.1.1 -> 8.3.0
 - vite.config.ts -> vite.config.mts

## [8.36.0] - 2026-09-12

### 变更

- 收拢初始化流程并统一工具函数与数据服务
 - 所有模块初始化统一由 AppInitializer 编排，移除各文件末尾的 DOMContentLoaded / ajax:navigation 自动初始化副作用
 - 导航后刷新集中到 AppInitializer.initNavigationHandlers()，各模块改用 onNavigation 订阅，不再裸用 addEventListener
 - 删除 page-utils.ts，工具函数收敛至 core.Utils，运行时行为迁至新建 page-runtime.ts
 - data-service 泛型化 + 类型化，新增 types/data.ts 领域类型
 - about 页改为 PageBase 子类；friends 页移除单例与工厂
 - settings / personal-card / button-manager / site-state / timeline 移除自动初始化与导航订阅

## [8.35.2] - 2026-09-12

### 变更

- builder：现代化构建引擎并修复并行与增量缺陷
 - engine: 引入 Kahn 拓扑排序分层执行，同批并行、跨批串行
 - engine: state 写入加锁，消除并行竞态；失败不再 break 让批内任务跑完
 - engine: 异常输出完整 traceback，新增 dry-run 预览执行计划
 - base: 新增 dependencies / timeout 属性，update_state 改为 build_state_entry
 - run: 修复 --no-parallel 导致 parallel 恒为 False 的 bug，暴露 --dry-run
 - aggregated: 声明依赖 friend_colors，保证复制时序
 - aggregated: npm 缺失或 Vite 失败时不再回退复制 .ts、不中断构建，仅报错
 - friend_colors: 移除重复的模块 docstring，简化颜色选择逻辑

## [8.35.1] - 2026-09-12

### 变更

- 消除全局依赖与循环依赖，统一类型与接口
 - 移除 `as any` / `declare const window: any`，为 Chart.js 与 `__currentPageManager` 补全类型化全局声明
 - `list-events` 与 `home-manager` 直接 `import { fetchAndReplaceContent }`，不再依赖 `window.fetchAndReplaceContent`
 - `PageManagerRegistry` 支持 `RegExp` 匹配页面路径，移除 `/articles/<slug>` 硬编码分支
 - 将 `initNavigation` / `initMobileMenuToggle` 迁入 `navbar-manager`，解除其与 `router` 的循环依赖
 - 统一主题存储键到 `CONFIG.STORAGE_KEYS.THEME_MODE`，消除散落硬编码
 - `TimelineManager` 暴露 `setRefreshCallback` setter，替代外部 `manager['refreshCallback']` bracket 访问

## [8.35.0] - 2026-09-12

### 变更

- core：统一工具函数与导航事件，消除重复实现
 - 在 Utils 中收敛 getTags、parseArticleDate、parseArticleTimestamp、isSameOrigin、renderTags 等公共方法
 - 新增顶层导出 escapeHtml、getTags、parseArticleDate、renderTags、isSameOrigin，方便按需引入
 - 删除 search-render、timeline、charts、loading-overlay-manager 等模块中的本地重复实现
 - 统一 isDev 判定，复用 core 导出的 IS_DEV
 - 新增 onNavigation / dispatchNavigation 集中管理 ajax:navigation 事件订阅，替代散落的独立监听
 - personal-card 移除模块内自动初始化，改由编排器或 onNavigation 统一调度
 - initUIEffects 复用 core.scheduleIdle，移除本地 idle 降级逻辑

## [8.34.0] - 2026-09-12

### 变更

- 初始化/清理/设置/主题/单例 五项统一重构
 - refactor(core): 拆分 AppInitializer.start() 为四阶段，抽出 scheduleIdle
 - refactor(pages): PageBase 统一 DisposableStack，迁移 6 个页面管理器
 - refactor(settings): 收敛 STORAGE_KEYS 与 isEnabled，删除重复实现
 - refactor(theme): 统一走 themeController.onChange，事件保留为兼容层
 - refactor(data): 移除 DataService.getInstance()，收敛到 dataService 单例
 - fix(router): 修复文章详情分支对 initArticlePage() Promise 的误用

## [8.33.1] - 2026-09-12

### 变更

- 更新 twikoo 版本（1.7.20 -> 1.7.22）

## [8.33.0] - 2026-09-12

### 变更

- stats：图表逻辑迁移至注册表
 - 新增 js/pages/stats/chart-registry.ts（类型 + 注册接口）
 - 新增 js/pages/stats/charts.ts（8 个图表注册与渲染纯函数）
 - 重写 js/pages/stats-manager.ts，移除 8 个 renderXxxChart 方法
 - 单图表渲染异常隔离，避免整页失败
- data：SW 与 DataService 缓存职责分离，移除 localStorage 层
 - BREAKING CHANGE:
  - DataService 不再写入 localStorage，
  - FetchOptions.useStorage 字段已移除。
 - sw.js：删除 stripCacheBusting，新增 forceRefresh 分支，缓存版本升至 v6
 - data-service.ts：仅保留内存缓存 + 并发去重，移除 ?t= 时间戳
 - search-render.ts：DataManager.useCache 语义对齐 forceRefresh
 - settings.ts：clearSWCacheAndReload 同步清空内存缓存
- search：移除 searchWorker，改为同步过滤排序
 - 删除 js/data/searchWorker.ts
 - search-render.ts：内联 filterAndSort / sortByField / parseDateString
 - 移除 Worker 通信开销与 5s 超时兜底
 - 保留 renderToken 竞态保护与分批渲染
 - 这显著增加了文章和作品列表的加载，也顺带修复了加载这些列表是的闪烁问题

## [8.32.0] - 2026-09-12

### 变更

- 抽取 theme-controller 与 modal-base，引入 DisposableStack 和 ScrollDispatcher
 - 新增 /js/core/theme-controller.ts：集中管理主题模式（auto/light/dark），迁移旧存储键，统一派发 themeChanged 事件，替换 app-initializer、theme.ts、settings.ts、404.ts 中的重复逻辑
 - 新增 /js/core/modal-base.ts：提供模态框通用生命周期（遮罩、Esc、点击遮罩关闭、入场/退场动画），detail-dialog 和 jump-dialog 基于它重构，消除重复的关闭与动画代码
 - 新增 /js/core/disposable-stack.ts：集中管理事件监听、定时器、Observer 的释放，避免手动维护 cleanupFns 数组
 - 新增 /js/core/scroll-dispatcher.ts：全局单例滚动事件分发，rAF 节流，多订阅者共享，替代 article.ts、button-manager.ts 中多处独立 scroll 监听
 - 改造 article.ts、button-manager.ts：使用 DisposableStack 清理资源，使用 ScrollDispatcher 监听滚动，删除冗余 handler 字段与手动清理逻辑
 - 改造 detail-dialog.ts、jump-dialog.ts：基于 modal-base 重构，保留原有交互细节（锚点动画、倒计时、点击跳转）
 - 改造 app-initializer.ts、theme.ts、settings.ts、404.ts：移除重复主题初始化，统一调用 themeController

## [8.31.0] - 2026-09-12

### 变更

- 统一工具函数、修复缺陷、移除冗余
 - 统一 escapeHtml 至 Utils.escapeHtml，删除 detail-dialog、image-viewer、jump-dialog、404、home-manager、search-render 等文件中的重复实现
 - 修复 initNavbar 返回类型，使 app-initializer 能正确调用 playEntranceAnimation，恢复导航栏入场动画
 - 在 CONFIG 中新增 BREAKPOINTS，统一移动端断点判断（navbar-manager、article、button-manager 等）
 - 修复 DataService.warmup 中 this 指向错误（误用 getInstance）
 - 简化 StorageController，移除 Cookie 同意相关逻辑；同步简化 clarity.ts 和 app-initializer.ts 中的同意处理
 - 删除未使用的私有方法（article.ts 的 escapeHtml）和冗余导入

## [8.30.3] - 2026-09-11

### 变更

- timeline：时间线改为按日期卡片分组展示
 - 将原“一条内容一张卡片”改为按 年/月/日 分组，同一天内容合并为一张日期卡片
 - 文章与作品在日期卡片内以子卡片形式展示
 - 版本改为在日期卡片底部以胶囊形式排列，按版本号倒序（新版本在前）
 - 点击版本胶囊可在日期卡片底部展开详情，同一卡片同时只显示一个版本详情
 - 同步调整 timeline.css 样式以适配新的卡片结构

## [8.30.2] - 2026-09-06

### 变更

- 在页脚新增由 custom-icon-badges.demolab.com 提供的 Badge 图片

## [8.30.1] - 2026-08-29

### 新增

- 优化友链颜色提取算法，避免极端颜色
 - 引入 HSV 色彩空间过滤机制，排除亮度 < 0.15 或 > 0.85、饱和度 < 0.20 的颜色
 - 在有效候选中按“频次 × 饱和度系数”评分，优先选择辨识度高且适中的颜色
 - 若无可接受颜色，依次尝试亮度适中的颜色、频次最高的颜色，最后返回 None 并由上层使用默认灰色 (200,200,200)
 - 解决了头像背景为白/黑时主色被误取为纯白/纯黑的问题，使友链卡片颜色更丰富且视觉友好

## [8.30.0] - 2026-08-29

### 新增

- 将很多直接调用 `localStorage` 的代码改为统一使用 `storageController`

### 修复

- 修复 `CookieConsentManager` 并未被实例化导致 `storageController` 一直处于禁用状态，导致所有 `setItem` 被忽略，`getItem` 返回 `null` 的 BUG
 - 此修复也连带将欢迎覆盖层的一系列关于存储的问题给修复了（包括一段时间内刷新网页会再次显示覆盖层的问题）

## [8.29.1] - 2026-08-29

### 变更

- 跳转欢迎覆盖层的更新日志显示，现在看起来更美观清楚了，排序改为又新到旧

### 修复

- 修复上个版本设置面板打开就刷新背景图，以及一些设置写入读写问题

## [8.29.0] - 2026-08-29

### 新增

- 添加更多设置功能并优化设置面板布局

## [8.28.1] - 2026-08-29

### 变更

- 在友链页完善我的网站信息，优化一些 tooltip 的显示

### 修复

- 修复友链复制信息中含多余空格的 BUG

## [8.28.0] - 2026-08-29

### 新增

- 使 APlayer 适配网站主题，支持拖拽、顺序折叠动画

## [8.27.3] - 2026-08-28

### 修复

- 彻底修复 tooltip 文本测量误差导致显示时可能出现一个字符被迫换行超出背景的情况

## [8.27.2] - 2026-08-28

### 修复

- 移除多余的 friends-manager 全局调用

## [8.27.1] - 2026-08-27

### 变更

- 优化友链 `本站用到的工具和服务` 板块

### 修复

- ~~修复 tooltip 文本测量误差导致显示时可能出现一个字符被迫换行超出背景的情况~~（实际上这次修复几乎没有解决此问题——来自2026年8月28日）

## [8.27.0] - 2026-08-27

### 新增

- 新增 tooltip

### 变更

- 使用 tooltip 精简设置面板文字

## [8.26.10] - 2026-08-27

### 变更

- 删除友链页冗余部分，优化文本

## [8.26.9] - 2026-08-27

### 变更

- 微调深浅模式切换按钮中太阳的图标样式和切换动画

## [8.26.8] - 2026-08-27

### 变更

- 同步 Github 提示框样式

## [8.26.7] - 2026-08-26

### 变更

- 同步文章和作品页的筛选便签样式同步首页标签云，并支持根据数量多少调整大小

## [8.26.6] - 2026-08-26

### 变更

- 优化关于页代码，便于维护

## [8.26.5] - 2026-08-25

### 变更

- 更新 twikoo 版本（1.7.19 -> 1.7.20）

## [8.26.4] - 2026-08-14

### 变更

- 重构twikoo样式，基于新的 1.7.19 原版改版替换原 1.7.15 原版改版
 - 为新增的搜索功能添加样式
 - 增加与网站样式的统一性
 - 修复标签输入弹窗显示异常的问题
 - 修复暗色模式下一些文本显示异常的问题

## [8.26.3] - 2026-08-14

### 变更

- 更新 twikoo 版本（1.7.15 -> 1.7.19）

## [8.26.2] - 2026-08-13

### 变更

- 友链页的互换友链部分使用更合理的布局，调整一些文本样式

## [8.26.1] - 2026-08-13

### 变更

- 重构统计页样式，优化一些条目的显示

## [8.26.0] - 2026-08-12

### 变更

- 移除 `stats-init.ts` 包装层，让 `Router` 直接实例化 `FullStatsManager`
- 一些文本修改

### 修复

- 修复统计页面缺失`<div id="router-view">`导致无刷新导航失效的问题

## [8.25.4] - 2026-08-12

### 新增

- 时间线页面新增筛选文章、作品、更新日志选择功能和搜索功能
- 为回到顶部按钮增加进度条

### 修复

- 修复时间线页面同时间多版本排序错误问题

## [8.25.3] - 2026-08-12

### 修复

- 修复特定窗口宽度下时间线更新日志详情内容布局过窄

## [8.25.2] - 2026-08-12

### 变更

- 简化时间线页面中网站更新日志的显示

## [8.25.1] - 2026-08-12

### 修复

- 补全构建 `works.json`、`friends.json`、`friend_colors.json`

## [8.25.0] - 2026-08-12

### 新增

- 合并归档与更新日志为统一时间线页面
 - 新增 `/timeline.html` 及其 TS/CSS 实现
 - 时间线整合文章、作品和版本更新，按年月分组展示
 - 版本条目支持点击展开/收起变更详情（Markdown 渲染）
 - 移除旧归档页 `/archive.html` 及对应 CSS 和 TS
 - 移除旧更新日志页 `/changelog.html` 及对应 CSS 和 TS

这次更新统一了内容回溯入口，提升浏览连续性并减少了维护成本

## [8.24.0] - 2026-08-12

### 新增

- ui：统一弹窗组件为通用 `detail-dialog`
 - 新增 `/js/ui/detail-dialog.ts` 通用弹窗，支持标题、HTML 内容和来源标注
 - 作品详情弹窗（`list-events.js`）改用 `detail-dialog`，移除原有 `showWorkDetails`
 - 路由错误弹窗（`router.ts`）改用 `detail-dialog`，移除 `showErrorOverlay`
 - 设置面板（`settings.ts`）改用 `detail-dialog`，移除自定义 `overlay/panel` 创建逻辑
 - 删除 `components.css` 中废弃的 `.settings-panel-overlay`、`.settings-panel`、`.settings-close-btn` 及相关媒体查询样式

## [8.23.2] - 2026-08-07

### 变更

- 优化关于页文本

## [8.23.1] - 2026-08-03

### 变更

- 重构 加载覆盖层 的样式，减少冗余代码

## [8.23.0] - 2026-08-03

### 变更

- 重构 `router.ts` 修复一些BUG，优化逻辑，减少极端情况下报错的概率

### 已知问题

- 无刷新导航对浏览器的前进/后退无法相应（技术问题，之后修复）

## [8.22.3] - 2026-08-03

### 变更

- 重构设置面板，移除多余的文本和元素，调整了布局

## [8.22.2] - 2026-08-03

### 新增

- 为文章查看页添加 markdown admonition 扩展语法解析

### 变更

- 清理构建系统多余代码

## [8.22.1] - 2026-07-31

### 变更

- 清理代码，减少外部网络依赖

## [8.22.0] - 2026-07-28

### 新增

- 在 `mouse-effects.ts` 中添加基于[ Cursor Fx 脚本](https://github.com/Xinyang-Gao/cursor-fx-userscript) `WEB API` 的判断：若用户已加载此脚本，则不再初始化网站自身的鼠标特效，以避免视觉冲突和性能影响

### 变更

- 大幅重构 `mouse-effects.ts` 的 `MouseEffectManager` 类，以优化性能和可维护性

## [8.21.3] - 2026-07-28

### 变更

- 优化文章查看页样式，统一风格，减少代码量（减少约 200 行）

## [8.21.2] - 2026-07-28

### 变更

- 优化图片查看器代码，增加可维护性

## [8.21.1] - 2026-07-28

### 变更

- 更新隐私政策

## [8.21.0] - 2026-07-28

### 变更

- 重构twikoo样式，基于新的 1.7.15 原版改版替换原 1.7.7 原版改版
 - 增加与网站样式的统一性
 - 大幅减少代码量（减少约 1700 行）

## [8.20.0] - 2026-07-28

### 变更

- 重构图片查看器，重构更现代简约的页面并优化代码质量，有一定性能提升

## [8.19.0] - 2026-07-28

### 变更

- 重构网站首页

## [8.18.0] - 2026-07-28

### 变更

- 重构网站基础样式，减少硬编码，统一风格，向简约方向重构，减少代码量(约400行CSS)

## [8.17.0] - 2026-07-28

### 变更

- 重构导航栏

## [8.16.1] - 2026-07-27

### 变更

- 更新 twikoo 版本（1.7.14 -> 1.7.15）

## [8.16.0] - 2026-07-27

### 变更

- 重构鼠标特效，复用[ cursor-fx-userscript 的部分代码](https://github.com/Xinyang-Gao/cursor-fx-userscript)

## [8.15.1] - 2026-07-27

### 变更

- 将[Github贡献图JS](https://unpkg.com/github-contrib-graph@latest/dist/browser.global.js)替换为本地文件，以减少外部网络不稳定造成的加载缓慢
- 重构（简约方向）页脚的样式，减少冗余CSS

## [8.15.0] - 2026-07-27

### 变更

- 重构（简约方向）关于页的样式，减少冗余CSS，修复深色模式下关于页评论区透明的问题

## [8.14.2] - 2026-07-23

### 变更

- 将个人信息卡片和外链跳转的头像图片样式同步为友链卡片头像的样式

## [8.14.1] - 2026-07-22

### 变更

- 规范更新日志格式，并使一些版本、图片和缩进能被正确解析

## [8.14.0] - 2026-07-22

### 新增

- 统一数据服务并全面重构缓存与请求层
 - 新增 `DataService` 单例，统一管理 `articles`/`works`/`statistics`/`codeAnalysis`/`friends`/`version` 等所有数据请求
 - 实现内存 + `localStorage` 双层缓存，统一 5 分钟 TTL 过期策略，支持强制刷新
 - 添加并发请求去重（pending Map），避免同一数据在短时间内重复发起网络请求
 - 迁移 `loading-overlay-manager`、`stats-manager`、`home-manager`、`site-state`、`app-initializer` 等模块，全部改用 `DataService` 获取数据
 - 移除各模块中散落的独立 fetch 逻辑，精简冗余代码
 - 优化 `sw.js`：剥离 `?t=` 缓存破坏参数进行缓存匹配，启用 `Navigation Preload`，静态资源策略升级为 `Cache First`，提升离线性能与加载速度
 - 统一页脚统计信息、预加载等数据获取入口，提升可维护性

## [8.13.1] - 2026-07-21

### 变更

- 将从 `https://vercount.one/js` 获取计数 JS 改为获取 `/js/vendor/vercount.min.js` 用以规避一些加载延迟

## [8.13.0] - 2026-07-21

### 变更

- entry：拆分 `main.ts` 启动流程，引入加载覆盖层与初始化编排器
 - 将加载覆盖层（版本检测/更新提示）抽离为 LoadingOverlayManager
  - 负责数据预加载、日志流式渲染、版本比对与更新界面交互
  - 返回 Promise，在用户点击后 resolve，不阻塞主流程
 - 新增 `AppInitializer` 启动编排器
  - 按职责拆分初始化步骤，使用 `requestIdleCallback` 调度非关键任务
  - 统一管理主题同步、导航栏加载、页面特性、音乐播放器等模块
  - 保留原有执行顺序与依赖关系，确保行为一致
 - 优化 `friends-manager.ts` 为单例模式
  - 添加 `_initialized` 锁，防止重复绑定事件
  - 导出 `friendLinkManager` 实例供全局复用
  - 路由注册时复用单例，避免重复创建
 - 调整 `router.ts` 友链路由注册，使用单例并支持重新初始化
 - 精简 `main.ts`，仅保留核心启动调用与全局 API 暴露

## [8.12.3] - 2026-07-21

### 变更

- article：将文章阅读页的 TOC 目录改为在构建时生成

## [8.12.2] - 2026-07-21

### 变更

- settings：将设置面板内联样式迁移至 CSS，优化布局结构

## [8.12.1] - 2026-07-21

### 新增

- 将 works 迁出主仓库将其链接为子模块

## [8.12.0] - 2026-07-18

### 变更

- router：重构无刷新导航，解决内存泄漏、资源累积
 - 原 `router.ts` 存在以下严重问题：
  1. 资源管理缺陷：每次导航后内联样式和脚本不断累积，无任何清理机制，导致样式冲突与内存泄漏
  2. 页面管理器生命周期不完善：部分 destroy 为空实现，事件监听和 DOM 引用未释放
  3. 导航拦截条件过严：仅拦截 `.html` / 带 `?` / 以 `/` 结尾的链接，导致 `/about` 等路径触发整页刷新
  4. 缓存与并发控制缺陷：缓存未关联资源依赖，切换页面时旧资源加载仍在继续
  5. SPA 功能遗漏：懒加载图片和滚动揭示在导航后未刷新
  6. 错误处理薄弱：网络请求失败后页面状态混乱，无重试或降级
  7. 性能问题：非关键操作阻塞主线程，低端设备适配不足
  8. 历史记录与滚动恢复存在 Edge Case：快速前进/后退重复请求，哈希变化处理不当
  9. 代码维护性差：`pageManagerMap` 硬编码，全局变量过多

## [8.12.0-DEV.2] - 2026-07-18

### 变更

- 修复 TypeScript 构建错误：将 `state.currentResources` 的类型注解从内联写法改为显式 `RouterState` 接口定义
- 资源卸载时同步清理 `loadedStyles` / `loadedScripts` 集合，确保资源可被重新加载
- 增强错误提示：重试次数用尽后显示“刷新页面”按钮，避免用户陷入死循环
- 优化文章详情页匹配正则，排除 `/articles/` 和 `/articles` 列表页的误判
- 移除未使用的导入（`CONFIG` / `storageController` / `Utils`），统一类型声明
- 完善哈希导航边界条件，确保带 `#` 的链接也能正确处理

## [8.12.0-DEV.1] - 2026-07-18

### 变更

- 资源生命周期管理：为每个样式/脚本注入唯一 ID，导航时主动卸载上一页资源
- 引入 `PageManagerRegistry` 替代硬编码映射，支持动态注册页面管理器
- 放宽导航拦截：拦截所有同源且非特殊协议（`mailto`/`tel`/`javascript`/`data`）的链接
- 智能哈希处理：在点击和 `popstate` 中区分仅哈希变化，只滚动不请求内容
- 错误恢复机制：请求失败时显示覆盖层，提供重试能力；重试耗尽后回退到传统刷新
- 加载取消：使用 `AbortController` 统一取消网络请求和资源加载
- 懒加载刷新：导航完成后自动调用 `LazyImageLoader.refresh()`
- 性能优化：将非关键资源加载拆分为低优先级任务，利用 `requestIdleCallback`
- 文章页判断优化：通过路径模式 `/^/articles/[^/]+$/` 匹配，不依赖 DOM 存在性

## [8.11.2] - 2026-07-15

### 变更

- search-render：现代化优化
 - 提取公共工具函数消除重复代码
 - 精简 `DataManager` 和 `UIRenderer`
 - 重构 `SearchController`，统一事件管理
 - 使用 `requestAnimationFrame` 优化渲染

## [8.11.1] - 2026-07-15

### 变更

- stats-manager：重构统计页面管理器，提升健壮性与可维护性
 - 添加安全的 DOM 辅助方法 (`setText`/`setHtml`)，避免因元素缺失导致运行时错误
 - 精简重复代码，使用数组方法替代循环
 - 统一图表渲染配置化，通过循环调用 `renderFn` 减少冗余
 - 优化数据访问，使用可选链和空值合并运算符简化条件判断
 - 保留所有原有功能与外部 API，确保向后兼容
 - 修复多处直接 DOM 赋值可能引发的空指针异常

## [8.11.0] - 2026-07-15

### 变更

- router：精简并优化无刷新导航路由系统
 - 合并缓存管理逻辑，使用单一 Map 存储，简化存取操作
 - 使用 `pageManagerMap` 对象替代冗长的 `switch-case`，动态导入统一处理
 - 简化资源加载流程，合并样式/脚本加载的重复代码
 - 移除未使用的函数（`bindNavLinks`、`refreshNavbarAfterNavigation` 等）
 - 优化内容替换过渡动画的事件绑定，使用 Promise 更清晰
 - 统一状态管理到单一 stat e对象，减少全局变量
 - 性能提升：减少不必要的 DOM 查询和事件监听，按需加载资源
- 维护作品

## [8.10.0] - 2026-07-15

## [8.10.0-dev2] - 2026-07-15

### 变更

- ui：优化鼠标特效性能
 - 实现按需渲染循环：仅在有粒子或连线活跃时运行，空闲时自动停止，大幅降低 CPU 占用
 - 添加页面可见性监听，标签页隐藏时暂停所有渲染，节省系统资源
 - `CustomCursor` 增加空闲停止机制：鼠标静止 80ms 后自动取消动画帧，移动时即时恢复
 - 增加帧率自适应，低帧率时动态降低粒子数量上限，保持流畅体验

## [8.10.0-dev1] - 2026-07-15

### 变更

- ui-effects.ts：拆分自定义鼠标相关代码到 `/js/ui/mouse-effects.ts`

### 修复

- router.ts：删除无效的加载自己的动态导入

## [8.9.0] - 2026-07-14

### 新增

- settings：将设置从独立页面改为弹窗，可通过右下角按钮进入
 - 新增及时读取功能，修改的设置会立刻应用，不再需要刷新页面
 - 删除 `settings.html` 模板

## [8.8.5] - 2026-07-14

### 变更

- 404：用 TypeScript 重构 `404.js` 为 `404.ts`，同时重构404页面，使其更符合网站整体样式

## [8.8.4] - 2026-07-14

### 变更

- 用 TypeScript 重构 `changelog.js` 为 `changelog.ts`

## [8.8.3] - 2026-07-12

### 变更

- 从 `friends.css` 中提取跳转覆盖层的样式到 `components.css`

## [8.8.2] - 2026-07-12

### 变更

- 清理冗余的外链管理器样式 `.external-modal`（减少 `components.css` 构建后体积约 3KB）

## [8.8.1] - 2026-07-12

### 变更

- 合并 `friend-link-manager.ts` 到 `friends-manager.ts` ，便于维护并避免污染

## [8.8.0] - 2026-07-12

### 新增

- 提取 友链跳转覆盖层 到 `jump-dialog.ts` 方便之后复用
- 将原先的外链跳转弹窗改为复用 `jump-dialog.ts`
 - 信任的网站不再弹窗直接跳转
 - 陌生的网站将等待 6 秒后自动跳转

## [8.7.5] - 2026-07-12

### 变更

- image-viewer：用 TypeScript 重构 `image-viewer.ts`
- V8.7.4 更改 `aggregated.py` 中的 Vite 调用

### 修复

- image-viewer：可能打开多个图片查看实例

## [8.7.4] - 2026-07-12

### 变更

- 用 TypeScript 重构 `settings.js` 为 `settings.ts`
- 优化 `core.ts` 代码
- 更改 `aggregated.py` 中的 Vite 调用

## [8.7.3] - 2026-07-11

### 变更

- 清理多余文件和文件夹 `/src/assets/works/`

## [8.7.2] - 2026-07-11

### 变更

- 清除网站残余 busuanzi 代码

## [8.7.1] - 2026-07-11

### 新增

- 将网站流量计数从 [不蒜子](https://www.busuanzi.cc) 改为 [Vercount](https://www.vercount.one)
- builder：`/src/copy/` 下的所有内容（包括子文件夹）复制到 `/dist/` 根目录

## [8.7.0] - 2026-07-11

### 新增

- builder：使用 GitHub Actions 工作流自动构建网站

## [8.6.4] - 2026-07-11

### 新增

- builder：将 友链卡片颜色提取 加入构建流

## [8.6.3] - 2026-07-11

### 新增

- builder：重新添加对生成 `code_analysis.json` 文件的支持

## [8.6.2] - 2026-07-11

### 新增

- builder：尊重 Markdown 源文件中的手动更新日期

## [8.6.1] - 2026-07-11

### 新增

- builder：从 `src/` 复制站点根文件到 `dist/`
 - 新增复制 `BingSiteAuth.xml`, `favicon.ico`, `robots.txt` 从 `src/` 到 `dist/`

### 变更

- builder：移除 GUI 并优化增量构建策略
 - 移除 `run.py` 中的 Tkinter GUI 模块，仅保留命令行入口
 - 增强 base.py 中 `is_up_to_date`方法：检查所有输出文件是否存在，若缺失则判定为过时
 - 补全 aggregated 生成器的 outputs 列表，添加 `friends/index.html`
 - 当输出文件被误删或损坏时，将自动触发重新构建，提高构建可靠性

## [8.6.0] - 2026-07-10

### 新增

- 使用 [APlayer(改版)](https://github.com/DIYgod/APlayer/pull/802) 替换 [NeteaseMiniPlayer-v2(改版)](https://github.com/numakkiyu/NeteaseMiniPlayer/pull/15)
 - *因为 NeteaseMiniPlayer-v2 已停止维护，NeteaseMiniPlayer-V3 的 api 尚不稳定且更换需要重构重网站的全局音乐加载模块；综合评估下来使用了 APlayer 的改版*

### 变更

- 修复更新日志中重复的版本号
- 更新文档

## [8.5.4] - 2026-07-10

### 变更

- 删除 `/scr/` 中未使用的 `articles.html` `works.html` `nojs.html` 模板

## [8.5.3] - 2026-07-10

### 变更

- 删除 `/scr/` 中未使用的 `friends.html` 模板

## [8.5.2] - 2026-07-09

### 变更

- footer：优化页脚样式
 - 紧凑显示社交胶囊
 - 移除原有的 `stat-chip` 和 `busuanzi-chip`，将 `运行时长` 和 `总访问/访客` 整合进 `stats-grid`
 - 响应式优化
 - 改善一些小细节

## [8.5.1] - 2026-07-09

### 变更

- personal-card：重构个人信息卡片样式
 - 去除大量渐变色，使其更简洁
 - 去除多余元素
 - 响应式优化
 - 改善一些小细节

## [8.5.0] - 2026-07-09

### 变更

- style：全面重构响应式系统
 - 优化基础排版、间距和字体大小，适配全设备
 - 重写布局组件（网格、双栏、卡片等）响应
 - 重构 UI 组件（标签、搜索、模态框、浮动按钮等）移动适配
 - 导航栏样式重写
 - 修复移动端友链页超出显示范围的 BUG

## [8.4.6] - 2026-07-07

### 变更

- 更新 twikoo 版本（1.7.13 -> 1.7.14）

## [8.4.5] - 2026-07-07

### 变更

- stats-manager：用 TypeScript 重构 `stats-manager.js` 为 `stats-manager.ts`

## [8.4.4] - 2026-07-07

### 新增

- core：使用 TypeScript 重构并添加数据压缩支持

## [8.4.3] - 2026-07-06

### 修复

- 修复 `V8.0.0` 重构遗留的问题
 - 现在可以正常构建出 `changelog` 和 `privacy` 页面

## [8.4.2] - 2026-07-06

### 变更

- archive：用 TypeScript 重构 `archive.js` 为 `archive.ts`

## [8.4.1] - 2026-07-06

### 变更

- article：现代化优化文章详情页

### 修复

- router：通过 `#articleBody` 辨别是否为文章详情页，防止无刷新导航进入导致一系列初始化问题

## [8.4.0] - 2026-07-06

### 变更

- router：现代化优化导航路由与导航栏管理，消除重复绑定并完善入场动画，不再每次切换页面重复初始化页脚
 - 影响范围：导航栏初始化、页面切换、移动端菜单关闭，性能略有提升
- navbar-manager：用 TypeScript 重构 `navbar-manager.js` 为 `navbar-manager.ts`

## [8.3.3] - 2026-07-06

### 变更

- twikoo：同步评论区引用样式与主站一致

## [8.3.2] - 2026-07-06

### 变更

- aggregated.py：删除复制 JS 的代码，构建 JS 全部交由 Vite 处理

## [8.3.1] - 2026-07-05

### 变更

- friends-manager：用 TypeScript 重构 `friends-manager.js` 为 `friends-manager.ts`

## [8.3.0] - 2026-07-05

### 新增

- build：重构友链与增量构建，支持头像主题色自动生成
 - 修复 load_friends 数据源路径，从源 JSON 而非构建输出读取
 - 增量构建加入前端资源哈希，仅在前端变更时执行 Vite 与 CSS 压缩
 - 友链页面改为全量数据驱动生成，不再依赖静态模板
 - 重新新增 generate_friend_colors.py 工具，自动提取友链头像主色生成配色 JSON

## [8.2.9] - 2026-07-04

### 修复

- theme：修复主题切换闪烁并优化过渡动画

## [8.2.8] - 2026-07-04

### 变更

- page-utils.js：删除已不被使用的 `isArticleDetailOr404Page` 函数

## [8.2.7] - 2026-07-04

### 变更

- search：优化搜索性能、修复重复初始化及 Worker 超时
 - 重构 `SearchController` 初始化逻辑
  - 添加 `_initialized` 和 `_tagsInitialized` 标志，防止重复初始化
  - `initSearchPage` 复用已有控制器，避免重复创建标签云
  - `destroy` 方法完善资源清理，重置所有状态标志
 - 列表渲染性能优化
  - 采用 `requestAnimationFrame` 分片渲染（每批 20 项）
  - 引入 `renderCancelToken` 取消过期渲染任务
 - Worker 通信可靠性增强
  - 为每次请求分配唯一 `requestId`，支持超时控制（5 秒）
  - 超时后自动终止 Worker 并 reject，防止 `Promise` 永久挂起
  - 通过 `requestId` 忽略过期响应，避免数据覆盖
- searchWorker：用 TypeScript 重构 `searchWorker.js` 为 `searchWorker.ts`

## [8.2.6] - 2026-07-04

### 变更

- ui-effects：增强鼠标特效性能与自适应降级能力
 - 空渲染跳过、粒子分批生成、帧率自适应、ResizeObserver 支持等多项优化
 - 降低 CPU 占用，提升低端设备流畅度
- ui-effects：用 TypeScript 重构 `ui-effects.js` 为 `ui-effects.ts`

## [8.2.5] - 2026-07-04

### 变更

- 优化欢迎覆盖层日志样式，给日志项添加颜色区分，并增加了一些真实日志

## [8.2.4] - 2026-07-04

### 修复

- player：将音乐播放器核心脚本作为 ES 模块加载

## [8.2.3] - 2026-07-03

### 变更

- 优化构建系统，减少 JS 体积约 25%~30%

## [8.2.2] - 2026-07-03

### 变更

- router, article：用 TypeScript 重构 `router.js` 、 `article.js` 为 `router.ts` 、 `article.ts`

### 修复

- search, router, article：修复无刷新导航后搜索功能失效及内存泄漏问题
 - 搜索控制器(SearchController)不再共享模块级 Worker 单例，每个实例独立管理 Worker 生命周期，销毁时正确终止并置空，避免已终止 Worker 被复用
 - 增加初始化重试机制，若搜索 DOM 元素未就绪，延迟重试最多 3 次，防止页面切换过快导致静默失败
 - 文章详情页滚动位置恢复逻辑优化：优先处理 URL 锚点 hash，避免保存的滚动位置覆盖锚点跳转
 - 路由切换时完善页面管理器销毁异常捕获，确保所有副作用（监听器、定时器、Observer、Worker）被清理
 - 统一各页面管理器 `destroy` 接口，防止内存泄漏累积

## [8.2.1] - 2026-07-01

### 修复

- 作品未被构建
- 作品列表地址错误

## [8.2.0] - 2026-07-01

### 新增

- 使用 Python 在构建时压缩 CSS

## [8.1.0] - 2026-07-01

### 新增

- 集成 TypeScript 与 Vite 构建系统
 - 将 src/js 下的所有模块迁移至 TypeScript，保留 vendor/ 及独立脚本为 .js
 - 新增 `vite.config.ts`，配置路径别名与构建选项，使用 `preserveModules` 保持目录结构
 - 修改 `aggregated.py` 的 `_copy_static_assets` 方法：
  - 在构建过程中调用 npm run build 编译 TypeScript
  - 遍历复制 `src/js` 下未被 Vite 处理的 .js 文件（如 vendor、standalone、sw.js、searchWorker.js 等）
  - 避免覆盖 Vite 生成的编译产物
 - 修复 TypeScript 编译错误：
  - `stats-manager.ts` 中重复导出 `initFullStats`
  - 调整 vite 入口键名，使 `main.js` 输出至 `dist/js/entry/main.js`
 - 在 `main.ts` 中显式调用 `renderPersonalCard`，确保该模块不被 tree-shaking 移除

使前端开发更现代，也保持了 Python 构建流程的统一性

## [8.0.1] - 2026-06-30

### 变更

- 移除构建一些目录
 - `/dist/assets/source/`
 - `/dist/assets/avatars/`
 - `/dist/assets/网站更新日志.md`

### 修复

- `aggregated.py` 可能运行失败

## [8.0.0] - 2026-06-30

### 变更

- 重构网站结构
 - 详见 GIT 提交记录：`d2f8ded782c2dd196e7c54bb1f483b21b02eee8d`和`59966e81828fe19db1989ef3b30eb908319f20f4`

## [7.22.2] - 2026-06-28

### 修复

- sw：优化缓存策略并修复留言板评论加载问题

## [7.22.1] - 2026-06-28

### 修复

- v7.13.0 重构导致的文章、作品列表搜索过滤失效

## [7.22.0] - 2026-06-28

### 变更

- build：重构构建系统，采用统一引擎与增量构建
 - 合并重复 I/O：所有输入数据（文章、作品、友链、版本）一次性加载到 `BuildContext`，避免各脚本反复读取 JSON
 - 消除子进程调用：废弃 11 个独立脚本，将生成逻辑整合为单一聚合生成器 (`AggregatedGenerator.py`)，在进程内顺序/并行执行
 - 实现完整增量构建：基于输入数据组合哈希，仅当内容变化时才重新生成输出，.`build_state.json` 记录状态
 - 自动同步版本日志：`load_version()` 会检测 `/assets/网站更新日志.md` 的哈希变化，自动重新生成 `version.json`

 - 新增：
   - build_context.py    - 数据结构定义
   - input_loader.py     - 统一加载器（文章/作品/友链/版本）
   - generators/base.py  - 生成器抽象基类
   - generators/aggregated.py - 聚合生成器（统计/RSS/站点地图/列表页/无JS索引）
   - engine.py      - 构建调度引擎（依赖解析、并行执行、增量判断）
 - 修改：
   - common.py      - 增加 compute_file_hash、compute_object_hash
   - run.py    - 改为使用新引擎，保留 CLI/GUI
 - 删除：
   - AggregateGenerator.py, ArticleManager.py, CodeAnalyzer.py,
     FriendLinkGenerator.py, GenerateNoJsIndex.py, RssGenerator.py,
     SitemapGenerator.py, StaticListGenerator.py, Statistic.py,
     VersionManager.py, WorkManager.py
 - 性能提升：
   - 全量构建时间从 ~5-10s 降至 ~1-4s
   - 增量构建可缩短到小于 0.5s
   - 显著减少磁盘 I/O 和进程启动开销

### 修复

- 修复了一个小 BUG

## [7.21.3] - 2026-06-25

### 新增

- 友链卡片每次进入随机显示，每隔 10 秒轮换一次

## [7.21.2] - 2026-06-25

### 变更

- 关于页无数无刷新导航适配（`/js/standalone/about.js` -> `/js/pages/about.js`）

## [7.21.1] - 2026-06-25

### 新增

- 在关于页新增 Github 贡献墙

### 变更

- 给关于页的评论区添加卡片包裹，避免透明导致看不清字

## [7.21.0] - 2026-06-25

### 变更

- about：重构关于页面（Merge pull request #10 from Xinyang-Gao/about）

## [7.20.2] - 2026-06-25

### 变更

- 删除友链、文章页的 [Twikoo CDN 调用](https://cdn.jsdelivr.net/npm/twikoo@1.7.13/dist/twikoo.min.js) 和留言板的 Twikoo 初始化，统一由 `twikoo-manager.js` 管理

## [7.20.1] - 2026-06-24

### 新增

- 若用户未主动设置主题，则自动根据时间切换明暗主题

### 变更

- 更新站内更新日志链接指向

## [7.20.0] - 2026-06-24

### 新增

- 迁移 `v7.19.13` 移除的更新日志到[新页面](/changelog/)并添加搜索和专属样式

## [7.19.15] - 2026-06-24

### 新增

- 添加在欢迎覆盖层上显示更新日志

## [7.19.14] - 2026-06-24

### 修复

- 更新日志生成脚本现在根据版本号排序，而不是日期

## [7.19.13] - 2026-06-24

### 变更

- 将 网站更新日志 从文章中删除，使用 json 存储并规范内部版本编号生成（根据版本号生成）

## [7.19.12] - 2026-06-24

### 变更

- 添加导航栏展开动画

## [7.19.11] - 2026-06-22

### 变更

- 优化欢迎覆盖层代码，减少其不必要的延迟

## [7.19.10] - 2026-06-22

### 修复

- 通过给播放器添加全局唯一标识，避免出现无刷新导航后重复初始化生成新播放器的问题

## [7.19.9] - 2026-06-22

### 变更

- 减少鼠标特效多余的二次平滑，并减少鼠标特效移动平滑

## [7.19.8] - 2026-06-22

### 新增

- 在友链页添加“站点工具/服务”分类

### 变更

- 更新 twikoo 版本（1.7.12 -> 1.7.13）

## [7.19.7] - 2026-06-21

### 新增

- 添加 [开往](https://www.travellings.cn/go.html)

## [7.19.6] - 2026-06-21

### 变更

- 默认主题为暗色，初次进入不再根据时间调整主题

## [7.19.5] - 2026-06-21

### 变更

- 优化友链后端缓存逻辑

## [7.19.4] - 2026-06-21

### 新增

- 新增友链卡片头像主题色渲染

## [7.19.3] - 2026-06-21

### 变更

- 优化友链样式

## [7.19.2] - 2026-06-20

### 修复

- 修复文章与作品 JSON 生成中的日期与标签解析问题

## [7.19.1] - 2026-06-20

### 新增

- 整合 `申请 cookie` 到欢迎页

## [7.19.0] - 2026-06-19

### 变更

- 重构欢迎模态框，并使其在 JS 初始化未完成时显示
    旧欢迎页样式：
    ![旧欢迎页样式](https://s41.ax1x.com/2026/06/19/pm8vQRx.png)
    新欢迎页样式：
    ![新欢迎页样式](https://s41.ax1x.com/2026/06/19/pm8vlz6.png)

## [7.18.7] - 2026-06-19

### 新增

- 文章查看页使用全局图片查看器，并移除单独实现

## [7.18.6] - 2026-06-19

### 变更

- 优化页面切换动画
 - 更平滑的页面切换动画：旧内容缩小淡出，新内容放大淡入
 - 个人卡片平滑显示：加载后自动渐入上浮

## [7.18.5] - 2026-06-19

### 变更

- 移除 `v7.18.3` 版本后不需要的代码

## [7.18.4] - 2026-06-19

### 变更

- 添加更多鼠标特效
 - 点击有空心圆圈点击特效（非线性扩散，不是很起眼）
 - 长按松开后根据长按的时间，显示更多的圆圈数量和更远的扩散（非线性）
 - 长按滑动，从起始点到鼠标连线，直到鼠标松开，从起始点到终点鼠标连线非线性消失

## [7.18.3] - 2026-06-19

### 变更

- 提取按钮（返回顶部，展开目录）管理 `button-manager.js`
- 优化按钮（返回顶部，展开目录）样式

## [7.18.2] - 2026-06-19

### 修复

- image-viewer：修复图片查看器不显示
- 404.html：修复 404 错误页样式错误

## [7.18.1] - 2026-06-18

### 变更

- 优化归档页样式

## [7.18.0] - 2026-06-18

### 变更

- 重构 CSS 文件结构
    ```
    css/
    ├── core/                # 核心基础层（原 style.css）
    │   ├── variables.css    # 所有 CSS 变量（浅色/暗色主题）
    │   ├── base.css         # 重置、基础排版、滚动条、链接、焦点
    │   ├── layout.css       # 容器、网格、卡片、双栏、Hero 等布局组件
    │   └── components.css   # 标签、按钮、搜索、模态框、返回顶部、工具类等
    │
    ├── components/          # 独立组件
    │   ├── navbar.css       # 导航栏
    │   ├── footer.css       # 页脚
    │   ├── image-viewer.css # 图片查看器
    │   ├── player.css       # 网易云迷你播放器（原 netease-mini-player-v2.css）
    │   └── comments.css     # Twikoo 评论样式（原 twikoo.css）
    │
    └── pages/          # 页面专用样式
        ├── 404.css     # 404 错误页
        ├── article.css # 文章页（双栏 + TOC）
        ├── friends.css # 友链页
        ├── home.css    # 首页（原 home-page.css）
        ├── privacy.css # 隐私政策页
        └── stats.css   # 统计页
    ```
- 修改 `robots.txt`

## [7.17.0] - 2026-06-18

### 新增

- 无刷新导航支持浏览器回退前进

### 变更

- 平滑无刷新导航

## [7.16.5] - 2026-06-18

### 变更

- 优化外部资源加载，提取通用 Twikoo 管理器，显著降低 LCP
 - 音乐播放器改为动态导入，在空闲时加载，避免阻塞主线程
 - 移除 `main.js` 中静态导入音乐播放器，首屏加载更流畅
 - 新增 `/js/core/twikoo-manager.js` 统一管理 Twikoo 库加载与初始化
 - 重构 `article.js` 和 `friends-manager.js`，使用通用 Twikoo 管理器，消除重复代码
 - 各页面管理器销毁时正确清理 Twikoo 容器，避免内存泄漏

## [7.16.4] - 2026-06-17

### 修复

- site-state.js：`/js/data/sw.js` 路径拼写错误修复

## [7.16.3] - 2026-06-17

### 变更

- friends.html：新增响应式

## [7.16.2] - 2026-06-16

### 变更

- 更新 twikoo 版本（1.7.11 -> 1.7.12）

## [7.16.1] - 2026-06-14

### 变更

- 优化归档页样式
- 更新 `avatar.webp` 和 `favicon.ico`

## [7.16.0.1] - 2026-06-13

### 修复

- article.js：解决 `this.getAttribute is not a function` 错误

## [7.16.0] - 2026-06-13

### 变更

- router.js：彻底重构无刷新导航，统一容器并修复卡片闪烁
    1. 无刷新导航核心重构
  - router.js 使用 `#router-view` 作为唯一动态内容容器
  - 替换策略改为整体替换 DOM 元素，避免侧边栏残留
  - 新增 `ScriptExecutor` 管理脚本加载，防止重复执行
    2. 生成脚本适配和静态页面适配新容器
  - ArticleManager.py / StaticListGenerator.py / FriendLinkGenerator.py 所有生成的页面动态内容统一包裹 #router-view
  - index, about, archive, contact, privacy, settings 等页面将 `two-column-layout` 移入 `#router-view` 内部
    3. 个人信息卡片模块独立
  - 新增 /js/ui/personal-card.js，自监听事件自动渲染
  - 移除 main.js / router.js 中的耦合代码
    4. 清理与文档
  - 删除 search-render.js 中冗余的 `generatePersonalCardHTML`
  - 补充关键模块的注释说明
    >铲掉了一坨大屎山！好耶！
    >![7个小时](https://s41.ax1x.com/2026/06/13/pmQmkq0.png)

## [7.15.0] - 2026-06-13

### 变更

- 重构文章查看页
 - 优化了布局（更好看啦）
 - 在 URL 后添加跳转标识
 - 将在页面顶部显示的阅读进度条移动到目录标题旁
    ![新旧样式对比](https://s41.ax1x.com/2026/06/13/pmQEsCd.png)
    >再也不敢动屎山了，不知道是因为重构了哪个文件，导致无刷新导航和 TOC 目录出现问题~~（明明几个版本前还能工作，而且这两个毫不相干的东西怎么能一起出 BUG 的？？！）~~~

## [7.14.11] - 2026-06-12

### 变更

- 优化 router.js 与 ui-effects.js 性能
 - router.js：新增 ScriptExecutor 类，使用 Set 记录已加载脚本 URL，支持外部脚本去重和内联脚本执行后移除，避免 DOM 污染和重复加载。
 - ui-effects.js：ScrollReveal 类改为复用单个 IntersectionObserver，refresh() 方法只重新观察未 reveal 的元素，不再重建 observer，提升性能。

## [7.14.10] - 2026-06-12

### 新增

- Service Worker 缓存策略
 - 开发环境通过 `localhost` 或 `127.0.0.1` 禁用 SW
 - 生产环境增加版本号管理，并在设置页提供“强制刷新”按钮清除缓存

## [7.14.9] - 2026-06-12

### 变更

- 大幅降低首屏时间（FCP）
 - 后台加载导航栏和页脚，不阻塞主内容
 - 不再等待背景图片加载（若未加载则设置当前主题背景色）
 - 利用 `requestIdleCallback` 将非关键任务（统计同步、音乐播放器等）放到空闲时执行

## [7.14.8] - 2026-06-12

### 变更

- 对 [NeteaseMiniPlayer v2](https://nmp.hypcvgm.top/) 进行改版和拖拽功能支持（详见 [feat: 实现拖拽功能，支持触摸、边缘吸附](https://github.com/numakkiyu/NeteaseMiniPlayer/pull/15)）

## [7.14.7] - 2026-06-10

### 变更

- friend.js：将 `friends.js` 重构模块化为 `friends-manager.js`
- sw.js：增强了可配置性、错误处理、离线回退和缓存策略
- router.js：拆分原 300+ 行的 `fetchAndReplaceContent` 函数，提升可维护性
- 404.js：提升可维护性

### 修复

- v7.13.0 重构导致的 404 页部分失效

## [7.14.6] - 2026-06-10

### 变更

- navbar：完全 JS 驱动导航栏并整合标题替换功能
 - 移除对 `/navbar.html` 的静态请求，改为由 `NavbarManager` 动态生成 DOM
 - 删除 `/js/router/nav-title-replacer.js`，相关逻辑内聚至 `/js/ui/navbar-manager.js`
 - 清理 `main.js` 和 `router.js` 中对旧模块的调用

## [7.14.5] - 2026-06-08

### 新增

- 集成 [Microsoft Clarity](https://clarity.microsoft.com/)

### 变更

- 更新[隐私政策](/privacy/)

## [7.14.4] - 2026-06-07

### 修复

- v7.13.0 重构导致的文章查看页响应式和初始化失效

## [7.14.3] - 2026-06-07

### 变更

- 维护作品
- 优化评论区样式

### 修复

- v7.13.0 重构导致的友链评论区初始化失效

## [7.14.2] - 2026-06-06

### 修复

- v7.13.0 重构导致的设置页面失效
- v7.13.0 重构导致的统计页面失效

## [7.14.1] - 2026-06-06

### 变更

- 优化文章查看页的图片加载占位

### 修复

- 修复直接打开文章详情页不会生成目录的 BUG

## [7.14.0] - 2026-06-06

### 新增

- 新增音乐播放器 [NeteaseMiniPlayer v2](https://nmp.hypcvgm.top/)

### 修复

- v7.13.0 重构导致的图片查看器失效

## [7.13.0] - 2026-06-06

### 变更

- js：对 JS 文件进行分类
    ```新的文件结构
    js/
    ├── core/     # 核心基础设施
    │   ├── core.js
    │   ├── page-manager.js
    │   └── page-utils.js
    ├── router/   # 路由与导航控制
    │   ├── router.js
    │   └── nav-title-replacer.js
    ├── pages/    # 页面管理器（具体页面实现）
    │   ├── home-manager.js
    │   ├── archive.js
    │   ├── article.js
    │   ├── stats-manager.js
    │   ├── stats-init.js
    │   └── search-render.js
    ├── data/     # 数据处理与存储
    │   ├── searchWorker.js
    │   ├── site-state.js
    │   ├── sw.js
    │   └── settings.js
    ├── ui/       # UI交互与特效
    │   ├── ui-effects.js
    │   ├── theme.js
    │   ├── image-viewer.js
    │   ├── image-manager.js
    │   └── list-events.js
    ├── standalone/    # 独立页面逻辑
    │   ├── 404.js
    │   └── friends.js
    ├── entry/    # 入口引导
    │   └── main.js
    └── vendor/   # 第三方脚本
   └── busuanzi.min.js
    ```

## [7.12.5] - 2026-06-03

### 修复

- archive：修复存档页文章无法显示及日期解析错误

## [7.12.4] - 2026-06-03

### 新增

- ui-effects：改进自定义鼠标效果，增加点击动效与空闲归位
 - 优化旋转角度平滑度，使用低通滤波避免突变
 - 鼠标停止移动后保持最后方向，空闲 100 毫秒后逐渐归位
 - 完全隐藏原生鼠标（支持设置开关控制）
 - 增加点击动效
 - 改进空闲复位逻辑，避免移动停止即归位的突兀感

## [7.12.3] - 2026-06-03

### 新增

- ui-effects：增强自定义光标交互体验
 - 扩展可点击元素选择器，支持导航主题切换按钮、统计卡片、标签等元素触发吸附效果
 - 根据鼠标移动速度动态调整光标填充透明度：快速移动时实心，慢速时透明（仅留轮廓），减少内容遮挡
 - 优化光标旋转角度逻辑：移动停止后角度平滑衰减而非瞬间归零，消除抖动
 - 新增空闲回正机制：鼠标静止超过3秒后自动将角度归零（最短路径旋转）~~好像有 BUG 导致没生效~~
 - 修复鼠标悬浮于列表项子元素时光标无吸附反馈的问题

## [7.12.2] - 2026-06-02

### 新增

- 首页新增导航栏，用于 SEO 优化

## [7.12.1] - 2026-06-01

### 变更

- run：重构脚本运行工具，支持脚本参数传递和增强交互
 - 统一脚本执行逻辑
 - 脚本参数传递支持
 - 命令行模式增强
 - GUI 界面优化
 - 依赖预检

## [7.12.0] - 2026-06-01

### 变更

- python：提取公共模块并优化所有生成器脚本
 - 新增 `common.py` 统一日志、路径、JSON 读写、日期处理等工具函数
 - 重构 ArticleManager / WorkManager / Statistic / FriendLinkGenerator / StaticListGenerator / RssGenerator / SitemapGenerator / CodeAnalyzer
 - 消除重复代码，改进错误处理和类型注解
 - 优化 `run.py` GUI/CLI 模式，提高稳定性

## [7.11.0] - 2026-06-01

### 新增

- build：添加 StaticListGenerator.py 生成静态文章/作品页
 - 新增统一的静态页面生成脚本，支持通过 `--type` 参数分别或同时生成 `articles.html` 和 `works.html`。脚本读取 `/json/articles.json` 和 `/works.json`，将数据内嵌到 HTML 中，避免前端发起额外 JSON 请求。

### 变更

- js：`DataManager` 优先使用内嵌静态数据，减少网络请求

## [7.10.0] - 2026-05-31

### 新增

- 添加统计信息页面

## [7.9.1] - 2026-05-31

### 新增

- 若友链头像获取失败则显示占位字符

## [7.9.0] - 2026-05-31

### 变更

- 使用 `FriendLinkGenerator.py` 构建 `friends.html` ,不在使用 JS 动态获取内容

## [7.8.12] - 2026-05-31

### 变更

- 优化页脚样式，新增一些统计信息

## [7.8.11] - 2026-05-31

### 新增

- 支持文章和作品列表搜索中显示 tag 数量

## [7.8.10] - 2026-05-31

### 变更

- 删除 `index.html` 内嵌冗余 js 代码

### 修复

- 修复首页因 json 格式修改导致的显示问题并支持在 tag 标签后显示数量

## [7.8.9] - 2026-05-31

### 变更

- 回滚 v7.8.7 的更改
- 规范更新日志格式

## [7.8.8] - 2026-05-30

### 变更

- 更新 twikoo 版本（1.7.9 -> 1.7.11）

## [7.8.7] - 2026-05-28 [YANKED]

> 此版本的更改已在 7.8.9 回滚，仅作存档。

### 新增

- 文章查看页若无目录则不显示目录栏或目录按钮

## [7.8.6] - 2026-05-28

### 修复

- 使背景图片的过渡效果保持连贯

## [7.8.5] - 2026-05-27

### 变更

- 模块化 `friends.js`
- 统一工具函数，消除代码重复

## [7.8.4] - 2026-05-27

### 新增

- 实现页面生命周期管理与资源销毁
 - 为每个页面类型（文章、作品、归档、首页等）定义统一的页面管理器接口，包含 `init()` 和 `destroy()` 方法
 - 在 `fetchAndReplaceContent` 切换页面时，调用当前页面管理器的 `destroy()` 方法，清理定时器、事件监听、IntersectionObserver 等
 - 将 `ArticlePageManager`、`SearchController` 等实例挂载到 `window.__currentPageManager` 并统一管理
 - 避免页面切换后残留事件和内存泄漏

### 修复

- 从文章查看页切换到其他页面时，文章查看页不会被销毁

## [7.8.3] - 2026-05-17

### 新增

- 添加背景显示动画

### 变更

- 其他样式优化

## [7.8.2] - 2026-05-17

### 修复

- 无刷新导航后，页面若无特殊记录则自动返回顶部

## [7.8.1] - 2026-05-17

### 修复

- 修复在归档页跳转作品使用无刷新导航的 BUG

## [7.8.0] - 2026-05-17

### 新增

- 支持切换查看文章页时的无刷新导航
- 将大部分跳转改为无刷新导航

## [7.7.2] - 2026-05-16

### 变更

- 统一作品代码缩进

## [7.7.1] - 2026-05-16

### 变更

- 优化无刷新导航性能

## [7.7.0] - 2026-05-16

### 新增

- 新增归档页面

## [7.6.10] - 2026-05-16

### 新增

- `index.html` 首页统计卡片区域新增展示：
 - 文章分类数
 - 文章标签数
 - 作品标签数
- 删除“最近更新”板块，因为功能重复

## [7.6.9] - 2026-05-16

### 变更

- 分离 `friends.html` 中的 JS 代码

## [7.6.8] - 2026-05-16

### 变更

- 维护作品——对一些作品进行修改以同步近来的网站代码

## [7.6.7] - 2026-05-16

### 新增

- 优化 Python 构建脚本
 - 给 `Run.py` 新增 GUI
 - 统一 `SitemapGenerator.py` 的输出

## [7.6.6] - 2026-05-16

### 变更

- 进一步模块化 JS

## [7.6.5] - 2026-05-15

### 变更

- 优化导航栏显示——宽度不再动态变化

## [7.6.4] - 2026-05-15

### 变更

- 重构 `404.html`

## [7.6.3] - 2026-05-13

### 变更

- 改文章列表的按更新时间降序为按发布时间降序

## [7.6.2] - 2026-05-13

### 变更

- 删除页脚冗余 js 代码

### 修复

- 修复列表项可以点击但不显示的问题

## [7.6.1] - 2026-05-12

### 修复

- 修复 Twikoo 输入框暗色主题显示异常的问题

## [7.6.0] - 2026-05-11

### 新增

- 新增[网站设置页面](https://xinyang-gao.github.io/settings/)
 - 自定义鼠标设置
 - 外链弹窗设置
 - 清除 cookie

### 修复

- 修复页脚无法正确获取不蒜子数据的 BUG
- 对页脚进行一点小修改

## [7.5.0] - 2026-05-10

### 新增

- 在页面没有选中导航栏时显示页面标题

## [7.4.1] - 2026-05-10

### 变更

- 不再在 RSS 中包含作品数据

### 修复

- 修复 `robots.txt` 中的错误

## [7.4.0] - 2026-05-10

### 变更

- 拆分 `script.js`，方便管理并优化加载速度
 - Core同步加载：`core.js` 包含基础工具和存储控制，通过 `type="module"` 同步导入。
 - 按需加载：`search-render.js` 仅在进入文章/作品页面时通过 `import()` 动态加载。
 - 空闲时初始化：`ui-effects.js` 使用 `requestIdleCallback` 延迟初始化自定义光标、外链管理等非关键特效。
 - Web Worker：`searchWorker.js` 独立线程处理数据过滤排序，主线程仅负责DOM更新。
 - 精简 `DOMContentLoaded`：仅执行加载导航/页脚、应用主题、启动空闲任务；页面内容初始化通过 `initPageFeatures` 按需处理。
 - Service Worker 预加载：`sw.js` 预缓存 `works.json`、`articles.json` 等关键JSON。

 文件结构：
 ```
 /js/
 ├── core.js      # 核心模块：CONFIG, Utils, StorageController, CookieConsentManager, PerformanceMonitor
 ├── searchWorker.js   # Web Worker：数据过滤、排序、标签提取
 ├── search-render.js  # 按需加载模块：DataManager, UIRenderer, SearchController
 ├── ui-effects.js     # UI特效模块：CustomCursor, ExternalLinkManager, ScrollReveal
 ├── main.js      # 主入口：导航/页脚加载、主题应用、空闲任务调度、页面初始化
 ├── sw.js   # Service Worker：预加载关键JSON
 ```

## [7.3.11] - 2026-05-08

### 变更

- 更新 Twikoo 版本（1.7.7 -> 1.7.9）

## [7.3.10] - 2026-05-08

### 变更

- 优化了 `script.js` 中的一些代码

### 修复

- 修复未同意 cookie 时点击同意无法保存已同意状态的 BUG

## [7.3.9] - 2026-05-08

### 变更

- 将 `avatar.jpg` 转换为 `avatar.webp` 格式，压缩近一半体积

## [7.3.8] - 2026-05-08

### 变更

- 将 CSS font-awesome 依赖改为使用 javascript Font Awesome Kit
- 删除 `article.js` 中对 Mermaid 支持的代码遗留

## [7.3.7] - 2026-05-08

## [7.3.6] - 2026-05-08

## [7.3.5] - 2026-05-07

## [7.3.4] - 2026-05-07

## [7.3.3] - 2026-05-07

## [7.3.2] - 2026-05-07

### 新增

- 增加 `robots.txt`

## [7.3.1.1] - 2026-05-06

### 变更

- 修改 `favicon.ico`，并修复其格式

## [7.3.1] - 2026-05-05

### 变更

- 暂时移除 umami 相关逻辑

### 修复

- 修复一些问题并优化 `script.js` 代码

## [7.3.0] - 2026-05-04

### 新增

- Cookies 支持
 - 新增 `StorageController` 在最顶部，立即初始化并控制所有本地存储
 - 所有 `localStorage` / `sessionStorage` 读写前均调用 `StorageController.isAllowed()`
 - 拒绝 Cookies 时调用 `StorageController.clearAllData()` 清除已有数据，并禁用后续存储
 - 搜索功能改为使用内存数据（挂载到 `window._currentXxxData`），不再依赖缓存
 - 主题、统计记录等均受存储守卫保护
 - 当用户未同意 Cookies 时，浏览器不会留下任何主题、版本、访问时间等记录
- 隐私政策 [查看详情](/privacy/)

## [7.2.3] - 2026-05-04

### 变更

- 将移动端的文章查看器改为可打开的弹窗目录

## [7.2.2] - 2026-05-04

### 变更

- 从 `friends.html` 中分离页脚样式到 `friends.css`

## [7.2.1.3] - 2026-05-04

### 变更

- 回退对 `.nojekyll` 的添加

## [7.2.1.2] - 2026-05-04

### 变更

- 简化 `jekyll-gh-pages.yml` 工作流

## [7.2.1.1] - 2026-05-04

### 变更

- 回退对 `/.github/workflows/jekyll-gh-pages.yml` 的删除

## [7.2.1] - 2026-05-04

### 新增

- 添加 `.nojekyll` 文件以阻止 Markdown 文件被构建

### 变更

- 删除历史遗留文件
 - `/_config.yml`
 - `/.github/workflows/jekyll-gh-pages.yml`

## [7.2.0] - 2026-05-04

### 新增

- 新增 `SitemapGenerator.py` 用于生成 [`sitemap.xml`](/sitemap.xml)

## [7.1.7] - 2026-05-04

### 变更

- 从 `style.css` 和 `footer.html` 中分离页脚样式到 `footer.css`
- 优化页脚样式

## [7.1.6] - 2026-05-04

### 变更

- 将 `README.md` 从 `/assets/source/网站/` 移至根目录 `/`（`ArticleManager.py` 会自动构建）

## [7.1.5] - 2026-05-04

### 变更

- 修改导航栏样式（灵动岛风格）

 ![导航栏新样式](https://s41.ax1x.com/2026/05/04/peHAYHe.jpg)
 ![导航栏旧样式](https://s41.ax1x.com/2026/05/04/peHANAH.jpg)

## [7.1.4] - 2026-05-04

### 变更

- 删除 `style.css` 中对 twikoo 样式的定义，因为已经在 `twikoo.css` 中定义
- 从 `style.css` 中分离导航栏样式到 `navbar.css`

## [7.1.3] - 2026-05-03

### 变更

- 优化“欢迎回来”页面的样式

## [7.1.2] - 2026-05-03

### 变更

- 将文章源文件从 `/articles/source/` 移动到 `/assets/source/`

## [7.1.1] - 2026-05-03

### 变更

- 删除了 `script.js` 中遗留的 SPA 切换动画逻辑：
 - 移除了 `PageManager.loadPage`
 - 移除了 `PageManager.performDrawAnimation`
 - 删除了相关的 pageConfig / SPA 页面切换动画代码

## [7.1.0] - 2026-05-02

### 新增

- 新增自动主题选择 `getTimeBasedTheme()`
 - 6:00–18:00 设为 light；其它时间设为 dark
 - 主题初始化优先使用用户保存的 `localStorage.theme`，否则自动按当前时间选择主题

### 修复

- 不再因 `statistics.json` 缺少 `version` 字段而强制设置暗黑主题

## [7.0.0] - 2026-05-02

### 新增

- 添加网站背景，来源 Bing
- 新增“欢迎回来”覆盖层（默认超过 5 分钟就显示）
- 在 `statistics.json` 中新增 `version` 字段
 - 若缺少 version 字段则强制设置暗黑主题

### 变更

- 重构主页样式
- 重构页脚样式
- 其他样式小修改
- 一些文本修改

## [6.8.2] - 2026-04-26

### 修复

- 修复 `applyTagsToButtons` 方法缺失导致的一系列问题

## [6.8.1] - 2026-04-25

### 新增

- 给图片查看器新增加了旋转、重置按钮
- 增加了图片无法加载提示

### 变更

- 优化了图片查看器的样式

### 修复

- 修复了图片查看器重新加载按钮未生效的问题

## [6.8.0] - 2026-04-25

### 新增

- 在文章列表页新增排序方式，默认为按更新时间降序
- 在文章列表页列表项中显示发布时间和更新时间

### 变更

- 其他小修改

## [6.7.1] - 2026-04-25

### 变更

- 修复友链页面评论区不显示的问题
- 更新并统一使用的[图标库](https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css)

## [6.7.0] - 2026-04-25

### 变更

- 重写评论区样式
- 删除冗余代码

## [6.6.0.1] - 2026-04-24

### 变更

- 更新 `README.md`

## [6.6.0] - 2026-04-24

### 新增

- 为文章查看器添加显示上传日期（原本的日期条目）、修改日期、修改次数

### 变更

- 将 `avatar.jpg` 移动至 `/assets/` 文件夹下

## [6.5.0] - 2026-04-24

### 变更

- 将 python 脚本移动至 `/python/` 文件夹下，移动文件如下：
 - `ArticleManager.py`
 - `WorkManager.py`
 - `Statistic.py`
 - `RssGenerator.py`
 - `run.py`
- 将 json 文件移动至 `/json/` 文件夹下，移动文件如下：
 - `articles.json`
 - `works.json`
 - `friends.json`
 - `statistics.json`
- 修改一些代码中的路径
- 优化 python 脚本的代码，统一格式和输出
- 优化文章查看页 HTML 页面的结构，删除冗余代码

## [6.4.2] - 2026-04-23

### 变更

- 优化“网站更新日志.md”的格式

## [6.4.1] - 2026-04-23

### 变更

- 优化页脚样式

## [6.4.0] - 2026-04-23

### 新增

- 分离文章查看页的图片查看器，现在可以全站调用

### 变更

- 将 js 代码移动至 `/js/` 文件夹，移动文件如下：
 - `script.js`
 - `article.js`
 - `busuanzi.min.js`
 - `image-viewer.js` (新增)
- 将 css 样式移动至 `/css/` 文件夹，移动文件如下：
 - `style.css`
 - `article.css`
 - `image-viewer.css` (新增)
- 在 `404.html` 页面的代码引用改为使用绝对路径

## [6.3.7] - 2026-04-18

### 新增

- 增加 [萌备](https://icp.gov.moe/?keyword=20261221)

### 变更

- 其他小修改
- 优化暗色模式下的卡片边缘对比度

## [6.3.6] - 2026-04-16

### 变更

- 在友链卡片右下角添加网址显示
- 修改了友链页面的一些文本
- 其他小修改

## [6.3.5] - 2026-04-13

### 变更

- 网站页脚最后更新时间自动获取构建时间并由 js 动态加载，不再手动修改
- 优化个人信息页面 tag 排版
- 修改了一些文本

### 修复

- 修复 v6.3.4 更新导致的无刷新导航加载失败问题

## [6.3.4] - 2026-04-13

### 变更

- 修复移动端页面汉堡菜单点击无效的问题
- 调整移动端布局：内容卡片在前，个人信息卡片在后

## [6.3.3] - 2026-04-12

### 新增

- 文章查看器支持更多 markdown 语法
 - [优化代码块显示](/articles/test.html#5-代码块)——新增复制按钮
 - [添加数学公式支持](/articles/test.html#14-数学公式)
 - [添加流程图支持](/articles/test.html#15-图表与流程图)
 - 优化脚注样式

### 变更

- 更新 Twikoo 评论系统版本：1.7.4 -> 1.7.7

## [6.3.2] - 2026-04-12

### 变更

- 文章查看页或 404 页禁止无刷新导航，以修复相关问题

## [6.3.1] - 2026-04-12

### 变更

- 删除 `404.html` 的评论区（因为出现 404 错误时网址不会改变，导致评论区被划分到很多不同页面，页面之间评论不互通，失去作用）
- 同步主站样式到 `404.html`，并优化 `404.html` 页面布局
- 删除 `404.html` 冗余代码

## [6.3.0] - 2026-04-11

### 新增

- 为网站实现 AJAX

## [6.2.1] - 2026-04-11

### 新增

- 更新个人信息卡片显示页面

## [6.2.0] - 2026-04-11

### 新增

- 新增 `rss.xml`（由 `RssGenerator.py` 自动生成）
- 在首页新增个人信息栏

## [6.1.1] - 2026-04-11

### 变更

- 将“隐藏”标签的文章和作品的剔除逻辑从前端移至后端

## [6.1.0] - 2026-04-06

### 新增

- 新增友链页面

## [6.0.4] - 2026-04-06

### 变更

- 优化外链跳转（由单独打开一个页面转为打开一个弹窗）
 - 删除 `link.html`
 - 将代码实现移动至 `script.js`
- 优化文章查看页图片查看器

## [6.0.3] - 2026-04-06

### 变更

- 优化文章查看页的图片懒加载

## [6.0.2] - 2026-04-06

### 新增

- 文章列表和作品列表页支持通过 url 参数搜索
- 点击主页的相应元素会跳转至相应页面
 - 文章总数 → 文章列表页面
 - 作品总数 → 作品列表页面
 - 文章和作品的 tag 标签 → 相应页面的对应搜索

### 变更

- 可以点击文章查看页 tag 标签来直接搜索同标签文章

## [6.0.1] - 2026-04-06

### 变更

- 更换 [Twikoo](https://twikoo.js.org/) 评论的 CDN

## [6.0.0] - 2026-04-06

## [6.0.0-dev6] - 2026-04-06

### 变更

- 重写主页样式（详见本节末）

## [6.0.0-dev5] - 2026-04-06

### 变更

- 回退 v6.0.0-dev4 更改
- 优化 `style.css`（主站样式）——添加元素显示动画（部分内容只有滑动到视窗时才显示）
- 优化 `article.css`
 - 同步前四个开发版的主站样式到文章查看页
 - 添加显示动画
 - 删除冗余样式定义
 - 其他小改动
- 优化文章查看器中的图片查看器
 - 支持同一篇文章内的图片前后查看
 - 支持放大、缩小、重新加载图片功能
 - 在图片下方添加图片介绍小字
- 内置 `busuanzi.min.js`（不再从 DNS 中下载）

## [6.0.0-dev4] - 2026-04-05

### 变更

- 基本重写 `script.js`，更现代化的代码结构

## [6.0.0-dev3] - 2026-04-05

### 变更

- 优化网站样式，基本重写 `style.css`

### 修复

- 修复文章列表和作品列表的暗黑模式显示异常问题

## [6.0.0-dev2] - 2026-04-05

### 新增

- 新增 `Statistic.py` 来统计网站信息
 - 生成 `statistics.json` 记录：
   - 最后更新日期
   - 文章总数
   - 文章总字数
   - 作品总数
   - 所有文章tag
   - 所有文章分类
   - 所有作品tag
 - 此脚本将在 `ArticleManager.py` 和 `WorkManager.py` 执行完毕后被 `run.py` 调用

## [6.0.0-dev1] - 2026-04-04

### 新增

- 新增 `WorkManager.py` 用于将 `./works/作品/` 下的 `metadata.json` 汇总生成 `works.json` 到根目录
- 新增 `run.py` 用于启动 `ArticleManager.py` 和 `WorkManager.py`

    #### 样式变更
    ![首页新样式](https://s41.ax1x.com/2026/04/06/peNUN60.png)
    ![首页旧样式](https://s41.ax1x.com/2026/04/06/peNUtlq.png)

### 变更

- 导航栏的按钮现在居中显示
- 更改文章文件存储
 - 由原来的 `./articles/articles/xxx.md` 改为 `./articles/source/分类/xxx.md`
 - 在 `articles.json` 中添加 `category`（分类）项，分类会显示在文章元数据区
- 更改作品文件存储
 - 由原来的 `./works/作品.html` 改为 `./works/作品/index.html`（HTML类文件改动示例）
 - 在 `./works/作品/` 下添加 `metadata.json` 来存储作品元数据
- 将 `markdown2html.py` 重命名为 `ArticleManager.py`

## [5.3.4] - 2026-04-04

### 变更

- 优化代码结构和性能
 - 优化 `script.js` `article.js` 代码结构
 - 优化 `style.css` `article.css` 样式
- 页面宽度从 850px 改为 1100px
- 文章查看页宽度从 1200px 改为 1300px

## [5.3.3] - 2026-04-04

### 新增

- 在网站页脚新增 [MIT License](https://opensource.org/licenses/MIT) 和 [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0) 声明

### 变更

- 优化网站文章列表布局
 - 添加阅读时间显示
 - 将“作者”“字数”“阅读时间”移动到标题下方

### 修复

- 修复自 v5.0.0（2026-03-28）的修改导致的对 markdown 格式无序、有序列表的 2空格 缩进无法解析的问题

## [5.3.2] - 2026-04-03

### 变更

- 优化网站文章查看页的布局
 - 添加阅读时间显示（阅读时间将由 `markdown2html.py` 计算并写入 `articles.json`）
 - 用图标代替元数据各项解释（鼠标移动到上方会显示描述）
 - 将文章的 tag 标签从元数据中移动到文章末尾并显示为 `#xxx`
 - 分离内容区和评论区的卡片

## [5.3.1] - 2026-04-02

### 变更

- 优化 `style.css` 合并样式
- 优化 `article.css` 合并样式
- 其他小修改

## [5.3.0] - 2026-04-01

### 新增

- 新增文章字数统计功能（由 `markdown2html.py` 生成）
- 文章查看页新增字数统计
- 文章列表新增作者和字数统计

### 变更

- 优化 `articles.json`
 - 新增 `word_count` 和 `total_word_count` 项
 - 删除 `id` 项（文章列表项现在通过 data-url 属性存储跳转链接，不再依赖 id 字段）
- 删除一些冗余代码

## [5.2.0] - 2026-03-31

### 新增

- 增加外链提示功能（`link.html`）

### 变更

- 优化作品列表详情弹窗视觉效果
 - 添加背景模糊和变暗效果
 - 按下非弹窗部分和 `Esc` 键可以退出弹窗

## [5.1.2] - 2026-03-30

### 变更

- 删除文章查看页无意义的标题强调（从 `==={title}===` 改为 `{title}`）

## [5.1.1] - 2026-03-29

### 新增

- 在页脚新增网站存活时间

### 变更

- 修改“关于”页面的文本

## [5.1.0] - 2026-03-29

### 新增

- 添加[不蒜子](https://www.busuanzi.cc/)访问量统计系统
- 在 `404.html` 添加评论区

### 变更

- 将 `markdown2html.py` 从 `/articles` 目录移动至 `/` 目录
- 优化 markdown 文章的元数据
 - 增加 `description` 和 `author`
 - 将 `tag` 改为 `tags`
 - 优化生成的 HTML 文章的元数据模块显示
- 现在 `articles.json` 由 `markdown2html.py` 自动生成

## [5.0.1] - 2026-03-29

### 新增

- 添加自定义网站滚动条
- 添加自定义光标

### 变更

- 将“联系”改为“留言板”（因为原本的练习内容已经在新的页脚中包含）
- 优化明暗模式切换按钮
- 优化页脚显示——将联系方式以图表形式展示在页脚中

### 修复

- 修复首页“查看更新日志”链接跳转错误的问题

## [5.0.0] - 2026-03-28

### 新增

- 添加 [Twikoo](https://twikoo.js.org/) 评论系统
- 在文章查看页增加了图片查看器
- 新增文章查看页浏览记录功能，退出重进后仍能回到阅读位置
- 在文章查看页增加了阅读进度条

### 变更

- 优化网站样式（详见本节末）
- 更改文章查看页显示逻辑
 - 由原本的 `/articles/?article=${encodeURIComponent(article.title)}` 获取参数调用 markdown 文件改为由 `markdown2html.py` 预生成 HTML 文件（同时，文章列表的跳转改为 `/articles/{encodeURIComponent(article.title)}.html`）
 - 将 markdown 中的元数据标识从 `+++` 改为 `---`
- 删除文章查看页的冗余代码
- 在文章查看页显示的图片不会再超出内容框架范围
- 在文章查看页实现了图片懒加载（未滚动到图片位置则不加载）

### 修复

- 修复文章查看页暗黑模式适配不全的 BUG
- 修复文章查看页导航栏显示在“首页”的 BUG

    ![旧样式](https://s41.ax1x.com/2026/03/28/pe1QOXV.png)
    ![新样式](https://s41.ax1x.com/2026/03/28/pe1QokQ.png)

## [4.2.0] - 2026-03-27

### 新增

- 增加了暗黑模式
- 增加了一篇文章
- 增加了一个作品

### 已知问题

- 文章查看页未适配
- 在切换页面时会闪烁

## [4.1.0] - 2026-03-15

### 变更

- 支持在文章查看页显示导航栏
- 其他小修改
- 动画优化
 - 优化列表项显示动画：每个列表项从下方渐显滑入
 - 优化作品详情弹窗动画
 - 优化文章查看页动画
- 代码优化——删除多余的 `style.css` 代码

## [4.0.0] - 2026-03-14

### 变更

- 为了进行 SEO 优化，重构了网站模式：从 SPA 转为 MAP
 - 分离导航栏（导航栏代码移动至 `navbar.html`，修改导航链接从查询参数形式为直接的 HTML 文件链接）
 - 移动 `pages` 文件夹中的文件到根目录，并为每个文件创建了完整的 HTML 结构
 - 更新 `script.js` 以适应多页面模式：
   - 移除了页面动态加载逻辑（`PageManager.loadPage`）
   - 添加了页面特定的初始化函数
   - 根据当前页面路径初始化相应的功能（问候语、文章列表、作品列表等）
   - 简化了导航管理，保留了移动菜单和返回顶部功能
- 其他小修改
- 由于模式更换，被迫将原动画改为信纸淡入淡出（没想到怎么在多页面模式下实现原来的动画效果）

## [3.4.0] - 2026-03-08

### 变更

- 修改了“关于”页面文本（终于不是占位文本啦）
- 其他小修改
- 重构 `script.js`，优化命名与逻辑

## [3.3.2] - 2026-02-05

### 新增

- 增加了一个作品

### 变更

- 修改了“首页”（跟随时间动态调整）和“关于”页面文本
- 其他小修改

## [3.3.1.1] - 2026-01-06

### 变更

- 更新 `LICENSE` 文件

## [3.3.1] - 2025-12-28

### 新增

- 隐藏带有“隐藏”标签的文章与作品

### 变更

- 修复作品列表页在滚动后打开详情页会出现的显示问题
- 文章查看页目录中的不同级别标题具有更明显的视觉差异
- 优化 `script.js` 结构
 - 性能优化：为 `SearchManager` 中搜索输入添加了防抖功能；使用 DOMParser 替代 innerHTML 直接操作；优化了事件监听器的管理
 - 代码优化：合并 `fetchWorksData` 和 `fetchArticlesData` 为通用 `fetchData` 函数；合并列表生成函数，减少重复代码；使用 `.list-item` 替代原来的 `.work-item` 和 `.article-item`；使用统一的 `.list-item-header`、`.list-item-title`、`.list-item-meta`、`.list-item-description` 类；使用 `.tag` 类替代原来的 `.work-tag`、`.article-tag`、`.tech-tag`；将 `handleWorkItemClick` 和 `handleArticleItemClick` 合并为 `handleListItemClick`；移除 `setupWorkItemsInteraction` 和 `setupArticleItemsInteraction`，使用统一的 `setupListItemsInteraction`；重构 `SearchManager`；统一了命名规范并拆分了长函数
- 优化 `style.css` 结构——合并 `.work-item` 和 `.article-item` 为 `.list-item`
- 修改了一些文本

## [3.3.0] - 2025-12-27

### 新增

- 文章和作品列表页可以选择标签搜索了（相应地，移除了搜索中的“标签”搜索功能）
- 文章查看页面菜单标题现在追踪正文

### 变更

- 移动端菜单点击后自动关闭
- 优化 `script.js` 结构
 - 优化动画使其更加流畅、自然
 - 减少不必要的 DOM 操作和重绘
 - 优化代码结构和可维护性
 - 添加更完善的错误处理
 - 添加更详细的错误日志
- 优化 `style.css` 结构
- 修改了一些文本

## [3.2.1] - 2025-12-25

### 变更

- 修复文章页面无法获取到元数据的问题（GitHub Page 的 Jekyll 会识别并删除以 `---` 为标识符的文件的元数据，于是将 `---` 都改为 `+++` 解决了这个问题）
- 更改作品“统计计算器”为网站新样式，同时大幅精简代码
- 优化 `style.css` 结构

## [3.2.0] - 2025-12-23

### 新增

- 文章和作品页搜索功能，支持搜索“标题”“描述”“标签”“日期”和“所有”

### 变更

- 优化文件结构
- 修改了一些文本
- 修改了 `script.js` 中的一些函数
- 移除 `works.json` 中的 `image`
- 将一些路径改为绝对路径

## [3.1.1] - 2025-12-21

### 新增

- 文章查看页面（目录 + 内容）
- 首页新增“查看网站更新日志”链接

### 变更

- 优化导航栏样式
- 清理和优化代码结构（主要是 `script.js`）
 - 将函数定义移出 `DOMContentLoaded` 回调
 - 提取 `generateTagsHTML` 函数
 - 增强了对网络请求、数据解析和 DOM 操作的错误处理
 - 增加了对 `localStorage` 数据和 DOM 元素存在的检查
 - 添加了一些注释
- 修改了一些样式
- 修改了一些文本

### 修复

- 修复 404 页面的“返回首页”按钮指向的不是根目录的 `index.html` 的问题
- 修复网站图标不显示的问题

## [3.1.0] - 2025-12-20

### 新增

- 新增页面切换动画

### 变更

- 优化网站文件结构，更方便维护
- 优化作品详情查看页样式和动画
- 优化 `works.json` 结构（合并了一些条目）
- 清理上个样式残留的自定义光标和视差背景相关代码
- 清理多余无用文件
- 同步 `404.html` 页面的样式到新样式并修改了一些文本
- 作品页从卡片流样式修改为列表样式

## [3.0.0] - 2025-12-19

### 变更

- 重构样式，从科技风改信“封”
- 修改了一些文本

> 下面的更新日志已经不具有参考价值，仅记录（虽然记录得也不全）
> 在这之前的可以分为两个版本 v1.0 和 v2.0
> 其中 v1.0 就是复制了一个制作好的简易博客主题
> v2.0 舍弃了 v1.0 的项目，全部重做，风格是科技风，不过 2.0 版本时网站并不完善，更新日志也没有留下太多（其中有一部分是查看 Git 历史记录撰写的）

## 2025-12-06

### 变更

- 优化网站性能
- 优化样式

## 2025-12-03

### 变更

- 分离导航栏代码
- 一些小修改

## 2025-12-02

### 变更

- 优化导航栏样式
- 一些小修改

## 2025-11-30

### 变更

- 优化网站性能

## 2025-11-23

### 新增

- 新增了一个作品：`车轮模拟.html`

## 2025-10-22

### 新增

- 新增了一个（也可以说是两个）作品：`朗诵1.html`（和 `朗诵2.html`）

### 变更

- 优化作品 `朗诵1.html`（和 `朗诵2.html`）中的图片，以及修复其中的一些链接跳转问题

## 2025-09-08

### 新增

- 404页面（`404.html`）
- 新增触屏支持（在初始页面可以通过屏幕上滑进入，以前只能使用鼠标滚轮）

## 2025-09-07

### 变更

- 大量文件代码重构和移动
- 分离和部分优化了作品 `统计计算器.html` 的 js 和 css 代码
- 缩短切换页面的间隙时间
- 优化作品页面卡片流布局

## 2025-05-30

### 新增

- 新增了一个作品：`统计计算器.html`

## 2025-05-24

### 新增

- 在 `file.json` 中新增了一项内容 `gaoyaqing的画.jpg`

## 2025-05-16

### 变更

- 更新页脚文件 `footer.html`

## 2025-05-02

### 变更

- 代码和样式优化

## 2025-05-01

### 新增

- 新增了一个文章：`dilimoxieppt`
- 增加文件系统
- 添加文章阅读器
- 增加了一个自定义 markdown 语法：`<file src="文件链接" title="文件标题" type="文件类型" url="跳转链接">`

### 变更

- 代码和样式优化
- 更新 `404.html`
- 将导航栏页脚移动至通用脚本

## 2025-04-30

### 新增

- 新增文章页面

### 变更

- 分离 HTML、CSS、JS 文件并优化代码
- 优化文件结构

## 2025-04-29

### 新增

- 新增网站图标（注：时间上从加入起图标就一直不显示，2025-12-21 才修复）

### 变更

- 一些样式优化

## 2025-04-27

### 新增

- 新增网站配置文件：`jekyll-gh-pages.yml`、`jekyll-docker.yml`

### 变更

- 合并两个 html 文件：`content.html` 和 `index.html`

## 2025-04-26

### 变更

- 大量文件代码重构和移动
- 优化页面布局

## 2025-03-14

### 变更

- 优化 markdown 查看器

### 修复

- 修复一些链接指向问题

## 2025-03-13

### 变更

- 优化代码

## 2025-03-12

### 变更

- 优化代码

## 2025-03-11

### 变更

- 修复跨域问题（注：实际上当时根本没修复）

## 2025-03-03

### 变更

- 在新窗口打开文章
- 优化代码

## 2025-03-02

### 新增

- 新增日夜模式切换
- 新增 `404.html`

### 变更

- 优化代码

## 2025-03-01

### 变更

- 优化代码

## 2025-02-28

### 变更

- 优化代码

## 2025-02-23

### 变更

- 优化一些文本
- 优化代码

## 2025-02-22

### 新增

- 初始版本
 - 新增 `index.html`
 - 新增 `LICENSE`（MIT License）
