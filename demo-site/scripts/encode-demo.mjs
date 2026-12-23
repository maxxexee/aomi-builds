import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FPS = 30;
const VOICE_LEAD_MS = 350;
const TAIL_HOLD_MS = 800;

function run(command, args) {
  try {
    execFileSync(command, args, { stdio: ["ignore", "ignore", "pipe"] });
  } catch (error) {
    const stderr = error.stderr?.toString().slice(-1200) ?? "";
    throw new Error(`${command} failed: ${stderr || error.message}`);
  }
}

function writeConcat({ concatFile, framesDir, frames, totalMs }) {
  const lines = ["ffconcat version 1.0"];
  for (let i = 0; i < frames.length; i += 1) {
    const frame = frames[i];
    const next = frames[i + 1];
    const endMs = next ? next.tsMs : totalMs;
    const path = join(framesDir, frame.file).replaceAll("'", "'\\''");
    lines.push(`file '${path}'`);
    lines.push(`duration ${(Math.max(endMs - frame.tsMs, 1) / 1000).toFixed(4)}`);
  }
  const last = join(framesDir, frames.at(-1).file).replaceAll("'", "'\\''");
  lines.push(`file '${last}'`);
  writeFileSync(concatFile, `${lines.join("\n")}\n`);
}

function collectClips(scenes, audioDir) {
  const manifestPath = join(audioDir, "manifest.json");
  if (!existsSync(manifestPath)) return [];
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const clips = [];
  for (const scene of scenes) {
    const clip = manifest.scenes?.[scene.id];
    if (!clip) continue;
    const file = join(audioDir, clip.file);
    if (!existsSync(file)) continue;
    clips.push({
      file,
      delayMs: Math.max(0, Math.round(scene.startMs + VOICE_LEAD_MS)),
    });
  }
  return clips;
}

function writeNarration({ clips, workDir, totalMs }) {
  const out = join(workDir, "narration.wav");
  const args = ["-y"];
  for (const clip of clips) args.push("-i", clip.file);
  const parts = clips.map((clip, index) => {
    return (
      `[${index}:a]aformat=sample_rates=44100:channel_layouts=stereo,` +
      `adelay=${clip.delayMs}:all=1[a${index}]`
    );
  });
  const labels = clips.map((_, index) => `[a${index}]`).join("");
  const mix =
    clips.length > 1
      ? `${labels}amix=inputs=${clips.length}:duration=longest:normalize=0,apad[a]`
      : `${labels}apad[a]`;
  args.push(
    "-filter_complex",
    `${parts.join(";")};${mix}`,
    "-map",
    "[a]",
    "-t",
    (totalMs / 1000).toFixed(3),
    "-ar",
    "44100",
    out,
  );
  run("ffmpeg", args);
  return out;
}

function videoLengthMs(timeline) {
  const lastSceneEndMs = Math.max(
    0,
    ...timeline.scenes.map((scene) => scene.endMs ?? 0),
  );
  return Math.max(
    timeline.frames.at(-1).tsMs + TAIL_HOLD_MS,
    lastSceneEndMs + 300,
  );
}

export function encodeDemo({ framesDir, timeline, audioDir, outPath, workDir }) {
  if (timeline.frames.length === 0) throw new Error("no frames to encode");
  const concatFile = join(workDir, "frames.ffconcat");
  const totalMs = videoLengthMs(timeline);
  writeConcat({ concatFile, framesDir, frames: timeline.frames, totalMs });
  const clips = collectClips(timeline.scenes, audioDir);
  const narration =
    clips.length > 0 ? writeNarration({ clips, workDir, totalMs }) : null;

  const args = ["-y", "-f", "concat", "-safe", "0", "-i", concatFile];
  if (narration) args.push("-i", narration);
  args.push(
    "-filter_complex",
    `[0:v]fps=${FPS},format=yuv420p[v]`,
    "-map",
    "[v]",
  );
  if (narration) {
    args.push("-map", "1:a", "-c:a", "aac", "-b:a", "160k");
  }
  args.push(
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "20",
    "-movflags",
    "+faststart",
    "-t",
    (totalMs / 1000).toFixed(3),
    outPath,
  );
  run("ffmpeg", args);
  return { totalMs, hasAudio: Boolean(narration) };
}
