// Mtoa huduma wa majaribio: malipo yanakubaliwa yenyewe baada ya sekunde 3.
module.exports = {
  name: 'mock',
  async initiate({ reference }, onResult) {
    setTimeout(() => onResult({ reference, success: true, providerRef: 'MOCK-' + reference }), 3000);
    return { providerRef: 'MOCK-' + reference, message: 'Malipo ya majaribio - yatathibitishwa baada ya sekunde 3' };
  },
  parseCallback() { return null; },
};
