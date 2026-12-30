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

## Gateways za malipo (nyingi kwa wakati mmoja)
Gateway zote zinasimamiwa kwenye **`/admin/gateways`**. Unaweza kuwa na gateway nyingi zinazofanya kazi pamoja:
- **Mitandao**: kila gateway inaweza kuhudumia mitandao fulani tu (mf. AzamPay kwa M-Pesa, Selcom kwa Airtel), au yote.
- **Kipaumbele**: mfumo unachagua gateway ya kwanza inayofaa mtandao wa mteja (namba ndogo = kwanza).
- **Failover**: gateway ikikataa ombi, inayofuata inajaribiwa. *Timeout haifanyiwi failover*, kwa sababu huenda ombi la PIN
  lilishamfikia mteja na kujaribu gateway nyingine kunaweza kumkata mara mbili.
- **Ada kwa kila gateway** (`fee_pct`): inatumika kwenye makato ya kila muamala badala ya `GATEWAY_FEE_PCT`.
- **Callback URL kwa kila gateway**: `PUBLIC_URL/payments/callback/<code>?key=CALLBACK_SECRET` (inaonekana kwenye ukurasa).
  Callback inayotoka gateway nyingine (si iliyoanzisha malipo) inakataliwa.
- **Takwimu za siku 30** kwa kila gateway: maombi, yaliyolipwa, kiwango cha mafanikio.
- **Siri**: andika `"env:JINA"` kwenye config ili ufunguo ubaki kwenye `.env`. Siri zilizoandikwa moja kwa moja zinafichwa (`********`).

Mara ya kwanza seva inapoanza, gateway moja inatengenezwa kutoka `PAYMENT_PROVIDER` ya `.env` (code yake ni jina la
driver, kwa hiyo callback URL za zamani kama `/payments/callback/azampay` zinaendelea kufanya kazi).

| Driver | Mitandao | Ukaguzi wa hali | Maelezo |
|---|---|---|---|
| `azampay` | M-Pesa, Mixx/Tigo, Airtel, HaloPesa, AzamPesa | hapana | Callback + idhini ya admin |
| `selcom` | Yote | **ndiyo** | Kila callback inathibitishwa kwa kuuliza Selcom |
| `mpesa_daraja` | M-Pesa Kenya | hapana | STK Push |
| `http` | Yoyote | ukiweka `status` | **Gateway yoyote ya REST bila code**: URL, headers, body na njia za JSON zinapangwa kwenye config |
| `mock` | – | – | Majaribio |

### Kuongeza gateway mpya bila code (`http`)
Kwenye `/admin/gateways` → *Ongeza gateway* → driver **Generic HTTP/REST**. Jaza:
- `auth`: `none`, `bearer` (token), `basic`, `header` (mf. `X-API-Key`) au `oauth` (tokenUrl + tokenBody + tokenPath).
- `initiate`: URL ya kuomba malipo, `body` yenye `{{phone}}`, `{{phone_local}}`, `{{amount}}`, `{{reference}}`, `{{network}}`,
  `{{callback_url}}`, `{{token}}`; `okPath`/`okValues` kujua kama ombi limekubaliwa; `refPath` ya namba ya gateway.
- `callback`: `referencePath`, `statusPath`, `successValues`, `failureValues`, `amountPath`, `receiptPath`.
- `status` (hiari, inapendekezwa): URL ya kuuliza hali (`{{reference}}`, `{{provider_ref}}`). Ukiweka
  `verifyCallbackWithStatus: true`, kila callback inathibitishwa kwa kuuliza gateway.

Mfano kamili uko juu ya `src/payments/drivers/http.js`. Gateway yenye API ngumu zaidi (mf. inayohitaji signature ya HMAC
kama Selcom) inaongezwa kwa faili moja ndani ya `src/payments/drivers/` yenye `create(config, gw)` inayorudisha
`initiate()`, `parseCallback()` na (hiari) `checkStatus()`, kisha jina lake linaongezwa kwenye `src/payments/gateways.js`.

> ⚠️ Nyaraka rasmi za AzamPay/Selcom hazikuweza kufikiwa wakati wa kujenga. Usainishaji wa Selcom umethibitishwa kutoka SDK
> yao rasmi ya npm; njia za `wallet-payment`/`order-status` na sehemu za callback ya AzamPay (`utilityref`, `transactionstatus`)
> hazijathibitishwa. **Jaribu kwenye sandbox kwanza.**

## Malipo yaliyokwama (pending)
Mteja analipa lakini callback haifiki, au analipa kisha haunganishwi (ameondoka kwenye ukurasa, mtandao umekatika...):

| Hali | Maana |
|---|---|
| `pending` | Ombi limetumwa, tunasubiri gateway |
| `expired` | Hakuna uthibitisho ndani ya dakika 30. **Si kushindwa**: callback ikichelewa bado inakubaliwa |
| `paid` | Imethibitishwa: vocha imetolewa na muuzaji ameongezewa salio (mara moja tu) |
| `failed` | Gateway imesema imeshindwa, au admin amekataa |

- **Kiotomatiki**: kwa gateway zenye ukaguzi wa hali, mfumo unauliza gateway kila sekunde 30 kwa dakika 15 za kwanza,
  kisha kila dakika 10 hadi saa 24.
- **Kwa mkono (`/admin/review`)**: *Hakiki kwa gateway* (inauliza gateway sasa hivi), *Idhinisha* (lazima namba ya muamala,
  ambayo haiwezi kutumika kwenye malipo mawili) au *Kataa*. Kila malipo yanaonyesha yalithibitishwa na nani
  (`callback`, `poll`, `admin-check`, `admin`, `customer`).
- **Mteja mwenyewe** (portal → *Umeshalipa lakini hujaunganishwa?*): anaweka namba ya simu aliyolipia.
  - Kifaa kilekile alichotumia kulipa: anaunganishwa moja kwa moja.
  - Kifaa kingine: lazima aweke namba ya muamala kutoka SMS yake.
  - Malipo bado yanasubiri: mfumo unauliza gateway papo hapo.
  - Vocha ambayo tayari inatumika kwenye kifaa kingine haitolewi tena (vocha moja = kifaa kimoja).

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
src/payments/           index.js (malipo, uthibitisho), gateways.js (gateway nyingi, failover), tz.js
src/payments/drivers/   azampay.js, selcom.js, mpesa_daraja.js, http.js (generic), mock.js
```
