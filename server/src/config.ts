export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const environment = env.NODE_ENV ?? 'development';
  if (!['development', 'production', 'test'].includes(environment)) {
    throw new Error('NODE_ENV must be development, production, or test.');
  }

  const production = environment === 'production';
  const mongoUri = env.MONGODB_URI;
  if (!mongoUri || !/^mongodb(?:\+srv)?:\/\//.test(mongoUri)) {
    throw new Error('Set MONGODB_URI to a MongoDB connection string.');
  }

  const sessionSecret = env.SESSION_SECRET;
  if (!sessionSecret || sessionSecret.length < 32 || sessionSecret === 'replace-with-a-generated-secret') {
    throw new Error('Set SESSION_SECRET to a generated secret of at least 32 characters.');
  }

  const origin = URL.parse(env.APP_ORIGIN ?? '');
  if (!origin || origin.origin !== env.APP_ORIGIN || !['http:', 'https:'].includes(origin.protocol)) {
    throw new Error('Set APP_ORIGIN to the public HTTP(S) origin without a trailing slash.');
  }
  if (production && origin.protocol !== 'https:') {
    throw new Error('APP_ORIGIN must use HTTPS in production.');
  }

  const port = Number(env.PORT ?? 3000);
  const trustProxy = Number(env.TRUST_PROXY_HOPS ?? 0);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }
  if (!Number.isInteger(trustProxy) || trustProxy < 0) {
    throw new Error('TRUST_PROXY_HOPS must be a non-negative integer.');
  }

  return { mongoUri, sessionSecret, origin: origin.origin, port, trustProxy, secureCookie: origin.protocol === 'https:' };
}

export type AppConfig = ReturnType<typeof readConfig>;
export const SESSION_COOKIE = 'easygen.sid';
export const SESSION_SECONDS = 8 * 60 * 60;

export function cookieScope(secure: boolean) {
  return { httpOnly: true, sameSite: 'lax' as const, secure, path: '/' };
}
