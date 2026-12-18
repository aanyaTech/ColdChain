jest.mock('../src/getIncidentDetails', () => ({
  handler: jest.fn(),
}));
jest.mock('../src/getStabilityTable', () => ({
  handler: jest.fn(),
}));
jest.mock('../src/evaluateExcursion', () => ({
  handler: jest.fn(),
}));
jest.mock('../src/logDecision', () => ({
  handler: jest.fn(),
}));

const getIncidentDetails = require('../src/getIncidentDetails');
const getStabilityTable = require('../src/getStabilityTable');
const evaluateExcursion = require('../src/evaluateExcursion');
const logDecision = require('../src/logDecision');
const index = require('../src/index');

describe('incident-created trigger', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('extracts and normalizes the issue key', () => {
    expect(index.issueKeyFromEvent({ issue: { key: ' cci-123 ' } })).toBe('CCI-123');
    expect(index.issueKeyFromEvent({ issue: {} })).toBeNull();
  });

  test('runs details, stability, evaluation, and logging in order', async () => {
    getIncidentDetails.handler.mockResolvedValue({
      ok: true,
      issueKey: 'CCI-123',
      drugName: 'Demo Drug',
      peakTempC: 10,
      durationMin: 20,
    });
    getStabilityTable.handler.mockResolvedValue({
      ok: true,
      found: true,
      table: [{ tempMin: 8, tempMax: 15, maxCumulativeMinutes: 30, action: 'RELEASE' }],
      pageUrl: 'https://example.atlassian.net/wiki/pages/1',
    });
    evaluateExcursion.handler.mockResolvedValue({
      ok: true,
      decision: 'RELEASE',
    });
    logDecision.handler.mockResolvedValue({
      ok: true,
      decision: 'RELEASE',
    });

    const result = await index.onIncidentCreated({ issue: { key: 'CCI-123' } });

    expect(getIncidentDetails.handler).toHaveBeenCalledWith({ issueKey: 'CCI-123' });
    expect(getStabilityTable.handler).toHaveBeenCalledWith({ issueKey: 'CCI-123' });
    expect(evaluateExcursion.handler).toHaveBeenCalledWith({
      drugName: 'Demo Drug',
      peakTempC: 10,
      durationMin: 20,
      priorExcursionMinutes: 0,
      table: [{ tempMin: 8, tempMax: 15, maxCumulativeMinutes: 30, action: 'RELEASE' }],
      sourcePageUrl: 'https://example.atlassian.net/wiki/pages/1',
    });
    expect(logDecision.handler).toHaveBeenCalledWith({
      issueKey: 'CCI-123',
      decisionResult: { ok: true, decision: 'RELEASE' },
    });
    expect(result.ok).toBe(true);
  });

  test('returns an error instead of running without an issue key', async () => {
    await expect(index.onIncidentCreated({ issue: {} })).resolves.toEqual({
      ok: false,
      error: 'Missing issue key in Jira issue-created event.',
    });
    expect(getIncidentDetails.handler).not.toHaveBeenCalled();
  });

  test('contains pipeline exceptions and does not return a success-shaped result', async () => {
    getIncidentDetails.handler.mockRejectedValue(new Error('Jira unavailable'));
    await expect(index.onIncidentCreated({ issue: { key: 'CCI-500' } })).resolves.toEqual(
      expect.objectContaining({
        ok: false,
        issueKey: 'CCI-500',
        error: expect.stringContaining('Incident pipeline failed safely'),
      })
    );
  });

  test('the manifest subscribes only to issue-created and ignores self-generated events', () => {
    const fs = require('fs');
    const path = require('path');
    const manifest = fs.readFileSync(path.join(__dirname, '..', 'manifest.yml'), 'utf8');

    expect(manifest).toContain('- avi:jira:created:issue');
    expect(manifest).toContain('- avi:jira:updated:issue');
    expect(manifest).toContain('ignoreSelf: true');
    expect(manifest).toContain('read:jira-work');
    expect(manifest).toContain('write:jira-work');
    expect(manifest).toContain('read:page:confluence');
    expect(manifest).toContain('storage:app');
    expect(manifest).not.toContain('search:confluence');
  });
});
