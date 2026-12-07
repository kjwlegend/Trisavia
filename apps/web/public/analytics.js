// Public pageviews and four explicit public link actions. No private UI events.
(() => {
  const hostname = 'trisavia.kjwlabs.com';
  const website = '1f32ccb6-71b3-4b5e-b09c-bae351c0d522';
  const titles = new Map([
    ['/', 'Trisavia'], ['/releases', 'Trisavia · Releases'],
    ['/kanban', 'Trisavia · Development'], ['/intro', 'Trisavia · Introduction'],
    ['/intro/sources.html', 'Trisavia · Sources'],
  ]);
  function allowed() {
    try {
      return location.protocol === 'https:' && location.hostname === hostname && !location.port
        && navigator.globalPrivacyControl !== true
        && ![navigator.doNotTrack, window.doNotTrack].includes('1')
        && !localStorage.getItem('umami.disabled');
    } catch { return false; }
  }
  function publicPage(value) {
    try {
      const url = new URL(value, location.origin);
      if (url.origin !== location.origin) return null;
      const pathname = url.pathname === '/intro/index.html' ? '/intro/' : url.pathname;
      const path = pathname.replace(/^\/(en|zh-CN)(?=\/|$)/, '').replace(/\/$/, '') || '/';
      // The public introduction keeps its current slide in a numeric fragment.
      if (url.hash && !(path === '/intro' && /^#slide-[1-9]\d{0,2}$/.test(url.hash))) return null;
      // Account callbacks use fragments; unknown query keys also fail closed.
      for (const [key, value] of url.searchParams) {
        if (!/^utm_(source|medium|campaign|term|content|id)$/.test(key)
          && !(key === 'atlas' && value === '1')) return null;
      }
      const title = titles.get(path);
      return title ? {url: pathname, title} : null;
    } catch { return null; }
  }
  if (!allowed() || !publicPage(location.href) || window.umami
    || document.querySelector('script[data-trisavia-analytics]')) return;

  const eventNames = new Set([
    'development_board_link_click', 'release_notes_link_click',
    'world_map_link_click', 'introduction_world_link_click',
  ]);
  const sentEvents = new Set();
  const deferredClicks = new Set();
  let pendingEvent;
  window.trisaviaAnalyticsBeforeSend = (type, payload) => {
    // Pageviews and named actions have separate payload allowlists.
    if (!allowed() || !publicPage(location.href) || type !== 'event' || !payload
      || payload.data || payload.website !== website || payload.hostname !== hostname) return false;
    if (payload.name !== undefined) {
      if (!eventNames.has(payload.name) || payload.name !== pendingEvent || sentEvents.has(payload.name)) return false;
      sentEvents.add(payload.name);
      // Custom actions contain no page URL, title, referrer, properties or IDs.
      return {website, hostname, name: payload.name};
    }
    const page = publicPage(payload.url);
    if (!page) return false;
    return {website, hostname, ...page, referrer: '', screen: payload.screen, language: payload.language};
  };
  document.addEventListener('click', event => {
    if (!event.isTrusted || event.defaultPrevented || event.button !== 0
      || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !allowed() || !publicPage(location.href)
      || typeof window.umami?.track !== 'function') return;
    // A later document/window listener can still cancel the default action.
    // A task (not a microtask) waits until the complete dispatch has finished.
    const send = () => {
      if (event.defaultPrevented || !allowed()) return;
      const page = publicPage(location.href);
      const link = event.target?.closest?.('a[href]');
      if (!page || !link || link.hasAttribute('download') || typeof window.umami?.track !== 'function') return;
      let url;
      try { url = new URL(link.href, location.origin); } catch { return; }
      if (url.origin !== location.origin || url.hash) return;
      const path = page.url.replace(/^\/(en|zh-CN)(?=\/|$)/, '').replace(/\/$/, '') || '/';
      const target = url.pathname.replace(/^\/(en|zh-CN)(?=\/|$)/, '').replace(/\/$/, '') || '/';
      const publicNavigation = path === '/' && link.closest('#hud-map-menu')
        || ['/kanban', '/releases'].includes(path) && link.closest('.product-header nav');
      let name;
      if (publicNavigation && link.hasAttribute('data-locale-link') && !url.search && target !== path) {
        if (target === '/kanban') name = 'development_board_link_click';
        if (target === '/releases') name = 'release_notes_link_click';
      }
      if (['/kanban', '/releases'].includes(path) && target === '/' && url.search === '?atlas=1'
        && link.hasAttribute('data-locale-link') && (publicNavigation || path === '/kanban' && link.closest('#map-board'))) name = 'world_map_link_click';
      if (path === '/intro' && target === '/' && !url.search && link.matches('a.join-link')) name = 'introduction_world_link_click';
      if (!name || sentEvents.has(name)) return;
      // No retry or navigation delay: an unavailable tracker drops this action.
      pendingEvent = name;
      try { window.umami.track(name)?.catch?.(() => {}); } catch { /* Analytics must not affect navigation. */ }
      finally { pendingEvent = undefined; }
    };
    deferredClicks.add(send);
    setTimeout(() => { if (deferredClicks.delete(send)) send(); }, 0);
  });
  // Native pagehide is also after click dispatch. Flush pending checks before
  // fast navigation tears down the document, using the same SDK and keepalive.
  window.addEventListener('pagehide', event => {
    if (!event.isTrusted) return;
    const pending = [...deferredClicks];
    deferredClicks.clear();
    for (const send of pending) send();
  });
  const script = document.createElement('script');
  script.src = 'https://stats.kjwlabs.com/script.js';
  script.async = true;
  script.defer = true;
  script.referrerPolicy = 'no-referrer';
  script.dataset.trisaviaAnalytics = 'pageviews';
  script.dataset.websiteId = website;
  script.dataset.domains = hostname;
  script.dataset.excludeSearch = 'true';
  script.dataset.excludeHash = 'true';
  script.dataset.doNotTrack = 'true';
  script.dataset.beforeSend = 'trisaviaAnalyticsBeforeSend';
  script.dataset.errors = 'false';
  script.dataset.performance = 'false';
  document.head.append(script);
})();
