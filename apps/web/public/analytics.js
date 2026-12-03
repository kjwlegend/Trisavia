// Public pageviews only. World is a redirect, so it has no tracker in this app.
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

  window.trisaviaAnalyticsBeforeSend = (type, payload) => {
    // Never forward identities, custom events, errors, performance or page text.
    if (!allowed() || !publicPage(location.href) || type !== 'event' || !payload
      || payload.name || payload.data || payload.website !== website || payload.hostname !== hostname) return false;
    const page = publicPage(payload.url);
    if (!page) return false;
    return {website, hostname, ...page, referrer: '', screen: payload.screen, language: payload.language};
  };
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
