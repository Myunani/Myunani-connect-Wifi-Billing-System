// Utambuzi wa mtandao kwa namba ya simu ya Tanzania (255XXXXXXXXX)
const PREFIXES = {
  Mpesa: ['74', '75', '76'],          // Vodacom M-Pesa
  Tigo: ['65', '67', '71', '77'],     // Mixx by Yas (Tigo Pesa)
  Airtel: ['68', '69', '78'],         // Airtel Money
  Halopesa: ['61', '62'],             // Halotel HaloPesa
};

function detectNetwork(phone255) {
  const p = String(phone255).replace(/^255/, '').slice(0, 2);
  return Object.keys(PREFIXES).find((k) => PREFIXES[k].includes(p)) || null;
}

module.exports = { detectNetwork, PREFIXES };
