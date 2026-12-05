// Share-link parser for Aral VPN.
//
// Turns the link formats used by v2rayN / Hiddify / NekoBox / v2rayNG panels
// into sing-box outbound objects, so the extension itself stays free of any
// protocol code. Every parse result is:
//
//   { link, name, protocol, host, port, outbound }
//
// and every failure throws an Error with a short, user-facing Persian message.
(function (global) {
  'use strict';

  var AEAD_CIPHERS = [
    'aes-128-gcm',
    'aes-256-gcm',
    'chacha20-ietf-poly1305',
    'xchacha20-ietf-poly1305'
  ];

  function bad(message) {
    throw new Error(message);
  }

  function safeDecode(value) {
    try {
      return decodeURIComponent(value);
    } catch (e) {
      return value;
    }
  }

  function base64Text(input) {
    var s = String(input)
      .trim()
      .replace(/\s+/g, '')
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    s += '='.repeat((4 - (s.length % 4)) % 4);
    var binary;
    try {
      binary = atob(s);
    } catch (e) {
      bad('محتوای base64 نامعتبر است');
    }
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    try {
      return new TextDecoder('utf-8').decode(bytes);
    } catch (e) {
      return binary;
    }
  }

  function splitHostPort(raw) {
    var value = String(raw).trim().replace(/\/+$/, '');
    var hash = value.indexOf('#');
    if (hash >= 0) value = value.slice(0, hash);
    var host;
    var portText;
    if (value.charAt(0) === '[') {
      var close = value.indexOf(']');
      if (close < 0) bad('آدرس IPv6 نامعتبر است');
      host = value.slice(1, close);
      portText = value.slice(close + 1).replace(/^:/, '');
    } else {
      var at = value.lastIndexOf(':');
      if (at < 0) bad('پورت در لینک پیدا نشد');
      host = value.slice(0, at);
      portText = value.slice(at + 1);
    }
    if (!host) bad('آدرس سرور در لینک پیدا نشد');
    if (!/^\d+$/.test(portText)) bad('پورت باید عدد باشد (بازهٔ پورت پشتیبانی نمی‌شود)');
    var port = Number(portText);
    if (!(port > 0 && port <= 65535)) bad('پورت خارج از بازهٔ معتبر است');
    return { host: host, port: port };
  }

  function parseUri(link) {
    var schemeEnd = link.indexOf('://');
    if (schemeEnd < 0) bad('لینک نامعتبر است');
    var rest = link.slice(schemeEnd + 3);
    var hashAt = rest.indexOf('#');
    var name = hashAt >= 0 ? safeDecode(rest.slice(hashAt + 1)).trim() : '';
    var beforeHash = hashAt >= 0 ? rest.slice(0, hashAt) : rest;
    var qAt = beforeHash.indexOf('?');
    var query = new URLSearchParams(qAt >= 0 ? beforeHash.slice(qAt + 1) : '');
    var authority = qAt >= 0 ? beforeHash.slice(0, qAt) : beforeHash;
    var at = authority.lastIndexOf('@');
    if (at < 0) bad('لینک نامعتبر است (اطلاعات کاربر پیدا نشد)');
    var userinfo = safeDecode(authority.slice(0, at));
    if (!userinfo) bad('UUID یا رمز در لینک نیست');
    var hp = splitHostPort(authority.slice(at + 1));
    return {
      userinfo: userinfo,
      host: hp.host,
      port: hp.port,
      query: query,
      name: name
    };
  }

  function firstParam(query, names) {
    for (var i = 0; i < names.length; i++) {
      var value = query.get(names[i]);
      if (value) return value;
    }
    return '';
  }

  function createTls(query, defaultSni, security) {
    var kind = String(security || query.get('security') || 'none').toLowerCase();
    if (kind === 'none' || kind === '' || kind === 'xtls') {
      if (kind === '') return null;
    }
    if (kind === 'none') return null;

    var tls = { enabled: true };
    var sni = firstParam(query, ['sni', 'peer', 'serverName']) || defaultSni;
    if (sni) tls.server_name = sni;

    var alpn = query.get('alpn');
    if (alpn) tls.alpn = alpn.split(',').map(function (v) { return v.trim(); }).filter(Boolean);

    if (query.get('allowInsecure') === '1' || query.get('allowInsecure') === 'true' || query.get('insecure') === '1') {
      tls.insecure = true;
    }

    var fp = query.get('fp');
    if (fp) tls.utls = { enabled: true, fingerprint: fp };

    if (kind === 'reality') {
      var pbk = query.get('pbk');
      if (!pbk) bad('لینک REALITY کلید عمومی (pbk) ندارد');
      if (!tls.utls) tls.utls = { enabled: true, fingerprint: 'chrome' };
      tls.reality = { enabled: true, public_key: pbk };
      var sid = query.get('sid');
      if (sid) tls.reality.short_id = sid;
    }
    return tls;
  }

  function createTransport(query, tlsEnabled) {
    var type = String(query.get('type') || query.get('net') || 'tcp').toLowerCase();
    var path = query.get('path') || '/';
    var hostHeader = query.get('host') || '';

    if (type === 'ws') {
      var ws = { type: 'ws', path: path };
      if (hostHeader) ws.headers = { Host: hostHeader };
      return ws;
    }
    if (type === 'grpc') {
      var service = firstParam(query, ['serviceName', 'servicename', 'path']).replace(/^\//, '');
      return { type: 'grpc', service_name: service };
    }
    if (type === 'httpupgrade') {
      var hu = { type: 'httpupgrade', path: path };
      if (hostHeader) hu.host = hostHeader;
      return hu;
    }
    if (type === 'http' || type === 'h2') {
      if (!tlsEnabled) bad('ترانسپورت HTTP/2 بدون TLS پشتیبانی نمی‌شود');
      var http = { type: 'http', path: path };
      if (hostHeader) http.host = [hostHeader];
      return http;
    }
    if (type === 'tcp' || type === 'raw' || type === 'none' || type === '') return null;
    bad('ترانسپورت ' + type + ' پشتیبانی نمی‌شود');
  }

  function parseVless(link) {
    var uri = parseUri(link);
    var uuid = uri.userinfo.split('?')[0];
    if (!/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(uuid)) {
      bad('UUID در لینک VLESS معتبر نیست');
    }
    var outbound = {
      type: 'vless',
      tag: 'proxy',
      server: uri.host,
      server_port: uri.port,
      uuid: uuid
    };
    var flow = uri.query.get('flow');
    if (flow && flow !== 'none') outbound.flow = flow;
    var tls = createTls(uri.query, uri.host, uri.query.get('security'));
    if (tls) outbound.tls = tls;
    var transport = createTransport(uri.query, !!tls);
    if (transport) outbound.transport = transport;
    return makeResult(link, uri, outbound, 'VLESS');
  }

  function parseTrojan(link) {
    var uri = parseUri(link);
    var outbound = {
      type: 'trojan',
      tag: 'proxy',
      server: uri.host,
      server_port: uri.port,
      password: uri.userinfo
    };
    var security = String(uri.query.get('security') || 'tls').toLowerCase();
    var tls = security === 'none' ? null : createTls(uri.query, uri.host, security);
    if (tls) outbound.tls = tls;
    var transport = createTransport(uri.query, !!tls);
    if (transport) outbound.transport = transport;
    return makeResult(link, uri, outbound, 'Trojan');
  }

  function parseVmess(link) {
    var payload = link.slice('vmess://'.length).trim();
    if (payload.indexOf('@') >= 0) bad('این فرمت VMess (URI) پشتیبانی نمی‌شود؛ لینک base64 استاندارد v2rayN را بدهید');
    var data;
    try {
      data = JSON.parse(base64Text(payload));
    } catch (e) {
      bad('لینک VMess باید base64 از یک JSON باشد');
    }
    var host = data.add || data.host;
    var port = Number(data.port);
    if (!host || !port || !data.id) bad('لینک VMess فیلدهای add/port/id را ندارد');

    var outbound = {
      type: 'vmess',
      tag: 'proxy',
      server: String(host),
      server_port: port,
      uuid: String(data.id),
      security: data.scy || 'auto',
      alter_id: Number(data.aid) || 0
    };

    if (data.tls === 'tls' || data.tls === '1' || data.tls === true) {
      var tls = { enabled: true, server_name: data.sni || data.host || String(host) };
      if (data.fp) tls.utls = { enabled: true, fingerprint: data.fp };
      if (data.alpn) tls.alpn = String(data.alpn).split(',').map(function (v) { return v.trim(); }).filter(Boolean);
      if (data.allowInsecure === true || data.allowInsecure === '1') tls.insecure = true;
      outbound.tls = tls;
    }

    var net = String(data.net || 'tcp').toLowerCase();
    var path = data.path || '/';
    if (net === 'ws') {
      outbound.transport = { type: 'ws', path: path };
      if (data.host) outbound.transport.headers = { Host: data.host };
    } else if (net === 'grpc') {
      outbound.transport = { type: 'grpc', service_name: String(data.path || '').replace(/^\//, '') };
    } else if (net === 'httpupgrade') {
      outbound.transport = { type: 'httpupgrade', path: path };
      if (data.host) outbound.transport.host = data.host;
    } else if (net === 'h2' || net === 'http') {
      if (outbound.tls) {
        outbound.transport = { type: 'http', path: path };
        if (data.host) outbound.transport.host = [data.host];
      }
    } else if (net === 'kcp' || net === 'mkcp' || net === 'quic') {
      bad('ترانسپورت ' + net.toUpperCase() + ' در VMess پشتیبانی نمی‌شود');
    }

    var name = String(data.ps || '').trim() || host + ':' + port;
    return {
      link: link,
      name: name,
      protocol: 'VMess',
      host: String(host),
      port: port,
      outbound: outbound
    };
  }

  function parseShadowsocks(link) {
    var raw = link.slice('ss://'.length);
    var hashAt = raw.indexOf('#');
    var name = hashAt >= 0 ? safeDecode(raw.slice(hashAt + 1)).trim() : '';
    var body = hashAt >= 0 ? raw.slice(0, hashAt) : raw;
    var qAt = body.indexOf('?');
    var query = new URLSearchParams(qAt >= 0 ? body.slice(qAt + 1) : '');
    if (query.has('plugin') && query.get('plugin')) {
      bad('کانفیگ‌های Shadowsocks با پلاگین (v2ray-plugin/obfs) پشتیبانی نمی‌شوند');
    }
    if (qAt >= 0) body = body.slice(0, qAt);

    var method;
    var password;
    var hostPort;

    var at = body.lastIndexOf('@');
    if (at >= 0) {
      var userinfo = body.slice(0, at);
      userinfo = userinfo.indexOf(':') >= 0 ? safeDecode(userinfo) : base64Text(userinfo);
      var sep = userinfo.indexOf(':');
      if (sep < 0) bad('فرمت method:password در لینک ss پیدا نشد');
      method = userinfo.slice(0, sep);
      password = userinfo.slice(sep + 1);
      hostPort = body.slice(at + 1);
    } else {
      var decoded = base64Text(body);
      var at2 = decoded.lastIndexOf('@');
      if (at2 < 0) bad('فرمت لینک ss نامعتبر است');
      var userinfo2 = decoded.slice(0, at2);
      var sep2 = userinfo2.indexOf(':');
      if (sep2 < 0) bad('فرمت method:password در لینک ss پیدا نشد');
      method = userinfo2.slice(0, sep2);
      password = userinfo2.slice(sep2 + 1);
      hostPort = decoded.slice(at2 + 1);
    }

    method = String(method).toLowerCase().trim();
    var hp = splitHostPort(hostPort);
    if (AEAD_CIPHERS.indexOf(method) < 0 && method.indexOf('2022-') !== 0) {
      bad('رمزنگاری ' + method + ' توسط هسته پشتیبانی نمی‌شود (فقط AEAD و 2022-blake3)');
    }

    var outbound = {
      type: 'shadowsocks',
      tag: 'proxy',
      server: hp.host,
      server_port: hp.port,
      method: method,
      password: password
    };
    return {
      link: link,
      name: name || hp.host + ':' + hp.port,
      protocol: 'SS',
      host: hp.host,
      port: hp.port,
      outbound: outbound
    };
  }

  function parseSocks(link) {
    var uri = parseUri(link);
    var outbound = {
      type: 'socks',
      tag: 'proxy',
      server: uri.host,
      server_port: uri.port,
      version: '5'
    };
    var sep = uri.userinfo.indexOf(':');
    if (sep >= 0) {
      outbound.username = uri.userinfo.slice(0, sep);
      outbound.password = uri.userinfo.slice(sep + 1);
    } else {
      outbound.username = uri.userinfo;
    }
    return makeResult(link, uri, outbound, 'SOCKS5');
  }

  function parseHysteria2(link) {
    var uri = parseUri(link);
    var tls = {
      enabled: true,
      server_name: firstParam(uri.query, ['sni', 'peer']) || uri.host
    };
    if (uri.query.get('insecure') === '1' || uri.query.get('allowInsecure') === '1') tls.insecure = true;
    var alpn = uri.query.get('alpn');
    if (alpn) tls.alpn = alpn.split(',').map(function (v) { return v.trim(); }).filter(Boolean);

    var outbound = {
      type: 'hysteria2',
      tag: 'proxy',
      server: uri.host,
      server_port: uri.port,
      password: uri.userinfo,
      tls: tls
    };
    var obfs = uri.query.get('obfs');
    if (obfs && obfs !== 'none') {
      outbound.obfs = {
        type: obfs,
        password: uri.query.get('obfs-password') || uri.query.get('obfs_password') || ''
      };
    }
    return makeResult(link, uri, outbound, 'Hysteria2');
  }

  function makeResult(link, uri, outbound, protocol) {
    return {
      link: link,
      name: uri.name || uri.host + ':' + uri.port,
      protocol: protocol,
      host: uri.host,
      port: uri.port,
      outbound: outbound
    };
  }

  function schemeOf(link) {
    var match = /^([a-zA-Z0-9+.-]+):\/\//.exec(link);
    return match ? match[1].toLowerCase() : '';
  }

  function parseLink(rawLink) {
    var link = String(rawLink == null ? '' : rawLink).trim();
    if (!link) bad('لینک خالی است');
    switch (schemeOf(link)) {
      case 'vless': return parseVless(link);
      case 'vmess': return parseVmess(link);
      case 'trojan': return parseTrojan(link);
      case 'ss': return parseShadowsocks(link);
      case 'socks':
      case 'socks5':
      case 'socks5h': return parseSocks(link);
      case 'hysteria2':
      case 'hy2': return parseHysteria2(link);
      case 'http':
      case 'https':
        bad('آدرس http(s) به‌عنوان لینک اشتراک در نظر گرفته می‌شود، نه کانفیگ');
        break;
      default:
        bad('پروتکل «' + (schemeOf(link) || 'ناشناس') + '» پشتیبانی نمی‌شود');
    }
  }

  function isSubscriptionUrl(value) {
    return /^https?:\/\/\S+$/i.test(value.trim());
  }

  // Parses a pasted block: share links (any scheme) plus http(s) subscription
  // URLs, one per line. Never throws — the caller reports what failed.
  function parseBulk(text) {
    var configs = [];
    var subscriptions = [];
    var errors = [];
    String(text == null ? '' : text)
      .split(/\r?\n/)
      .forEach(function (line) {
        var value = line.trim();
        if (!value || value.charAt(0) === '#' || value.indexOf('//') === 0) return;
        if (isSubscriptionUrl(value)) {
          if (subscriptions.indexOf(value) < 0) subscriptions.push(value);
          return;
        }
        try {
          configs.push(parseLink(value));
        } catch (err) {
          errors.push({ line: value.slice(0, 90), message: err.message });
        }
      });
    return { configs: configs, subscriptions: subscriptions, errors: errors };
  }

  // v2ray-style subscriptions are usually base64 of the newline-separated link
  // list; a few panels serve the plain list directly.
  function decodeSubscriptionBody(body) {
    var text = String(body == null ? '' : body).trim();
    if (!text) return '';
    if (text.indexOf('://') >= 0) return text;
    try {
      var decoded = base64Text(text);
      if (decoded.indexOf('://') >= 0) return decoded;
    } catch (e) {
      /* not base64 — fall through to the raw body */
    }
    return text;
  }

  function parseSubscription(body) {
    return parseBulk(decodeSubscriptionBody(body));
  }

  function stableId(input) {
    var hash = 0x811c9dc5;
    var text = String(input);
    for (var i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
  }

  var api = {
    parseLink: parseLink,
    parseBulk: parseBulk,
    parseSubscription: parseSubscription,
    decodeSubscriptionBody: decodeSubscriptionBody,
    isSubscriptionUrl: isSubscriptionUrl,
    stableId: stableId
  };

  global.AralParser = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
