# How I used AI

Codex and I planned the work together before writing code. I shared the assignment and implementation plan, then asked Codex to explain how it would start. We agreed on an order and a concrete acceptance check for each part. The first milestone was a complete signup-to-sign-out flow with a real MongoDB session that survived a browser refresh. Once we agreed on that plan, I asked Codex to carry the implementation through in one pass with checks at each stage.

## How we implemented and tested it

| Stage | What we built | How we checked it |
| --- | --- | --- |
| Workspace and local setup | Codex scaffolded the npm workspaces, Docker Compose service, and environment template. | A clean dependency install succeeded, and the NestJS app connected to the local MongoDB service. |
| Authentication | Codex implemented the NestJS endpoints, MongoDB user model, password validation and hashing, and server-side sessions. | Six integration tests exercised the real HTTP API and MongoDB. They covered invalid input, concurrent duplicate signup, credential errors, cookie rotation, and session invalidation after logout. |
| Browser flow | Codex connected the React signup, sign-in, and protected account screens. | Chrome checks covered keyboard submission, invalid credentials, sign-in, refresh, direct access to the protected route, and sign-out in the dev and compiled builds. |
| Design iteration | I supplied visual references and feedback on branding, phone layouts, and animation. Codex implemented the revised screens, and ImageGen produced the training booklet. | The compiled app passed the auth flow again. Chrome also checked pause and resume, reduced motion, light and dark rendering, and layouts at 320 px and 390 px. |
| Handoff | Codex drafted the README and configured GitHub Actions. | Lint, TypeScript checks, tests, and the build passed locally. The [README](README.md) documents the setup and API, and the [workflow](.github/workflows/ci.yml) is configured to run those checks on GitHub. |

## Prompts and approaches that worked

- **Ask for a plan with observable outcomes.** Agreeing up front that a session had to survive refresh and become invalid after sign-out gave the API and UI the same acceptance criteria.
- **Use review feedback to narrow the next iteration.** I asked Codex to propose a simple, fast plan for the curved layout and animated artwork before implementing it. We agreed on one illustration, one shared layout, and one CSS loop. That gave the design a clear focus and made the pause and reduced-motion behavior straightforward to test.
- **Turn a reference into a testable interaction.** I brought a reference for the animated auth layout and used it to prompt Codex to make the artwork and form trade places when switching between sign-in and signup. I previewed the result locally. Codex then checked the edge cases in Chrome. The panels reversed correctly on desktop, the form faded while the panels stayed stacked at 320 px and 390 px, keyboard focus moved to the new heading, and reduced motion switched the layout instantly. Those checks passed.

## What changed during review

| Finding | Change and evidence |
| --- | --- |
| An oversized JSON payload initially returned `500`. | The auth middleware now returns `413` with a short message. The MongoDB-backed integration test exercises the real HTTP path and passes. |
| The frontend build read the backend's `NODE_ENV` and included React's development runtime. | Vite now reads only the proxy port from the root environment file. At that point in the project, the uncompressed JavaScript bundle fell from about 502 kB to 288 kB. |
| Form feedback and submission used the same password state, and the first length check normalized the value. | The form now reads the submitted password directly and sends it as entered. The feedback stays in the UI, and NestJS enforces the password policy. |
| Signing out needed to invalidate the session on the server. | The integration test captures the cookie before logout and replays it afterward. The server must return `401`. The suite also verifies session rotation on sign-in and duplicate-email handling under concurrent requests. |

The [integration tests](server/test/auth.test.ts) are part of the repository, so the checks behind these decisions can be rerun.

<details>
<summary>Exact ImageGen prompts</summary>

#### Initial artwork

> Create only an artwork for the right-side panel of a modern, restrained authentication web app. Tall portrait composition. A single remarkably tactile sculpture of concentric folded and ribbed ceramic layers, like a subtly irregular portal or topographic aperture, seen at a slight three-quarter angle. Deep forest green and celadon ceramic, crisp ridges, quiet studio shadows, matte mint-sage seamless backdrop with subtle analog paper texture. Centered sculpture takes about 76% of the width, leave ample negative space around it, upper-left soft studio light. Contemporary design gallery art direction, refined architectural photography. Use sage green and forest green only. No words, letters, interface elements, people, marks, banners or logos.

#### Coral and apricot exploration

> Portrait artwork, 2:3, for the desktop side panel of an approachable workplace training product. One coherent 3D paper sculpture: four oversized, rounded sheets of thick paper folded in flowing arcs to form an open book in motion, sweeping from the lower left towards the upper right. A warm reference palette of bright coral #ff7950, deep burnt orange #db4e31, pale apricot #ffd08a and touches of ivory. Seamless pale apricot studio background, crisp tactile edges, subtle paper grain, soft directional shadows. Sculptural, contemporary editorial product art, lively and refined. Frame the entire silhouette with generous breathing room on all sides, particularly at top and bottom so a cropped square still works. No text, no letters, no logos, no icons, no website or device mockup.

#### Final training booklet

> Create a transparent-background product illustration, a single isolated open workplace-training booklet, seen from a slightly elevated three-quarter view, tipped diagonally up toward the right. Sculptural oversized curved paper folds fan out from one binding like a booklet being opened. Warm ivory main pages, coral and apricot layers and edge details. On the open page show only a few clearly abstract lines and a small simple diagram made of colored geometric shapes, never legible text. Premium editorial 3D paper craft, tactile matte surfaces, warm directional studio light. Entire booklet in frame, tight generous rectangular framing, centered isolated subject, clear transparent background, no floor or cast shadow outside the subject, no branding, no people, no devices and no interface. Landscape 3:2 framing.

</details>
