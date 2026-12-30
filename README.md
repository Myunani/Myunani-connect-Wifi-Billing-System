# Myunani Connect – WiFi Billing (MikroTik · Omada · Ruijie)

Mfumo wa kuuza WiFi (hotspot): mteja anachagua kifurushi, analipa kwa simu, anapata vocha na kuunganishwa
moja kwa moja. Unafanya kazi na **MikroTik**, **TP-Link Omada** na **Ruijie/Reyee** kutoka seva moja.

## Kilichomo
- **Captive portal** (Kiswahili, inafaa simu): vifurushi, malipo kwa simu, au kuweka vocha.
- **Malipo**: **AzamPay** na **Selcom** (M-Pesa, Mixx/Tigo Pesa, Airtel Money, HaloPesa), pamoja na `mock` ya majaribio na M-Pesa Daraja (Kenya).
- **Vocha**: zinatengenezwa baada ya malipo au kwa wingi na admin (kuuza kwa mkono). Vocha inafungwa kwa MAC ya kifaa cha kwanza.
- **Seva ya RADIUS** iliyojengwa ndani (UDP 1812/1813): Session-Timeout, kasi (Mikrotik-Rate-Limit), kikomo cha data, accounting ya data iliyotumika.
- **Wamiliki wengi (multi-tenant)**: kila mmiliki wa WiFi anajisajili (`/register`), anaweka routers, vifurushi na vocha zake (`/dashboard`).
- **Wallet moja kuu**: malipo yote ya wateja yanaingia akaunti moja ya platform (AzamPay/Selcom). Kila mmiliki anaongezewa
  salio (bei − ada ya platform) na anaomba **kutoa pesa kwenda simu au benki**.
- **Dashibodi ya platform admin** (`/admin`): mapato na ada, wamiliki (ada %, kusimamisha), maombi ya kutoa pesa (lipa/kataa), malipo yote.
- Kazi ya kila dakika inayozima vocha zilizoisha na kumtoa mteja kwenye MikroTik.

## Kuanza
Inahitaji Node.js 22.13+ (inatumia SQLite iliyojengwa ndani ya Node, hakuna database ya kusakinisha).
```bash
npm install
cp .env.example .env      # badilisha ADMIN_PASS, RADIUS_SECRET, CALLBACK_SECRET, PUBLIC_URL
npm start
```
Mmiliki wa WiFi: fungua `http://SEVA:3000/register`, jisajili, kisha **Routers** → ongeza router. Kila router inapata URL yake ya portal:
`PUBLIC_URL/portal/<id>`. Wewe (platform admin): `http://SEVA:3000/admin` (ADMIN_USER/ADMIN_PASS).

Seva inapaswa kufikiwa na wateja (kupitia walled garden) na kwa HTTPS kwenye intaneti ili callback ya malipo ifike.

## Wallet, makato na kutoa pesa
**Billing ni bure kwa muuzaji**: hakuna ada ya mwezi wala ya kujisajili. Mapato ya platform yanatoka kwenye makato ya
asilimia kwa kila muamala, yanayokatwa **kabla** pesa hazijaingia kwenye wallet ya muuzaji.
```
Mteja analipa 1,000 ──► akaunti ya platform (AzamPay/Selcom)
                         ├─ gateway 2%   =    20  (gharama ya AzamPay/Selcom)
                         ├─ platform 5%  =    50  (mapato yako)
                         └─ muuzaji      =   930  ← hiki tu ndicho anachokiona kwenye dashboard na wallet
Muuzaji anaomba kutoa 5,000 ──► salio linazuiliwa mara moja (−5,000)
Admin anatuma pesa (M-Pesa/benki) ──► "Nimelipa" + namba ya muamala   → paid
                                  └─► "Kataa" + sababu → pesa zinarudi kwenye wallet
```
- Mipangilio (`.env`): `GATEWAY_FEE_PCT` (2), `PLATFORM_FEE_PCT` (5), `MIN_WITHDRAWAL` (5000), `WITHDRAWAL_FEE` (0 = kutoa ni bure).
  Weka `GATEWAY_FEE_PCT` sawa na kiwango halisi cha mkataba wako na AzamPay/Selcom.
- Admin anaweza kumwekea muuzaji mmoja asilimia ya platform tofauti kwenye **Wamiliki** (gateway inabaki ileile).
- Muuzaji anaona kiasi halisi tu (mauzo, malipo, taarifa ya miamala). Ukurasa wa usajili unaeleza kwamba billing ni bure
  na kuna makato ya asilimia (jumla ya gateway + platform) kwa kila muamala.
- Admin anaona kila muamala ukiwa umechanganuliwa: jumla, gateway, mapato yako, muuzaji.
- Salio linatokana na **ledger** (kila muamala ni mstari mmoja, haubadilishwi). Kila malipo yanaingizwa mara moja tu,
  na maombi ya kutoa yanakaguliwa ndani ya transaction ili salio lisitumike mara mbili.
- Vocha zinazotengenezwa na muuzaji (za kuuza kwa cash) hazipiti kwenye wallet wala hazikatwi.
- Dashibodi ya admin inaonyesha **deni kwa wauzaji** (salio lao + maombi yanayosubiri): akaunti yako ya AzamPay/Selcom
  inapaswa kuwa na angalau kiasi hicho.
- Kwa sasa admin anatuma pesa kwa mkono kisha anaweka namba ya muamala. Kutuma pesa moja kwa moja kwa API
  (AzamPay disbursement) kunaweza kuongezwa baada ya kuthibitisha nyaraka zao rasmi.

**Usalama**: nenosiri za wamiliki zinahifadhiwa kwa scrypt; session cookie ni HttpOnly + SameSite; POST kutoka tovuti nyingine
inakataliwa; kuingia kunazuiwa baada ya majaribio 10 kwa dakika 15. Tumia HTTPS (cookie inawekwa `Secure` ukitumia HTTPS
moja kwa moja au nyuma ya proxy inayotuma `X-Forwarded-Proto`).

**Kutoka toleo la zamani**: data ya zamani (routers, vifurushi, vocha, malipo) inahamishiwa kwa "Mmiliki wa Awali" mara ya
kwanza seva inapoanza; namba ya kuingia na nenosiri vinaonyeshwa kwenye log mara moja. Malipo ya zamani hayaongezwi kwenye wallet.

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

## Malipo (Tanzania)
Chagua kwa `PAYMENT_PROVIDER` kwenye `.env`. Mteja anapokea USSD push kwenye simu na kuweka PIN.

| Provider | Mitandao | Maelezo |
|---|---|---|
| `azampay` | M-Pesa, Mixx/Tigo Pesa, Airtel Money, HaloPesa, AzamPesa | Mtandao unatambuliwa kwa namba (au mteja anachagua) |
| `selcom` | Mitandao yote | Kila callback inathibitishwa kwa kuuliza Selcom hali ya order |
| `mock` | – | Majaribio: inakubali yenyewe baada ya sekunde 3 |
| `mpesa_daraja` | M-Pesa Kenya | Safaricom STK Push |

**AzamPay**: jaza `AZAMPAY_APP_NAME`, `AZAMPAY_CLIENT_ID`, `AZAMPAY_CLIENT_SECRET`, `AZAMPAY_API_KEY` (kutoka
developers.azampay.co.tz). Kwenye merchant portal ya AzamPay, sajili callback URL:
`PUBLIC_URL/payments/callback/azampay?key=CALLBACK_SECRET`. Ukiwa tayari kwa production, badilisha
`AZAMPAY_AUTH_URL=https://authenticator.azampay.co.tz` na `AZAMPAY_CHECKOUT_URL=https://checkout.azampay.co.tz`.

**Selcom**: jaza `SELCOM_API_KEY`, `SELCOM_API_SECRET`, `SELCOM_VENDOR` (till). Webhook inatumwa yenyewe kwenye kila order.
Kama webhook haitafika, mfumo unauliza Selcom kila sekunde 30 kwa malipo yaliyosubiri (hadi dakika 15).

Kinga: callback bila `key` sahihi inakataliwa, kiasi kidogo kuliko bei ya kifurushi hakikubaliwi,
na malipo yaliyosubiri zaidi ya dakika 30 yanawekwa `failed`.

> ⚠️ Nyaraka rasmi za AzamPay/Selcom hazikuweza kufikiwa wakati wa kujenga. Usainishaji wa Selcom umethibitishwa
> kutoka SDK yao rasmi ya npm; njia za `wallet-payment`/`order-status` na majina ya sehemu za callback ya AzamPay
> (`utilityref`, `transactionstatus`) yanatoka kwenye uzoefu wa kawaida wa API hizi. **Jaribu kwenye sandbox kwanza**
> na angalia `logs` za callback ya kwanza.

Kuongeza mtoa huduma mwingine (mf. ClickPesa): tengeneza `src/payments/<jina>.js` yenye `initiate()` na
`parseCallback()` (na `checkStatus()` kama ipo), kisha iandikishe kwenye `src/payments/index.js`.

## Muundo
```
src/server.js          seva kuu + kazi ya kuzima vocha
src/routes/portal.js   captive portal ya wateja
src/routes/admin.js    dashibodi ya platform admin (wamiliki, kutoa pesa)
src/routes/operator.js dashibodi ya mmiliki (usajili, wallet, routers, vifurushi, vocha)
src/wallet.js          ledger, ada, maombi ya kutoa pesa
src/auth.js            nenosiri, sessions, ulinzi wa kuingia
src/radius.js          seva ya RADIUS
src/routers/           adapta: mikrotik.js, omada.js, ruijie.js
src/payments/          azampay.js, selcom.js, mock.js, mpesa_daraja.js, tz.js
```
