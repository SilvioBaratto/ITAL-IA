import { chunkPage, PageChunkingResultSchema } from './chunk-page';

describe('chunkPage', () => {
  it('calls withStructuredOutput and returns the parsed result', async () => {
    const fakeResult = { page_title: 't', page_summary: 's', chunks: [] };
    const model = {
      withStructuredOutput: jest
        .fn()
        .mockReturnValue({ invoke: jest.fn().mockResolvedValue(fakeResult) }),
    };

    const result = await chunkPage(model as any, {
      pageTitle: 'Udine',
      category: 'RESTAURANT',
      sourceUrl: 'kb/x.md',
      markdownContent: '# Udine',
    });

    expect(result).toEqual(fakeResult);
    expect(model.withStructuredOutput).toHaveBeenCalledWith(
      PageChunkingResultSchema,
      expect.objectContaining({ strict: true }),
    );
  });

  it('interpolates pageTitle/category/sourceUrl into the system message and puts the markdown in the user message', async () => {
    const invoke = jest.fn().mockResolvedValue({ page_title: 't', page_summary: 's', chunks: [] });
    const model = { withStructuredOutput: jest.fn().mockReturnValue({ invoke }) };

    await chunkPage(model as any, {
      pageTitle: 'Aiello del Friuli',
      category: 'RESTAURANT',
      sourceUrl: 'kb/friuli-venezia-giulia/RESTAURANT/.comuni/aiello-del-friuli.md',
      markdownContent: '## Aiello del Friuli\n\n### Trattoria Da Mario',
    });

    const messages = invoke.mock.calls[0][0];
    const [systemMessage, userMessage] = messages;

    expect(systemMessage.content).toContain('Aiello del Friuli');
    expect(systemMessage.content).toContain('RESTAURANT');
    expect(systemMessage.content).toContain(
      'kb/friuli-venezia-giulia/RESTAURANT/.comuni/aiello-del-friuli.md',
    );
    expect(userMessage.content).toContain('### Trattoria Da Mario');
  });
});
