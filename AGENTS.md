# Laudo Fácil v2 (BaseTécnica)

Single-package React 19 + Tailwind 4 + Vite frontend with an Express API in `server.ts`, deployed to Vercel Functions via `api/[...path].ts`. Multiempresa platform for avaliações imobiliárias (ABNT NBR 14653), vistorias e perícias de engenharia (ABNT NBR 13752). Supabase backend — no Firebase/Firestore.

## Dev environment
- Node 26, npm 11. No lockfile committed; first `npm install` generates `package-lock.json`.
- Copy `.env.example` to `.env`. Required: `NVIDIA_API_KEY` (server `/api/ai/*`), `APP_URL`, `PORT` (default 3000). Supabase keys: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (never prefix the service role key with `VITE_`).
- No `.gitignore` exists — `.env` is merely untracked, not ignored; avoid `git add .env`.
- Dev server: `npm run dev` / `npm start` → `tsx server.ts` (Express + Vite middleware SPA on `PORT`, default 3000). If port 3000 is in use, set `PORT`.
- `DISABLE_HMR=true` disables Vite HMR/file watching in `vite.config.ts` — do not edit that server block.

## Scripts
- `npm run dev` — start Express + Vite dev server.
- `npm run lint` — `tsc --noEmit` (type-check only; no ESLint configured).
- `npm test` — `vitest run`. Tests live in `src/__tests__/*.test.ts`; run one file with `npx vitest run <path>`. Tests mock external services — no live server or `NVIDIA_API_KEY` needed.
- `npm run build` — `vite build` → `dist/`; a Vite plugin copies `src/assets/` → `dist/src/assets/` (do not remove that plugin).
- `npm run preview` — `vite preview`.
- `npm run clean` — `rm -rf dist server.js`.

## Vercel deployment
- Entrypoint: `api/[...path].ts` imports `createApp()` from `../server.ts`; all `/api/*` route there.
- `vercel.json` function config for `api/[...path].ts`: `maxDuration: 60`, `includeFiles` is explicit: `{server.ts,src/server/**/*.ts,src/lib/**/*.ts,src/agents/**/*.ts,src/engine/**/*.ts,src/data/**/*.ts,src/types/**/*.ts}`. Server-side files outside that set are NOT bundled — add new server modules there.
- Routes: `/api/(.*)` → function, then filesystem, then SPA `index.html`.
- `npm run build` runs before production serving (Express serves `dist/`).

## Code & conventions
- Alias `@/` → project root (tsconfig `paths` + vite alias).
- UI strings and server error messages in Portuguese.
- Tests: vitest, `import { describe, expect, it } from 'vitest'`, relative imports (e.g. `../engine/valuationEngine`).
- Commits: short imperative subject, capitalized, no period.

## Pitfalls
- `/api/ai/*` routes throw at request time without `NVIDIA_API_KEY` in `.env` (server uses NVIDIA NIM/nemotron; the README's `GEMINI_API_KEY` mention is stale — do not use Gemini).
- Tests mock the AI router/executor, so `NVIDIA_API_KEY` is not required to run `npm test`.
- `npm run lint` is TypeScript-only (`tsc --noEmit`); it will not catch ESLint problems (no ESLint config).
- No CI workflow exists (no `.github/` directory) and no `firestore.rules`/`storage.rules` or `eslint.config.js` — Firebase was replaced by Supabase; ESLint is not configured.
- `opencode.json` wires local Playwright + Firebase MCP servers; Firebase is unused (project uses Supabase, no Firestore).
