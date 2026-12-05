/* Aral VPN popup controller. */
(function () {
  'use strict';

  const C = window.AralConstants;
  const Parser = window.AralParser;
  const I18n = window.AralI18n;

  const state = {
    configs: [],
    subs: [],
    settings: { lang: 'fa', theme: 'light', autoUpdate: true, sort: 'newest' },
    selectedId: null,
    status: null,
    host: null,
    busyId: null,
    busySub: null,
    busyAll: false,
    pingBusy: false,
    editingSub: null,
    confirmSub: null,
    confirmAll: false,
    menuOpen: false
  };

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));
  const t = (key, vars) => I18n.t(state.settings.lang, key, vars);

  const el = {
    power: $('#powerBtn'),
    statusDot: $('#statusDot'),
    stateText: $('#stateText'),
    serverName: $('#serverName'),
    heroChips: $('#heroChips'),
    ipValue: $('#ipValue'),
    codeChip: $('#codeChip'),
    timeChip: $('#timeChip'),
    downValue: $('#downValue'),
    upValue: $('#upValue'),
    banner: $('#coreBanner'),
    installBtn: $('#installBtn'),
    configList: $('#configList'),
    configEmpty: $('#configEmpty'),
    addForm: $('#addForm'),
    addInput: $('#addInput'),
    addToggleBtn: $('#addToggleBtn'),
    subAddToggleBtn: $('#subAddToggleBtn'),
    subsRefreshAllBtn: $('#subsRefreshAllBtn'),
    pingAllBtn: $('#pingAllBtn'),
    sortSelect: $('#sortSelect'),
    menuBtn: $('#menuBtn'),
    menu: $('#configMenu'),
    subList: $('#subList'),
    subEmpty: $('#subEmpty'),
    subForm: $('#subForm'),
    subName: $('#subName'),
    subUrl: $('#subUrl'),
    langGroup: $('#langGroup'),
    themeGroup: $('#themeGroup'),
    autoUpdateInput: $('#autoUpdateInput'),
    coreStatus: $('#coreStatus'),
    recheckBtn: $('#recheckBtn'),
    refreshBtn: $('#refreshBtn'),
    errorLine: $('#errorLine'),
    versionText: $('#versionText'),
    repoLink: $('#repoLink')
  };

  let lastConfigKey = '';
  let messageTimer = null;
  let shownError = '';

  // --- helpers --------------------------------------------------------------

  function hostnameOf(value) {
    try {
      return new URL(value).hostname || value;
    } catch (e) {
      return value;
    }
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return `${Math.round(value)} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let size = value / 1024;
    let index = 0;
    while (size >= 1024 && index < units.length - 1) {
      size /= 1024;
      index++;
    }
    return `${size >= 10 || index === 0 ? Math.round(size) : size.toFixed(1)} ${units[index]}`;
  }

  function formatDuration(ms) {
    const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const pad = (n) => String(n).padStart(2, '0');
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    return hours ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
  }

  function send(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        const error = chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }
        if (!response) {
          reject(new Error('پاسخی از پس‌زمینه نرسید'));
          return;
        }
        if (response.ok === false) {
          reject(new Error(response.error || 'خطای نامشخص'));
          return;
        }
        resolve(response);
      });
    });
  }

  function showMessage(text, tone) {
    if (!text) {
      el.errorLine.hidden = true;
      return;
    }
    el.errorLine.textContent = text;
    el.errorLine.dataset.tone = tone || 'error';
    el.errorLine.hidden = false;
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => {
      el.errorLine.hidden = true;
    }, tone === 'ok' ? 3200 : 7000);
  }

  function persistConfigs() {
    return chrome.storage.local.set({ configs: state.configs });
  }

  function persistSettings() {
    return chrome.storage.local.set({ settings: state.settings });
  }

  // --- data -----------------------------------------------------------------

  async function loadData() {
    const data = await chrome.storage.local.get(['configs', 'subscriptions', 'settings', 'selectedId']);
    state.configs = Array.isArray(data.configs) ? data.configs : [];
    state.subs = Array.isArray(data.subscriptions) ? data.subscriptions : [];
    state.settings = Object.assign(
      { lang: 'fa', theme: 'light', autoUpdate: true, sort: 'newest' },
      data.settings || {}
    );
    if (data.selectedId && state.configs.some((c) => c.id === data.selectedId)) {
      state.selectedId = data.selectedId;
    } else {
      state.selectedId = state.configs.length ? state.configs[0].id : null;
    }
  }

  function currentConfig() {
    return state.configs.find((c) => c.id === state.selectedId) || state.configs[0] || null;
  }

  function sortedConfigs() {
    const list = state.configs.slice();
    const sort = state.settings.sort;
    if (sort === 'name') {
      list.sort((a, b) => a.name.localeCompare(b.name, state.settings.lang === 'fa' ? 'fa' : 'en'));
    } else if (sort === 'ping') {
      list.sort((a, b) => {
        const pa = a.ping == null || a.ping < 0 ? Number.MAX_SAFE_INTEGER : a.ping;
        const pb = b.ping == null || b.ping < 0 ? Number.MAX_SAFE_INTEGER : b.ping;
        return pa - pb;
      });
    } else {
      list.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    }
    return list;
  }

  // --- rendering ------------------------------------------------------------

  function renderConfigs() {
    const status = state.status || {};
    const rows = sortedConfigs().map((cfg) => {
      const active = status.state === 'running' && status.link === cfg.link;
      const selected = cfg.id === state.selectedId;
      const busy = state.busyId === cfg.id;
      const ping = cfg.ping;
      const pingClass = ping === -1 ? 'is-bad' : ping > 0 ? 'is-good' : '';
      const pingText = ping === -1 ? '×' : ping > 0 ? `${ping}` : '—';
      return `
        <li class="cfg${selected ? ' is-selected' : ''}${active ? ' is-active' : ''}" data-id="${cfg.id}">
          <button class="cfg-body" data-act="select" title="${esc(t('switchTo'))}">
            <span class="cfg-name">${esc(cfg.name)}</span>
            <span class="cfg-meta" dir="ltr"><span class="proto">${esc(cfg.protocol)}</span>${esc(cfg.host)}:${cfg.port}</span>
          </button>
          <button class="ping ${pingClass}" data-act="ping" title="${esc(t('ping'))}">${pingText}</button>
          <button class="cfg-btn${active ? ' is-on' : ''}" data-act="toggle" ${busy ? 'disabled' : ''}>
            ${busy ? '…' : active ? esc(t('disconnect')) : esc(t('connect'))}
          </button>
        </li>`;
    });
    el.configList.innerHTML = rows.join('');
    el.configEmpty.hidden = state.configs.length > 0;
    updatePingAll();
  }

  function updatePingAll() {
    el.pingAllBtn.textContent = state.pingBusy ? t('testing') : t('testAll');
    el.pingAllBtn.disabled = state.pingBusy || !state.configs.length;
  }

  function usageMarkup(sub) {
    const usage = sub.usage;
    if (!usage) return '';
    const used = (usage.upload || 0) + (usage.download || 0);
    const total = usage.total || 0;
    const percent = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 100;
    const label = total > 0 ? t('usage', { used: formatBytes(used), total: formatBytes(total) }) : t('unlimited');
    let expiry = '';
    if (usage.expire) {
      const days = Math.ceil((usage.expire * 1000 - Date.now()) / 86400000);
      expiry = days > 0 ? t('daysLeft', { n: days }) : t('expired');
    }
    return `
      <div class="usage">
        <div class="usage-bar"><span style="width:${percent}%"></span></div>
        <div class="usage-meta">
          <span class="usage-numbers">${esc(label)}</span>
          ${expiry ? `<span>${esc(expiry)}</span>` : ''}
        </div>
      </div>`;
  }

  function renderSubs() {
    const rows = state.subs.map((sub) => {
      if (state.editingSub === sub.id) {
        return `
          <li class="sub is-editing" data-id="${sub.id}">
            <input class="rename-input" data-rename="${sub.id}" value="${esc(sub.name || '')}" maxlength="60" />
            <div class="sub-actions">
              <button data-act="saveRename">${esc(t('save'))}</button>
              <button data-act="cancelRename">${esc(t('cancel'))}</button>
            </div>
          </li>`;
      }
      const busy = state.busySub === sub.id;
      const confirming = state.confirmSub === sub.id;
      return `
        <li class="sub" data-id="${sub.id}">
          <div class="sub-head">
            <b>${esc(sub.name || sub.url)}</b>
            <span class="sub-count">${esc(t('configsCount', { n: sub.count || 0 }))}</span>
          </div>
          ${usageMarkup(sub)}
          <div class="sub-actions">
            <button data-act="refresh" ${busy ? 'disabled' : ''}>${busy ? esc(t('updating')) : esc(t('update'))}</button>
            <button data-act="rename">${esc(t('rename'))}</button>
            <button data-act="remove" class="danger">${confirming ? esc(t('confirm')) : esc(t('remove'))}</button>
          </div>
        </li>`;
    });
    el.subList.innerHTML = rows.join('');
    el.subEmpty.hidden = state.subs.length > 0;
    if (state.editingSub) {
      const input = $(`[data-rename="${state.editingSub}"]`);
      if (input) {
        input.focus();
        input.select();
      }
    }
  }

  function renderSettings() {
    $$('#langGroup button').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.lang === state.settings.lang);
    });
    $$('#themeGroup button').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.theme === state.settings.theme);
    });
    el.autoUpdateInput.checked = state.settings.autoUpdate !== false;
    el.sortSelect.value = state.settings.sort || 'newest';
    if (!state.busyAll) el.subsRefreshAllBtn.textContent = t('refreshAll');
    el.versionText.textContent = C.VERSION;
    el.repoLink.href = C.REPO_URL;
    paintHost();
  }

  function paintHost() {
    const host = state.host;
    const missing = !host || !host.host || !host.core;
    el.banner.hidden = !missing;
    if (!host) {
      el.coreStatus.textContent = t('coreChecking');
    } else if (host.core) {
      el.coreStatus.textContent = host.version ? `${t('coreInstalled')} · ${host.version}` : t('coreInstalled');
    } else if (host.host) {
      el.coreStatus.textContent = t('coreMissing');
    } else {
      el.coreStatus.textContent = t('coreMissing');
    }
  }

  function applyTheme() {
    document.documentElement.dataset.theme = state.settings.theme === 'dark' ? 'dark' : 'light';
  }

  function renderAll() {
    applyTheme();
    I18n.apply(state.settings.lang);
    renderConfigs();
    renderSubs();
    renderSettings();
    paintStatus();
    lastConfigKey = '';
  }

  function paintStatus() {
    const status = state.status;
    const running = !!status && status.state === 'running';
    const connecting = !!status && status.state === 'connecting';

    el.power.classList.toggle('is-on', running);
    el.power.classList.toggle('is-busy', connecting);
    el.power.disabled = connecting;
    el.statusDot.className = 'dot' + (running ? ' is-on' : connecting ? ' is-busy' : '');

    if (running) {
      el.stateText.textContent = t('connected');
    } else if (connecting) {
      el.stateText.textContent = t('connecting');
    } else if (status && status.error) {
      el.stateText.textContent = t('failed');
    } else {
      el.stateText.textContent = t('ready');
    }

    el.serverName.hidden = !running || !status.name;
    el.serverName.textContent = running && status.name ? status.name : '';
    el.heroChips.hidden = !running;

    if (running) {
      const ip = status.ip;
      el.ipValue.textContent = ip && ip.ip ? ip.ip : status.ipError ? '—' : '…';
      el.codeChip.hidden = !(ip && ip.code);
      el.codeChip.textContent = ip && ip.code ? ip.code : '';
      el.codeChip.title = ip && ip.country ? ip.country : '';
      el.timeChip.textContent = status.since ? formatDuration(Date.now() - status.since) : '00:00';
      el.downValue.textContent = formatBytes(status.traffic && status.traffic.down);
      el.upValue.textContent = formatBytes(status.traffic && status.traffic.up);
    } else {
      el.downValue.textContent = '0 B';
      el.upValue.textContent = '0 B';
    }

    const key = [status ? status.state : '', status ? status.link : '', state.selectedId, state.busyId].join('|');
    if (key !== lastConfigKey) {
      lastConfigKey = key;
      renderConfigs();
    }
  }

  // --- status loop ----------------------------------------------------------

  async function refreshStatus() {
    try {
      const status = await send({ type: 'status' });
      const wasFailed = state.status && state.status.error && !status.error && status.state === 'stopped';
      state.status = status;
      paintStatus();
      if (status.error && status.error !== shownError) {
        shownError = status.error;
        showMessage(status.error);
      }
      if (wasFailed) {
        shownError = '';
        showMessage('');
      }
    } catch (e) {
      /* service worker waking up */
    }
  }

  async function refreshHost(force) {
    try {
      state.host = await send({ type: 'checkHost', force: !!force });
    } catch (e) {
      state.host = { host: false, core: false, version: null };
    }
    paintHost();
  }

  // --- actions --------------------------------------------------------------

  async function connectTo(cfg) {
    if (!cfg || state.busyId) return;
    if (state.host && (!state.host.host || !state.host.core)) {
      showMessage(t('noCore'));
      return;
    }
    state.busyId = cfg.id;
    renderConfigs();
    try {
      await send({ type: 'connect', link: cfg.link });
      state.selectedId = cfg.id;
      await chrome.storage.local.set({ selectedId: cfg.id });
      showMessage('');
    } catch (err) {
      showMessage(err.message);
    } finally {
      state.busyId = null;
      await refreshStatus();
      renderConfigs();
    }
  }

  async function toggleConfig(cfg) {
    const status = state.status;
    if (status && status.state === 'running' && status.link === cfg.link) {
      try {
        await send({ type: 'disconnect' });
      } catch (err) {
        showMessage(err.message);
      }
      await refreshStatus();
      return;
    }
    await connectTo(cfg);
  }

  async function testOne(cfg) {
    try {
      const result = await send({ type: 'test', link: cfg.link });
      cfg.ping = result.latency;
    } catch (e) {
      cfg.ping = -1;
    }
    cfg.pingedAt = Date.now();
    await persistConfigs();
    if (state.configs.some((c) => c.id === cfg.id)) renderConfigs();
  }

  async function pingAll() {
    if (state.pingBusy || !state.configs.length) return;
    state.pingBusy = true;
    updatePingAll();
    const queue = state.configs.slice();
    let index = 0;
    const workers = Array.from({ length: Math.min(C.TEST_LIMIT, queue.length) }, async () => {
      while (index < queue.length) {
        const cfg = queue[index++];
        await testOne(cfg);
      }
    });
    await Promise.all(workers);
    state.pingBusy = false;
    renderConfigs();
  }

  async function addFromText(text) {
    const parsed = Parser.parseBulk(text);
    const existing = new Set(state.configs.filter((c) => !c.subId).map((c) => c.link));
    const added = [];
    parsed.configs.forEach((entry) => {
      if (existing.has(entry.link)) return;
      existing.add(entry.link);
      added.push({
        id: Parser.stableId('manual|' + entry.link),
        name: entry.name,
        link: entry.link,
        protocol: entry.protocol,
        host: entry.host,
        port: entry.port,
        subId: null,
        addedAt: Date.now(),
        ping: null,
        pingedAt: null
      });
    });

    if (added.length) {
      state.configs = state.configs.concat(added);
      if (!state.selectedId) state.selectedId = added[0].id;
      await persistConfigs();
      renderConfigs();
    }

    const newSubs = [];
    parsed.subscriptions.forEach((url) => {
      if (state.subs.some((s) => s.url === url)) return;
      const sub = {
        id: Parser.stableId('sub|' + url),
        url,
        name: hostnameOf(url),
        addedAt: Date.now(),
        lastUpdated: null,
        count: 0,
        usage: null
      };
      newSubs.push(sub);
    });

    if (newSubs.length) {
      state.subs = newSubs.concat(state.subs);
      await chrome.storage.local.set({ subscriptions: state.subs });
      renderSubs();
      for (const sub of newSubs) {
        state.busySub = sub.id;
        renderSubs();
        try {
          await send({ type: 'subsRefresh', id: sub.id });
        } catch (err) {
          showMessage(err.message);
        }
        state.busySub = null;
      }
      await loadData();
      renderConfigs();
      renderSubs();
    }

    if (added.length && parsed.errors.length) {
      showMessage(t('addedPartial', { n: added.length, e: parsed.errors.length }), 'ok');
    } else if (added.length) {
      showMessage(t('addedCount', { n: added.length }), 'ok');
    } else if (newSubs.length) {
      showMessage(t('subAdded'), 'ok');
    } else if (parsed.errors.length) {
      showMessage(parsed.errors[0].message);
    } else {
      showMessage(t('noValidLink'));
    }

    return { added: added.length, subs: newSubs.length };
  }

  async function refreshSub(id) {
    state.busySub = id;
    renderSubs();
    try {
      const result = await send({ type: 'subsRefresh', id });
      await loadData();
      renderSubs();
      renderConfigs();
      showMessage(t('configsCount', { n: result.count }), 'ok');
    } catch (err) {
      showMessage(err.message);
    } finally {
      state.busySub = null;
      state.confirmSub = null;
      renderSubs();
    }
  }

  async function removeSub(id) {
    const sub = state.subs.find((s) => s.id === id);
    state.subs = state.subs.filter((s) => s.id !== id);
    state.configs = state.configs.filter((c) => c.subId !== id);
    state.confirmSub = null;
    await Promise.all([
      chrome.storage.local.set({ subscriptions: state.subs }),
      persistConfigs()
    ]);
    if (!currentConfig()) state.selectedId = state.configs[0] ? state.configs[0].id : null;
    renderSubs();
    renderConfigs();
    if (sub) showMessage('');
  }

  async function saveRename(id) {
    const input = $(`[data-rename="${id}"]`);
    if (!input) return;
    const value = input.value.trim();
    state.subs = state.subs.map((s) => (s.id === id ? { ...s, name: value || s.name } : s));
    state.editingSub = null;
    await chrome.storage.local.set({ subscriptions: state.subs });
    renderSubs();
  }

  async function refreshAllSubs() {
    if (state.busyAll || !state.subs.length) return;
    state.busyAll = true;
    el.subsRefreshAllBtn.disabled = true;
    el.subsRefreshAllBtn.textContent = t('updating');
    try {
      const result = await send({ type: 'subsRefreshAll' });
      await loadData();
      renderSubs();
      renderConfigs();
      if (result.updated) showMessage(t('updatedSubs', { n: result.updated }), 'ok');
      if (result.failed) showMessage(t('failed') + ' · ' + result.failed);
    } catch (err) {
      showMessage(err.message);
    } finally {
      state.busyAll = false;
      el.subsRefreshAllBtn.disabled = false;
      el.subsRefreshAllBtn.textContent = t('refreshAll');
      renderSubs();
    }
  }

  async function removeAllConfigs() {
    state.configs = [];
    state.selectedId = null;
    state.confirmAll = false;
    state.menuOpen = false;
    await Promise.all([persistConfigs(), chrome.storage.local.set({ selectedId: null })]);
    el.menu.hidden = true;
    renderConfigs();
  }

  async function removeUnhealthy() {
    const before = state.configs.length;
    state.configs = state.configs.filter((c) => c.ping !== -1);
    const removed = before - state.configs.length;
    state.menuOpen = false;
    el.menu.hidden = true;
    if (!currentConfig()) state.selectedId = state.configs[0] ? state.configs[0].id : null;
    await persistConfigs();
    renderConfigs();
    showMessage(removed ? t('removedUnhealthy', { n: removed }) : t('nothingUnhealthy'), removed ? 'ok' : undefined);
  }

  function switchTab(name) {
    $$('.tab').forEach((tab) => tab.classList.toggle('is-active', tab.dataset.tab === name));
    $$('.panel').forEach((panel) => panel.classList.toggle('is-active', panel.dataset.panel === name));
  }

  // --- wiring ---------------------------------------------------------------

  el.power.addEventListener('click', async () => {
    const status = state.status;
    if (status && status.state === 'running') {
      try {
        await send({ type: 'disconnect' });
      } catch (err) {
        showMessage(err.message);
      }
      await refreshStatus();
      return;
    }
    const cfg = currentConfig();
    if (!cfg) {
      showMessage(t('selectFirst'));
      return;
    }
    await connectTo(cfg);
  });

  el.configList.addEventListener('click', async (event) => {
    const row = event.target.closest('.cfg');
    if (!row) return;
    const cfg = state.configs.find((c) => c.id === row.dataset.id);
    if (!cfg) return;
    const action = event.target.closest('[data-act]');
    const act = action ? action.dataset.act : 'select';

    if (act === 'toggle') {
      await toggleConfig(cfg);
      return;
    }
    if (act === 'ping') {
      action.disabled = true;
      await testOne(cfg);
      return;
    }
    state.selectedId = cfg.id;
    await chrome.storage.local.set({ selectedId: cfg.id });
    renderConfigs();
  });

  el.sortSelect.addEventListener('change', async () => {
    state.settings.sort = el.sortSelect.value;
    await persistSettings();
    renderConfigs();
  });

  el.pingAllBtn.addEventListener('click', pingAll);

  el.menuBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    state.menuOpen = !state.menuOpen;
    state.confirmAll = false;
    el.menu.hidden = !state.menuOpen;
    el.menu.querySelector('[data-menu="all"]').textContent = t('removeAll');
  });

  el.menu.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-menu]');
    if (!button) return;
    if (button.dataset.menu === 'unhealthy') {
      await removeUnhealthy();
      return;
    }
    if (!state.confirmAll) {
      state.confirmAll = true;
      button.textContent = t('confirm');
      return;
    }
    await removeAllConfigs();
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest('.menu-wrap')) {
      state.menuOpen = false;
      state.confirmAll = false;
      el.menu.hidden = true;
    }
  });

  el.addToggleBtn.addEventListener('click', () => {
    el.addForm.hidden = !el.addForm.hidden;
    if (!el.addForm.hidden) el.addInput.focus();
  });

  el.subAddToggleBtn.addEventListener('click', () => {
    el.subForm.hidden = !el.subForm.hidden;
    if (!el.subForm.hidden) el.subName.focus();
  });

  el.subsRefreshAllBtn.addEventListener('click', refreshAllSubs);

  el.addForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = el.addInput.value.trim();
    if (!text) return;
    const result = await addFromText(text);
    el.addInput.value = '';
    if (result && (result.added || result.subs)) el.addForm.hidden = true;
  });

  el.subForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const url = el.subUrl.value.trim();
    if (!/^https?:\/\//i.test(url)) {
      showMessage('آدرس اشتراک باید با http یا https شروع شود');
      return;
    }
    const name = el.subName.value.trim() || hostnameOf(url);
    if (state.subs.some((s) => s.url === url)) {
      showMessage(t('subAdded'));
      return;
    }
    const sub = {
      id: Parser.stableId('sub|' + url),
      url,
      name,
      addedAt: Date.now(),
      lastUpdated: null,
      count: 0,
      usage: null
    };
    state.subs = [sub].concat(state.subs);
    await chrome.storage.local.set({ subscriptions: state.subs });
    el.subName.value = '';
    el.subUrl.value = '';
    el.subForm.hidden = true;
    renderSubs();
    await refreshSub(sub.id);
  });

  el.subList.addEventListener('click', async (event) => {
    const row = event.target.closest('.sub');
    if (!row) return;
    const id = row.dataset.id;
    const button = event.target.closest('[data-act]');
    if (!button) return;
    const act = button.dataset.act;
    if (act === 'refresh') return refreshSub(id);
    if (act === 'rename') {
      state.editingSub = id;
      state.confirmSub = null;
      renderSubs();
      return;
    }
    if (act === 'saveRename') return saveRename(id);
    if (act === 'cancelRename') {
      state.editingSub = null;
      renderSubs();
      return;
    }
    if (act === 'remove') {
      if (state.confirmSub === id) return removeSub(id);
      state.confirmSub = id;
      renderSubs();
    }
  });

  el.subList.addEventListener('keydown', (event) => {
    if (!event.target.matches('[data-rename]')) return;
    const id = event.target.dataset.rename;
    if (event.key === 'Enter') {
      event.preventDefault();
      saveRename(id);
    } else if (event.key === 'Escape') {
      state.editingSub = null;
      renderSubs();
    }
  });

  $$('.tab').forEach((tab) => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  el.langGroup.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-lang]');
    if (!button) return;
    state.settings.lang = button.dataset.lang;
    await persistSettings();
    renderAll();
  });

  el.themeGroup.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-theme]');
    if (!button) return;
    state.settings.theme = button.dataset.theme;
    await persistSettings();
    renderAll();
  });

  el.autoUpdateInput.addEventListener('change', async () => {
    state.settings.autoUpdate = el.autoUpdateInput.checked;
    await persistSettings();
  });

  el.recheckBtn.addEventListener('click', () => refreshHost(true));
  el.refreshBtn.addEventListener('click', async () => {
    await refreshHost(true);
    await refreshStatus();
  });
  el.installBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: C.INSTALLER_URL });
  });

  // --- boot -----------------------------------------------------------------

  (async function boot() {
    await loadData();
    renderAll();
    await refreshHost(false);
    await refreshStatus();
    setInterval(refreshStatus, 1000);
  })();
})();
