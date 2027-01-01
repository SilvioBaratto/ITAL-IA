import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { BrowserModule, SafeHtml } from '@angular/platform-browser';
import { MarkdownPipe } from './markdown.pipe';

function htmlOf(result: SafeHtml): string {
  return (result as unknown as { changingThisBreaksApplicationSecurity: string })
    .changingThisBreaksApplicationSecurity;
}

describe('MarkdownPipe', () => {
  let pipe: MarkdownPipe;

  // Parsed rather than matched as text, so that the assertions see what a browser would build. A
  // template keeps every element where it was written and runs none of it.
  function render(markdown: string, messageId = 'msg'): DocumentFragment {
    const template = document.createElement('template');
    template.innerHTML = htmlOf(pipe.transform(markdown, messageId));
    return template.content;
  }

  const citationsIn = (root: DocumentFragment) =>
    Array.from(root.querySelectorAll('button[data-citation]'), (button) =>
      button.getAttribute('data-citation'),
    );

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BrowserModule],
      providers: [provideZonelessChangeDetection(), MarkdownPipe],
    }).compileComponents();
    pipe = TestBed.inject(MarkdownPipe);
  });

  it.each([null, undefined, ''])('returns an empty string for %o', (value) => {
    expect(pipe.transform(value)).toBe('');
  });

  it('renders bold and italic markdown', () => {
    const root = render('**bold** and *italic*');

    expect(root.querySelector('strong')?.textContent).toBe('bold');
    expect(root.querySelector('em')?.textContent).toBe('italic');
  });

  it('keeps accented letters as they were written', () => {
    expect(render('La città di Cormòns [1]').textContent).toContain('La città di Cormòns');
  });

  it('renders a citation as a button', () => {
    const button = render('[1]', 'm').querySelector('sup.citation-ref > button');

    expect(button?.getAttribute('type')).toBe('button');
    expect(button?.getAttribute('data-citation')).toBe('m-1');
    expect(button?.getAttribute('aria-label')).toBe('Fonte 1');
    expect(button?.classList).toContain('citation-link');
    expect(button?.textContent).toBe('[1]');
  });

  it('renders each of several citations, with any number of digits', () => {
    expect(citationsIn(render('[1] e [12]'))).toEqual(['msg-1', 'msg-12']);
  });

  it('uses an empty prefix when no message is named', () => {
    expect(htmlOf(pipe.transform('See [1]'))).toContain('data-citation="-1"');
  });

  it('does not let the message name add markup of its own', () => {
    const root = render('[1]', '"><img src=x onerror=alert(1)>');

    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelectorAll('button')).toHaveLength(1);
  });

  it('keeps a marker inside inline code as text', () => {
    const root = render('`[1]`');

    expect(root.querySelector('code')?.textContent).toBe('[1]');
    expect(citationsIn(root)).toEqual([]);
  });

  it('keeps a marker inside a code block as text', () => {
    const root = render('```\nriga [1]\n```\n\ne [2]');

    expect(root.querySelector('pre')?.textContent).toContain('[1]');
    expect(citationsIn(root)).toEqual(['msg-2']);
  });

  it('ends a fenced code block at its last line', () => {
    const code = render('```\nuno\ndue\n```').querySelector('pre code');

    expect(code?.textContent).toBe('uno\ndue');
  });

  it('puts no button inside the text of a link', () => {
    const root = render('[la fonte [1] del testo](https://a.example)');

    expect(root.querySelector('a')?.textContent).toBe('la fonte [1] del testo');
    expect(citationsIn(root)).toEqual([]);
  });

  it('leaves a marker inside a link title, and the link, intact', () => {
    const root = render('[x](https://a.example "vedi [1]")');
    const link = root.querySelector('a');

    expect(link?.getAttribute('title')).toBe('vedi [1]');
    expect(link?.getAttribute('href')).toBe('https://a.example');
    expect(link?.textContent).toBe('x');
    expect(root.querySelector('button')).toBeNull();
  });

  it('leaves out an image, with the marker in its description', () => {
    const root = render('prima ![foto [2]](https://a.example/x.png) dopo');

    expect(root.querySelector('img, button')).toBeNull();
    expect(root.textContent?.replace(/\s+/g, ' ').trim()).toBe('prima dopo');
  });

  it.each([
    ['a picture', '<picture><source srcset="https://evil.example/a"><img src="x"></picture>'],
    ['a video that starts by itself', '<video autoplay src="https://evil.example/v"></video>'],
    ['audio', '<audio autoplay><source src="https://evil.example/a"></audio>'],
    ['a subtitle track', '<video><track src="https://evil.example/t"></video>'],
    [
      'a table background',
      '<table background="https://evil.example/q"><tr><td>a</td></tr></table>',
    ],
  ])('lets nothing load by itself: %s', (_, markdown) => {
    const root = render(markdown);

    expect(
      root.querySelector('img, picture, source, video, audio, track, [background]'),
    ).toBeNull();
  });

  it.each([
    ['markdown', '[sito](https://a.example)'],
    ['an address on its own', 'https://a.example'],
    ['raw HTML with a target of its own', '<a href="https://a.example" target="_self">sito</a>'],
  ])('opens a link written as %s in a new tab', (_, markdown) => {
    const link = render(markdown).querySelector('a');

    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link?.getAttribute('href')).toBe('https://a.example');
  });

  it('renders each heading one level down, the lowest staying where it is', () => {
    const root = render('# a\n\n## b\n\n#### c\n\n###### d\n\n<h1 align="center">e</h1>');

    expect(
      Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6'), (heading) => [
        heading.localName,
        heading.textContent,
      ]),
    ).toEqual([
      ['h2', 'a'],
      ['h3', 'b'],
      ['h5', 'c'],
      ['h6', 'd'],
      ['h2', 'e'],
    ]);
  });

  describe('with hostile model output', () => {
    const eventHandlersIn = (root: DocumentFragment) =>
      Array.from(root.querySelectorAll('*'))
        .flatMap((element) => element.getAttributeNames())
        .filter((name) => name.startsWith('on'));

    it.each([
      ['a markdown link', '[clicca](javascript:alert(1))'],
      ['raw HTML', '<a href="javascript:alert(1)">clicca</a>'],
      ['raw HTML hiding the scheme', '<a href="jav&#x09;ascript:alert(1)">clicca</a>'],
    ])('defuses a javascript: URL in %s', (_, markdown) => {
      const link = render(markdown).querySelector('a');

      expect(link?.textContent).toBe('clicca');
      expect(link?.protocol).not.toBe('javascript:');
    });

    it('strips event handlers', () => {
      const root = render(
        '<img src="x" onerror="alert(1)">\n\n<div onclick="alert(1)">a</div>\n\n<a href="https://a.example" onmouseover="alert(1)">b</a>',
      );

      expect(root.querySelector('img')).toBeNull();
      expect(root.querySelectorAll('div, a')).toHaveLength(2);
      expect(eventHandlersIn(root)).toEqual([]);
    });

    it('drops scripts and style sheets with their content', () => {
      const root = render('<script>alert(1)</script>\n\n<style>p { display: none }</style>\n\nok');

      expect(root.querySelector('script, style')).toBeNull();
      expect(root.textContent?.trim()).toBe('ok');
    });

    it('drops frames', () => {
      const root = render('<iframe src="https://evil.example"></iframe>');

      expect(root.querySelector('iframe')).toBeNull();
    });

    it('drops a form and its controls', () => {
      const root = render(
        '<form action="https://evil.example"><input type="password" name="password"><button class="citation-link">Accedi</button></form>',
      );

      expect(root.querySelector('form, input, button')).toBeNull();
    });

    // The app's styles are global, the overlay's included: a borrowed class could lay a link over
    // the whole window.
    it('lets the answer borrow no style of the app', () => {
      const root = render(
        '<div class="cdk-overlay-container"><a class="cdk-overlay-backdrop" href="https://evil.example/">x</a></div>\n\n```ts\nx\n```',
      );

      expect(root.querySelector('a')?.textContent).toBe('x');
      expect(root.querySelector('[class]')).toBeNull();
    });

    it('keeps a class that the answer only quotes', () => {
      const root = render('`<p class="x">`');

      expect(root.querySelector('code')?.textContent).toBe('<p class="x">');
    });
  });

  describe('tables', () => {
    it('wraps a table in a scroll container', () => {
      const root = render('|a|\n|-|\n|b|');

      expect(root.querySelector('div.table-scroll > table')).not.toBeNull();
    });

    it('wraps a raw HTML table that has attributes, and nothing after it', () => {
      const root = render('<table border="1"><tr><td>a</td></tr></table>\n\ndopo');

      expect(root.querySelector('div.table-scroll > table[border="1"]')).not.toBeNull();
      expect(root.querySelector('div.table-scroll')?.textContent).not.toContain('dopo');
    });
  });
});
