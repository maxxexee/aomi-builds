import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { SCENES } from "./demo-script.mjs";
import { encodeDemo } from "./encode-demo.mjs";
import {
  VIEWPORT,
  sleep,
  startScreencast,
} from "./record-browser.mjs";
import { OVERLAY_CSS, installOverlay } from "./record-overlay.mjs";
import { playScene } from "./record-scenes.mjs";

const DEMO_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
const REPO_ROOT = dirname(DEMO_DIR);
const BUILD_DIR = join(DEMO_DIR, ".demo-build");
const FRAMES_DIR = join(BUILD_DIR, "frames");
const AUDIO_DIR = join(BUILD_DIR, "audio");
const CHROME =
  process.env.CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const URL = process.env.DEMO_URL ?? "https://maxxexee.github.io/aomi-demo/";
const OUT = process.env.OUT_PATH ?? join(REPO_ROOT, "assets", "demo-mandate.mp4");
const SKIP_CHAT = process.env.SKIP_CHAT === "1";
const out = (line) => process.stdout.write(`${line}\n`);

function readAudioManifest() {
  const path = join(AUDIO_DIR, "manifest.json");
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, "utf8"));
}

function holdFor(scene, manifest) {
  const clipMs = manifest?.scenes?.[scene.id]?.durationMs ?? 0;
  return Math.max(scene.minHoldMs, clipMs + 900);
}

function selectScenes() {
  if (!SKIP_CHAT) return SCENES;
  return SCENES.filter((scene) => scene.id !== "agent");
}

async function openPage(browser) {
  const page = await browser.newPage();
  page.on("response", (response) => {
    const url = response.url();
    if (response.status() >= 400 && !url.includes("/api/packages/")) {
      out(`HTTP ${response.status()} ${url.slice(0, 140)}`);
    }
  });
  await page.goto(URL, { waitUntil: "networkidle2", timeout: 60000 });
  await page.addStyleTag({ content: OVERLAY_CSS });
  await page.evaluate(installOverlay);
  await page.mouse.move(8, 8);
  await sleep(2000);
  return page;
}

async function playTimeline(page, scenes, manifest) {
  const recorder = await startScreencast(page, FRAMES_DIR);
  const entries = [];
  const ui = { page, pos: { x: 8, y: 8 } };
  for (let i = 0; i < scenes.length; i += 1) {
    const scene = scenes[i];
    const entry = { id: scene.id, startNodeMs: Date.now(), endNodeMs: 0 };
    entries.push(entry);
    await page.evaluate(
      ([kicker, text]) => window.__demoCaption(kicker, text),
      [scene.step, scene.caption],
    );
    await playScene(
      ui,
      scene,
      scenes[i + 1],
      holdFor(scene, manifest),
      entry.startNodeMs,
    );
    entry.endNodeMs = Date.now();
    const seconds = (entry.endNodeMs - entry.startNodeMs) / 1000;
    out(`scene ${scene.id}: ${seconds.toFixed(1)}s`);
  }
  await sleep(500);
  await recorder.client.send("Page.stopScreencast").catch(() => {});
  return { recorder, entries };
}

function buildTimeline(entries, recorder) {
  const frames = recorder.frames;
  if (frames.length < 10) {
    throw new Error(`only ${frames.length} screencast frames captured`);
  }
  const scenes = entries.map((scene) => ({
    id: scene.id,
    startMs: Math.max(0, scene.startNodeMs - recorder.firstFrameNodeMs),
    endMs: Math.max(0, scene.endNodeMs - recorder.firstFrameNodeMs),
  }));
  return { frames, scenes };
}

function launchBrowser() {
  return puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
    ],
    defaultViewport: { ...VIEWPORT, deviceScaleFactor: 1 },
    protocolTimeout: 180000,
  });
}

async function runRecording() {
  rmSync(FRAMES_DIR, { recursive: true, force: true });
  mkdirSync(FRAMES_DIR, { recursive: true });
  const manifest = readAudioManifest();
  if (!manifest) out("warn: no narration manifest, recording a silent video");
  const scenes = selectScenes();
  const browser = await launchBrowser();

  try {
    const page = await openPage(browser);
    const { recorder, entries } = await playTimeline(page, scenes, manifest);
    const timeline = buildTimeline(entries, recorder);
    writeFileSync(
      join(BUILD_DIR, "timeline.json"),
      `${JSON.stringify(timeline.scenes, null, 2)}\n`,
    );
    const result = await encodeDemo({
      framesDir: FRAMES_DIR,
      timeline,
      audioDir: AUDIO_DIR,
      outPath: OUT,
      workDir: BUILD_DIR,
    });
    out(
      `frames: ${timeline.frames.length}, ` +
        `video: ${(result.totalMs / 1000).toFixed(1)}s, ` +
        `audio: ${result.hasAudio ? "yes" : "no"}, wrote ${OUT}`,
    );
  } finally {
    await Promise.race([browser.close().catch(() => {}), sleep(5000)]);
  }
}

runRecording()
  .then(() => process.exit(0))
  .catch((error) => {
    process.stderr.write(`record failed: ${error.message}\n`);
    process.exit(1);
  });
