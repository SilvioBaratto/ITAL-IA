/** Validates src/app.module.ts: the metadata AppModule declares, read without booting the app. */
import 'reflect-metadata';
import { Provider, StandardSchemaSerializerInterceptor } from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AUTH_GUARDS, AUTH_MODULES } from './app.auth';
import { AppModule } from './app.module';

function metadataOf(key: string): unknown[] {
  const value: unknown = Reflect.getMetadata(key, AppModule);
  return Array.isArray(value) ? value : [];
}

function isAppGuardProvider(provider: unknown): boolean {
  return (
    typeof provider === 'object' &&
    provider !== null &&
    'provide' in provider &&
    provider.provide === APP_GUARD
  );
}

describe('AppModule imports', () => {
  it('when imports are read, then the auth variant modules are listed', () => {
    const imported = metadataOf(MODULE_METADATA.IMPORTS);

    expect(imported).toEqual(expect.arrayContaining([...AUTH_MODULES]));
  });
});

describe('AppModule providers', () => {
  it('when global guards are read, then the rate limiter comes first and the auth guards follow', () => {
    const guards = metadataOf(MODULE_METADATA.PROVIDERS).filter(isAppGuardProvider) as Provider[];

    expect(guards).toEqual([{ provide: APP_GUARD, useClass: ThrottlerGuard }, ...AUTH_GUARDS]);
  });

  it('when providers are read, then responses are serialised by the native Standard Schema interceptor', () => {
    expect(metadataOf(MODULE_METADATA.PROVIDERS)).toContainEqual({
      provide: APP_INTERCEPTOR,
      useClass: StandardSchemaSerializerInterceptor,
    });
  });
});
