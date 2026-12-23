import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, map } from 'rxjs';

import { WindowSizeClass, WindowSizeClassService } from './window-size-class.service';

const FROM_600 = '(min-width: 600px)';
const FROM_840 = '(min-width: 840px)';
const FROM_1200 = '(min-width: 1200px)';
const FROM_1600 = '(min-width: 1600px)';

function setup(initiallyMatching: string[]) {
  let observedQueries: string[] = [];
  const matching$ = new BehaviorSubject(initiallyMatching);
  const toState = (matching: string[]): BreakpointState => ({
    matches: matching.length > 0,
    breakpoints: Object.fromEntries(
      observedQueries.map((query) => [query, matching.includes(query)]),
    ),
  });
  const observer = {
    observe: (queries: string[]) => {
      observedQueries = queries;
      return matching$.pipe(map(toState));
    },
  };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: BreakpointObserver, useValue: observer },
    ],
  });
  const service = TestBed.inject(WindowSizeClassService);

  return {
    service,
    observedQueries: () => observedQueries,
    resize: (matching: string[]) => matching$.next(matching),
  };
}

describe('WindowSizeClassService', () => {
  const cases: [WindowSizeClass, string[]][] = [
    ['compact', []],
    ['medium', [FROM_600]],
    ['expanded', [FROM_600, FROM_840]],
    ['large', [FROM_600, FROM_840, FROM_1200]],
    ['extraLarge', [FROM_600, FROM_840, FROM_1200, FROM_1600]],
  ];

  it.each(cases)('is %s when the matching queries are %j', (sizeClass, matching) => {
    expect(setup(matching).service.current()).toBe(sizeClass);
  });

  it('follows the window across a breakpoint in both directions', () => {
    const { service, resize } = setup([]);

    resize([FROM_600]);
    expect(service.current()).toBe('medium');

    resize([]);
    expect(service.current()).toBe('compact');
  });

  it('asks only for the lower bound of each class', () => {
    const { observedQueries } = setup([]);

    expect([...observedQueries()].sort()).toEqual([FROM_1200, FROM_1600, FROM_600, FROM_840]);
  });
});
