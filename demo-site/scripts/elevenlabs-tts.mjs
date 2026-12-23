import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const TTS_URL = "https://api.elevenlabs.io/v1/text-to-speech";
const OUTPUT_FORMAT = "mp3_44100_128";

export function clipName(sceneId, { text, voiceId, modelId }) {
  const key = `${voiceId}|${modelId}|${text}`;
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 10);
  return `${sceneId}-${hash}.mp3`;
}

export async function synthesizeClip({ apiKey, voiceId, modelId, text, file }) {
  const response = await fetch(
    `${TTS_URL}/${voiceId}?output_format=${OUTPUT_FORMAT}`,
    {
      method: "POST",
      headers: { "xi-api-key": apiKey, "content-type": "application/json" },
      body: JSON.stringify({
        text,
        model_id: modelId,
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
          style: 0,
          use_speaker_boost: true,
        },
      }),
    },
  );
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`ElevenLabs ${response.status}: ${detail}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes);
}
