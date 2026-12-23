import { ErrorHandler, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { GeolocationService } from '../../services/geolocation.service';
import { ChatContextChipsComponent } from './chat-context-chips';

describe('ChatContextChipsComponent', () => {
  it('reports a position that cannot be had', async () => {
    const refusal = new Error('User denied Geolocation');
    const handleError = vi.fn();
    const geolocation = {
      isAvailable: signal(true),
      isDenied: signal(false),
      hasPosition: signal(false),
      loading: signal(false),
      getCurrentPosition: vi.fn().mockRejectedValue(refusal),
    };
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: ErrorHandler, useValue: { handleError } },
        { provide: GeolocationService, useValue: geolocation },
      ],
    });
    const fixture = TestBed.createComponent(ChatContextChipsComponent);
    fixture.componentRef.setInput('regionName', 'Friuli Venezia Giulia');
    fixture.componentRef.setInput('hasKb', true);
    await fixture.whenStable();

    (fixture.nativeElement as HTMLElement).querySelector('button')!.click();

    await vi.waitFor(() => expect(handleError).toHaveBeenCalledWith(refusal));
  });
});
