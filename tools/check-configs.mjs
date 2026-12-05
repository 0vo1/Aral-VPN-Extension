// Dev check: parses one link of every supported type, builds the real sing-box
// config for it and runs `sing-box check` against the actual core binary.
//
//   SINGBOX=/path/to/sing-box node tools/check-configs.mjs
//
// Exits non-zero if any parse or config is rejected.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';

const require = createRequire(import.meta.url);
const parser = require('../extension/common/parser.js');
const singbox = require('../extension/common/singbox.js');

const SINGBOX = process.env.SINGBOX || 'sing-box';
const REALITY_PBK = 'DkonYc4sX1CNzGhL3T_MnvE85iGXN9ojY98zt4--jao';
const VMESS_JSON = {
  v: '2',
  ps: 'vmess ws',
  add: 'vmess.example.com',
  port: '443',
  id: '11111111-2222-3333-4444-555555555555',
  aid: '0',
  scy: 'auto',
  net: 'ws',
  type: 'none',
  host: 'vmess.example.com',
  path: '/ws',
  tls: 'tls',
  sni: 'vmess.example.com',
  alpn: 'h2,http/1.1',
  fp: 'chrome'
};

const cases = [
  {
    name: 'vless reality + vision',
    link: `vless://11111111-2222-3333-4444-555555555555@example.com:443?encryption=none&security=reality&sni=www.example.com&fp=chrome&pbk=${REALITY_PBK}&sid=01&type=tcp&flow=xtls-rprx-vision#VLESS%20Reality`
  },
  {
    name: 'vless ws + tls',
    link: 'vless://11111111-2222-3333-4444-555555555555@ws.example.com:8443?security=tls&sni=ws.example.com&type=ws&host=ws.example.com&path=%2Fws%3Fed%3D2048&fp=firefox&alpn=h2%2Chttp%2F1.1#VLESS%20WS'
  },
  {
    name: 'vless grpc + reality',
    link: `vless://11111111-2222-3333-4444-555555555555@grpc.example.com:443?security=reality&sni=grpc.example.com&pbk=${REALITY_PBK}&sid=ab&type=grpc&serviceName=grpcsvc#VLESS%20gRPC`
  },
  {
    name: 'vless httpupgrade',
    link: 'vless://11111111-2222-3333-4444-555555555555@hu.example.com:443?security=tls&type=httpupgrade&host=hu.example.com&path=%2Fup#HTTPUpgrade'
  },
  {
    name: 'trojan ws',
    link: 'trojan://secret-pass@trojan.example.com:443?security=tls&sni=trojan.example.com&type=ws&path=%2Ftj&host=trojan.example.com#Trojan'
  },
  {
    name: 'vmess ws + tls',
    link: 'vmess://' + Buffer.from(JSON.stringify(VMESS_JSON), 'utf8').toString('base64')
  },
  {
    name: 'shadowsocks SIP002',
    link: 'ss://' + Buffer.from('aes-256-gcm:pass word', 'utf8').toString('base64') + '@ss.example.com:8388#SS'
  },
  {
    name: 'shadowsocks 2022',
    link: 'ss://2022-blake3-aes-128-gcm:' + encodeURIComponent('MDEyMzQ1Njc4OWFiY2RlZg==') + '@ss2.example.com:9000#SS2022'
  },
  {
    name: 'socks5 with auth',
    link: 'socks5://user:pass@socks.example.com:1080#SOCKS'
  },
  {
    name: 'hysteria2 with obfs',
    link: 'hysteria2://letmein@hy2.example.com:443?sni=hy2.example.com&insecure=1&obfs=salamander&obfs-password=obfs#HY2'
  }
];

const dir = mkdtempSync(join(tmpdir(), 'aral-check-'));
let failed = 0;

for (const item of cases) {
  try {
    const parsed = parser.parseLink(item.link);
    const config = singbox.buildConfig(parsed.outbound, {
      port: 2334,
      apiPort: 2335,
      secret: randomBytes(8).toString('hex')
    });
    const file = join(dir, `${item.name.replace(/\W+/g, '-')}.json`);
    writeFileSync(file, JSON.stringify(config, null, 2));
    execFileSync(SINGBOX, ['check', '-c', file], { stdio: 'pipe' });
    const out = parsed.outbound;
    console.log(
      `ok   ${item.name.padEnd(24)} ${parsed.protocol.padEnd(9)} ${parsed.name} ` +
        `-> ${out.type}${out.transport ? ' + ' + out.transport.type : ''}${out.tls ? (out.tls.reality ? ' + reality' : ' + tls') : ''}`
    );
  } catch (err) {
    failed++;
    console.log(`FAIL ${item.name}: ${err.stderr ? err.stderr.toString().trim() : err.message}`);
  }
}

// Rejections should be clear, not crashes.
const rejects = [
  ['ss plugin', 'ss://' + Buffer.from('aes-256-gcm:pw', 'utf8').toString('base64') + '@h:1?plugin=v2ray-plugin#x'],
  ['legacy ss cipher', 'ss://' + Buffer.from('aes-256-cfb:pw', 'utf8').toString('base64') + '@h:1#x'],
  ['reality without pbk', 'vless://11111111-2222-3333-4444-555555555555@h:443?security=reality&type=tcp#x'],
  ['unknown transport', 'vless://11111111-2222-3333-4444-555555555555@h:443?security=tls&type=xhttp#x'],
  ['bad scheme', 'ftp://example.com:21#x']
];
for (const [name, link] of rejects) {
  try {
    parser.parseLink(link);
    failed++;
    console.log(`FAIL ${name}: expected a rejection`);
  } catch (err) {
    console.log(`ok   rejected ${name}: ${err.message}`);
  }
}

// Subscription decoding: base64 blob and plain list.
const subLinks = cases.slice(0, 3).map((c) => c.link).join('\n');
const fromBase64 = parser.parseSubscription(Buffer.from(subLinks, 'utf8').toString('base64'));
const fromPlain = parser.parseSubscription(subLinks);
if (fromBase64.configs.length !== 3 || fromPlain.configs.length !== 3) {
  failed++;
  console.log(`FAIL subscription decoding: base64=${fromBase64.configs.length} plain=${fromPlain.configs.length}`);
} else {
  console.log('ok   subscription decoding (base64 + plain)');
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall config checks passed');
process.exit(failed ? 1 : 0);
