const root = document.documentElement;
const KEY = 'ps-theme-v2';
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } }
};
// Light is the default. Dark only when the visitor chose it with the toggle.
function applyTheme(theme) {
  root.setAttribute('data-theme', theme);
  document.querySelectorAll('.theme-btn').forEach((b) => {
    b.setAttribute('aria-pressed', String(theme === 'dark'));
    b.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  });
  const color = theme === 'light' ? '#0B5D52' : '#0A1614';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', color);
}
const saved = store.get(KEY);
applyTheme(saved === 'dark' || saved === 'mix' || saved === 'light' ? saved : (root.getAttribute('data-theme') || 'light'));
document.querySelectorAll('.theme-btn').forEach((b) => b.addEventListener('click', () => {
  const order = ['light', 'dark', 'mix'];
  const next = order[(order.indexOf(root.getAttribute('data-theme')) + 1) % order.length];
  applyTheme(next);
  store.set(KEY, next);
}));

// Mobile drawer
const menu = document.querySelector('.menu-btn');
const sidebar = document.getElementById('sidebar');
const scrim = document.querySelector('.scrim');
function setDrawer(open) {
  if (!sidebar) return;
  sidebar.classList.toggle('open', open);
  if (scrim) { scrim.hidden = !open; requestAnimationFrame(() => scrim.classList.toggle('on', open)); }
  menu?.setAttribute('aria-expanded', String(open));
  menu?.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
  document.body.style.overflow = open ? 'hidden' : '';
}
menu?.addEventListener('click', () => setDrawer(!sidebar?.classList.contains('open')));
scrim?.addEventListener('click', () => setDrawer(false));
sidebar?.addEventListener('click', (e) => { if (e.target.closest('a')) setDrawer(false); });
matchMedia('(min-width: 861px)').addEventListener?.('change', (e) => { if (e.matches) setDrawer(false); });

// Copy buttons for code blocks and the install command
document.querySelectorAll('.copy').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const code = btn.parentElement?.querySelector('code')?.textContent ?? '';
    try { await navigator.clipboard.writeText(code); btn.textContent = 'Copied'; }
    catch { btn.textContent = 'Select the code'; }
    setTimeout(() => { btn.textContent = 'Copy'; }, 1600);
  });
});
document.querySelectorAll('.copy-inline').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const label = btn.querySelector('span');
    const code = btn.parentElement?.querySelector('code')?.textContent ?? '';
    try { await navigator.clipboard.writeText(code); if (label) label.textContent = 'Copied'; }
    catch { if (label) label.textContent = 'Select it'; }
    setTimeout(() => { if (label) label.textContent = 'Copy'; }, 1600);
  });
});

// Highlight the current section in the table of contents
const links = [...document.querySelectorAll('.toc a')];
if (links.length && 'IntersectionObserver' in window) {
  const map = new Map(links.map((a) => [a.getAttribute('href')?.slice(1), a]));
  const io = new IntersectionObserver((entries) => {
    const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (!visible) return;
    links.forEach((l) => l.classList.remove('on'));
    map.get(visible.target.id)?.classList.add('on');
  }, { rootMargin: '-80px 0px -65% 0px', threshold: [0.1, 0.5] });
  map.forEach((_a, id) => { const el = id ? document.getElementById(id) : null; if (el) io.observe(el); });
}

// Search
let index = [];
let loading;
function loadIndex() {
  loading ??= fetch('search-index.json').then((r) => r.json()).then((d) => { index = Array.isArray(d) ? d : []; }).catch(() => {});
  return loading;
}
const q = document.getElementById('q');
const results = document.getElementById('results');
let active = -1;
function hideResults() { if (!results) return; results.hidden = true; results.replaceChildren(); active = -1; q?.setAttribute('aria-expanded', 'false'); }
function showResults(items) {
  if (!results) return;
  results.replaceChildren();
  active = -1;
  if (!items.length) {
    const li = document.createElement('li');
    const span = document.createElement('span');
    span.textContent = 'No page matches that.';
    span.style.cssText = 'display:block;padding:.6rem .75rem;color:var(--muted);font-size:.92rem';
    li.append(span);
    results.append(li);
    results.hidden = false;
    return;
  }
  for (const item of items) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = item.u;
    a.setAttribute('role', 'option');
    a.textContent = item.t;
    li.append(a);
    results.append(li);
  }
  results.hidden = false;
  q?.setAttribute('aria-expanded', 'true');
}
q?.addEventListener('focus', () => { loadIndex(); });
q?.addEventListener('input', async () => {
  await loadIndex();
  const term = q.value.trim().toLowerCase();
  if (term.length < 2) { hideResults(); return; }
  const words = term.split(/\s+/);
  const scored = index.map((item) => {
    const title = item.t.toLowerCase();
    const body = item.x.toLowerCase();
    if (!words.every((w) => title.includes(w) || body.includes(w))) return null;
    return { item, score: words.reduce((n, w) => n + (title.includes(w) ? 5 : 0) + (body.includes(w) ? 1 : 0), 0) };
  }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 8).map((s) => s.item);
  showResults(scored);
});
q?.addEventListener('keydown', (event) => {
  const opts = [...(results?.querySelectorAll('a') ?? [])];
  if (event.key === 'Escape') { hideResults(); return; }
  if (!opts.length) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    active = event.key === 'ArrowDown' ? Math.min(active + 1, opts.length - 1) : Math.max(active - 1, 0);
    opts.forEach((a, i) => a.setAttribute('aria-selected', String(i === active)));
    opts[active]?.scrollIntoView({ block: 'nearest' });
  }
  if (event.key === 'Enter') { event.preventDefault(); (opts[active >= 0 ? active : 0]).click(); }
});
document.addEventListener('click', (event) => { if (!event.target.closest('.search')) hideResults(); });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register(new URL('sw.js', location.href)).catch(() => {});
}
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setDrawer(false);
  if (event.key === '/' && document.activeElement !== q && !event.metaKey && !event.ctrlKey && !event.altKey && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '')) {
    event.preventDefault();
    q?.focus();
  }
});

// Docs-site analytics: load only after consent. CLI stays offline.
const CONSENT_KEY = 'ps-consent-v1';
const GTM_ID = 'GTM-P2LD5WSK';
const GA_ID = 'G-CM12Z0ES8R';
let analyticsLoaded = false;

function ensureDataLayer() {
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag() { window.dataLayer.push(arguments); };
  }
}

function loadAnalytics() {
  if (analyticsLoaded) return;
  analyticsLoaded = true;
  ensureDataLayer();
  window.gtag('js', new Date());
  window.gtag('consent', 'update', {
    analytics_storage: 'granted',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied'
  });
  const ga = document.createElement('script');
  ga.async = true;
  ga.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
  document.head.appendChild(ga);
  window.gtag('config', GA_ID, { anonymize_ip: true, send_page_view: true });
  (function (w, d, s, l, i) {
    w[l] = w[l] || [];
    w[l].push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
    const f = d.getElementsByTagName(s)[0];
    const j = d.createElement(s);
    const dl = l !== 'dataLayer' ? '&l=' + l : '';
    j.async = true;
    j.src = 'https://www.googletagmanager.com/gtm.js?id=' + i + dl;
    f.parentNode.insertBefore(j, f);
  })(window, document, 'script', 'dataLayer', GTM_ID);
}

function hideConsentBanner() {
  document.getElementById('ps-consent')?.remove();
}

function showConsentBanner() {
  if (document.getElementById('ps-consent')) return;
  const bar = document.createElement('div');
  bar.id = 'ps-consent';
  bar.className = 'consent';
  bar.setAttribute('role', 'dialog');
  bar.setAttribute('aria-modal', 'false');
  bar.setAttribute('aria-labelledby', 'ps-consent-title');
  bar.innerHTML = '<div class="consent-in">'
    + '<div class="consent-copy"><p id="ps-consent-title"><strong>Cookies on this docs site</strong></p>'
    + '<p>After you accept, this GitHub Pages site loads Google Tag Manager (<code>' + GTM_ID + '</code>) and Google Analytics 4 (<code>' + GA_ID + '</code>) so we can see which pages help. The CLI stays offline and does not use these tags. <a href="09-security-and-privacy.html#docs-site-analytics">Details</a>.</p></div>'
    + '<div class="consent-actions">'
    + '<button type="button" class="btn" data-consent="deny">Reject</button>'
    + '<button type="button" class="btn primary" data-consent="accept">Accept</button>'
    + '</div></div>';
  document.body.appendChild(bar);
  bar.querySelector('[data-consent="accept"]')?.addEventListener('click', () => {
    store.set(CONSENT_KEY, 'accepted');
    hideConsentBanner();
    loadAnalytics();
  });
  bar.querySelector('[data-consent="deny"]')?.addEventListener('click', () => {
    store.set(CONSENT_KEY, 'denied');
    hideConsentBanner();
    if (analyticsLoaded) location.reload();
  });
}

function applyStoredConsent() {
  const value = store.get(CONSENT_KEY);
  if (value === 'accepted') {
    loadAnalytics();
    return;
  }
  if (value === 'denied') return;
  showConsentBanner();
}

function openCookieSettings(event) {
  event?.preventDefault?.();
  store.set(CONSENT_KEY, '');
  try { localStorage.removeItem(CONSENT_KEY); } catch { /* private mode */ }
  showConsentBanner();
}

applyStoredConsent();
document.querySelectorAll('[data-cookie-settings]').forEach((el) => {
  el.addEventListener('click', openCookieSettings);
});
