const mockRequestJira = jest.fn();

jest.mock('@forge/api', () => ({
  asApp: jest.fn(() => ({ requestJira: mockRequestJira })),
  asUser: jest.fn(() => ({ requestJira: mockRequestJira })),
  route: jest.fn((strings) => strings.join('')),
}));

const { handler } = require('../src/getIncidentDetails');

describe('getIncidentDetails edge cases', () => {
  beforeEach(() => {
    mockRequestJira.mockReset();
  });

  test('returns a clear permission-denied result for Jira 403', async () => {
    mockRequestJira
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => [
          { id: 'customfield_100', name: 'Drug Name' },
          { id: 'customfield_101', name: 'Shipment ID' },
          { id: 'customfield_102', name: 'Peak Temp' },
          { id: 'customfield_103', name: 'Duration (min)' },
        ],
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        statusText: 'Forbidden',
      });

    await expect(handler({ issueKey: 'CCI-123' })).resolves.toEqual(
      expect.objectContaining({
        ok: false,
        issueKey: 'CCI-123',
        error: expect.stringContaining('Permission denied'),
      })
    );
  });

  test('returns a clear permission-denied result for Jira 401', async () => {
    mockRequestJira
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => [],
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
      });

    await expect(handler({ issueKey: 'CCI-124' })).resolves.toEqual(
      expect.objectContaining({
        ok: false,
        issueKey: 'CCI-124',
        error: expect.stringContaining('Permission denied'),
      })
    );
  });
});
