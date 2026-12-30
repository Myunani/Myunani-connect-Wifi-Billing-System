// Gateway ya majaribio. result: success | fail | none (callback haifiki kamwe - kujaribu malipo yaliyokwama)
module.exports = {
  driver: 'mock',
  label: 'Majaribio (mock)',
  canCheckStatus: false,
  template: { result: 'success', delayMs: 3000 },
  create(c) {
    return {
      async initiate({ reference }, onResult) {
        if (c.failInitiate) throw new Error(c.failInitiate);
        const mode = process.env.MOCK_RESULT || c.result || 'success';
        if (mode !== 'none') setTimeout(() => onResult({ reference, success: mode === 'success', providerRef: 'MOCK-' + reference }), Number(c.delayMs ?? 3000));
        return { providerRef: 'MOCK-' + reference, message: 'Malipo ya majaribio' };
      },
      parseCallback() { return null; },
    };
  },
};
