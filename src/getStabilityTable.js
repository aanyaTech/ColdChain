const api = require('@forge/api');
const { route } = api;
const { parseStabilityTable } = require('./lib/parseStabilityTable');
const incidentDetails = require('./getIncidentDetails');

async function handler(payload) {
  let drugName = payload?.drugName ? String(payload.drugName).trim() : null;
  const issueKey = payload?.issueKey ? String(payload.issueKey).trim().toUpperCase() : null;
  if (!drugName && issueKey) {
    const details = await incidentDetails.handler({ issueKey });
    if (!details?.ok) {
      return { ok: false, found: false, issueKey, reason: details?.error || 'Unable to read incident details.' };
    }
    drugName = details.drugName ? String(details.drugName).trim() : null;
  }

  if (!drugName) {
    return {
      ok: false,
      found: false,
      issueKey,
      drugName: null,
      reason: 'Missing required input: drugName or a ticket with a drug name.',
    };
  }

  try {
    const pageId = process.env.STABILITY_PAGE_ID;
    const approvedVersion = process.env.APPROVED_PAGE_VERSION
      ? Number(process.env.APPROVED_PAGE_VERSION)
      : null;
    if (!pageId) {
      return {
        ok: false,
        found: false,
        drugName,
        reason: 'STABILITY_PAGE_ID is not configured.',
      };
    }
    if (!Number.isInteger(approvedVersion) || approvedVersion < 1) {
      return {
        ok: false,
        found: false,
        drugName,
        reason: 'APPROVED_PAGE_VERSION is not configured.',
      };
    }

    const pageRes = await api
      .asApp()
      .requestConfluence(route`/wiki/rest/api/content/${pageId}?expand=body.storage,version`);
    if (!pageRes.ok) {
      return {
        ok: false,
        found: false,
        drugName,
        reason: `Confluence page fetch failed (${pageRes.status}).`,
      };
    }
    const page = await pageRes.json();
    const pageVersion = Number(page.version?.number);
    if (pageVersion !== approvedVersion) {
      return { ok: true, found: false, drugName, reason: 'SOP_NOT_APPROVED' };
    }
    const storageHtml = page.body?.storage?.value;

    const parsed = parseStabilityTable(storageHtml);
    if (!parsed.ok) {
      return {
        ok: true,
        found: false,
        drugName,
        reason: `SOP_INVALID: ${parsed.error}`,
      };
    }

    const baseUrl = process.env.CONFLUENCE_BASE_URL || '';
    const webUi = page._links?.webui || '';
    const pageUrl = baseUrl && webUi ? `${baseUrl}${webUi}` : null;

    return {
      ok: true,
      found: true,
      drugName,
      pageTitle: page.title,
      pageUrl,
      table: parsed.table,
      pageVersion,
    };
  } catch (err) {
    return {
      ok: false,
      found: false,
      drugName,
      reason: `Unexpected error in getStabilityTable: ${err.message}`,
    };
  }
}

module.exports = { handler };