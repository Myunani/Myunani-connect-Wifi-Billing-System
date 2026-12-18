// Ruijie / Reyee - kupitia RADIUS + External Portal
// Ruijie gateway (EG / Reyee EG) au Ruijie Cloud inaelekeza mteja kwenye portal yetu. Baada ya kulipa,
// tunatuma vocha (username = password = code) kwenye URL ya login ya kifaa, kisha kifaa kinauliza
// seva yetu ya RADIUS (Access-Request) na tunajibu Accept + Session-Timeout.
//
// Majina ya vigezo yanatofautiana kati ya modeli/firmware, kwa hiyo yanapangwa kwenye config:
// Router config: {
//   loginUrl: "http://192.168.110.1:8081/portal/login",   // au tumia kigezo kinachotumwa na kifaa
//   loginUrlParam: "loginurl",                            // jina la kigezo chenye login URL (kama kipo)
//   macParam: "mac", ipParam: "ip", redirectParam: "url",
//   userField: "username", passField: "password", method: "POST",
//   extraFields: {}                                        // vigezo vingine vya kudumu
// }
const { autoSubmitForm } = require('./common');

function parsePortalParams(q, router) {
  const c = (router && router.config) || {};
  return {
    mac: q[c.macParam || 'mac'], ip: q[c.ipParam || 'ip'],
    loginUrl: q[c.loginUrlParam || 'loginurl'] || c.loginUrl,
    redirectUrl: q[c.redirectParam || 'url'],
    raw: q, // vigezo vyote, ili virudishwe kwa kifaa kama vinahitajika
  };
}

async function authorize(router, { voucher, ctx }) {
  const c = router.config;
  if (!ctx.loginUrl) throw new Error('Ruijie: weka loginUrl kwenye config ya router');
  const fields = { ...(c.passthrough ? ctx.raw : {}), ...(c.extraFields || {}) };
  fields[c.userField || 'username'] = voucher.code;
  fields[c.passField || 'password'] = voucher.code;
  return { html: autoSubmitForm(ctx.loginUrl, fields, c.method || 'POST') };
}

async function expire() { /* RADIUS Session-Timeout inashughulikia */ }
async function test(router) { return `Ruijie (RADIUS) - loginUrl: ${router.config.loginUrl || '(kutoka kwa kifaa)'}`; }

module.exports = { parsePortalParams, authorize, expire, test };
