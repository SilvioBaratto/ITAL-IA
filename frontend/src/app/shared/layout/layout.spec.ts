import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';

import { ChatActionsService } from '../../services/chat-actions.service';
import { ToastService } from '../../services/toast.service';
import { LayoutComponent } from './layout';

const notices = () => document.querySelectorAll('.app-toast');

describe('LayoutComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    // The navigation is left out: the shell's lifecycle is under test.
    TestBed.overrideComponent(LayoutComponent, { set: { template: '', imports: [] } });
  });

  it('closes the open notice, without undoing, when the signed-in shell is destroyed', async () => {
    const shell = TestBed.createComponent(LayoutComponent);
    shell.detectChanges();
    const undo = vi.fn();
    TestBed.inject(ToastService).show('Rimosso dai salvati', undo, 'until-closed');
    await vi.waitFor(() => expect(notices()).toHaveLength(1));

    shell.destroy();

    await vi.waitFor(() => expect(notices()).toHaveLength(0));
    expect(undo).not.toHaveBeenCalled();
  });

  it('drops the unsent chat draft when the signed-in shell is destroyed', () => {
    const shell = TestBed.createComponent(LayoutComponent);
    shell.detectChanges();
    const chatActions = TestBed.inject(ChatActionsService);
    chatActions.draft.set('Dove posso cenare a Udine?');

    shell.destroy();

    expect(chatActions.draft()).toBe('');
  });
});
