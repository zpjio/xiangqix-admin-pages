# XiangqiX Admin (cloud SPA)

Vite + React admin UI for XiangqiX cloud operations.

## Development

```bash
npm install
npm run dev
```

`npm run dev` serves the app on port 3000 and proxies `/v1` to the local API (`http://127.0.0.1:8080` by default). Override the proxy target with `XQS_API_PROXY` if needed.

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