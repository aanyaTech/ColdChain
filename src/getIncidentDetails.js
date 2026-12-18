const api = require('@forge/api');
const { route } = api;

/**
 * Dynamically look up Jira custom field IDs by display name
 * (avoids hardcoding customfield_XXXXX IDs).
 */
async function getFieldIdMap(asApp = false) {
  const client = asApp ? api.asApp() : api.asUser();
  const res = await client.requestJira(route`/rest/api/3/field`);
  if (!res.ok) {
    throw new Error(`Failed to fetch Jira fields (${res.status} ${res.statusText}).`);
  }
  const fields = await res.json();
  const map = {};
  for (const field of fields) {
    if (field.name) {
      map[field.name.trim().toLowerCase()] = field.id;
    }
  }
  return map;
}

/**
 * Read a field value safely, handling strings, numbers, and Jira select/option objects.
 */
function extractValue(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw.value ?? raw.name ?? null;
  }
  return raw;
}

function toNumberOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isNaN(num) ? null : num;
}

async function handler(payload) {
  const issueKey = payload?.issueKey ? String(payload.issueKey).trim().toUpperCase() : null;

  if (!issueKey) {
    return {
      ok: false,
      error: 'Missing required input: issueKey.',
    };
  }

  try {
    // 1. Fetch field definitions to resolve custom field IDs by name
    const fieldMap = await getFieldIdMap(true);

    const drugFieldId = fieldMap['drug name'];
    const shipmentFieldId = fieldMap['shipment id'];
    const peakTempFieldId = fieldMap['peak temp'] || fieldMap['peak temp (c)'] || fieldMap['peak temp (°c)'];
    const durationFieldId = fieldMap['duration(min)'] || fieldMap['duration (min)'] || fieldMap['duration'];

    // 2. Fetch the Jira issue
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`);

    if (res.status === 404) {
      return {
        ok: false,
        issueKey,
        error: `Issue "${issueKey}" was not found in Jira.`,
      };
    }

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        issueKey,
        error: `Permission denied when reading issue "${issueKey}" (${res.status}). Check Jira scopes and project permissions.`,
      };
    }

    if (!res.ok) {
      const body = await res.text();
      return {
        ok: false,
        issueKey,
        error: `Jira API error (${res.status}) while reading "${issueKey}": ${body}`,
      };
    }

    const issue = await res.json();
    const fields = issue.fields || {};

    const summary = extractValue(fields.summary);
    const drugName = drugFieldId ? extractValue(fields[drugFieldId]) : null;
    const shipmentId = shipmentFieldId ? extractValue(fields[shipmentFieldId]) : null;
    const peakTempC = peakTempFieldId ? toNumberOrNull(extractValue(fields[peakTempFieldId])) : null;
    const durationMin = durationFieldId ? toNumberOrNull(extractValue(fields[durationFieldId])) : null;

    // 3. Track any missing/empty fields
    const missingFields = [];
    if (!drugName) missingFields.push('drugName');
    if (!shipmentId) missingFields.push('shipmentId');
    if (peakTempC === null) missingFields.push('peakTempC');
    if (durationMin === null) missingFields.push('durationMin');

    return {
      ok: true,
      issueKey: issue.key || issueKey,
      summary,
      drugName,
      shipmentId,
      peakTempC,
      durationMin,
      missingFields,
    };
  } catch (err) {
    return {
      ok: false,
      issueKey,
      error: `Unexpected error in getIncidentDetails: ${err.message}`,
    };
  }
}

module.exports = { handler, getFieldIdMap, extractValue, toNumberOrNull };
