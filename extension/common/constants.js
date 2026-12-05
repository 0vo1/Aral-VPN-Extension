// Shared constants. Loaded by importScripts() in the service worker and with a
// plain <script> tag in the popup, so keep it dependency-free.
globalThis.AralConstants = Object.freeze({
  HOST_NAME: 'com.aral.vpn',
  VERSION: '1.0.0',

  // Local mixed (SOCKS5 + HTTP) inbound exposed by the sing-box core. The
  // browser proxy is pointed here; nothing else on the machine uses it.
  LOCAL_PORT: 2334,
  API_PORT: 2335,

  // The Aral free config list, base64 of newline-separated share links.
  PUBLIC_SUB_URL:
    'https://raw.githubusercontent.com/Aral-Dev/Aral-config-free/main/Free%20Config',
  PUBLIC_SUB_NAME: 'ساب عمومی آرال',

  INSTALLER_URL:
    'https://raw.githubusercontent.com/0vo1/Aral-VPN-Extension/main/installer/install.bat',
  REPO_URL: 'https://github.com/0vo1/Aral-VPN-Extension',

  // Parallel latency probes. Each one is a separate throwaway core process.
  TEST_LIMIT: 4,
  TRAFFIC_INTERVAL_MS: 1500,
  HEARTBEAT_MS: 20000
});
