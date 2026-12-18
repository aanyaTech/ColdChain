const api = require('@forge/api');
const { route } = api;

const AGENT_VERSION = '1.0.0';
const COMMENT_TITLE = 'ColdChain Guard Decision';
const QA_LABEL = 'qa-review-required';
const FOOTER_TEXT = 'Decision support only. Requires human QA sign-off.';

/**
 * Dynamically look up the Jira custom field ID for "Decision" by name.
 */
async function getDecisionFieldId() {
  const res = await api.asApp().requestJira(route`/rest/api/3/field`);
  if (!res.ok) {
    throw new Error(`Failed to fetch Jira fields (${res.status}).`);
  }
  const fields = await res.json();
  const match = fields.find(
    (f) => f.name && f.name.trim().toLowerCase() === 'decision'
  );
  return match ? match.id : null;
}

/**
 * Extract plain text from an ADF node tree so we can check for duplicate comments.
 */
function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.text) return node.text;
  if (Array.isArray(node.content)) {
    return node.content.map(adfToText).join(' ');
  }
  return '';
}

/**
 * Build a deterministic fingerprint string for idempotency checks.
 */
function buildFingerprint(decision, inputsUsed = {}) {
  const drug = inputsUsed.drugName ?? 'unknown';
  const temp = inputsUsed.peakTempC ?? 'unknown';
  const duration = inputsUsed.durationMin ?? 'unknown';
  const prior = inputsUsed.priorExcursionMinutes ?? 0;
  return `drug=${drug}|temp=${temp}|dur=${duration}|prior=${prior}|decision=${decision}`;
}

/**
 * Build the structured Atlassian Document Format (ADF) comment body.
 */
function buildDecisionAdf({
  decision,
  reason,
  matchedRule,
  inputsUsed = {},
  sourcePageUrl,
  timestamp,
  fingerprint,
}) {
  const ruleText = matchedRule
    ? `${matchedRule.tempMin ?? '?'}–${matchedRule.tempMax ?? '?'}°C, max ${matchedRule.maxCumulativeMinutes ?? '?'} min (${matchedRule.action ?? decision})`
    : 'None (fail-safe triggered)';

  const inputsLine = `Drug: ${inputsUsed.drugName ?? 'N/A'} | Peak Temp: ${inputsUsed.peakTempC ?? 'N/A'}°C | Duration: ${inputsUsed.durationMin ?? 'N/A'} min | Prior Excursion: ${inputsUsed.priorExcursionMinutes ?? 0} min`;

  const sourceNodes = sourcePageUrl
    ? [
        { type: 'text', text: 'Source SOP: ', marks: [{ type: 'strong' }] },
        {
          type: 'text',
          text: sourcePageUrl,
          marks: [{ type: 'link', attrs: { href: sourcePageUrl } }],
        },
      ]
    : [
        { type: 'text', text: 'Source SOP: ', marks: [{ type: 'strong' }] },
        { type: 'text', text: 'Not available' },
      ];

  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: COMMENT_TITLE }],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Decision: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: String(decision) },
        ],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Reason: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: String(reason || 'N/A') },
        ],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Matched Rule: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: ruleText },
        ],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Inputs Used: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: inputsLine },
        ],
      },
      {
        type: 'paragraph',
        content: sourceNodes,
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Timestamp: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: `${timestamp} | Agent v${AGENT_VERSION}` },
        ],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: `${FOOTER_TEXT} [${fingerprint}]`,
            marks: [{ type: 'em' }],
          },
        ],
      },
    ],
  };
}

async function handler(payload) {
  const issueKey = payload?.issueKey ? String(payload.issueKey).trim().toUpperCase() : null;
  const result = payload?.decisionResult || payload;

  if (!issueKey || !result?.decision) {
    return {
      ok: false,
      issueKey,
      error: 'Missing required inputs: issueKey and decisionResult.decision.',
    };
  }

  const decision = String(result.decision).toUpperCase();
  const reason = result.reason || '';
  const matchedRule = result.matchedRule || null;
  const inputsUsed = result.inputsUsed || {};
  const needsQAReview = Boolean(result.needsQAReview);
  const sourcePageUrl = result.sourcePageUrl || null;
  const timestamp = new Date().toISOString();
  const fingerprint = buildFingerprint(decision, inputsUsed);

  try {
    // 1. Idempotency check: fetch existing comments and skip if fingerprint already exists
    const commentsRes = await api
      .asApp()
      .requestJira(route`/rest/api/3/issue/${issueKey}/comment`);

    let commentSkipped = false;
    if (commentsRes.ok) {
      const commentsData = await commentsRes.json();
      const existingComments = commentsData.comments || [];
      commentSkipped = existingComments.some((c) => {
        const text = adfToText(c.body);
        return text.includes(COMMENT_TITLE) && text.includes(fingerprint);
      });
    }

    if (!commentSkipped) {
      const adfBody = buildDecisionAdf({
        decision,
        reason,
        matchedRule,
        inputsUsed,
        sourcePageUrl,
        timestamp,
        fingerprint,
      });

      const postCommentRes = await api
        .asApp()
        .requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body: adfBody }),
        });

      if (!postCommentRes.ok) {
        const errBody = await postCommentRes.text();
        return {
          ok: false,
          issueKey,
          error: `Failed to post decision comment (${postCommentRes.status}): ${errBody}`,
        };
      }
    }

    // 2. Update the Decision custom field (and add qa-review-required label if needed)
    const updateFields = {};
    const decisionFieldId = await getDecisionFieldId();
    if (decisionFieldId) {
      updateFields[decisionFieldId] = decision;
    }

    const shouldAddQaLabel = decision === 'QUARANTINE' || needsQAReview;
    const updateBody = {};
    if (Object.keys(updateFields).length > 0) {
      updateBody.fields = updateFields;
    }
    if (shouldAddQaLabel) {
      updateBody.update = {
        labels: [{ add: QA_LABEL }],
      };
    }

    let fieldUpdated = false;
    if (Object.keys(updateBody).length > 0) {
      const updateRes = await api
        .asApp()
        .requestJira(route`/rest/api/3/issue/${issueKey}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updateBody),
        });

      if (updateRes.ok) {
        fieldUpdated = Boolean(decisionFieldId);
      }
    }

    return {
      ok: true,
      issueKey,
      decision,
      commentPosted: !commentSkipped,
      commentSkipped,
      decisionFieldUpdated: fieldUpdated,
      qaLabelAdded: shouldAddQaLabel,
      timestamp,
      agentVersion: AGENT_VERSION,
    };
  } catch (err) {
    return {
      ok: false,
      issueKey,
      error: `Unexpected error in logDecision: ${err.message}`,
    };
  }
}

module.exports = { handler, buildFingerprint, buildDecisionAdf };
