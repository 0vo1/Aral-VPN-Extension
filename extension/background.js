// Aral VPN — background service worker.
//
// Owns the whole connection lifecycle so the popup can be closed at any time:
// parse the active link, hand a sing-box config to the native host, point this
// browser's proxy at the local inbound, and stream live traffic back to the UI.
importScripts('common/constants.js', 'common/parser.js', 'common/singbox.js');

const C = self.AralConstants;
const HOST_HINT = 'برنامهٔ کمکی آرال نصب نشده است — نصب‌کننده را یک‌بار اجرا کنید';

const runtime = {
  state: 'stopped', // stopped | connecting | running
  name: null,
  link: null,
  since: null,
  ip: null,
  ipError: null,
  traffic: { up: 0, down: 0 },
  coreVersion: null,
  error: null
};

let port = null;
let secret = '';
let trafficTimer = null;
let heartbeatTimer = null;
let hostCache = { at: 0, host: null, core: null, version: null };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function randomSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// --- native messaging -------------------------------------------------------

function openPort() {
  const p = chrome.runtime.connectNative(C.HOST_NAME);
  p._pending = null;
  p._closing = false;

  p.onMessage.addListener((message) => {
    const pending = p._pending;
    if (!pending) return;
    clearTimeout(pending.timer);
    p._pending = null;
    pending.resolve(message);
  });

  p.onDisconnect.addListener(() => {
    const lastError = chrome.runtime.lastError;
    const pending = p._pending;
    if (pending) {
      clearTimeout(pending.timer);
      p._pending = null;
      pending.reject(new Error((lastError && lastError.message) || 'ارتباط با هستهٔ محلی قطع شد'));
    }
    if (p._closing) return;
    // Only an established connection can be "lost"; during connect the
    // pending start request reports its own, more useful error.
    if (p === port && runtime.state === 'running') lostConnection();
  });

  return p;
}

function sendNative(p, message, timeoutMs) {
  return new Promise((resolve, reject) => {
    if (!p) {
      reject(new Error('ارتباط با هستهٔ محلی برقرار نیست'));
      return;
    }
    p._pending = {
      resolve,
      reject,
      timer: setTimeout(() => {
        p._pending = null;
        reject(new Error('پاسخی از هستهٔ محلی نرسید (timeout)'));
      }, timeoutMs || 10000)
    };
    try {
      p.postMessage(message);
    } catch (err) {
      clearTimeout(p._pending.timer);
      p._pending = null;
      reject(err);
    }
  });
}

function closePort(p) {
  if (!p) return;
  p._closing = true;
  try {
    p.disconnect();
  } catch (e) {
    /* already gone */
  }
}

function friendlyError(err) {
  const raw = String((err && err.message) || err || '');
  if (/native messaging host|not found|Specified native messaging host/i.test(raw)) return HOST_HINT;
  if (/forbidden|Access to the specified/i.test(raw)) return 'دسترسی به برنامهٔ کمکی رد شد — نصب‌کننده را دوباره اجرا کنید';
  return raw || 'خطای نامشخص';
}

// --- browser proxy ----------------------------------------------------------

async function applyProxy(on) {
  if (on) {
    await chrome.proxy.settings.set({
      value: {
        mode: 'fixed_servers',
        rules: {
          singleProxy: { scheme: 'socks5', host: '127.0.0.1', port: C.LOCAL_PORT },
          bypassList: ['localhost', '127.0.0.1', '[::1]']
        }
      },
      scope: 'regular'
    });
  } else {
    await chrome.proxy.settings.clear({ scope: 'regular' });
  }
}

// --- toolbar icon -----------------------------------------------------------

function setIcon(connected) {
  const suffix = connected ? '-on' : '';
  const path = {
    16: `icons/icon16${suffix}.png`,
    32: `icons/icon32${suffix}.png`,
    48: `icons/icon48${suffix}.png`,
    128: `icons/icon128${suffix}.png`
  };
  try {
    chrome.action.setIcon({ path });
    chrome.action.setTitle({ title: connected ? `Aral VPN — ${runtime.name || ''}` : 'Aral VPN' });
  } catch (e) {
    /* icon set is optional in dev */
  }
}

// --- traffic + heartbeat ----------------------------------------------------

async function pollTraffic() {
  if (!port || runtime.state !== 'running') return;
  try {
    const res = await fetch(`http://127.0.0.1:${C.API_PORT}/connections`, {
      headers: { Authorization: `Bearer ${secret}` },
      cache: 'no-store'
    });
    if (!res.ok) return;
    const data = await res.json();
    if (typeof data.downloadTotal === 'number') runtime.traffic.down = data.downloadTotal;
    if (typeof data.uploadTotal === 'number') runtime.traffic.up = data.uploadTotal;
  } catch (e) {
    /* core still starting, next tick retries */
  }
}

async function heartbeat() {
  if (!port || runtime.state !== 'running') return;
  try {
    const res = await sendNative(port, { action: 'ping' }, 6000);
    if (!res || !res.ok) throw new Error('core gone');
  } catch (e) {
    lostConnection();
  }
}

function startTimers() {
  stopTimers();
  pollTraffic();
  trafficTimer = setInterval(pollTraffic, C.TRAFFIC_INTERVAL_MS);
  heartbeatTimer = setInterval(heartbeat, C.HEARTBEAT_MS);
}

function stopTimers() {
  if (trafficTimer) clearInterval(trafficTimer);
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  trafficTimer = null;
  heartbeatTimer = null;
}

async function lostConnection() {
  if (runtime.state === 'stopped') return;
  await resetConnection({ clearProxy: true });
  runtime.error = 'ارتباط با هستهٔ محلی قطع شد؛ دوباره وصل شو';
}

// --- connection lifecycle ---------------------------------------------------

async function resetConnection(options) {
  const opts = options || {};
  stopTimers();
  if (opts.clearProxy !== false) {
    try {
      await applyProxy(false);
    } catch (e) {
      /* nothing to clear */
    }
  }
  const current = port;
  port = null;
  if (current) {
    try {
      await sendNative(current, { action: 'stop' }, 2500);
    } catch (e) {
      /* the host is closing anyway */
    }
    closePort(current);
  }
  runtime.state = 'stopped';
  runtime.name = null;
  runtime.link = null;
  runtime.since = null;
  runtime.ip = null;
  runtime.ipError = null;
  runtime.traffic = { up: 0, down: 0 };
  setIcon(false);
  await chrome.storage.local.set({ connected: false, activeName: null, activeLink: null });
}

async function connect(link) {
  const parsed = self.AralParser.parseLink(link);

  await resetConnection({ clearProxy: false });
  runtime.state = 'connecting';
  runtime.error = null;
  runtime.name = parsed.name;
  runtime.link = link;
  secret = randomSecret();

  const config = self.AralSingbox.buildConfig(parsed.outbound, {
    port: C.LOCAL_PORT,
    apiPort: C.API_PORT,
    secret
  });

  const p = openPort();
  port = p;

  let res;
  try {
    res = await sendNative(p, { action: 'start', config }, 30000);
  } catch (err) {
    closePort(p);
    port = null;
    runtime.state = 'stopped';
    runtime.name = null;
    runtime.link = null;
    throw new Error(friendlyError(err));
  }

  if (!res || !res.ok) {
    closePort(p);
    port = null;
    runtime.state = 'stopped';
    runtime.name = null;
    runtime.link = null;
    throw new Error(friendlyError({ message: (res && res.error) || '' }));
  }

  try {
    await applyProxy(true);
  } catch (err) {
    closePort(p);
    port = null;
    runtime.state = 'stopped';
    throw new Error('تنظیم پروکسی مرورگر ناموفق بود: ' + err.message);
  }

  runtime.state = 'running';
  runtime.since = Date.now();
  runtime.traffic = { up: 0, down: 0 };
  runtime.coreVersion = res.core_version || runtime.coreVersion;
  startTimers();
  setIcon(true);
  await chrome.storage.local.set({
    connected: true,
    activeName: parsed.name,
    activeLink: link,
    since: runtime.since
  });

  checkIPWithRetry();
  return parsed.name;
}

async function disconnect() {
  await resetConnection({ clearProxy: true });
  runtime.error = null;
}

// --- exit IP ----------------------------------------------------------------

const IP_PROVIDERS = [
  {
    url: 'https://ipwho.is/',
    parse: (d) => (d && d.success !== false ? { ip: d.ip, country: d.country, code: d.country_code } : null)
  },
  {
    url: 'https://api.ip.sb/geoip',
    parse: (d) => (d && d.ip ? { ip: d.ip, country: d.country, code: d.country_code } : null)
  },
  {
    url: 'https://ipapi.co/json/',
    parse: (d) => (d && d.ip ? { ip: d.ip, country: d.country_name, code: d.country_code } : null)
  }
];

async function fetchIP() {
  if (runtime.state !== 'running') throw new Error('اول باید متصل شوی');
  let lastError = null;
  for (const provider of IP_PROVIDERS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(provider.url, { signal: controller.signal, cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const info = provider.parse(await res.json());
      if (info && info.ip) return info;
      throw new Error('پاسخ ناقص');
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('آی‌پی خروجی خوانده نشد' + (lastError ? ': ' + lastError.message : ''));
}

async function checkIPWithRetry() {
  const delays = [700, 1600, 3200, 6000];
  for (const delay of delays) {
    await sleep(delay);
    if (runtime.state !== 'running') return;
    try {
      runtime.ip = await fetchIP();
      runtime.ipError = null;
      return;
    } catch (err) {
      runtime.ipError = err.message;
    }
  }
}

// --- latency probes ---------------------------------------------------------

async function testLink(link) {
  const parsed = self.AralParser.parseLink(link);
  const config = self.AralSingbox.buildTestConfig(parsed.outbound);
  const p = openPort();
  try {
    const res = await sendNative(p, { action: 'test', config }, 35000);
    if (!res || !res.ok) throw new Error(friendlyError({ message: (res && res.error) || '' }));
    return { latency: res.latency_ms };
  } finally {
    closePort(p);
  }
}

// --- native host probe ------------------------------------------------------

async function checkHost(force) {
  if (!force && Date.now() - hostCache.at < 4000 && hostCache.host !== null) return hostCache;

  let result = { host: false, core: false, version: null };
  let p = null;
  try {
    p = openPort();
    const res = await sendNative(p, { action: 'status' }, 3000);
    result = {
      host: !!(res && res.ok),
      core: !!(res && res.core_version),
      version: (res && res.core_version) || null
    };
  } catch (e) {
    result = { host: false, core: false, version: null };
  } finally {
    closePort(p);
  }
  hostCache = { at: Date.now(), ...result };
  return hostCache;
}

// --- subscriptions ----------------------------------------------------------

function parseUserInfo(header) {
  if (!header) return null;
  const usage = { upload: 0, download: 0, total: 0, expire: 0 };
  let seen = false;
  header.split(';').forEach((part) => {
    const eq = part.indexOf('=');
    if (eq < 0) return;
    const key = part.slice(0, eq).trim();
    const value = Number(part.slice(eq + 1).trim());
    if (!Number.isFinite(value)) return;
    if (key === 'upload') usage.upload = value;
    else if (key === 'download') usage.download = value;
    else if (key === 'total') usage.total = value;
    else if (key === 'expire') usage.expire = value;
    else return;
    seen = true;
  });
  return seen ? usage : null;
}

function configRecord(entry, subId) {
  return {
    id: self.AralParser.stableId((subId || 'manual') + '|' + entry.link),
    name: entry.name,
    link: entry.link,
    protocol: entry.protocol,
    host: entry.host,
    port: entry.port,
    subId: subId || null,
    addedAt: Date.now(),
    ping: null,
    pingedAt: null
  };
}

async function refreshSubscription(id) {
  const stored = await chrome.storage.local.get(['subscriptions', 'configs']);
  const subscriptions = stored.subscriptions || [];
  const configs = stored.configs || [];
  const sub = subscriptions.find((s) => s.id === id);
  if (!sub) throw new Error('اشتراک پیدا نشد');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  let res;
  try {
    res = await fetch(sub.url, { signal: controller.signal, cache: 'no-store' });
  } catch (e) {
    throw new Error('دریافت اشتراک ناموفق بود (شبکه یا آدرس)');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error('سرویس اشتراک خطای ' + res.status + ' داد');

  const usage = parseUserInfo(res.headers.get('subscription-userinfo'));
  const parsed = self.AralParser.parseSubscription(await res.text());
  if (!parsed.configs.length) throw new Error('هیچ کانفیگ معتبری در اشتراک نبود');

  const previous = new Map(
    configs.filter((c) => c.subId === sub.id).map((c) => [c.id, c])
  );
  const fresh = parsed.configs.map((entry) => {
    const record = configRecord(entry, sub.id);
    const old = previous.get(record.id);
    if (old) {
      record.addedAt = old.addedAt;
      record.ping = old.ping == null ? null : old.ping;
      record.pingedAt = old.pingedAt || null;
    }
    return record;
  });

  const merged = configs.filter((c) => c.subId !== sub.id).concat(fresh);
  const updatedAt = Date.now();
  const nextSubs = subscriptions.map((s) =>
    s.id === sub.id
      ? { ...s, count: fresh.length, lastUpdated: updatedAt, usage: usage || s.usage || null }
      : s
  );

  await chrome.storage.local.set({ configs: merged, subscriptions: nextSubs });
  return { count: fresh.length, usage: usage || null };
}

async function refreshAllSubscriptions() {
  const { subscriptions = [] } = await chrome.storage.local.get('subscriptions');
  let updated = 0;
  let failed = 0;
  for (const sub of subscriptions) {
    try {
      await refreshSubscription(sub.id);
      updated++;
    } catch (e) {
      failed++;
    }
  }
  return { updated, failed };
}

async function seedDefaults() {
  const { subscriptions = [], settings } = await chrome.storage.local.get(['subscriptions', 'settings']);
  if (!settings) {
    await chrome.storage.local.set({ settings: { lang: 'fa', theme: 'light', autoUpdate: true } });
  }
  if (subscriptions.some((s) => s.url === C.PUBLIC_SUB_URL)) return;
  const sub = {
    id: 'public',
    url: C.PUBLIC_SUB_URL,
    name: C.PUBLIC_SUB_NAME,
    addedAt: Date.now(),
    lastUpdated: null,
    count: 0,
    usage: null
  };
  await chrome.storage.local.set({ subscriptions: [sub].concat(subscriptions) });
  try {
    await refreshSubscription('public');
  } catch (e) {
    /* stays at count 0; the user can refresh from the Subs tab */
  }
}

// --- status -----------------------------------------------------------------

function status() {
  return {
    state: runtime.state,
    name: runtime.name,
    link: runtime.link,
    since: runtime.since,
    ip: runtime.ip,
    ipError: runtime.ipError,
    traffic: runtime.traffic,
    coreVersion: runtime.coreVersion,
    error: runtime.error
  };
}

// --- lifecycle --------------------------------------------------------------

// A fresh service worker means any previous native-messaging port is gone, and
// the host exits with it, so the core is stopped. Clear a stale proxy setting
// instead of leaving the browser pointed at a dead port.
(async function reconcile() {
  try {
    const { connected } = await chrome.storage.local.get('connected');
    if (connected) {
      try {
        await applyProxy(false);
      } catch (e) {
        /* no proxy permission yet */
      }
      await chrome.storage.local.set({ connected: false, activeName: null, activeLink: null });
    }
  } catch (e) {
    /* first run */
  }
  setIcon(false);
})();

chrome.runtime.onInstalled.addListener((details) => {
  chrome.alarms.create('aral-subscriptions', { periodInMinutes: 720 });
  if (details.reason === 'install') seedDefaults();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== 'aral-subscriptions') return;
  const { settings } = await chrome.storage.local.get('settings');
  if (settings && settings.autoUpdate === false) return;
  refreshAllSubscriptions().catch(() => {});
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    try {
      switch (message.type) {
        case 'status':
          sendResponse({ ok: true, ...status() });
          break;
        case 'checkHost': {
          const result = await checkHost(!!message.force);
          sendResponse({ ok: true, ...result });
          break;
        }
        case 'connect':
          sendResponse({ ok: true, name: await connect(message.link) });
          break;
        case 'disconnect':
          await disconnect();
          sendResponse({ ok: true });
          break;
        case 'test':
          sendResponse({ ok: true, ...(await testLink(message.link)) });
          break;
        case 'ip':
          runtime.ip = await fetchIP();
          runtime.ipError = null;
          sendResponse({ ok: true, ip: runtime.ip });
          break;
        case 'subsRefresh':
          sendResponse({ ok: true, ...(await refreshSubscription(message.id)) });
          break;
        case 'subsRefreshAll':
          sendResponse({ ok: true, ...(await refreshAllSubscriptions()) });
          break;
        default:
          sendResponse({ ok: false, error: 'دستور ناشناخته' });
      }
    } catch (err) {
      sendResponse({ ok: false, error: friendlyError(err) });
    }
  })();
  return true;
});
