import react from '@vitejs/plugin-react';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  const envFile = resolve(process.cwd(), '../.env');
  const filePort = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')).PORT : undefined;

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: { '/api': `http://127.0.0.1:${process.env.PORT ?? filePort ?? 3000}` },
    },
  };
});
