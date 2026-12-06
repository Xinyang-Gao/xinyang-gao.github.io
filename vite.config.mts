import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { cssPipeline } from './build/node/css-pipeline.mts';
import { contentPlugin, finalizePlugin } from './build/node/plugins.mts';

/**
 * 以配置文件自身位置为基准解析路径，
 * 避免依赖 `process.cwd()`（CI 与本地的工作目录可能不同）。
 */
const root = fileURLToPath(new URL('.', import.meta.url));
const r = (...parts: string[]) => resolve(root, ...parts);

/**
 * MINIFY=0 是「改造前对照 / 本地调试」开关：
 *   - Vite 回到默认 minify（不启用 Terser 的 mangle / 多轮 compress）
 *   - finalizePlugin 跳过产物压缩、搜索索引与校验
 * 于是这一轮 dist 恰好等价于引入压缩与搜索之前的构建产物，
 * 可以直接与完整构建做同轮次的体积与内容保真对比。
 */
const minifyDisabled = process.env.MINIFY === '0' || process.env.MINIFY === 'false';

export default defineConfig({
  root,
  base: '/',
  /**
   * dev 时从这里 serve 站点根文件（含 /js/vendor/*.min.js）。
   * build 时**不**由 Vite 复制：见下方 build.copyPublicDir。
   */
  publicDir: r('src/public'),
  /**
   * 构建链全部由 Vite 插件驱动：
   *   contentPlugin  (buildStart)  → Python 内容侧
   *   Vite 自身                    → TS 打包 / JS 压缩 / CSS 管线
   *   finalizePlugin (closeBundle) → 产物压缩 / Pagefind 索引 / 校验
   * dev 时三个插件都不生效（apply: 'build'）。
   */
  plugins: [contentPlugin(), cssPipeline(), finalizePlugin()],
  resolve: {
    alias: {
      '/js': r('src/js'),
      '/css': r('src/css'),
      '/assets': r('src/assets'),
    },
  },
  build: {
    /**
     * ⚠️ 构建时会有两条 `INEFFECTIVE_DYNAMIC_IMPORT` 警告，属**预期行为**，不要"修"：
     *   · `button-manager.ts` → `import('/js/data/settings.js')`
     *   · `settings.ts` → `import('/js/ui/ui-effects.js')`
     * 这两个模块同时被别处静态导入，所以动态导入不会把它们切成独立 chunk
     * （代码已在主包里，运行时正常）。
     * 之所以保留动态写法，是因为 settings ↔ ui-effects 相互引用，
     * 用动态 import **打破循环依赖** —— 改成静态 import 会真的产生循环。
     */
    outDir: 'dist',
    /**
     * 必须保持 false：dist 由 Python 内容侧与前端侧共同写入，Vite 只是其中一步，
     * 默认清空会删掉已生成的 HTML / JSON / RSS。
     * 需要干净构建用 `npm run build:clean`（BUILD_CLEAN=1），
     * 由 contentPlugin 给 Python 传 --clean，而不是让 Vite 清 dist。
     */
    emptyOutDir: false,
    /**
     * src/public 由 Python 的 static_assets.py 负责同步：它会渲染 {{SITE_URL}}
     * 占位符（robots.txt 的 Sitemap 必须是绝对地址）。若让 Vite 也复制一份，
     * 原样文件会覆盖渲染结果，所以 build 阶段关掉 publicDir 复制，dev 阶段仍生效。
     */
    copyPublicDir: false,
    target: 'es2020',
    assetsDir: 'assets',
    sourcemap: false,
    /**
     * JS 压缩：用 Terser 取代默认的 oxc/esbuild minify。
     * 除了删空白与注释，Terser 还会做标识符缩短（mangle）和多轮死代码消除，
     * 压缩率更高。terser 是 Vite 的可选依赖，已加入 devDependencies。
     *
     * mangle.toplevel 必须保持 false：产物是多 chunk ESM，chunk 之间的
     * import/export 名称由 Rollup 生成并相互引用；单独改写某个 chunk 的
     * 顶层名字会打断跨 chunk 引用。局部变量名缩短不受此限制，照常生效。
     */
    minify: minifyDisabled ? undefined : 'terser',
    terserOptions: {
      module: true,
      maxWorkers: 4,
      compress: {
        passes: 2,
        drop_debugger: true,
        // 保留 console.*：站点依赖它输出调试与第三方库状态
        drop_console: false,
      },
      mangle: {
        toplevel: false,
      },
      format: {
        // 保留 /*! LICENSE */ 等许可声明，其余注释一律移除
        comments: /^!/,
      },
    },
    // 产物体积统计需要额外压缩计算，CI 上无意义且拖慢构建
    reportCompressedSize: false,
    chunkSizeWarningLimit: 1024,
    rollupOptions: {
      /**
       * 入口 = 所有被 HTML / Python 生成器**硬编码引用**的产物路径。
       *
       * 以前用 `preserveModules: true`，靠"源码路径 == 产物路径"这层巧合让
       * 硬编码的 `/js/pages/about.js` 之类成立，代价是 47 个模块原样输出、
       * 首屏要发几十个请求。改成真正打包后必须显式声明这些入口，
       * 并配合 `entryFileNames: '[name].js'` 固定输出路径，硬编码才继续有效。
       *
       * 其余页面脚本（home-manager / search-render / stats-manager / friends-manager /
       * image-viewer / twikoo-manager / privacy-content 等）由 router 动态 import，
       * Rollup 会自动切成独立 chunk 并改写引用，无需在此声明。
       */
      input: {
        'js/entry/main': r('src/js/entry/main.ts'),
        'js/pages/404': r('src/js/pages/404.ts'),
        'js/pages/about': r('src/js/pages/about.ts'),
        'js/pages/article': r('src/js/pages/article.ts'),
        'js/pages/timeline': r('src/js/pages/timeline.ts'),
        // 图库是独立页面：不加载 main.js，需要自己的入口才能产出 /js/pages/gallery.js；
        // 页面内按需懒加载与主站共用的图片查看器 chunk
        'js/pages/gallery': r('src/js/pages/gallery.ts'),
        // Service Worker 必须独立：它有自己全局作用域，不能与页面代码共享 chunk
        'js/data/sw': r('src/js/data/sw.js'),
      },
      output: {
        // 固定文件名（不带 hash）：HTML 与生成器里是硬编码路径，改名即 404。
        // 缓存失效靠 HTML 上的 ?v= 参数与 SW 的 Stale-While-Revalidate，
        // SW 注释里也明确写着"产物无 hash"，这里保持一致。
        entryFileNames: '[name].js',
        chunkFileNames: 'js/chunk/[name].js',
        assetFileNames: '[name].[ext]',
      },
    },
  },
  server: {
    host: true,
    port: 5173,
    strictPort: false,
    open: false,
    fs: {
      // 允许访问工作区根目录下的 src / dist，便于 dev 调试构建产物
      allow: [r('src'), r('dist')],
      strict: true,
    },
  },
  preview: {
    host: true,
    port: 4173,
  },
});
