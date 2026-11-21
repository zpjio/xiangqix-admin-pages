# XiangqiX Admin (cloud SPA)

Vite + React admin UI for XiangqiX cloud operations.

## Development

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:3000/admin/`. The dev server proxies `/v1` to the local API (`http://127.0.0.1:8080` by default). Override the proxy target with `XQS_API_PROXY` if needed.

`.npmrc` sets `legacy-peer-deps=true` so `npm ci` can install Vite 8 alongside the pinned esbuild. Docker and the ECS deploy script rely on the committed lockfile.

## Production build

```bash
npm run build
```

Output goes to `dist/` with asset URLs under `/admin/` (`base: '/admin/'`). In production, **xiangqix-server** serves this bundle at `/admin`.

## Lint

```bash
npm run lint
```

Runs TypeScript (`tsc --noEmit`).