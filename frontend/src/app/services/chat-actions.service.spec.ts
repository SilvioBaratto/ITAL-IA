import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ChatActionsService } from './chat-actions.service';

describe('ChatActionsService', () => {
  let actions: ChatActionsService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    actions = TestBed.inject(ChatActionsService);
  });

  it('counts every request for a new chat, so that the same request can be made twice', () => {
    const before = actions.newChatRequests();

    actions.requestNewChat();
    actions.requestNewChat();

    expect(actions.newChatRequests()).toBe(before + 2);
  });

  it('starts with an empty draft and keeps it through a request for a new chat', () => {
    expect(actions.draft()).toBe('');
    actions.draft.set('ciao');

    actions.requestNewChat();

    expect(actions.draft()).toBe('ciao');
  });
});
