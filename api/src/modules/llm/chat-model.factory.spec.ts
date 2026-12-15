jest.mock('@langchain/openai');

import { ChatOpenAI } from '@langchain/openai';
import { createChatModel } from './chat-model.factory';

describe('createChatModel', () => {
  it('configures ChatOpenAI with the pinned runtime options', () => {
    createChatModel({
      apiKey: 'k',
      model: 'gpt-5.2',
      maxRetries: 1,
      timeoutMs: 30_000,
    });

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        apiKey: 'k',
        model: 'gpt-5.2',
        maxRetries: 1,
        timeout: 30_000,
        useResponsesApi: true,
        zdrEnabled: true,
      }),
    );
  });

  it('passes baseURL through when provided', () => {
    createChatModel({
      apiKey: 'k',
      model: 'gpt-5.2',
      baseURL: 'https://x',
      maxRetries: 1,
      timeoutMs: 30_000,
    });

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        configuration: expect.objectContaining({ baseURL: 'https://x' }),
      }),
    );
  });
});
