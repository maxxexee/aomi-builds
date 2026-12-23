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

## Record a narratable demo video

The video uses real Chrome screencast frames at 30 fps, a moving cursor, a step
caption bar, and an ElevenLabs voice track timed to the recording timeline.

1. Add `ELEVENLABS_API_KEY` to the repo `.env`. Optional:
   `ELEVENLABS_VOICE_ID` (default George) and `ELEVENLABS_MODEL_ID`.
2. Generate the narration clips, then record the live page:

```bash
cd demo-site
npm run narrate
npm run record   # writes ../assets/demo-mandate.mp4
```

The narration clips are cached by text hash in `.demo-build/audio/`, so a
re-record does not call the API again. `npm run record` fails if the Aomi chat
hits the guest rate limit, before it encodes the video.

Dry run against the local preview without the chat:

```bash
SKIP_CHAT=1 DEMO_URL=http://localhost:4173/aomi-demo/ OUT_PATH=/tmp/demo.mp4 \
  node scripts/record-demo.mjs
```

Requires `ffmpeg` and Google Chrome. The step captions and narration text live
in `scripts/demo-script.mjs`.

## Deploy

The built `dist/` is pushed to the public repo
`https://github.com/maxxexee/aomi-demo`, and GitHub Pages serves it from the
`main` branch at `/aomi-demo/`. Vite `base` is set to `/aomi-demo/` for that
path.
