jest.mock('@forge/resolver', () => {
  return jest.fn().mockImplementation(() => ({
    define: jest.fn(),
    getDefinitions: jest.fn(() => ({})),
  }));
});

jest.mock('@forge/api', () => ({
  asApp: jest.fn(),
  route: jest.fn((strings) => strings.join('')),
}));

const { parseDecisionComment } = require('../src/resolvers/issuePanel');

describe('issue panel decision comment parsing', () => {
  test('returns the latest comment decision, rule, and source link', () => {
    const comment = {
      created: '2026-12-18T10:00:00Z',
      body: {
        type: 'doc',
        content: [
          { type: 'heading', content: [{ type: 'text', text: 'ColdChain Guard Decision' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Decision: RELEASE' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Matched Rule: 8–15°C, max 30 min (RELEASE) Inputs Used: Demo' }] },
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Source SOP: ' },
              {
                type: 'text',
                text: 'https://example.atlassian.net/wiki/spaces/SOP/pages/1',
                marks: [{ type: 'link', attrs: { href: 'https://example.atlassian.net/wiki/spaces/SOP/pages/1' } }],
              },
            ],
          },
        ],
      },
    };

    expect(parseDecisionComment(comment)).toEqual({
      decision: 'RELEASE',
      rule: '8–15°C, max 30 min (RELEASE)',
      sourceUrl: 'https://example.atlassian.net/wiki/spaces/SOP/pages/1',
      updatedAt: '2026-12-18T10:00:00Z',
    });
  });

  test('ignores unrelated comments', () => {
    expect(parseDecisionComment({
      body: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ordinary comment' }] }],
      },
    })).toBeNull();
  });
});
