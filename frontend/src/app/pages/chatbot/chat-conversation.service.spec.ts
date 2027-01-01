import {
  createEnvironmentInjector,
  EnvironmentInjector,
  ErrorHandler,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, TimeoutError } from 'rxjs';

import { StreamChunk } from '../../models/chat.model';
import { ExploreCategory } from '../../models/explore.model';
import { ChatActionsService } from '../../services/chat-actions.service';
import { ChatService, UserFacingError } from '../../services/chat.service';
import { ExploreService } from '../../services/explore.service';
import { GeolocationService } from '../../services/geolocation.service';
import { RegionService } from '../../services/region.service';
import { ChatConversationService } from './chat-conversation.service';

const FRIULI = { id: 'friuli-venezia-giulia', name: 'Friuli Venezia Giulia' };
const PROMPTS: ExploreCategory[] = [
  {
    id: 'wine',
    label: 'Vini',
    prompts: ['uno', 'due', 'tre', 'quattro'].map((fullPrompt) => ({
      text: fullPrompt,
      fullPrompt,
    })),
  },
];
const FALLBACK = 'Qualcosa è andato storto. Riprova';
const NO_ANSWER = 'Nessuna risposta dal server';
const TIMED_OUT = 'La risposta non è arrivata in tempo. Riprova';
const STOPPED = 'Risposta interrotta';
const STALL_MS = 90_000;
const LINK = { text: 'Strada', url: 'https://example.com' };
// What the API takes, written out here so that a changed constant in the app does not pass unseen.
const QUESTION_LIMIT = 2000;
const ENTRY_LIMIT = 5000;
const HISTORY_BYTES = 80_000;
// One short of the limit, so that the two units of the character after it straddle the cut.
const WIDEST_QUESTION = 'a'.repeat(QUESTION_LIMIT - 1);
const WIDEST_ANSWER = 'a'.repeat(ENTRY_LIMIT - 'assistant: '.length - 1);

/** One answer the fake chat service is streaming. */
interface FakeStream {
  chunks: Subject<StreamChunk>;
  aborted: boolean;
}

describe('ChatConversationService', () => {
  let service: ChatConversationService;
  let streams: FakeStream[];
  let streamMessage: ReturnType<typeof vi.fn>;
  let handleError: ReturnType<typeof vi.fn>;
  let chatActions: ChatActionsService;
  const region = signal(FRIULI);
  const prompts = signal<ExploreCategory[]>([]);
  const position = signal<{ latitude: number; longitude: number; accuracy: number } | null>(null);
  const comuneName = signal<string | null>(null);

  const stream = () => streams[streams.length - 1];
  const messages = () => service.messages();
  const lastMessage = () => messages()[messages().length - 1];
  const contents = () => messages().map((message) => message.content);
  const sentHistory = () => streamMessage.mock.lastCall![1] as string[];

  function answerWith(data: StreamChunk['data']): void {
    stream().chunks.next({ type: 'complete', data, done: true });
    stream().chunks.complete();
  }

  const answer = (text: string) => answerWith({ text });

  function openStream(): Observable<StreamChunk> {
    const opened: FakeStream = { chunks: new Subject(), aborted: false };
    streams.push(opened);
    return new Observable<StreamChunk>((subscriber) => {
      const subscription = opened.chunks.subscribe(subscriber);
      return () => {
        opened.aborted = !opened.chunks.isStopped;
        subscription.unsubscribe();
      };
    });
  }

  beforeEach(() => {
    streams = [];
    streamMessage = vi.fn(openStream);
    handleError = vi.fn();
    region.set(FRIULI);
    prompts.set([]);
    position.set(null);
    comuneName.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ChatConversationService,
        { provide: ChatService, useValue: { streamMessage } },
        { provide: RegionService, useValue: { selectedRegion: region } },
        { provide: ExploreService, useValue: { prompts } },
        { provide: GeolocationService, useValue: { position, comuneName } },
        { provide: ErrorHandler, useValue: { handleError } },
      ],
    });
    service = TestBed.inject(ChatConversationService);
    chatActions = TestBed.inject(ChatActionsService);
    TestBed.tick();
  });

  it('adds the question and an answer in progress, and empties the composer', () => {
    chatActions.draft.set('  Quali vini?  ');

    service.send('  Quali vini?  ');

    expect(messages().map(({ role, content }) => [role, content])).toEqual([
      ['user', 'Quali vini?'],
      ['assistant', ''],
    ]);
    expect(lastMessage().isStreaming).toBe(true);
    expect(service.isAnswering()).toBe(true);
    expect(service.announcement()).toBe('Generazione risposta in corso...');
    expect(chatActions.draft()).toBe('');
  });

  it('asks about the selected region, from where the user is', () => {
    position.set({ latitude: 45, longitude: 13, accuracy: 10 });
    comuneName.set('Trieste');

    service.send('Quali vini?');

    expect(streamMessage).toHaveBeenCalledWith(
      'Quali vini?',
      [],
      FRIULI.name,
      { latitude: 45, longitude: 13, accuracy: 10 },
      'Trieste',
    );
  });

  it('asks without a location while there is none', () => {
    service.send('Quali vini?');

    expect(streamMessage.mock.lastCall!.slice(3)).toEqual([undefined, undefined]);
  });

  it('sends the last twenty messages that say something, the question left to the API', () => {
    for (let exchange = 1; exchange <= 11; exchange++) {
      service.send(`domanda ${exchange}`);
      answer(`risposta ${exchange}`);
    }
    service.send('solo collegamenti');
    answerWith({ links: [LINK] });

    service.send('ultima');

    expect(sentHistory()).toHaveLength(20);
    expect(sentHistory().slice(-3)).toEqual([
      'user: domanda 11',
      'assistant: risposta 11',
      'user: solo collegamenti',
    ]);
  });

  it('keeps what is typed when another question is sent', () => {
    chatActions.draft.set('la mia bozza');

    service.send('Top cose da vedere');

    expect(chatActions.draft()).toBe('la mia bozza');
  });

  it('keeps what is typed when a failed question is asked again', () => {
    service.send('Quali vini?');
    stream().chunks.error(new Error('HTTP 500'));
    chatActions.draft.set('la mia bozza');

    service.retry(lastMessage().id);

    expect(chatActions.draft()).toBe('la mia bozza');
  });

  it('finishes an answer whose stream ends without saying it is done', () => {
    prompts.set(PROMPTS);
    service.send('uno');
    stream().chunks.next({ type: 'partial', data: { text: 'Ecco' }, done: false });

    stream().chunks.complete();

    expect(lastMessage()).toMatchObject({ content: 'Ecco', isStreaming: false });
    expect(lastMessage().failure).toBeUndefined();
    expect(lastMessage().suggestions).toHaveLength(3);
    expect(service.isAnswering()).toBe(false);
    expect(service.announcement()).toContain("Risposta dell'assistente: Ecco");
  });

  it.each<[string, StreamChunk[]]>([
    ['no chunk', []],
    ['only empty chunks', [{ type: 'partial', data: { text: '', links: [] }, done: false }]],
  ])('shows a stream that brought %s as a failure to retry', (_, chunks) => {
    service.send('Quali vini?');
    chunks.forEach((chunk) => stream().chunks.next(chunk));

    stream().chunks.complete();

    expect(lastMessage()).toMatchObject({ content: '', failure: NO_ANSWER, isStreaming: false });
    expect(handleError).toHaveBeenCalledOnce();
    expect(service.isAnswering()).toBe(false);
    service.retry(lastMessage().id);
    expect(streamMessage).toHaveBeenCalledTimes(2);
  });

  it('takes an answer of rich content alone as an answer', () => {
    service.send('Quali vini?');

    answerWith({ links: [LINK] });

    expect(lastMessage().failure).toBeUndefined();
    expect(lastMessage().isStreaming).toBe(false);
  });

  it.each(['', '   '])('ignores the blank question %o', (question) => {
    service.send(question);

    expect(streamMessage).not.toHaveBeenCalled();
    expect(messages()).toEqual([]);
  });

  it('ignores a question while the previous one is being answered', () => {
    service.send('prima');

    service.send('seconda');

    expect(streamMessage).toHaveBeenCalledTimes(1);
    expect(messages()).toHaveLength(2);
  });

  it('fills the answer chunk by chunk, keeping what a chunk leaves out', () => {
    service.send('Quali vini?');

    stream().chunks.next({ type: 'partial', data: { text: 'Il', links: [LINK] }, done: false });

    expect(lastMessage().content).toBe('Il');
    expect(lastMessage().isStreaming).toBe(true);

    stream().chunks.next({ type: 'complete', data: { text: 'Il Friuli' }, done: true });

    expect(lastMessage().content).toBe('Il Friuli');
    expect(lastMessage().richContent?.links).toEqual([LINK]);
    expect(lastMessage().isStreaming).toBe(false);
  });

  it('announces the finished answer without its markup', () => {
    service.send('Quali vini?');

    answer('<b>Il Friulano</b>');

    expect(service.announcement()).toBe("Risposta dell'assistente: Il Friulano");
    expect(service.isAnswering()).toBe(false);
  });

  it('announces the words of the answer, not its markdown, addresses or citation numbers', () => {
    service.send('Quali vini?');

    answer('## Vini\n\n- **Friulano** [1]\n- [Ribolla](https://a.example/ribolla)');

    expect(service.announcement()).toBe("Risposta dell'assistente: Vini Friulano Ribolla");
  });

  it('says that an answer without words is ready', () => {
    service.send('Quali vini?');

    answerWith({ links: [LINK] });

    expect(service.announcement()).toBe('Risposta pronta');
  });

  it('shortens a long answer in the announcement', () => {
    service.send('Quali vini?');

    answer('a'.repeat(201));

    expect(service.announcement()).toBe(`Risposta dell'assistente: ${'a'.repeat(200)}…`);
  });

  it('offers three follow-up questions and announces them', () => {
    prompts.set(PROMPTS);
    service.send('uno');

    answer('Ecco');

    expect(lastMessage().suggestions).toHaveLength(3);
    expect(service.announcement()).toBe(
      "Risposta dell'assistente: Ecco 3 suggerimenti di follow-up disponibili.",
    );
  });

  it('withdraws earlier follow-up questions once another question is asked', () => {
    prompts.set(PROMPTS);
    service.send('uno');
    answer('Ecco');

    service.send('due');

    expect(messages().some((message) => message.suggestions)).toBe(false);
    expect(service.announcement()).toBe('Generazione risposta in corso...');
  });

  it.each([
    ['a technical failure', new Error('HTTP 500'), FALLBACK],
    [
      'a failure with a message for the user',
      new UserFacingError('Sessione scaduta'),
      'Sessione scaduta',
    ],
  ])('shows %s in Italian and reports it', (_, failure, shown) => {
    service.send('Quali vini?');

    stream().chunks.error(failure);

    expect(lastMessage()).toMatchObject({ content: '', failure: shown, isStreaming: false });
    expect(handleError).toHaveBeenCalledWith(failure);
    expect(service.isAnswering()).toBe(false);
  });

  it('keeps what had arrived of an answer when its stream fails', () => {
    service.send('Quali vini?');
    stream().chunks.next({
      type: 'partial',
      data: { text: 'Il Friulano', links: [LINK] },
      done: false,
    });

    stream().chunks.error(new Error('HTTP 500'));

    expect(lastMessage()).toMatchObject({
      content: 'Il Friulano',
      failure: FALLBACK,
      isStreaming: false,
    });
    expect(lastMessage().richContent?.links).toEqual([LINK]);
  });

  it('tells the model what had arrived of a failed answer, never what the user was told', () => {
    service.send('prima');
    stream().chunks.error(new Error('HTTP 500'));
    service.send('seconda');
    stream().chunks.next({ type: 'partial', data: { text: 'Il Friulano' }, done: false });
    stream().chunks.error(new Error('HTTP 500'));

    service.send('terza');

    expect(sentHistory()).toEqual(['user: prima', 'user: seconda', 'assistant: Il Friulano']);
  });

  describe('when the stream stays silent', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('gives up on it, aborts the request and offers to ask again', () => {
      service.send('Quali vini?');

      vi.advanceTimersByTime(STALL_MS);

      expect(lastMessage()).toMatchObject({ failure: TIMED_OUT, isStreaming: false });
      expect(service.isAnswering()).toBe(false);
      expect(stream().aborted).toBe(true);
      expect(handleError).toHaveBeenCalledExactlyOnceWith(expect.any(TimeoutError));
    });

    it('waits anew after each part of the answer', () => {
      service.send('Quali vini?');
      vi.advanceTimersByTime(STALL_MS - 1);
      stream().chunks.next({ type: 'partial', data: { text: 'Il' }, done: false });

      vi.advanceTimersByTime(STALL_MS - 1);

      expect(service.isAnswering()).toBe(true);
      vi.advanceTimersByTime(1);
      expect(lastMessage()).toMatchObject({ content: 'Il', failure: TIMED_OUT });
    });
  });

  it('stops an answer, keeping what had arrived of it', () => {
    service.send('Quali vini?');
    stream().chunks.next({ type: 'partial', data: { text: 'Il Friulano' }, done: false });

    service.stop();

    expect(lastMessage()).toMatchObject({ content: 'Il Friulano', isStreaming: false });
    expect(lastMessage().failure).toBeUndefined();
    expect(service.isAnswering()).toBe(false);
    expect(service.announcement()).toBe(STOPPED);
    expect(stream().aborted).toBe(true);
    expect(handleError).not.toHaveBeenCalled();
  });

  it('offers to ask again when an answer is stopped before any of it arrived', () => {
    service.send('Quali vini?');

    service.stop();

    expect(lastMessage()).toMatchObject({ content: '', failure: STOPPED, isStreaming: false });
    expect(stream().aborted).toBe(true);
    service.retry(lastMessage().id);
    expect(streamMessage).toHaveBeenCalledTimes(2);
    expect(messages()).toHaveLength(2);
  });

  it('stops nothing while no answer is on its way', () => {
    service.send('Quali vini?');
    answer('Ecco');

    service.stop();

    expect(lastMessage()).toMatchObject({ content: 'Ecco' });
    expect(lastMessage().failure).toBeUndefined();
    expect(service.announcement()).toBe("Risposta dell'assistente: Ecco");
  });

  it('asks a failed question again, in place of the failed exchange', () => {
    service.send('Quali vini?');
    stream().chunks.error(new Error('HTTP 500'));

    service.retry(lastMessage().id);

    expect(contents()).toEqual(['Quali vini?', '']);
    expect(sentHistory()).toEqual([]);
  });

  it('asks again the question whose failure was chosen, not the latest one', () => {
    service.send('prima');
    stream().chunks.error(new Error('HTTP 500'));
    service.send('seconda');
    stream().chunks.error(new Error('HTTP 500'));

    service.retry(messages()[1].id);

    expect(contents()).toEqual(['seconda', '', 'prima', '']);
    expect(messages()[1].failure).toBe(FALLBACK);
  });

  it('retries nothing while an answer is on its way', () => {
    service.send('prima');
    stream().chunks.error(new Error('HTTP 500'));
    const failedAnswer = lastMessage().id;
    service.send('seconda');

    service.retry(failedAnswer);

    expect(streamMessage).toHaveBeenCalledTimes(2);
    expect(messages()).toHaveLength(4);
  });

  it('retries nothing for a message that is no failed answer', () => {
    service.send('prima');
    answer('Ecco');

    service.retry(lastMessage().id);
    service.retry('unknown');

    expect(streamMessage).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a new chat', () => chatActions.requestNewChat()],
    ['another region', () => region.set({ id: 'toscana', name: 'Toscana' })],
  ])('drops the conversation and its request on %s', (_, leave) => {
    service.send('Quali vini?');

    leave();
    TestBed.tick();

    expect(messages()).toEqual([]);
    expect(service.isAnswering()).toBe(false);
    expect(service.announcement()).toBe('');
    expect(stream().aborted).toBe(true);
  });

  it('keeps the conversation when the selected region is only loaded again', () => {
    service.send('Quali vini?');

    region.set({ ...FRIULI });
    TestBed.tick();

    expect(messages()).toHaveLength(2);
    expect(stream().aborted).toBe(false);
  });

  it('aborts the request when the chat page goes away, and reports no failure', () => {
    const page = createEnvironmentInjector(
      [ChatConversationService],
      TestBed.inject(EnvironmentInjector),
    );
    page.get(ChatConversationService).send('Quali vini?');

    page.destroy();

    expect(stream().aborted).toBe(true);
    expect(handleError).not.toHaveBeenCalled();
  });

  const sentQuestion = () => streamMessage.mock.lastCall![0] as string;

  it.each([
    ['at the limit', 'a'.repeat(QUESTION_LIMIT + 500), 'a'.repeat(QUESTION_LIMIT)],
    ['before a character the cut would halve', `${WIDEST_QUESTION}🍷`, WIDEST_QUESTION],
  ])('cuts a longer question %s, and shows it as sent', (_, question, sent) => {
    service.send(question);

    expect(sentQuestion()).toBe(sent);
    expect(messages()[0].content).toBe(sent);
  });

  it('empties a draft that was sent cut short', () => {
    const tooLong = 'a'.repeat(QUESTION_LIMIT + 1);
    chatActions.draft.set(tooLong);

    service.send(tooLong);

    expect(chatActions.draft()).toBe('');
  });

  it.each([
    ['at the limit', 'a'.repeat(ENTRY_LIMIT), ENTRY_LIMIT],
    ['before a character the cut would halve', `${WIDEST_ANSWER}🍷`, ENTRY_LIMIT - 1],
  ])('cuts a longer history entry %s', (_, content, length) => {
    service.send('prima');
    answer(content);

    service.send('seconda');

    expect(sentHistory()[1]).toBe(`assistant: ${content}`.slice(0, length));
  });

  it('leaves out the oldest history that would not fit in one request', () => {
    // Three bytes to the character, so that a few answers already fill a request.
    const wide = '中'.repeat(ENTRY_LIMIT);
    for (let exchange = 1; exchange <= 10; exchange++) {
      service.send(`domanda ${exchange}`);
      answer(wide);
    }

    service.send('ultima');

    const history = sentHistory();
    const bytes = new TextEncoder().encode(JSON.stringify(history)).length;
    expect(bytes).toBeLessThanOrEqual(HISTORY_BYTES);
    // As much of the latest talk as fits, with no gap in it.
    expect(bytes).toBeGreaterThan(HISTORY_BYTES / 2);
    expect(history.slice(-2)).toEqual([
      'user: domanda 10',
      `assistant: ${wide}`.slice(0, ENTRY_LIMIT),
    ]);
  });
});
