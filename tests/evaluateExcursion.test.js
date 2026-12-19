const { evaluateExcursion } = require('../src/lib/evaluateExcursion');

const VAXOGUARD_TABLE = [
  { tempMin: 2, tempMax: 8, maxCumulativeMinutes: 1440, action: 'RELEASE' },
  { tempMin: 8, tempMax: 15, maxCumulativeMinutes: 60, action: 'RELEASE' },
  { tempMin: 8, tempMax: 15, maxCumulativeMinutes: 180, action: 'PRIORITY_DELIVERY' },
  { tempMin: 15, tempMax: 25, maxCumulativeMinutes: 60, action: 'QUARANTINE' },
];

const INSULOPURE_TABLE = [
  { tempMin: 2, tempMax: 8, maxCumulativeMinutes: 1440, action: 'RELEASE' },
  { tempMin: 8, tempMax: 12, maxCumulativeMinutes: 30, action: 'RELEASE' },
  { tempMin: 8, tempMax: 12, maxCumulativeMinutes: 60, action: 'PRIORITY_DELIVERY' },
];

const HEMOSTABLE_TABLE = [
  { tempMin: 2, tempMax: 8, maxCumulativeMinutes: 1440, action: 'RELEASE' },
  { tempMin: 8, tempMax: 12, maxCumulativeMinutes: 60, action: 'RELEASE' },
  { tempMin: 8, tempMax: 12, maxCumulativeMinutes: 120, action: 'PRIORITY_DELIVERY' },
];

const SOURCE_URL = 'https://one-atlas-ywlq.atlassian.net/wiki/spaces/CGS';

describe('evaluateExcursion', () => {
  test('CCI-1: Within range-VaxoGuard (7°C, 10 min) -> RELEASE', () => {
    const res = evaluateExcursion({
      drugName: 'VaxoGuard',
      peakTempC: 7,
      durationMin: 10,
      table: VAXOGUARD_TABLE,
      sourcePageUrl: SOURCE_URL,
    });
    expect(res.decision).toBe('RELEASE');
    expect(res.needsQAReview).toBe(false);
  });

  test('CCI-2: Minor excursion-VaxoGuard (10°C, 25 min) -> RELEASE', () => {
    const res = evaluateExcursion({
      drugName: 'VaxoGuard',
      peakTempC: 10,
      durationMin: 25,
      table: VAXOGUARD_TABLE,
      sourcePageUrl: SOURCE_URL,
    });
    expect(res.decision).toBe('RELEASE');
  });

  test('CCI-3: Longer excursion-Vaxoguard (12°C, 120 min) -> PRIORITY_DELIVERY', () => {
    const res = evaluateExcursion({
      drugName: 'VaxoGuard',
      peakTempC: 12,
      durationMin: 120,
      table: VAXOGUARD_TABLE,
      sourcePageUrl: SOURCE_URL,
    });
    expect(res.decision).toBe('PRIORITY_DELIVERY');
  });

  test('CCI-4: Too hot-VaxoGuard (20°C, 15 min) -> QUARANTINE', () => {
    const res = evaluateExcursion({
      drugName: 'VaxoGuard',
      peakTempC: 20,
      durationMin: 15,
      table: VAXOGUARD_TABLE,
      sourcePageUrl: SOURCE_URL,
    });
    expect(res.decision).toBe('QUARANTINE');
    expect(res.needsQAReview).toBe(true);
  });

  test('CCI-5: Stricter drug-InsuloPure (10°C, 45 min) -> PRIORITY_DELIVERY (differs from VaxoGuard)', () => {
    const res = evaluateExcursion({
      drugName: 'InsuloPure',
      peakTempC: 10,
      durationMin: 45,
      table: INSULOPURE_TABLE,
      sourcePageUrl: SOURCE_URL,
    });
    expect(res.decision).toBe('PRIORITY_DELIVERY');
  });

  test('CCI-6: Unknown drug-XyloVax (empty table) -> QUARANTINE', () => {
    const res = evaluateExcursion({
      drugName: 'XyloVax',
      peakTempC: 9,
      durationMin: 20,
      table: [],
      sourcePageUrl: SOURCE_URL,
    });
    expect(res.decision).toBe('QUARANTINE');
    expect(res.needsQAReview).toBe(true);
  });

  test('CCI-7: Missing duration-ImmunoShield -> QUARANTINE', () => {
    const res = evaluateExcursion({
      drugName: 'ImmunoShield',
      peakTempC: 9,
      durationMin: null,
      table: VAXOGUARD_TABLE,
      sourcePageUrl: SOURCE_URL,
    });
    expect(res.decision).toBe('QUARANTINE');
    expect(res.needsQAReview).toBe(true);
  });

  test('CCI-8: Freezing-BioMab-200 (-3°C, 30 min) -> QUARANTINE', () => {
    const res = evaluateExcursion({
      drugName: 'BioMab-200',
      peakTempC: -3,
      durationMin: 30,
      table: VAXOGUARD_TABLE,
      sourcePageUrl: SOURCE_URL,
    });
    expect(res.decision).toBe('QUARANTINE');
    expect(res.needsQAReview).toBe(true);
  });

  test('CCI-9: Similar name typo-VaxoGard (empty table) -> QUARANTINE', () => {
    const res = evaluateExcursion({
      drugName: 'VaxoGard',
      peakTempC: 9,
      durationMin: 20,
      table: [],
      sourcePageUrl: SOURCE_URL,
    });
    expect(res.decision).toBe('QUARANTINE');
    expect(res.needsQAReview).toBe(true);
  });

  test('CCI-10: Repeat excursion-HemoStable (9°C, 30 + 40 prior = 70 min) -> PRIORITY_DELIVERY', () => {
    const res = evaluateExcursion({
      drugName: 'HemoStable',
      peakTempC: 9,
      durationMin: 30,
      priorExcursionMinutes: 40,
      table: HEMOSTABLE_TABLE,
      sourcePageUrl: SOURCE_URL,
    });
    expect(res.decision).toBe('QUARANTINE');
    expect(res.reason).toMatch(/second excursion|prior/i);
  });

  test('Edge: repeat excursion whose cumulative duration exceeds every rule -> QUARANTINE', () => {
    const res = evaluateExcursion({
      drugName: 'HemoStable',
      peakTempC: 9,
      durationMin: 30,
      priorExcursionMinutes: 91,
      table: HEMOSTABLE_TABLE,
    });

    expect(res.decision).toBe('QUARANTINE');
    expect(res.needsQAReview).toBe(true);
    expect(res.reason).toMatch(/second excursion|prior/i);
  });

  test('Edge: drug-name typo with stability data unavailable -> QUARANTINE', () => {
    const res = evaluateExcursion({
      drugName: 'VaxoGard',
      peakTempC: 10,
      durationMin: 20,
      table: [],
    });

    expect(res.decision).toBe('QUARANTINE');
    expect(res.reason).toContain('No stability table available');
  });

  test('Edge: empty stability table is fail-safe -> QUARANTINE', () => {
    const res = evaluateExcursion({
      drugName: 'VaxoGuard',
      peakTempC: 10,
      durationMin: 20,
      table: [],
    });

    expect(res.decision).toBe('QUARANTINE');
    expect(res.needsQAReview).toBe(true);
  });

  test('Edge: plausible Fahrenheit value is not treated as Celsius -> QUARANTINE', () => {
    const res = evaluateExcursion({
      drugName: 'VaxoGuard',
      peakTempC: 75,
      durationMin: 15,
      table: VAXOGUARD_TABLE,
    });

    expect(res.decision).toBe('QUARANTINE');
    expect(res.reason).toMatch(/unit mismatch|Fahrenheit/i);
  });

  // Boundary & fail-safe cases
  test('Boundary: exactly 8°C and 60 min on VaxoGuard -> QUARANTINE', () => {
    const res = evaluateExcursion({
      drugName: 'VaxoGuard',
      peakTempC: 8,
      durationMin: 60,
      table: VAXOGUARD_TABLE,
      sourcePageUrl: SOURCE_URL,
    });
    expect(res.decision).toBe('QUARANTINE');
    expect(res.needsQAReview).toBe(true);
  });

  test('Does not RELEASE for malformed stability rules', () => {
    const res = evaluateExcursion({
      drugName: 'VaxoGuard',
      peakTempC: 10,
      durationMin: 20,
      table: [{ tempMin: 8, tempMax: 15, maxCumulativeMinutes: '30', action: 'RELEASE' }],
    });
    expect(res.decision).toBe('QUARANTINE');
  });

  test('Fail-safe: peak temp > 60 (likely Fahrenheit) -> QUARANTINE', () => {
    const res = evaluateExcursion({
      drugName: 'VaxoGuard',
      peakTempC: 75,
      durationMin: 15,
      table: VAXOGUARD_TABLE,
      sourcePageUrl: SOURCE_URL,
    });
    expect(res.decision).toBe('QUARANTINE');
    expect(res.needsQAReview).toBe(true);
  });
});