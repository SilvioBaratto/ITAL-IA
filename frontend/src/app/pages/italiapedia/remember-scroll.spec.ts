import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { RememberScrollDirective } from './remember-scroll';

const LEFT_AT = 250;

@Component({ template: '', hostDirectives: [RememberScrollDirective] })
class ListPage {}

@Component({ template: '' })
class ItemPage {}

describe('RememberScrollDirective', () => {
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([
          { path: 'list', component: ListPage },
          { path: 'item', component: ItemPage },
        ]),
        provideLocationMocks(),
      ],
    });
    TestBed.inject(Router).setUpLocationChangeListener();
    harness = await RouterTestingHarness.create('/list');
    harness.routeNativeElement!.scrollTop = LEFT_AT;
    await harness.navigateByUrl('/item');
  });

  it('opens a page that Back returns to where it was left', async () => {
    TestBed.inject(Location).back();

    await vi.waitFor(() => expect(harness.routeNativeElement!.scrollTop).toBe(LEFT_AT));
  });

  it('opens a page that a link leads to at its top', async () => {
    await harness.navigateByUrl('/list');
    await harness.fixture.whenStable();

    expect(harness.routeNativeElement!.scrollTop).toBeFalsy();
  });
});
