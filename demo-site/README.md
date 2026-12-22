# Mandate x Aomi demo site

Live page: https://maxxexee.github.io/aomi-demo/

The page has two parts:

1. **Policy check.** Runs `projects/mandate/aomi/src/policy.mjs` in the browser
   against a demo mandate fixture. It shows ALLOW with the `mandate.spend` route,
   or BLOCK with the program error name (`CapExceeded`, `NotAllowlisted`,
   `PeriodExhausted`).
2. **Live Aomi agent.** Embeds `@aomi-labs/widget` with the staging agent
   `maxxexee/mandate-guard` and the `maxxexee/mandate` package.

## Run locally

```bash
cd demo-site
npm install
npm run dev     # http://localhost:5173/aomi-demo/
```

The agent's `allowed_origins` includes `http://localhost:5173` and
`http://localhost:4173` for local checks.

## Build and smoke test

```bash
npm run build
npm run preview  # http://localhost:4173/aomi-demo/
DEMO_URL=http://localhost:4173/aomi-demo/ node scripts/smoke-demo.mjs
```

The smoke test clicks each policy preset and sends one prompt to the live Aomi
agent. It needs a working network and an Aomi guest session. Guest sessions are
rate limited per IP, so do not run it in a tight loop.

## Record a demo video

```bash
node scripts/record-demo.mjs   # writes ../assets/demo-mandate.mp4
```

Requires `ffmpeg` and Google Chrome. It records the live page at 5 frames per
second.

## Deploy

The built `dist/` is pushed to the public repo
`https://github.com/maxxexee/aomi-demo`, and GitHub Pages serves it from the
`main` branch at `/aomi-demo/`. Vite `base` is set to `/aomi-demo/` for that
path.
