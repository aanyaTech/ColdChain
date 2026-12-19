const { parseStabilityTable } = require('../src/lib/parseStabilityTable');

describe('parseStabilityTable', () => {
  test('parses a standard storage-format HTML stability table (temp band column)', () => {
    const html = `
      <h2>Stability Table</h2>
      <table>
        <thead>
          <tr><th>Temp Band (°C)</th><th>Max Cumulative Minutes</th><th>Action</th></tr>
        </thead>
        <tbody>
          <tr><td>2-8</td><td>1440</td><td>RELEASE</td></tr>
          <tr><td>8-15</td><td>60</td><td>RELEASE</td></tr>
          <tr><td>8-15</td><td>180</td><td>PRIORITY_DELIVERY</td></tr>
          <tr><td>15-25</td><td>60</td><td>QUARANTINE</td></tr>
        </tbody>
      </table>
    `;

    const res = parseStabilityTable(html);
    expect(res.ok).toBe(true);
    expect(res.table).toEqual([
      { tempMin: 2, tempMax: 8, maxCumulativeMinutes: 1440, action: 'RELEASE' },
      { tempMin: 8, tempMax: 15, maxCumulativeMinutes: 60, action: 'RELEASE' },
      { tempMin: 8, tempMax: 15, maxCumulativeMinutes: 180, action: 'PRIORITY_DELIVERY' },
      { tempMin: 15, tempMax: 25, maxCumulativeMinutes: 60, action: 'QUARANTINE' },
    ]);
  });

  test('parses separate Temp Min and Temp Max columns', () => {
    const html = `
      <table>
        <tr><th>Temp Min</th><th>Temp Max</th><th>Duration (min)</th><th>Decision</th></tr>
        <tr><td>2</td><td>8</td><td>1440</td><td>RELEASE</td></tr>
        <tr><td>8</td><td>12</td><td>30</td><td>PRIORITY DELIVERY</td></tr>
      </table>
    `;

    const res = parseStabilityTable(html);
    expect(res.ok).toBe(true);
    expect(res.table[1]).toEqual({
      tempMin: 8,
      tempMax: 12,
      maxCumulativeMinutes: 30,
      action: 'PRIORITY_DELIVERY',
    });
  });

  test('rejects invalid action values', () => {
    const html = `
      <table>
        <tr><th>Temp Range</th><th>Max Minutes</th><th>Action</th></tr>
        <tr><td>2-8</td><td>60</td><td>MAYBE_OK</td></tr>
      </table>
    `;

    const res = parseStabilityTable(html);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Invalid action/);
  });

  test('returns error when no table exists', () => {
    const res = parseStabilityTable('<p>No table here.</p>');
    expect(res.ok).toBe(false);
  });

  test('rejects non-exact minute text', () => {
    const html = `
      <table>
        <tr><th>Temp Range</th><th>Max Minutes</th><th>Action</th></tr>
        <tr><td>8-15</td><td>~30</td><td>RELEASE</td></tr>
      </table>`;
    expect(parseStabilityTable(html).ok).toBe(false);
  });

  test('rejects merged cells', () => {
    const html = `
      <table>
        <tr><th colspan="2">Temp Range</th><th>Max Minutes</th><th>Action</th></tr>
        <tr><td>8-15</td><td>30</td><td>RELEASE</td></tr>
      </table>`;
    expect(parseStabilityTable(html).ok).toBe(false);
  });
});