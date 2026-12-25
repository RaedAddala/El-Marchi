import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { PlaceholderPage } from './placeholder-page';

describe('PlaceholderPage', () => {
  let fixture: ComponentFixture<PlaceholderPage>;
  let http: HttpTestingController;

  const shownStatus = () =>
    (fixture.nativeElement as HTMLElement)
      .querySelector('[data-testid="api-status"]')
      ?.textContent.trim();

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PlaceholderPage);
    fixture.detectChanges();
  });

  it('shows nothing while the API has not answered', () => {
    http.expectOne('/api/v1/health');

    expect(shownStatus()).toBeUndefined();
  });

  it('shows the status the API reports', async () => {
    http.expectOne('/api/v1/health').flush({ status: 'ok' });
    await fixture.whenStable();

    expect(shownStatus()).toBe('ok');
  });

  it('shows an error when the API fails', async () => {
    http.expectOne('/api/v1/health').flush(null, { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();

    expect(shownStatus()).toBe('error');
  });

  it('shows an error when the answer does not match the contract', async () => {
    http.expectOne('/api/v1/health').flush({ status: 'fine' });
    await fixture.whenStable();

    expect(shownStatus()).toBe('error');
  });
});
