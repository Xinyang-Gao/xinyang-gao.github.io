// /js/entry/main.ts
// 精简后的入口，仅负责启动应用

import { AppInitializer } from '/js/core/app-initializer.js';

// 暴露全局函数（供其他模块调用）。router 属于 shell 链，必须静态引入；
// ui-effects 只在被外部真正调用时才加载，不占入口体积。
import { fetchAndReplaceContent } from '/js/router/router.js';

// 以下函数仍保留在此，因为它们是全局 API
export async function clearAllServiceWorkerCache() {
  if ('serviceWorker' in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    for (const registration of registrations) {
      await registration.unregister();
    }
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames.map((name) => caches.delete(name)));
    console.log('[SW] 所有 Service Worker 缓存已清除并注销');
    window.location.reload();
  }
}

// 启动应用
document.addEventListener('DOMContentLoaded', () => {
  AppInitializer.start();
});

// 暴露必要函数到全局
window.fetchAndReplaceContent = fetchAndReplaceContent;
// 保持全局 API 的同步签名，内部按需加载 ui-effects chunk
window.refreshScrollReveal = () => {
  void import('/js/ui/ui-effects.js')
    .then(({ refreshScrollReveal }) => refreshScrollReveal())
    .catch(console.warn);
};
window.clearAllServiceWorkerCache = clearAllServiceWorkerCache;
