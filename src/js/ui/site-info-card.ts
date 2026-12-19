// /js/ui/site-info-card.ts
// 网站信息卡渲染器。
//
// 内容分级（先定层级再排版，留个痕迹方便以后回看）：
//   primary   —— 站点身份：小头像 + 站名 + 一句话，读者先知道这是谁的地方
//   secondary —— 一句近况：建站日 / 天数 / 文章 / 作品。数字是重点，句子是容器
//   tertiary  —— 两个出口改成文字链，不再并排两个带箭头的框
//   收尾      —— 「此刻」一整段话 + 可选疑问 + 两个小选项，放在卡片末尾
//
// 之前是「三行图标 + 标签式数据 + 两个并排按钮 + 三段分段文案」：
// 图标把视线拉到行首，数据被拆成互相无关的条目，两个按钮又一样重，
// 加上独立背景的文案块，整张卡片没有一处是主角。这轮按层级重排：
// 拿掉图标和多余的分隔线，用字重 / 字色 / 留白分组（§2.1 §2.2 §8.5），
// 只留一条分隔线把「此刻」和上面的站点信息分开（§3.6 组外间距大于组内）。
// 所有取值都来自 core/variables.css 的既有 token，不新增颜色或字号。

import { CONFIG, Utils } from '/js/core/core.js';
import { dataService } from '/js/core/data-service.js';
import { getWeather, subscribeWeather } from '/js/core/weather-service.js';
import { ensureLunar, getLunar, subscribeLunar } from '/js/core/lunar-service.js';
import { generateAmbientText, type AmbientText } from '/js/ui/site-ambient-text.js';

/** 容器 id：模板与 Python 生成器里的挂载点 */
export const SITE_INFO_CONTAINER_ID = 'site-info-card-container';
/** 「此刻」节点 id，天气到达后单独更新它 */
const AMBIENT_ID = 'siteAmbientText';
/** 建站日期展示格式 */
const BIRTH_LABEL = formatBirth(CONFIG.SITE_BIRTH);

let cachedHTML: string | null = null;

/** 统计数字：SPA 重渲染时先用已知值同步出图，避免占位符在每次跳转时闪一下 */
const statsCache: { articles: string | null; works: string | null } = {
  articles: null,
  works: null,
};

/** 天气订阅句柄：重复渲染时先解绑，避免叠加出多个监听 */
let unsubWeather: (() => void) | null = null;
/** 农历订阅句柄 */
let unsubLunar: (() => void) | null = null;
/** 整点重绘的定时器是页面级单例（跨小时都要换文案），只需启动一次 */
let ambientClockStarted = false;

/** 选过的小选项：只属于当前这组对话，文案换组就清掉；刷新页面重新可玩 */
let chosen: { key: string; index: number } | null = null;
/** 当前这组文案，供选项点击时取回应 */
let currentText: AmbientText | null = null;

function formatBirth(birth: Date): string {
  const y = birth.getFullYear();
  const m = String(birth.getMonth() + 1).padStart(2, '0');
  const d = String(birth.getDate()).padStart(2, '0');
  return `${y}.${m}.${d}`;
}

export function generateSiteInfoCardHTML(): string {
  const age = Utils.getSiteAgeParts(CONFIG.SITE_BIRTH);
  return `
    <div class="profile-card site-info-card">
      <div class="site-info__identity">
        <img
          class="site-info__avatar"
          src="/assets/avatar.webp"
          alt="GaoXinYang"
          width="56"
          height="56"
          decoding="async"
        >
        <div class="site-info__who">
          <p class="site-info__name">GaoXinyang's Website</p>
          <p class="site-info__tagline">放一些文章还有些古怪的小玩意~</p>
        </div>
      </div>

      <p class="site-info__lede">从 ${BIRTH_LABEL} 起，这里慢慢攒了 <a href="/articles/"><b id="siteStatArticles">${statsCache.articles ?? '—'}</b> 篇文章</a>、<a href="/works/"><b id="siteStatWorks">${statsCache.works ?? '—'}</b> 个作品</a>，到今天已经 <b>${age.days}</b> 天了。</p>

      <p class="site-info__links"><a class="site-info__link" href="/about/">关于我</a><span class="site-info__dot" aria-hidden="true">·</span><a class="site-info__link" href="/contact/">留句话</a></p>

      <div class="site-ambient" id="${AMBIENT_ID}" aria-live="polite"><p class="ambient-copy"><span class="ambient-body"></span><span class="ambient-question"></span><span class="ambient-reply"></span></p><div class="ambient-choices" role="group" aria-label="回一句" hidden></div></div>
    </div>
  `;
}

/**
 * 把「此刻」写进 DOM：正文一整段，末尾可能跟着疑问、选项与选后的回应。
 * 逐段比较，只有变化的那段才动 DOM —— 否则天气每刷新一次都要无谓重排。
 */
function paintAmbient(root: HTMLElement): void {
  const text = generateAmbientText(getWeather(), getLunar());
  currentText = text;
  // 跨小时或天气换了对话组，之前的选择就答非所问了，清掉重新开放选项
  if (chosen && chosen.key !== text.key) chosen = null;

  const body = root.querySelector<HTMLElement>('.ambient-body');
  const question = root.querySelector<HTMLElement>('.ambient-question');
  const reply = root.querySelector<HTMLElement>('.ambient-reply');
  const choices = root.querySelector<HTMLElement>('.ambient-choices');

  if (body && body.textContent !== text.body) body.textContent = text.body;

  if (question) {
    const value = text.question ?? '';
    if (question.textContent !== value) question.textContent = value;
    question.hidden = !text.question;
  }

  if (reply) {
    const value = chosen && text.replies ? text.replies[chosen.index] : '';
    if (reply.textContent !== value) reply.textContent = value;
    reply.hidden = !value;
  }

  if (choices) {
    const show = !!text.question && !!text.choices && !chosen;
    if (show && text.choices) {
      const wanted = text.choices;
      const buttons = choices.querySelectorAll<HTMLButtonElement>('button[data-choice]');
      if (buttons.length !== wanted.length) {
        choices.replaceChildren(
          ...wanted.map((label, i) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'ambient-choice';
            button.dataset.choice = String(i);
            button.textContent = label;
            return button;
          }),
        );
      } else {
        buttons.forEach((button, i) => {
          if (button.textContent !== wanted[i]) button.textContent = wanted[i];
        });
      }
    }
    choices.hidden = !show;
  }
}

/**
 * 「此刻」随三件事变：天气到达、农历到达（都异步）与跨小时（时段词变了）。
 * 天气 / 农历走订阅而不是轮询；整点重绘走一个 60s 的检查。
 */
function bindAmbientText(): void {
  const el = document.getElementById(AMBIENT_ID);
  if (!el) return;

  const paint = (): void => paintAmbient(el);
  paint();

  // 覆盖式赋值：SPA 重复渲染同一个节点时不会叠加监听
  el.onclick = (event) => {
    const target =
      event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>('button[data-choice]')
        : null;
    if (!target || !el.contains(target) || !currentText?.replies) return;
    const index = Number(target.dataset.choice);
    if (index !== 0 && index !== 1) return;
    chosen = { key: currentText.key, index };
    paint();
  };

  unsubWeather?.();
  unsubWeather = subscribeWeather(() => paint());
  unsubLunar?.();
  unsubLunar = subscribeLunar(() => paint());
  // 农历与天气都是"用到才取"，这里顺手发起一次（幂等，已缓存则直接返回）
  void ensureLunar();

  if (!ambientClockStarted) {
    ambientClockStarted = true;
    setInterval(() => {
      // 节点可能已被 SPA 换掉，重新取一次；取不到就等下次渲染再绑
      const now = document.getElementById(AMBIENT_ID);
      if (now) paintAmbient(now);
    }, 60_000);
  }
}

/**
 * 用统计数据刷新一句话里的两个数字。
 * dataService 自带内存缓存与并发去重，SPA 每次跳转都调用也不会重复请求。
 * 拿到新数字后把 cachedHTML 置空，让下一次渲染直接带上正确的值。
 */
async function refreshStats(): Promise<void> {
  try {
    const stats = await dataService.getStatistics();
    const articles = stats.total_articles == null ? null : String(stats.total_articles);
    const works = stats.total_works == null ? null : String(stats.total_works);
    const changed = articles !== statsCache.articles || works !== statsCache.works;
    statsCache.articles = articles;
    statsCache.works = works;
    if (!changed) return;

    cachedHTML = null;
    const articlesEl = document.getElementById('siteStatArticles');
    const worksEl = document.getElementById('siteStatWorks');
    if (articlesEl && articles != null) articlesEl.textContent = articles;
    if (worksEl && works != null) worksEl.textContent = works;
  } catch (err) {
    console.warn('[SiteInfoCard] 统计信息加载失败:', err);
  }
}

export function renderSiteInfoCard(): void {
  const container = document.getElementById(SITE_INFO_CONTAINER_ID);
  if (!container) return;

  if (!cachedHTML) {
    cachedHTML = generateSiteInfoCardHTML();
  }

  if (container.innerHTML !== cachedHTML) {
    container.innerHTML = cachedHTML;
    bindAmbientText();
    const card = container.querySelector('.profile-card');
    if (card) {
      requestAnimationFrame(() => card.classList.add('visible'));
    }
  } else {
    // DOM 未变（同一个容器节点）：订阅仍然有效，但农历 / 天气可能刚到，
    // 重新绑一次并刷一遍文案（内部逐段比较，没变化就不动 DOM）
    bindAmbientText();
    const card = container.querySelector('.profile-card');
    if (card && !card.classList.contains('visible')) {
      requestAnimationFrame(() => card.classList.add('visible'));
    }
  }

  void refreshStats();
}
