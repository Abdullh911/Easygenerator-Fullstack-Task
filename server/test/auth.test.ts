import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { NestExpressApplication } from '@nestjs/platform-express';
import argon2 from 'argon2';
import { createConnection } from 'mongoose';
import type { Connection } from 'mongoose';
import supertest from 'supertest';
import { createApp } from '../src/app';
import { readConfig } from '../src/config';

const origin = 'http://localhost:5173';
const mongoUri = new URL(process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017');
const testDb = `easygen_auth_test_${randomBytes(8).toString('hex')}`;
mongoUri.pathname = `/${testDb}`;
const credentials = { email: 'mira@example.com', password: 'Paper4!x' };
const signup = { ...credentials, email: '  Mira@Example.com  ', name: '  Mira Anand  ' };

let app: NestExpressApplication | undefined;
let database: Connection | undefined;
let http: ReturnType<typeof supertest>;

before(async () => {
  const config = readConfig({
    NODE_ENV: 'test',
    APP_ORIGIN: origin,
    MONGODB_URI: mongoUri.href,
    SESSION_SECRET: randomBytes(32).toString('hex'),
  });
  app = await createApp(config);
  http = supertest(app.getHttpServer());
  database = await createConnection(config.mongoUri, { serverSelectionTimeoutMS: 5000 }).asPromise();
});

after(async () => {
  try {
    await app?.close();
  } finally {
    if (database) {
      try {
        assert.equal(database.name, testDb);
        await database.dropDatabase();
      } finally {
        await database.close();
      }
    }
  }
});

test('signup normalizes email, trims the name, and persists only a hash', async () => {
  const response = await http.post('/api/auth/signup').set('Origin', origin).send(signup)
    .expect('Cache-Control', 'no-store').expect(201);
  assert.deepEqual(response.body, { user: { id: response.body.user.id, name: 'Mira Anand', email: credentials.email } });
  assert.match(response.body.user.id, /^[\da-f]{24}$/);
  assert.equal(response.headers['set-cookie'], undefined);
  const saved = await database!.collection('users').findOne({ email: credentials.email });
  assert.ok(saved);
  assert.match(saved.passwordHash, /^\$argon2id\$/);
  assert.ok(await argon2.verify(saved.passwordHash, credentials.password));
});

test('signup rejects invalid fields and accepts boundary lengths', async () => {
  for (const invalid of [
    { email: 'broken' }, { name: '  Bo ' }, { password: 'Pa3!' }, { password: '1234567!' },
    { password: 'password!' }, { password: 'password4 ' }, { unknown: true },
  ]) {
    const response = await http.post('/api/auth/signup').send({ ...signup, ...invalid }).expect(400);
    assert.equal(response.body.statusCode, 400);
    assert.ok(Array.isArray(response.body.message));
  }
  await http.post('/api/auth/signup').send({ name: 'Ira', email: 'ira@example.com', password: 'éabcde٣!' }).expect(201);
});

test('signup handles duplicate normalized emails, including concurrent requests', async () => {
  await http.post('/api/auth/signup').send(signup).expect(409);
  const race = { ...signup, email: 'race@example.com' };
  const responses = await Promise.all([
    http.post('/api/auth/signup').send(race),
    http.post('/api/auth/signup').send({ ...race, email: '  RACE@EXAMPLE.COM  ' }),
  ]);
  assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 409]);
});

test('rejects foreign origins and non-JSON credentials', async () => {
  await http.post('/api/auth/signup').set('Origin', 'https://foreign.example').send(signup).expect(403);
  await http.post('/api/auth/logout').set('Origin', 'https://foreign.example').expect(403);
  await http.post('/api/auth/signin').type('form').send(credentials).expect(415);
  await http.post('/api/auth/signin').type('json').send('{bad').expect(400);
  await http.post('/api/auth/signin').send({ ...credentials, password: 'x'.repeat(8192) }).expect(413);
});

test('signin uses the same 401 for unknown users and incorrect passwords', async () => {
  const wrong = await http.post('/api/auth/signin').send({ ...credentials, password: 'wrong' }).expect(401);
  const unknown = await http.post('/api/auth/signin').send({ ...credentials, email: 'other@example.com' }).expect(401);
  assert.deepEqual(wrong.body, unknown.body);
  assert.equal(unknown.headers['set-cookie'], undefined);
  await http.post('/api/auth/signin').send({ ...credentials, password: '' }).expect(400);
});

test('signin sets a fresh session cookie and logout invalidates it on the server', async () => {
  const agent = supertest.agent(app!.getHttpServer());
  await agent.get('/api/auth/me').expect(401);
  const first = await agent.post('/api/auth/signin').send({ ...credentials, email: '  MIRA@EXAMPLE.COM  ' }).expect(200);
  const original = first.headers['set-cookie'][0] as string;
  assert.match(original, /^easygen\.sid=/);
  assert.match(original, /HttpOnly/i);
  assert.match(original, /SameSite=Lax/i);
  assert.match(original, /Expires=/i);
  assert.match(original, /Path=\//i);
  const current = await agent.get('/api/auth/me').expect(200).expect('Cache-Control', 'no-store');
  assert.deepEqual(current.body, first.body);

  const second = await agent.post('/api/auth/signin').send(credentials).expect(200);
  const fresh = second.headers['set-cookie'][0] as string;
  assert.notEqual(original.split(';')[0], fresh.split(';')[0]);
  await http.get('/api/auth/me').set('Cookie', original.split(';')[0]).expect(401);

  await agent.post('/api/auth/logout').set('Origin', origin).expect(204);
  await agent.get('/api/auth/me').expect(401);
  await http.get('/api/auth/me').set('Cookie', fresh.split(';')[0]).expect(401);
  await agent.post('/api/auth/logout').expect(204);
});
