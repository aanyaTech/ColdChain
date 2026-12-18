const { evaluateExcursion } = require('./lib/evaluateExcursion');

async function handler(payload) {
  try {
    const result = evaluateExcursion(payload || {});
    return { ok: true, ...result };
  } catch (err) {
    return {
      ok: false,
      decision: 'QUARANTINE',
      reason: `Unexpected evaluation error: ${err.message}`,
      matchedRule: null,
      needsQAReview: true,
      inputsUsed: payload || {},
      sourcePageUrl: payload?.sourcePageUrl ?? null,
    };
  }
}

module.exports = { handler };