import * as Sentry from '@sentry/react-native';

import { getAppEnv, getReleaseTag, getSentryDsn } from './env';

let initialized = false;

export function initSentry() {
  if (initialized) return;
  const dsn = getSentryDsn();
  if (!dsn) {
    return;
  }

  Sentry.init({
    dsn,
    environment: getAppEnv(),
    release: getReleaseTag(),
    enableAutoSessionTracking: true,
    tracesSampleRate: getAppEnv() === 'production' ? 0.2 : 1.0,
  });
  initialized = true;
}

export { Sentry };
