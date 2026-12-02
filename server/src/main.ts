import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from './app';
import { readConfig } from './config';

async function main() {
  const config = readConfig();
  const serveClient = __filename.endsWith('.js');
  if (serveClient && !existsSync(resolve(__dirname, '../../client/dist/index.html'))) {
    throw new Error('Run npm run build before starting the compiled app.');
  }
  const app = await createApp(config, serveClient);
  app.enableShutdownHooks();
  try {
    await app.listen(config.port);
  } catch (error) {
    await app.close();
    throw error;
  }
}

void main().catch((error: unknown) => {
  if (error instanceof Error && /^(NODE_ENV |Run npm |Set |PORT |TRUST_PROXY_HOPS |APP_ORIGIN )/.test(error.message)) {
    console.error(error.message);
  } else {
    console.error('Application startup failed. Check port availability and the MongoDB connection.');
  }
  process.exitCode = 1;
});
