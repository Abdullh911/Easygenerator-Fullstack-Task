import 'reflect-metadata';
import {
  ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger, Module, ValidationPipe,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import MongoStore from 'connect-mongo';
import express from 'express';
import type { Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import session from 'express-session';
import helmet from 'helmet';
import { resolve } from 'node:path';
import { AuthModule } from './auth';
import { cookieScope, SESSION_COOKIE, SESSION_SECONDS } from './config';
import type { AppConfig } from './config';

@Catch()
class ApiExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) return;
    const statusCode = error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    if (statusCode >= 500) {
      response.status(statusCode).json({ statusCode, message: 'Internal server error' });
      return;
    }
    const body = (error as HttpException).getResponse();
    response.status(statusCode).json(typeof body === 'string' ? { statusCode, message: body } : body);
  }
}

export async function createApp(config: AppConfig, serveClient = false) {
  const store = MongoStore.create({
    mongoUrl: config.mongoUri,
    ttl: SESSION_SECONDS,
    mongoOptions: { serverSelectionTimeoutMS: 5000 },
  });

  @Module({
    imports: [
      MongooseModule.forRoot(config.mongoUri, {
        autoIndex: false,
        retryAttempts: 1,
        serverSelectionTimeoutMS: 5000,
      }),
      AuthModule.configure(config),
    ],
    providers: [{
      provide: 'SESSION_STORE_LIFECYCLE',
      useValue: { onApplicationShutdown: () => store.close() },
    }],
  })
  class AppModule {}

  await store.collectionP.catch(async (error: unknown) => {
    await store.close().catch(() => undefined);
    throw error;
  });
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    abortOnError: false,
    bodyParser: false,
    logger: ['log', 'warn'],
  }).catch(async (error: unknown) => {
    await store.close().catch(() => undefined);
    throw error;
  });

  app.set('trust proxy', config.trustProxy);
  app.setGlobalPrefix('api');
  app.use(helmet({ strictTransportSecurity: config.secureCookie ? undefined : false }));
  app.use('/api/auth', (request: Request, response: Response, next: express.NextFunction) => {
    response.setHeader('Cache-Control', 'no-store');
    response.on('finish', () => {
      if (response.statusCode >= 500) {
        const route: unknown = request.route?.path;
        const knownRoute = typeof route === 'string' && authRoutes.includes(route) ? route : '/api/auth';
        Logger.warn(`${request.method} ${knownRoute} ${response.statusCode}`, 'Auth');
      }
    });

    const origin = request.get('origin');
    if (request.method === 'POST' && origin && origin !== config.origin) {
      response.status(403).json({ statusCode: 403, message: 'Request origin is not allowed.', error: 'Forbidden' });
      return;
    }
    next();
  });

  const credentialsLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { statusCode: 429, message: 'Too many attempts. Try again in a few minutes.' },
  });
  const router = app.getHttpAdapter().getInstance() as express.Express;
  router.post(['/api/auth/signup', '/api/auth/signin'], credentialsLimiter, (request, response, next) => {
    const contentType = request.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (contentType !== 'application/json') {
      response.status(415).json({ statusCode: 415, message: 'Send the credentials as JSON.' });
      return;
    }
    next();
  });
  const parseJson = express.json({ limit: '8kb' });
  app.use('/api/auth', (request: Request, response: Response, next: express.NextFunction) => {
    parseJson(request, response, (error?: unknown) => {
      const statusCode = typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined;
      if (statusCode === 413) {
        response.status(413).json({ statusCode: 413, message: 'Request body is too large.' });
      } else if (statusCode === 400 || statusCode === 415) {
        response.status(statusCode).json({ statusCode, message: 'Send a valid JSON request body.' });
      } else {
        next(error);
      }
    });
  });
  app.use('/api/auth', session({
    name: SESSION_COOKIE,
    secret: config.sessionSecret,
    store,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { ...cookieScope(config.secureCookie), maxAge: SESSION_SECONDS * 1000 },
  }));

  app.useGlobalPipes(new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    validationError: { target: false, value: false },
  }));
  app.useGlobalFilters(new ApiExceptionFilter());

  if (serveClient) {
    const client = resolve(__dirname, '../../client/dist');
    router.use('/assets', express.static(resolve(client, 'assets'), { immutable: true, maxAge: '1y' }));
    router.get(['/', '/signin', '/signup', '/app'], (_request, response) => {
      response.setHeader('Cache-Control', 'no-cache');
      response.sendFile(resolve(client, 'index.html'));
    });
  }

  try {
    await app.init();
    return app;
  } catch (error) {
    await app.close().catch(() => undefined);
    throw error;
  }
}

const authRoutes = ['/api/auth/signup', '/api/auth/signin', '/api/auth/me', '/api/auth/logout'];
