const ALLOWED_ACTIONS = new Set(['RELEASE', 'PRIORITY_DELIVERY', 'QUARANTINE']);

/**
 * Strip HTML tags and decode common entities from a Confluence table cell.
 */
function cleanText(html = '') {
  return String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&ndash;|&mdash;|–|—/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse a temperature band string like "2-8", "2°C to 8°C", or "8 - 15 °C".
 */
function parseTempBand(text) {
  const cleaned = cleanText(text).replace(/°\s*[CF]/gi, '').replace(/\s+/g, ' ').trim();
  const match = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*(?:-|to)\s*(-?\d+(?:\.\d+)?)$/i);
  if (!match) return null;
  const tempMin = Number(match[1]);
  const tempMax = Number(match[2]);
  if (Number.isNaN(tempMin) || Number.isNaN(tempMax)) return null;
  return { tempMin, tempMax };
}

/**
 * Parse a cumulative duration limit like "60", "60 min", or "1440".
 */
function parseMinutes(text) {
  const cleaned = cleanText(text);
  if (/^no\s*limit$/i.test(cleaned)) return 999999;
  const match = cleaned.match(/^(\d+(?:\.\d+)?)\s*(?:min(?:ute)?s?)?$/i);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isNaN(num) ? null : num;
}

/**
 * Parse a Confluence storage-format HTML body containing a "Stability Table"
 * into JSON rows: { tempMin, tempMax, maxCumulativeMinutes, action }.
 */
function parseStabilityTable(storageHtml = '') {
  if (!storageHtml || typeof storageHtml !== 'string') {
    return { ok: false, table: [], error: 'Confluence page body is empty.' };
  }

  // Extract all <table>...</table> blocks
  const tableMatches = storageHtml.match(/<table[\s\S]*?<\/table>/gi) || [];
  if (tableMatches.length === 0) {
    return { ok: false, table: [], error: 'No HTML table found in the Confluence page.' };
  }
  if (/<(?:td|th)[^>]*\b(?:rowspan|colspan)=/i.test(storageHtml)) {
    return { ok: false, table: [], error: 'Merged table cells are not allowed.' };
  }

  // Prefer a table whose header/content mentions temp/action/minutes
  const targetTable =
    tableMatches.find((t) => /temp/i.test(t) && /action|decision/i.test(t)) || tableMatches[0];

  const rowMatches = targetTable.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  if (rowMatches.length < 2) {
    return { ok: false, table: [], error: 'Stability table has no data rows.' };
  }

  const getCells = (rowHtml) =>
    (rowHtml.match(/<t[hd][\s\S]*?<\/t[hd]>/gi) || []).map((cell) => cleanText(cell));

  const headers = getCells(rowMatches[0]).map((h) => h.toLowerCase());

  // Locate columns dynamically by header name (fallback to positional: 0, 1, 2 or 0, 1, 2, 3)
  let tempBandIdx = headers.findIndex((h) => h.includes('band') || h.includes('range') || h.includes('temp'));
  let tempMinIdx = headers.findIndex((h) => h.includes('min') && h.includes('temp'));
  let tempMaxIdx = headers.findIndex((h) => h.includes('max') && h.includes('temp'));
  let minutesIdx = headers.findIndex((h) => h.includes('minute') || h.includes('duration') || h.includes('cumulative'));
  let actionIdx = headers.findIndex((h) => h.includes('action') || h.includes('decision'));

  const hasSeparateMinMax = tempMinIdx !== -1 && tempMaxIdx !== -1;

  if (!hasSeparateMinMax && tempBandIdx === -1) tempBandIdx = 0;
  if (minutesIdx === -1) minutesIdx = hasSeparateMinMax ? 2 : 1;
  if (actionIdx === -1) actionIdx = hasSeparateMinMax ? 3 : 2;

  const rows = [];
  for (let i = 1; i < rowMatches.length; i++) {
    const cells = getCells(rowMatches[i]);
    if (cells.length < 3) continue;

    let tempMin = null;
    let tempMax = null;

    if (hasSeparateMinMax) {
      const minText = cleanText(cells[tempMinIdx]);
      const maxText = cleanText(cells[tempMaxIdx]);
      // Support negative temperatures and "No limit" for separate columns
      const minMatch = minText.match(/-?\d+(?:\.\d+)?/);
      const maxMatch = maxText.match(/-?\d+(?:\.\d+)?/);
      tempMin = minMatch ? Number(minMatch[0]) : null;
      tempMax = /no\s*limit/i.test(maxText)
        ? 999999
        : (maxMatch ? Number(maxMatch[0]) : null);
    } else {
      const band = parseTempBand(cells[tempBandIdx]);
      if (band) {
        tempMin = band.tempMin;
        tempMax = band.tempMax;
      }
    }

    const maxCumulativeMinutes = parseMinutes(cells[minutesIdx]);
    const action = cleanText(cells[actionIdx]).toUpperCase().replace(/\s+/g, '_');

    if (tempMin === null || tempMax === null || maxCumulativeMinutes === null) {
      return {
        ok: false,
        table: [],
        error: `Invalid numeric value in row ${i}: "${cells.join(' | ')}".`,
      };
    }

    if (!ALLOWED_ACTIONS.has(action)) {
      return {
        ok: false,
        table: [],
        error: `Invalid action "${action}" in row ${i}. Allowed values: RELEASE, PRIORITY_DELIVERY, QUARANTINE.`,
      };
    }

    rows.push({ tempMin, tempMax, maxCumulativeMinutes, action });
  }

  if (rows.length === 0) {
    return { ok: false, table: [], error: 'No valid rows parsed from Stability Table.' };
  }

  return { ok: true, table: rows };
}

module.exports = { parseStabilityTable, ALLOWED_ACTIONS };