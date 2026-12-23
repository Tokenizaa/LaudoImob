# laudo-facil-v2

BaseTécnica — plataforma multiempresa para avaliações imobiliárias (ABNT NBR 14653), vistorias e perícias de engenharia (ABNT NBR 13752). React 19 + Tailwind 4 + Vite frontend, Express API in `server.ts`, Firestore rules in `firestore.rules`/`storage.rules`, deployed to Vercel Functions via `api/[...path].ts`.

## Dev environment
- Node 26 (CI: `node-version 26`); npm 11. No lockfile is committed — first `npm install` generates `package-lock.json`.
- Copy `.env.example` to `.env`; fill `NVIDIA_API_KEY` (required for `/api/ai/*` routes) and `APP_URL`. `.env*` is gitignored; `.env.example` is not.
- Dev server: `npm run dev` (`tsx server.ts`, Express on `PORT`, default 3000).

## Build & test
- `npm run lint` — `tsc --noEmit` (type check only; `eslint.config.js` covers Firestore rules, there is no ESLint script).
- `npm test` — `vitest run` (tests live in `src/__tests__/*.test.ts`).
- `npm run build` — `vite build` → `dist/` (a custom Vite plugin also copies `src/assets/` into `dist/src/assets/`).
- `npm run preview` — `vite preview`.
- `npm run clean` — `rm -rf dist server.js`.
- CI (`.github/workflows/ci.yml`): `npm install --no-audit --no-fund` → `npm run lint` → `npm test` → `npm run build` on push/PR to main/master.

## Conventions
- Tests: vitest, `import { describe, expect, it } from 'vitest'`, file pattern `src/__tests__/*.test.ts`, relative imports (e.g. `../engine/valuationEngine`).
- Alias `@/` resolves to project root (tsconfig `paths` + vite `resolve.alias`).
- UI strings and server error messages in Portuguese (e.g. `'NVIDIA_API_KEY não configurada no ambiente do servidor.'`).
- Commits: short imperative subject, capitalized, no period (git log: "Expose actionable Firebase Google auth errors").
- `src/assets/` images are not bundled — the Vite build plugin copies them to `dist/src/assets/` so `/src/assets/...` URLs work in production; do not remove that plugin.
- `vite.config.ts` server block: `DISABLE_HMR=true` disables Vite HMR and file watching; do not edit that section.

## Pitfalls
- `/api/ai/*` routes throw at request time without `NVIDIA_API_KEY` in `.env`.
- Port 3000 default may already be in use — set `PORT` otherwise.
- `npm run lint` is TypeScript only; it will not catch ESLint problems.
- Vercel bundle `includeFiles` is explicit: `server.ts`, `src/server/**`, `src/engine/**`, `src/types/**`, `firebase-applet-config.json` — other server-side files are not bundled.
- `dist/`, `build/`, `coverage/`, `.env*` are gitignored.
