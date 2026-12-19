const ResolverPkg = require('@forge/resolver');
const Resolver = ResolverPkg.default || ResolverPkg;
const api = require('@forge/api');
const { route } = api;

const resolver = new Resolver();

function adfText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.text) return node.text;
  if (Array.isArray(node.content)) return node.content.map(adfText).join('');
  return '';
}

function findSopLink(node) {
  if (!node || typeof node !== 'object') return null;
  const href = node.attrs?.href;
  if (href && node.marks?.some((mark) => mark.type === 'link')) return href;
  const linkedMark = node.marks?.find((mark) => mark.type === 'link');
  if (linkedMark?.attrs?.href) return linkedMark.attrs.href;
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      const found = findSopLink(child);
      if (found) return found;
    }
  }
  return null;
}

function parseDecisionComment(comment) {
  const body = comment.body;
  const text = adfText(body);
  if (!text.includes('ColdChain Guard Decision')) return null;

  const decisionMatch = text.match(/Decision:\s*(RELEASE|PRIORITY_DELIVERY|QUARANTINE)/);
  if (!decisionMatch) return null;

  const matchedRuleMatch = text.match(/Matched Rule:\s*(.+?)\s*(?:Inputs Used:|Source SOP:)/);
  const sourceLink = findSopLink(body);

  return {
    decision: decisionMatch[1],
    rule: matchedRuleMatch?.[1]?.trim() || 'Unavailable',
    sourceUrl: sourceLink || null,
    updatedAt: comment.updated || comment.created,
  };
}

resolver.define('getColdChainDecision', async ({ payload }) => {
  const issueKey = payload?.issueKey ? String(payload.issueKey).trim().toUpperCase() : null;
  if (!issueKey) return { found: false, error: 'Missing issue key.' };

  const response = await api
    .asApp()
    .requestJira(route`/rest/api/3/issue/${issueKey}/comment?maxResults=100&orderBy=-created`);

  if (!response.ok) {
    return { found: false, error: `Unable to read Jira comments (${response.status}).` };
  }

  const data = await response.json();
  const comments = [...(data.comments || [])].sort((a, b) =>
    String(b.created || '').localeCompare(String(a.created || ''))
  );

  for (const comment of comments) {
    const decision = parseDecisionComment(comment);
    if (decision) return { found: true, ...decision };
  }

  return { found: false };
});

module.exports = { handler: resolver.getDefinitions(), parseDecisionComment };
