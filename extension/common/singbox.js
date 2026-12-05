// Builds the sing-box JSON config the native host runs. The browser is pointed
// at a loopback mixed inbound, so only this browser's traffic is tunnelled.
(function (global) {
  'use strict';

  var C = global.AralConstants || { LOCAL_PORT: 2334, API_PORT: 2335 };

  function prune(value) {
    if (Array.isArray(value)) return value.map(prune);
    if (value && typeof value === 'object') {
      var out = {};
      Object.keys(value).forEach(function (key) {
        if (value[key] === undefined || value[key] === null || value[key] === '') return;
        out[key] = prune(value[key]);
      });
      return out;
    }
    return value;
  }

  function prepare(outbound) {
    var clone = prune(JSON.parse(JSON.stringify(outbound)));
    clone.tag = 'proxy';
    return clone;
  }

  function buildConfig(outbound, options) {
    var opts = options || {};
    var port = opts.port || C.LOCAL_PORT;
    var apiPort = opts.apiPort || C.API_PORT;
    var secret = opts.secret || 'aral';
    return {
      log: { level: 'warn', timestamp: false },
      experimental: {
        clash_api: {
          external_controller: '127.0.0.1:' + apiPort,
          secret: secret
        }
      },
      inbounds: [
        {
          type: 'mixed',
          tag: 'browser-in',
          listen: '127.0.0.1',
          listen_port: port
        }
      ],
      outbounds: [prepare(outbound), { type: 'direct', tag: 'direct' }],
      route: { final: 'proxy' }
    };
  }

  // Throwaway config used only for a latency probe. listen_port 0 tells the
  // native host to pick a free port, so several probes can run at once.
  function buildTestConfig(outbound) {
    return {
      log: { level: 'error', timestamp: false },
      inbounds: [
        {
          type: 'mixed',
          tag: 'test-in',
          listen: '127.0.0.1',
          listen_port: 0
        }
      ],
      outbounds: [prepare(outbound), { type: 'direct', tag: 'direct' }],
      route: { final: 'proxy' }
    };
  }

  var api = { buildConfig: buildConfig, buildTestConfig: buildTestConfig };
  global.AralSingbox = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
