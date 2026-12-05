# Aral VPN — افزونهٔ مرورگر

تونل و پروکسی **فقط برای همین مرورگر**. کانفیگ‌های VLESS، VMess، Trojan، Shadowsocks، Hysteria2 و SOCKS5 را می‌گیرد و ترافیک همین مرورگر را از آن‌ها عبور می‌دهد؛ نه کل سیستم، نه برنامه‌های دیگر.

- بدون دسترسی ادمین و بدون تغییر تنظیمات شبکهٔ ویندوز
- خاموش کردن افزونه یا قطع اتصال، همه‌چیز را به حالت قبل برمی‌گرداند
- رابط فارسی/انگلیسی، تم موکا و عاجی، مینیمال
- همان امکانات نسخهٔ ویندوز/اندروید آرال: ساب عمومی، تست پینگ واقعی، مصرف زنده، آی‌پی خروجی، مرتب‌سازی و مدیریت ساب

## چرا یک «برنامهٔ کمکی» لازم است؟

مرورگرها به اکستنشن اجازه نمی‌دهند خودشان یک سرور پروکسی اجرا کنند. به همین دلیل یک هستهٔ محلی کوچک ([sing-box](https://github.com/SagerNet/sing-box)) لازم است که فقط روی `127.0.0.1` گوش می‌دهد و اکستنشن با پروتکل Native Messaging آن را مدیریت می‌کند. این هسته هیچ تغییری در تنظیمات سیستم نمی‌دهد؛ فقط یک پورت محلی باز می‌کند.

## نصب

### ۱) افزونه

1. پوشهٔ `extension` را در جایی نگه دارید.
2. به `chrome://extensions` بروید و «حالت توسعه‌دهنده» را روشن کنید.
3. «Load unpacked» را بزنید و پوشهٔ `extension` را انتخاب کنید.

شناسهٔ افزونه با کلید ثابت داخل `manifest.json` قفل شده است، پس همیشه
`anbgpjleecnpjgminpadmhnpanglabki` می‌ماند و با تنظیمات نصب‌کننده هم‌خوان است.

### ۲) برنامهٔ کمکی (ویندوز)

یک‌بار یکی از این دو راه:

**الف) ساخت از سورس** (نیازمند [Go](https://go.dev/dl/)):

```powershell
cd native-host
.\build.ps1
```

**ب) دریافت باینری آماده:** فایل `aral-vpn-host.exe` را از ریلیزهای همین مخزن بگیرید و کنار `install.bat` بگذارید.

سپس:

```powershell
installer\install.bat
```

نصب‌کننده این کارها را انجام می‌دهد (همه per-user، بدون ادمین):

| کار | مسیر |
| --- | --- |
| کپی برنامهٔ کمکی | `%LOCALAPPDATA%\AralVPNExtension\aral-vpn-host.exe` |
| دانلود هستهٔ sing-box 1.14.7 | `%LOCALAPPDATA%\AralVPNExtension\sing-box.exe` |
| نوشتن مانیفست Native Messaging | `%LOCALAPPDATA%\AralVPNExtension\com.aral.vpn.chrome.json` |
| ثبت برای کروم/اج/بریو/کرومیوم | `HKCU\Software\...\NativeMessagingHosts\com.aral.vpn` |

برای حذف کامل:

```powershell
powershell -ExecutionPolicy Bypass -File installer\install.ps1 -Uninstall
```

بعد از نصب، در `chrome://extensions` روی **Reload** افزونه بزنید.

> ویندوز ممکن است برای فایل بدون امضا هشدار SmartScreen بدهد؛ «More info → Run anyway». خود اسکریپت متنی است و فقط از گیت‌هاب رسمی دانلود می‌کند.

## استفاده

1. روی آیکون Aral VPN بزنید.
2. در کادر پایین، لینک کانفیگ (`vless://…`، `vmess://…`، `trojan://…`، `ss://…`، `hysteria2://…`، `socks5://…`) یا آدرس ساب را بچسبانید و «افزودن» را بزنید. چند لینک در چند خط هم یک‌جا اضافه می‌شود.
3. روی دکمهٔ بزرگ برق بزنید (کانفیگ انتخاب‌شده) یا دکمهٔ «اتصال» هر ردیف.
4. بعد از اتصال: آی‌پی خروجی، کد کشور، مدت اتصال و مصرف دانلود/آپلود زنده نمایش داده می‌شود.

ساب عمومی آرال (`Aral-Dev/Aral-config-free`) از اولین نصب اضافه می‌شود و مثل بقیهٔ ساب‌ها قابل به‌روزرسانی، تغییر نام و حذف است.

## قابلیت‌ها

- **اتصال/قطع یک‌کلیکی** و سوییچ بین سرورها؛ فقط یک اتصال هم‌زمان
- **تست پینگ واقعی**: هر تست یک هستهٔ موقت روی پورت آزاد اجرا می‌کند و از مسیر همان سرور به `generate_204` وصل می‌شود (تا ۴ تست هم‌زمان)
- **تست همه** با صف و اولویت، نمایش نتیجه روی هر کارت و ذخیرهٔ نتیجه‌ها
- **مرتب‌سازی** بر اساس جدیدترین، کمترین پینگ یا نام
- **مدیریت ساب**: افزودن، به‌روزرسانی، تغییر نام، حذف، شمارش کانفیگ‌ها
- **مصرف اشتراک**: خواندن هدر `subscription-userinfo` (حجم مصرفی/کل و روزهای باقی‌مانده)
- **به‌روزرسانی خودکار ساب‌ها** هر ۱۲ ساعت (قابل خاموش کردن)
- **مصرف زندهٔ نشست** از API سازگار با Clash داخل هسته
- **آی‌پی و کشور خروجی** با چند سرویس پشتیبان
- **آیکون پویا**: موکا = قطع، شنی = متصل
- **دو زبان و دو تم** با ذخیرهٔ انتخاب
- **پاک‌سازی امن**: بستن مرورگر یا قطع ارتباط با هسته، پروکسی را خودکار برمی‌گرداند

### پروتکل‌ها

| پروتکل | ترانسپورت‌ها | TLS / امنیت |
| --- | --- | --- |
| VLESS | TCP، WS، gRPC، HTTPUpgrade، HTTP/2 | TLS، REALITY، uTLS (`fp`)، ALPN، Vision |
| VMess | TCP، WS، gRPC، HTTPUpgrade، HTTP/2 | TLS، uTLS، ALPN |
| Trojan | TCP، WS، gRPC، HTTPUpgrade | TLS |
| Shadowsocks | — | AEAD و 2022-blake3 |
| Hysteria2 | — | TLS، obfs (salamander) |
| SOCKS5 | — | با یا بدون نام کاربری/رمز |

پورت‌های محلی: `2334` (mixed SOCKS/HTTP برای مرورگر) و `2335` (API آمار، فقط loopback با رمز تصادفی هر نشست).

## معماری

```
extension/
  manifest.json          MV3، کلید ثابت افزونه
  background.js          چرخهٔ اتصال، پروکسی مرورگر، آمار، ساب‌ها
  popup.html/css/js      رابط کاربری
  common/parser.js       پارس لینک‌ها به outbound sing-box
  common/singbox.js      ساخت کانفیگ کامل هسته
  common/i18n.js         فارسی/انگلیسی
  icons/, fonts/         آیکون‌ها و فونت وزیرمتن
native-host/
  main.go                Native Messaging + مدیریت پروسهٔ sing-box
  build.ps1 / build.sh   ساخت باینری ویندوز
installer/
  install.bat/.ps1       نصب per-user و ثبت در رجیستری
tools/
  check-configs.mjs      اعتبارسنجی همهٔ پروتکل‌ها با sing-box check
  check-host.mjs         تست پروتکل Native Messaging
  make-icons.mjs         ساخت آیکون‌ها
```

## توسعه و بررسی

```bash
# ۱) اعتبارسنجی کانفیگ همهٔ پروتکل‌ها با هستهٔ واقعی
SINGBOX=/path/to/sing-box node tools/check-configs.mjs

# ۲) ساخت هاست و تست start/stop/test روی پروتکل واقعی
cd native-host && ./build.sh linux
ARAL_SINGBOX=/path/to/sing-box node ../tools/check-host.mjs dist/aral-vpn-host

# ۳) آیکون‌ها
node tools/make-icons.mjs
```

نسخهٔ هستهٔ تست‌شده: **sing-box 1.14.7** (همان نسخه‌ای که نصب‌کننده می‌گیرد).

## محدودیت‌ها

- فقط مرورگرهای مبتنی بر Chromium (کروم، اج، بریو، کرومیوم). نسخهٔ فایرفاکس ندارد (API پروکسی متفاوت است).
- هر لحظه فقط یک کانفیگ فعال؛ سوییچ = قطع و اتصال دوباره.
- `ss://` با پلاگین (`v2ray-plugin`، `obfs`) و ترانسپورت‌های `xhttp` / `mKCP` / `QUIC` پشتیبانی نمی‌شوند (هسته باینری پلاگین جدا لازم دارد).
- ساب‌های Clash YAML پشتیبانی نمی‌شوند؛ فقط لیست لینک v2ray (خام یا base64).
- بستن کامل مرورگر اتصال را قطع می‌کند (هسته به ارادهٔ اکستنشن زنده است).
- نصب‌کننده فقط ویندوز است؛ برنامهٔ کمکی روی لینوکس/مک قابل ساخت است ولی مسیر ثبت Native Messaging مستند نشده.

## عیب‌یابی

| نشانه | راه‌حل |
| --- | --- |
| «برنامهٔ کمکی نصب نشده است» | `installer\install.bat` را اجرا کنید و افزونه را Reload کنید |
| «هستهٔ sing-box پیدا نشد» | دوباره نصب‌کننده را با `-Force` اجرا کنید |
| «پورت ۲۳۳۴ در حال استفاده است» | یک اتصال دیگر (مرورگر/پنجرهٔ دیگر) باز است؛ آن را قطع کنید |
| پینگ `×` برای همه | فایروال/شبکه دسترسی به سرورها را بسته یا کانفیگ منقضی است |
| بعد از آپدیت افزونه وصل نمی‌شود | `chrome://extensions` → Reload؛ در صورت نیاز نصب‌کننده را دوباره اجرا کنید |

## لایسنس و اعتبارها

لایسنس: **Apache-2.0** — فایل [LICENSE](LICENSE) و [NOTICE](NOTICE).

- معماری «اکستنشن + Native Messaging + sing-box» با الهام از [Browser v2ray-runner](https://github.com/hamedcode/Browser-v2ray-runner) ساخته شده (Apache-2.0).
- هسته: [SagerNet/sing-box](https://github.com/SagerNet/sing-box)
- فونت: [Vazirmatn](https://github.com/rastikerdar/vazirmatn) (SIL OFL 1.1)
- هم‌خانوادهٔ [Aral VPN ویندوز](https://github.com/0vo1/Aral-VPN-windows) و [Aral VPN اندروید](https://github.com/Aral-Dev/Aral-VPN)
