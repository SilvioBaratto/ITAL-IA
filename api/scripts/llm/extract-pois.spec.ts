import { extractPois, PoiExtractionResultSchema } from './extract-pois';

describe('extractPois', () => {
  it('calls withStructuredOutput and returns the parsed result', async () => {
    const fakeResult = {
      pois: [
        { name: 'Castello', address: null, website_url: null, image_url: null, description: null },
      ],
    };
    const model = {
      withStructuredOutput: jest
        .fn()
        .mockReturnValue({ invoke: jest.fn().mockResolvedValue(fakeResult) }),
    };

    const result = await extractPois(model as any, {
      comuneName: 'Udine',
      category: 'LANDMARK',
      markdownContent: '# Udine',
    });

    expect(result).toEqual(fakeResult);
  });

  it('builds withStructuredOutput with the schema and strict mode, and interpolates the prompt inputs', async () => {
    const invoke = jest.fn().mockResolvedValue({ pois: [] });
    const withStructuredOutput = jest.fn().mockReturnValue({ invoke });
    const model = { withStructuredOutput };

    await extractPois(model as any, {
      comuneName: 'Udine',
      category: 'LANDMARK',
      markdownContent: '# Castello di Udine',
    });

    expect(withStructuredOutput).toHaveBeenCalledWith(PoiExtractionResultSchema, { strict: true });

    const messages = invoke.mock.calls[0][0] as Array<[string, string]>;
    const systemMessage = messages.find(([role]) => role === 'system')?.[1] ?? '';
    const userMessage = messages.find(([role]) => role === 'user')?.[1] ?? '';

    expect(systemMessage).toContain('Udine');
    expect(systemMessage).toContain('LANDMARK');
    expect(userMessage).toContain('Udine');
    expect(userMessage).toContain('LANDMARK');
    expect(userMessage).toContain('# Castello di Udine');
  });
});
