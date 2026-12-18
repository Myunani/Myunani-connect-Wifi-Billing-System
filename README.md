# WiFi Billing – MikroTik · Omada · Ruijie

Mfumo wa kuuza WiFi (hotspot): mteja anachagua kifurushi, analipa kwa simu, anapata vocha na kuunganishwa
moja kwa moja. Unafanya kazi na **MikroTik**, **TP-Link Omada** na **Ruijie/Reyee** kutoka seva moja.

## Kilichomo
- **Captive portal** (Kiswahili, inafaa simu): vifurushi, malipo kwa simu, au kuweka vocha.
- **Malipo**: `mock` (majaribio) na **M-Pesa Daraja STK Push**. Mtoa huduma mwingine huongezwa kwa faili moja ndani ya `src/payments/`.
- **Vocha**: zinatengenezwa baada ya malipo au kwa wingi na admin (kuuza kwa mkono). Vocha inafungwa kwa MAC ya kifaa cha kwanza.
- **Seva ya RADIUS** iliyojengwa ndani (UDP 1812/1813): Session-Timeout, kasi (Mikrotik-Rate-Limit), kikomo cha data, accounting ya data iliyotumika.
- **Dashibodi ya admin** (`/admin`): mapato leo/mwezi, vifurushi, routers (na kitufe cha "Jaribu"), vocha, malipo.
- Kazi ya kila dakika inayozima vocha zilizoisha na kumtoa mteja kwenye MikroTik.

## Kuanza
Inahitaji Node.js 22.13+ (inatumia SQLite iliyojengwa ndani ya Node, hakuna database ya kusakinisha).
```bash
npm install
cp .env.example .env      # badilisha ADMIN_PASS, RADIUS_SECRET, CALLBACK_SECRET, PUBLIC_URL
npm start
```
Fungua `http://SEVA:3000/admin` → **Routers** → ongeza router. Kila router inapata URL yake ya portal: `PUBLIC_URL/portal/<id>`.

Seva inapaswa kufikiwa na wateja (kupitia walled garden) na kwa HTTPS kwenye intaneti ili callback ya malipo ifike.

## MikroTik (RouterOS v7)
**Mode `api`** (inapendekezwa): mfumo unaunda hotspot user kupitia REST API.
```
/ip service enable www-ssl          (au www kwa HTTP ndani ya LAN)
/user add name=billing group=full password=SIRI
/ip hotspot walled-garden add dst-host=wifi.mfano.co.tz
/ip hotspot walled-garden ip add dst-address=IP_YA_SEVA action=accept
```
Config kwenye admin: `{"host":"https://192.168.88.1","user":"billing","pass":"SIRI","profile":"default","insecure":true}`

**Mode `radius`**: hakuna API; MikroTik inauliza RADIUS yetu (kasi na data limit zinatoka kwenye kifurushi).
```
/radius add service=hotspot address=IP_YA_SEVA secret=RADIUS_SECRET
/radius incoming set accept=yes
/ip hotspot profile set [find] use-radius=yes radius-accounting=yes
```
Kwa njia zote mbili: weka `router-files/mikrotik/login.html` kama `hotspot/login.html` (badilisha `PORTAL` na `1`).

## TP-Link Omada (Controller 5.x / OC200 / OC300)
1. **Hotspot Manager → Operators**: tengeneza operator (mf. `billing`).
2. **Settings → Authentication → Portal**: Authentication Type = *External Portal Server*, URL = `https://wifi.mfano.co.tz/portal/2`.
3. **Access Control → Pre-Authentication Access**: ruhusu IP/domain ya seva.

Config: `{"controller":"https://192.168.0.2:8043","operator":"billing","password":"SIRI","insecure":true}`
Seva lazima ifikie controller (port 8043). Mfumo unaruhusu mteja kwa muda wa kifurushi kupitia `extPortal/auth`.

## Ruijie / Reyee (RADIUS)
1. Kwenye gateway (EG/Reyee EG) au Ruijie Cloud: wezesha **External Portal** + **RADIUS** server = IP ya seva hii, secret = `RADIUS_SECRET`, port 1812/1813.
2. Portal URL = `https://wifi.mfano.co.tz/portal/3`, na ruhusu seva kwenye whitelist.

Config: `{"loginUrl":"http://192.168.110.1/portal/login","userField":"username","passField":"password","method":"POST"}`

> ⚠️ Majina ya vigezo (mac, login URL, field za username/password) yanatofautiana kwa modeli na firmware za Ruijie.
> Ndiyo maana yanapangwa kwenye config (`macParam`, `loginUrlParam`, `userField`, `passField`, `extraFields`, `passthrough`).
> Thibitisha kwenye kifaa chako: angalia URL ambayo Ruijie inatuma mteja kwenye portal.

## Malipo
- `PAYMENT_PROVIDER=mock` – malipo yanakubaliwa yenyewe baada ya sekunde 3 (majaribio).
- `PAYMENT_PROVIDER=mpesa_daraja` – Safaricom M-Pesa STK Push. Callback: `PUBLIC_URL/payments/callback/mpesa_daraja?key=CALLBACK_SECRET`.
- Kuongeza mtoa huduma (mf. Selcom, AzamPay, ClickPesa kwa Tanzania): tengeneza `src/payments/<jina>.js` yenye
  `initiate({reference, phone, amount})` na `parseCallback(body)`, kisha iandikishe kwenye `src/payments/index.js`.

## Muundo
```
src/server.js          seva kuu + kazi ya kuzima vocha
src/routes/portal.js   captive portal ya wateja
src/routes/admin.js    dashibodi ya admin
src/radius.js          seva ya RADIUS
src/routers/           adapta: mikrotik.js, omada.js, ruijie.js
src/payments/          mock.js, mpesa_daraja.js
```
