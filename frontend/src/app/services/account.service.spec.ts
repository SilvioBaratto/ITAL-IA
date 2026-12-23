import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { environment } from '../../environments/environment';
import { AccountService } from './account.service';

const ENDPOINT = `${environment.apiUrl}auth/account`;
const NO_CONTENT = { status: 204, statusText: 'No Content' };
const SERVER_ERROR = { status: 500, statusText: 'Internal Server Error' };

describe('AccountService', () => {
  let service: AccountService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(AccountService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('asks the API to delete the account and completes once it is gone', async () => {
    const deletion = firstValueFrom(service.deleteAccount());

    const pending = httpMock.expectOne(ENDPOINT);
    expect(pending.request.method).toBe('DELETE');
    pending.flush(null, NO_CONTENT);

    await expect(deletion).resolves.toBeNull();
  });

  it('passes a refusal on to the caller', async () => {
    const deletion = firstValueFrom(service.deleteAccount());

    httpMock.expectOne(ENDPOINT).flush('', SERVER_ERROR);

    await expect(deletion).rejects.toMatchObject({ status: SERVER_ERROR.status });
  });
});
