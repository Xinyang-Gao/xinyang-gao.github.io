/**
 * 产物压缩的单一真源：build/node/minify-assets.mjs 与 build/node/verify-minified.mjs 共用。
 *
 * 放在同一个模块里，避免"压缩时用一套参数、校验时用另一套参数"导致误判。
 */
import { minify as minifyHtml } from 'html-minifier-terser';
import { transform as transformCss } from 'lightningcss';
import { minify as minifyJs } from 'terser';

/** 内联脚本与静态脚本共用的 Terser 配置 */
export const TERSER_OPTIONS = {
  ecma: 2020,
  compress: {
    passes: 2,
    drop_debugger: true,
    drop_console: false,
  },
  mangle: {
    toplevel: false,
  },
  format: {
    comments: /^!/,
  },
};

export const HTML_OPTIONS = {
  collapseWhitespace: true,
  // 保留标签之间的单个空格，避免中英文/内联元素被粘连
  conservativeCollapse: true,
  collapseInlineTagWhitespace: false,
  removeComments: true,
  ignoreCustomFragments: [],
  ignoreCustomComments: [/^!/],
  removeEmptyAttributes: true,
  removeOptionalTags: false,
  removeRedundantAttributes: false,
  removeScriptTypeAttributes: false,
  removeStyleLinkTypeAttributes: false,
  removeTagWhitespace: false,
  useShortDoctype: true,
  preserveLineBreaks: false,
  caseSensitive: true,
  keepClosingSlash: true,
  minifyCSS: true,
  minifyJS: TERSER_OPTIONS,
  minifyURLs: false,
  sortAttributes: false,
  sortClassName: false,
};

export function isModuleLike(code) {
  return /(^|\n)\s*(import|export)\s/m.test(code);
}

/**
 * 兜底压缩：用于含非法 HTML 的历史页面（例如正文里出现 `<2026年寒假>` 这种
 * 裸尖括号文本，严格 HTML 解析器会报 Parse Error）。
 *
 * 只做两件绝对安全的事：删普通 HTML 注释、折叠标签间空白；
 * <pre>/<textarea>/<script>/<style> 内容与 <!--! 许可注释 --> 原样保留。
 */
const PROTECTED_BLOCK = /<(pre|textarea|script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const LICENSE_COMMENT = /<!--![\s\S]*?-->/g;

export function fallbackMinifyHtml(source) {
  const slots = [];
  const mask = (match) => {
    slots.push(match);
    return `\u0000M${slots.length - 1}\u0000`;
  };
  let text = source.replace(LICENSE_COMMENT, mask).replace(PROTECTED_BLOCK, mask);
  text = text.replace(/<!--[\s\S]*?-->/g, '');
  text = text.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < slots.length; i += 1) {
    text = text.replace(`\u0000M${i}\u0000`, slots[i]);
  }
  return text;
}

/**
 * 历史作品页里偶尔把尖括号当书名号用，例如 <2026年寒假>。这不是标签，
 * 但严格 HTML 解析器会报 Parse Error，整页只能退到兜底压缩（内联 JS/CSS
 * 与属性都压不到）。这里先把这类非标签片段转义成实体，再交给严格压缩器。
 *
 * 两道保险：字符白名单只允许数字、中文、字母与常用标点（排除 `|` `,` `:`
 * 等 JS 语法字符），并且 <pre>/<textarea>/<script>/<style> 整块跳过，
 * 不会碰到内联代码里的比较表达式。转义后浏览器显示完全一致。
 */
const BARE_ANGLE_TEXT = /<([0-9\u3400-\u9fff][0-9\u3400-\u9fffA-Za-z·、，。！？\s]{0,40})>/g;

export function sanitizeBareAngleText(source) {
  const slots = [];
  const mask = (match) => {
    slots.push(match);
    return `\u0000S${slots.length - 1}\u0000`;
  };
  let text = source.replace(PROTECTED_BLOCK, mask);
  text = text.replace(BARE_ANGLE_TEXT, (_match, inner) => `&lt;${inner}&gt;`);
  for (let i = 0; i < slots.length; i += 1) {
    text = text.replace(`\u0000S${i}\u0000`, slots[i]);
  }
  return text;
}

/** HTML：先做安全的尖括号转义，再优先严格压缩，解析失败才降级为兜底压缩 */
export async function compressHtml(source) {
  const prepared = sanitizeBareAngleText(source);
  try {
    return {
      code: await minifyHtml(prepared, HTML_OPTIONS),
      strategy: 'html-minifier-terser',
      sanitized: prepared !== source,
    };
  } catch {
    return { code: fallbackMinifyHtml(source), strategy: 'regex-fallback', sanitized: false };
  }
}

export function compressCss(source, rel) {
  return transformCss({
    filename: rel,
    code: Buffer.from(source, 'utf8'),
    minify: true,
  }).code.toString('utf8');
}

export async function compressJs(source) {
  const result = await minifyJs(source, { ...TERSER_OPTIONS, module: isModuleLike(source) });
  if (result.code === undefined || result.code === null) {
    throw new Error('Terser 未返回代码');
  }
  return result.code;
}
