(function (global) {
  'use strict';

  var fa = {
    tagline: 'فقط همین مرورگر',
    ready: 'آمادهٔ اتصال',
    connecting: 'در حال اتصال…',
    connected: 'متصل',
    disconnected: 'قطع',
    failed: 'اتصال برقرار نشد',
    connect: 'اتصال',
    disconnect: 'قطع',
    switchTo: 'اتصال به این سرور',
    noConfig: 'کانفیگی انتخاب نشده',
    tabConfigs: 'کانفیگ‌ها',
    tabSubs: 'ساب‌ها',
    tabSettings: 'تنظیمات',
    sortNewest: 'جدیدترین',
    sortPing: 'کمترین پینگ',
    sortName: 'نام',
    sortLabel: 'مرتب‌سازی',
    testAll: 'تست همه',
    testing: 'در حال تست…',
    removeUnhealthy: 'حذف کانفیگ‌های ناسالم',
    removeAll: 'حذف همهٔ کانفیگ‌ها',
    confirmRemoveAll: 'همهٔ کانفیگ‌ها حذف شوند؟',
    confirm: 'مطمئنی؟',
    addPlaceholder: 'لینک کانفیگ، چند لینک، یا آدرس ساب را بچسبان',
    add: 'افزودن',
    noConfigs: 'هنوز کانفیگی نداری — از کادر پایین اضافه کن.',
    noSubs: 'هنوز سابی نداری.',
    addSubTitle: 'افزودن اشتراک',
    subNamePlaceholder: 'نام (اختیاری)',
    subUrlPlaceholder: 'https://example.com/sub',
    update: 'به‌روزرسانی',
    updating: 'در حال دریافت…',
    refreshAll: 'به‌روزرسانی همه',
    updatedSubs: '{n} ساب به‌روزرسانی شد',
    rename: 'تغییر نام',
    remove: 'حذف',
    save: 'ذخیره',
    cancel: 'لغو',
    configsCount: '{n} کانفیگ',
    language: 'زبان',
    theme: 'تم',
    light: 'روشن',
    dark: 'تیره',
    autoUpdate: 'به‌روزرسانی روزانهٔ ساب‌ها',
    autoUpdateHint: 'هر ۱۲ ساعت یک‌بار در پس‌زمینه',
    core: 'هستهٔ محلی',
    coreInstalled: 'آماده',
    coreMissing: 'نصب نشده',
    coreChecking: 'در حال بررسی…',
    recheck: 'بررسی دوباره',
    install: 'نصب',
    version: 'نسخه',
    dataUsed: 'مصرف',
    exitIp: 'آی‌پی خروجی',
    ping: 'پینگ',
    ms: 'ms',
    coreBannerTitle: 'برنامهٔ کمکی نصب نشده',
    coreBannerText: 'برای تونل کردن مرورگر، یک‌بار نصب‌کنندهٔ کوچک را اجرا کن.',
    downloadInstaller: 'دریافت نصب‌کننده',
    addedCount: '{n} کانفیگ اضافه شد',
    addedPartial: '{n} کانفیگ اضافه شد، {e} خط رد شد',
    subAdded: 'اشتراک اضافه شد',
    duplicated: 'این کانفیگ از قبل وجود دارد',
    noValidLink: 'لینک معتبری پیدا نشد',
    removedUnhealthy: '{n} کانفیگ حذف شد',
    nothingUnhealthy: 'کانفیگ ناسالمی نبود',
    selectFirst: 'اول یک کانفیگ اضافه کن',
    noCore: 'برنامهٔ کمکی نصب نشده — نصب‌کننده را اجرا کن',
    usage: '{used} / {total}',
    daysLeft: '{n} روز مانده',
    unlimited: 'نامحدود',
    expired: 'منقضی',
    copied: 'کپی شد',
    about: 'درباره',
    repo: 'مخزن پروژه',
    onlyBrowser: 'ترافیک فقط از همین مرورگر عبور می‌کند؛ بقیهٔ برنامه‌ها دست‌نخورده می‌مانند.',
    privacyNote: 'هیچ داده‌ای جمع‌آوری نمی‌شود. کانفیگ‌ها فقط روی همین دستگاه ذخیره می‌شوند.'
  };

  var en = {
    tagline: 'This browser only',
    ready: 'Ready to connect',
    connecting: 'Connecting…',
    connected: 'Connected',
    disconnected: 'Disconnected',
    failed: 'Connection failed',
    connect: 'Connect',
    disconnect: 'Disconnect',
    switchTo: 'Connect to this server',
    noConfig: 'No server selected',
    tabConfigs: 'Configs',
    tabSubs: 'Subs',
    tabSettings: 'Settings',
    sortNewest: 'Newest',
    sortPing: 'Lowest ping',
    sortName: 'Name',
    sortLabel: 'Sort',
    testAll: 'Test all',
    testing: 'Testing…',
    removeUnhealthy: 'Remove unhealthy',
    removeAll: 'Remove all configs',
    confirmRemoveAll: 'Remove all configs?',
    confirm: 'Sure?',
    addPlaceholder: 'Paste a config link, several links, or a subscription URL',
    add: 'Add',
    noConfigs: 'No configs yet — add one below.',
    noSubs: 'No subscriptions yet.',
    addSubTitle: 'Add subscription',
    subNamePlaceholder: 'Name (optional)',
    subUrlPlaceholder: 'https://example.com/sub',
    update: 'Update',
    updating: 'Fetching…',
    refreshAll: 'Update all',
    updatedSubs: '{n} subscriptions updated',
    rename: 'Rename',
    remove: 'Remove',
    save: 'Save',
    cancel: 'Cancel',
    configsCount: '{n} configs',
    language: 'Language',
    theme: 'Theme',
    light: 'Light',
    dark: 'Dark',
    autoUpdate: 'Daily subscription update',
    autoUpdateHint: 'Checks in the background every 12 hours',
    core: 'Local core',
    coreInstalled: 'Ready',
    coreMissing: 'Not installed',
    coreChecking: 'Checking…',
    recheck: 'Check again',
    install: 'Install',
    version: 'Version',
    dataUsed: 'Data',
    exitIp: 'Exit IP',
    ping: 'Ping',
    ms: 'ms',
    coreBannerTitle: 'Helper app not installed',
    coreBannerText: 'Run the small installer once so the browser can tunnel.',
    downloadInstaller: 'Get the installer',
    addedCount: '{n} configs added',
    addedPartial: '{n} added, {e} lines skipped',
    subAdded: 'Subscription added',
    duplicated: 'That config is already in the list',
    noValidLink: 'No valid link found',
    removedUnhealthy: '{n} configs removed',
    nothingUnhealthy: 'No unhealthy configs',
    selectFirst: 'Add a config first',
    noCore: 'Helper app not installed — run the installer',
    usage: '{used} of {total}',
    daysLeft: '{n} days left',
    unlimited: 'Unlimited',
    expired: 'Expired',
    copied: 'Copied',
    about: 'About',
    repo: 'Project repository',
    onlyBrowser: 'Only this browser goes through the tunnel; everything else stays untouched.',
    privacyNote: 'No data is collected. Configs are stored on this device only.'
  };

  var dict = { fa: fa, en: en };

  function t(lang, key, vars) {
    var table = dict[lang] || fa;
    var value = table[key] != null ? table[key] : fa[key] != null ? fa[key] : key;
    if (!vars) return value;
    return value.replace(/\{(\w+)\}/g, function (match, name) {
      return vars[name] != null ? String(vars[name]) : match;
    });
  }

  function apply(lang) {
    if (typeof document === 'undefined') return;
    var isFa = lang !== 'en';
    document.documentElement.lang = isFa ? 'fa' : 'en';
    document.documentElement.dir = isFa ? 'rtl' : 'ltr';
    var nodes = document.querySelectorAll('[data-i18n]');
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].textContent = t(lang, nodes[i].getAttribute('data-i18n'));
    }
    var placeholders = document.querySelectorAll('[data-i18n-ph]');
    for (var j = 0; j < placeholders.length; j++) {
      placeholders[j].setAttribute('placeholder', t(lang, placeholders[j].getAttribute('data-i18n-ph')));
    }
    var titles = document.querySelectorAll('[data-i18n-title]');
    for (var k = 0; k < titles.length; k++) {
      titles[k].setAttribute('title', t(lang, titles[k].getAttribute('data-i18n-title')));
    }
  }

  global.AralI18n = { t: t, apply: apply, dict: dict };
})(typeof window !== 'undefined' ? window : globalThis);
