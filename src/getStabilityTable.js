const api = require('@forge/api');
const { route } = api;
const { parseStabilityTable } = require('./lib/parseStabilityTable');

const SPACE_NAME = 'Cold Chain SOPs';
const REQUIRED_LABEL = 'stability-table';

async function handler(payload) {
  const drugName = payload?.drugName ? String(payload.drugName).trim() : null;

  if (!drugName) {
    return {
      ok: false,
      found: false,
      drugName: null,
      reason: 'Missing required input: drugName.',
    };
  }

  try {
    // 1. Search Confluence via CQL for pages in "Cold Chain SOPs" with label "stability-table"
    const escapedDrug = drugName.replace(/"/g, '\\"');
    const cql = `type = page AND label = "${REQUIRED_LABEL}" AND title ~ "${escapedDrug}"`;

    const searchRes = await api
      .asApp()
      .requestConfluence(
        route`/wiki/rest/api/content/search?cql=${cql}&expand=space,body.storage&limit=25`
      );

    if (!searchRes.ok) {
      const body = await searchRes.text();
      return {
        ok: false,
        found: false,
        drugName,
        reason: `Confluence search failed (${searchRes.status}): ${body}`,
      };
    }

    const searchData = await searchRes.json();
    const candidates = searchData.results || [];

    // 2. Enforce exact title match (case-sensitive/trimmed exact drug match, no fuzzy matching)
    // and ensure the page belongs to the "Cold Chain SOPs" space (or CGS key)
    const exactMatches = candidates.filter((page) => {
      const spaceName = (page.space?.name || '').trim().toLowerCase();
      const spaceKey = (page.space?.key || '').trim().toUpperCase();
      const inTargetSpace =
        spaceName === SPACE_NAME.toLowerCase() || spaceKey === 'CGS' || !page.space;

      const title = (page.title || '').trim();
      const isExactTitle =
        title === drugName ||
        title === `${drugName} SOP` ||
        title === `${drugName} Stability Table`;

      return inTargetSpace && isExactTitle;
    });

    if (exactMatches.length === 0) {
      return {
        ok: true,
        found: false,
        drugName,
        reason: `No exact Confluence SOP page found for "${drugName}" with label "${REQUIRED_LABEL}" in "${SPACE_NAME}".`,
      };
    }

    if (exactMatches.length > 1) {
      return {
        ok: true,
        found: false,
        drugName,
        reason: `Multiple matching SOP pages found for "${drugName}": ${exactMatches
          .map((p) => p.title)
          .join(', ')}. Refusing to guess.`,
      };
    }

    const page = exactMatches[0];
    let storageHtml = page.body?.storage?.value;

    // Fetch full storage body if not already expanded
    if (!storageHtml) {
      const pageRes = await api
        .asApp()
        .requestConfluence(route`/wiki/rest/api/content/${page.id}?expand=body.storage`);
      if (!pageRes.ok) {
        return {
          ok: false,
          found: false,
          drugName,
          reason: `Failed to fetch body for page "${page.title}" (${pageRes.status}).`,
        };
      }
      const pageData = await pageRes.json();
      storageHtml = pageData.body?.storage?.value || '';
    }

    // 3. Parse and validate the Stability Table
    const parsed = parseStabilityTable(storageHtml);
    if (!parsed.ok) {
      return {
        ok: true,
        found: false,
        drugName,
        pageTitle: page.title,
        reason: `Found page "${page.title}" but failed to parse Stability Table: ${parsed.error}`,
      };
    }

    const baseUrl = searchData._links?.base || '';
    const webUi = page._links?.webui || '';
    const pageUrl = baseUrl && webUi ? `${baseUrl}${webUi}` : null;

    return {
      ok: true,
      found: true,
      drugName,
      pageTitle: page.title,
      pageUrl,
      table: parsed.table,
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