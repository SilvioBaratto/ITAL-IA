import { MediaMatcher } from '@angular/cdk/layout';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ChatInputComponent } from './chat-input';

const SAFARI_IME_KEY_CODE = 229;

describe('ChatInputComponent', () => {
  let fixture: ComponentFixture<ChatInputComponent>;
  let finePointer: boolean;
  let sent: string[];
  let stops: number;

  const field = () => fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
  const button = () => fixture.nativeElement.querySelector('button') as HTMLButtonElement;

  async function show(userInput: string, isLoading = false): Promise<void> {
    fixture.componentRef.setInput('userInput', userInput);
    fixture.componentRef.setInput('isLoading', isLoading);
    await fixture.whenStable();
  }

  function pressEnter(init: KeyboardEventInit = {}): void {
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ...init }));
  }

  beforeEach(async () => {
    finePointer = true;
    sent = [];
    stops = 0;
    TestBed.configureTestingModule({
      providers: [
        { provide: MediaMatcher, useValue: { matchMedia: () => ({ matches: finePointer }) } },
      ],
    });
    fixture = TestBed.createComponent(ChatInputComponent);
    // Focus is only given to elements that are in the document.
    document.body.append(fixture.nativeElement);
    fixture.componentInstance.send.subscribe((text) => sent.push(text));
    fixture.componentInstance.stop.subscribe(() => stops++);
    await fixture.whenStable();
  });

  afterEach(() => fixture.nativeElement.remove());

  it('keeps the field usable and offers to stop while an answer is on its way', async () => {
    await show('', true);

    expect(field().disabled).toBe(false);
    expect(button().disabled).toBe(false);
    expect(button().getAttribute('aria-label')).toBe('Interrompi risposta');
    expect(button().type).toBe('button');
  });

  it('stops the answer when pressed, and sends nothing', async () => {
    await show('e poi?', true);

    button().click();

    expect(stops).toBe(1);
    expect(sent).toEqual([]);
  });

  it('leaves the answer alone on the second click of a double click', async () => {
    await show('', true);

    button().dispatchEvent(new MouseEvent('click', { detail: 2 }));

    expect(stops).toBe(0);
  });

  it('sends nothing with Enter while an answer is on its way', async () => {
    await show('e poi?', true);

    pressEnter();

    expect(sent).toEqual([]);
  });

  it('sends what the field holds and gives it back the focus', async () => {
    await show('Quali vini?');
    button().focus();

    button().click();

    expect(sent).toEqual(['Quali vini?']);
    expect(document.activeElement).toBe(field());
  });

  it('does not bring up the keyboard of a touch screen after a send', async () => {
    finePointer = false;
    await show('Quali vini?');
    button().focus();

    button().click();

    expect(sent).toEqual(['Quali vini?']);
    expect(document.activeElement).not.toBe(field());
  });

  it("ignores the Enter with which Safari ends an input method's composition", async () => {
    await show('ciao');

    pressEnter({ keyCode: SAFARI_IME_KEY_CODE });

    expect(sent).toEqual([]);
  });

  it('labels the key that sends on an on-screen keyboard', () => {
    expect(field().getAttribute('enterkeyhint')).toBe('send');
  });
});
