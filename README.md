# EasyGen authentication

React and TypeScript frontend with a NestJS API, MongoDB users, and server-side sessions.

## Run locally

Install Node.js 24.x with npm and Docker with the Compose plugin. A local MongoDB 8.0 instance is also compatible.

```sh
npm ci
docker compose up -d mongodb
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copy `.env.example` to `.env` and set `SESSION_SECRET` to the value printed by the command. Keep this file local. The defaults use MongoDB at `127.0.0.1:27017` and Vite at `localhost:5173`.

```sh
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Create an account, sign in, and refresh the welcome page. Sign out and open `/app` directly to confirm it redirects to sign-in.

## Checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

The API tests use `TEST_MONGODB_URI` and create a uniquely named database for each run. They cover validation, normalized duplicates and concurrent signups, password hashing, safe error responses, cookie rotation, and logout. GitHub Actions runs the same commands with a MongoDB service.

## Run the build

Stop the development watcher and set `APP_ORIGIN=http://localhost:3000` in `.env`. Build and start the app.

```sh
npm run build
npm start
```

Visit [http://localhost:3000](http://localhost:3000). Nest serves the built frontend and the API together. The local HTTP smoke test uses `NODE_ENV=development`. For deployment, set `NODE_ENV=production`, set `APP_ORIGIN` to the external HTTPS origin without a trailing slash, and set `TRUST_PROXY_HOPS` to the correct count for a fixed, trusted proxy path. Ensure the proxy overwrites forwarded headers and is the only route to the app. Secure cookies require HTTPS. Configure MongoDB authentication and access controls on deployed infrastructure. Credential throttling is per process. Use shared rate limiting at the ingress if running multiple instances.

## API

Success responses with a user contain `{ "user": { "id": "...", "name": "...", "email": "..." } }`. The browser sends the HTTP-only cookie automatically. Sessions expire after eight hours of inactivity and logout removes the server-side session.

| Endpoint | Input | Success | Common errors |
| --- | --- | --- | --- |
| `POST /api/auth/signup` | JSON `name`, `email`, `password` | `201` with user | `400` invalid fields, `409` duplicate email |
| `POST /api/auth/signin` | JSON `email`, `password` | `200` with user and a session cookie | `400` invalid fields, `401` invalid credentials |
| `GET /api/auth/me` | Session cookie | `200` with user | `401` missing or expired session |
| `POST /api/auth/logout` | Session cookie when signed in | `204` | `500` on session removal failure |

Credential endpoints reject unsupported content types with `415` and excessive requests with `429`. Writes with a foreign browser origin return `403`. Errors include `statusCode` and `message`. Validation can return multiple messages.
