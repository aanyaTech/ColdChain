const getIncidentDetails = require('./getIncidentDetails');
const getStabilityTable = require('./getStabilityTable');
const evaluateExcursion = require('./evaluateExcursion');
const logDecision = require('./logDecision');

function issueKeyFromEvent(event) {
  return event?.issue?.key ? String(event.issue.key).trim().toUpperCase() : null;
}

async function runIncidentPipeline(issueKey) {
  try {
    const details = await getIncidentDetails.handler({ issueKey });
    if (!details?.ok) {
      return { ok: false, issueKey, stage: 'getIncidentDetails', result: details };
    }

    const stability = await getStabilityTable.handler({ issueKey });
    
    const evaluationInput = {
      drugName: details.drugName,
      peakTempC: details.peakTempC,
      durationMin: details.durationMin,
      priorExcursionMinutes: 0,
      table: stability?.found ? stability.table : [],
      sourcePageUrl: stability?.pageUrl || null,
    };
    const decision = await evaluateExcursion.handler(evaluationInput);
    const logged = await logDecision.handler({
      issueKey,
      decisionResult: decision,
    });

    return {
      ok: Boolean(logged?.ok),
      issueKey,
      details,
      stability,
      decision,
      logged,
    };
  } catch (err) {
    return {
      ok: false,
      issueKey,
      error: `Incident pipeline failed safely: ${err?.message || 'Unknown error'}`,
    };
  }
}

async function onIncidentCreated(event) {
  const issueKey = issueKeyFromEvent(event);
  if (!issueKey) {
    return { ok: false, error: 'Missing issue key in Jira issue-created event.' };
  }
  return runIncidentPipeline(issueKey);
}

module.exports = {
  getIncidentDetails: getIncidentDetails.handler,
  getStabilityTable: getStabilityTable.handler,
  evaluateExcursion: evaluateExcursion.handler,
  logDecision: logDecision.handler,
  issueKeyFromEvent,
  runIncidentPipeline,
  onIncidentCreated,
};
