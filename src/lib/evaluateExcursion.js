/**
 * Pure, deterministic temperature excursion evaluator.
 * No API calls or side effects.
 */
function evaluateExcursion({
  drugName,
  peakTempC,
  durationMin,
  priorExcursionMinutes = 0,
  table = [],
  sourcePageUrl = null,
} = {}) {
  const inputsUsed = {
    drugName: drugName ?? null,
    peakTempC: peakTempC ?? null,
    durationMin: durationMin ?? null,
    priorExcursionMinutes: priorExcursionMinutes ?? 0,
  };

  const failSafe = (reason, matchedRule = null) => ({
    decision: 'QUARANTINE',
    reason,
    matchedRule,
    needsQAReview: true,
    inputsUsed,
    sourcePageUrl,
  });

  // 1. Missing or non-numeric inputs
  if (typeof peakTempC !== 'number' || Number.isNaN(peakTempC)) {
    return failSafe('Peak temperature is missing or non-numeric.');
  }
  if (typeof durationMin !== 'number' || Number.isNaN(durationMin) || durationMin < 0) {
    return failSafe('Excursion duration is missing or non-numeric.');
  }
  if (typeof priorExcursionMinutes !== 'number' || Number.isNaN(priorExcursionMinutes) || priorExcursionMinutes < 0) {
    return failSafe('Prior excursion minutes value is invalid.');
  }
  if (priorExcursionMinutes > 0) {
    return failSafe('A second excursion for the same shipment is not permitted; quarantine.');
  }
  if (!Number.isFinite(peakTempC) || !Number.isFinite(durationMin)) {
    return failSafe('Numeric excursion inputs must be finite.');
  }
  if (!Number.isInteger(durationMin) || durationMin <= 0) {
    return failSafe('Excursion duration must be a positive whole number.');
  }

  // 2. Unit mismatch check (e.g., Fahrenheit entered instead of Celsius)
  if (peakTempC > 60) {
    return failSafe(
      `Peak temperature (${peakTempC}) exceeds 60°C; possible unit mismatch (Fahrenheit instead of Celsius).`
    );
  }

  // 3. Freezing risk check
  if (peakTempC < 2) {
    return failSafe(`Freezing risk: peak temperature (${peakTempC}°C) is below 2°C.`);
  }

  // 4. Empty or missing stability table
  if (!Array.isArray(table) || table.length === 0) {
    return failSafe(`No stability table available for "${drugName || 'unknown drug'}".`);
  }
  const hasValidRowShape = table.every((row) =>
    row &&
    typeof row.tempMin === 'number' && Number.isFinite(row.tempMin) &&
    typeof row.tempMax === 'number' && Number.isFinite(row.tempMax) &&
    row.tempMin < row.tempMax &&
    typeof row.maxCumulativeMinutes === 'number' && Number.isFinite(row.maxCumulativeMinutes) &&
    Number.isInteger(row.maxCumulativeMinutes) && row.maxCumulativeMinutes >= 0 &&
    typeof row.action === 'string' &&
    ['RELEASE', 'PRIORITY_DELIVERY', 'QUARANTINE'].includes(row.action.toUpperCase())
  );
  if (!hasValidRowShape) {
    return failSafe('Stability table contains missing or invalid rules.');
  }

  const totalMinutes = durationMin + priorExcursionMinutes;
  inputsUsed.totalMinutes = totalMinutes;

  // An exact storage maximum is not an excursion. Do not allow a storage-range
  // row to turn it into a RELEASE.
  const storageRows = table.filter((row) => row.maxCumulativeMinutes >= 1440);
  if (storageRows.some((row) => peakTempC === row.tempMax || peakTempC === row.tempMin)) {
    return failSafe(`Temperature ${peakTempC}°C is at a storage boundary, not an excursion.`);
  }

  // 5. Find all matching rows (temperature band contains peakTempC and time limit covers totalMinutes)
  const matchingRows = table.filter((row) => {
    const tempOk =
      typeof row.tempMin === 'number' &&
      typeof row.tempMax === 'number' &&
      peakTempC >= row.tempMin &&
      peakTempC <= row.tempMax;
    const timeOk =
      typeof row.maxCumulativeMinutes === 'number' &&
      totalMinutes <= row.maxCumulativeMinutes;
    return tempOk && timeOk;
  });

  if (matchingRows.length === 0) {
    return failSafe(
      `No stability rule covers ${peakTempC}°C for ${totalMinutes} cumulative minutes.`
    );
  }

  // 6. Pick the tightest (smallest maxCumulativeMinutes) matching rule
  const minTimeLimit = Math.min(...matchingRows.map((r) => r.maxCumulativeMinutes));
  const tightestRows = matchingRows.filter((r) => r.maxCumulativeMinutes === minTimeLimit);

  // Check for conflicting actions among equally tight rows
  const uniqueActions = [...new Set(tightestRows.map((r) => String(r.action).toUpperCase()))];
  if (uniqueActions.length > 1) {
    return failSafe(
      `Multiple conflicting rules matched for ${peakTempC}°C / ${totalMinutes} min: ${uniqueActions.join(', ')}.`,
      tightestRows
    );
  }

  const action = uniqueActions[0];
  const matchedRule = tightestRows[0];

  // 7. Only return allowed decisions; never default to RELEASE
  if (action === 'RELEASE') {
    return {
      decision: 'RELEASE',
      reason: `Within stability limit: ${peakTempC}°C for ${totalMinutes} min matches rule (${matchedRule.tempMin}–${matchedRule.tempMax}°C, max ${matchedRule.maxCumulativeMinutes} min).`,
      matchedRule,
      needsQAReview: false,
      inputsUsed,
      sourcePageUrl,
    };
  }

  if (action === 'PRIORITY_DELIVERY') {
    return {
      decision: 'PRIORITY_DELIVERY',
      reason: `Excursion requires priority delivery: ${peakTempC}°C for ${totalMinutes} min matches rule (${matchedRule.tempMin}–${matchedRule.tempMax}°C, max ${matchedRule.maxCumulativeMinutes} min).`,
      matchedRule,
      needsQAReview: false,
      inputsUsed,
      sourcePageUrl,
    };
  }

  return failSafe(
    action === 'QUARANTINE'
      ? `Rule requires quarantine: ${peakTempC}°C for ${totalMinutes} min.`
      : `Unrecognized action "${action}" in stability table; defaulting to QUARANTINE.`,
    matchedRule
  );
}

module.exports = { evaluateExcursion };