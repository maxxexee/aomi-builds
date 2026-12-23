import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SCENES, VOICE_DEFAULTS } from "./demo-script.mjs";
import { clipName, synthesizeClip } from "./elevenlabs-tts.mjs";

const DEMO_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
const REPO_ROOT = dirname(DEMO_DIR);
const AUDIO_DIR = join(DEMO_DIR, ".demo-build", "audio");
const out = (line) => process.stdout.write(`${line}\n`);

function loadApiKey() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY;
  const envPath = join(REPO_ROOT, ".env");
  if (!existsSync(envPath)) return "";
  process.loadEnvFile(envPath);
  return process.env.ELEVENLABS_API_KEY ?? "";
}

function audioDurationMs(file) {
  const seconds = execFileSync("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=nw=1:nk=1",
    file,
  ])
    .toString()
    .trim();
  return Math.round(Number(seconds) * 1000);
}

const apiKey = loadApiKey();
if (!apiKey) {
  process.stderr.write(
    "Missing ELEVENLABS_API_KEY. Put it in the repo .env or export it, then rerun.\n",
  );
  process.exit(1);
}

const voice = {
  voiceId: process.env.ELEVENLABS_VOICE_ID ?? VOICE_DEFAULTS.voiceId,
  modelId: process.env.ELEVENLABS_MODEL_ID ?? VOICE_DEFAULTS.modelId,
};
mkdirSync(AUDIO_DIR, { recursive: true });

const manifest = { voice, scenes: {} };
for (const scene of SCENES) {
  const name = clipName(scene.id, { text: scene.narration, ...voice });
  const file = join(AUDIO_DIR, name);
  if (!existsSync(file)) {
    await synthesizeClip({
      apiKey,
      ...voice,
      text: scene.narration,
      file,
    });
    out(`tts ${scene.id} -> ${name}`);
  } else {
    out(`tts cached ${scene.id}`);
  }
  manifest.scenes[scene.id] = {
    file: name,
    text: scene.narration,
    durationMs: audioDurationMs(file),
  };
}

writeFileSync(
  join(AUDIO_DIR, "manifest.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
);
for (const [id, clip] of Object.entries(manifest.scenes)) {
  out(`scene ${id}: ${(clip.durationMs / 1000).toFixed(1)}s`);
}
