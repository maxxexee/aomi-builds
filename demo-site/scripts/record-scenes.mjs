import { CHAT_PROMPT } from "./demo-script.mjs";
import {
  clickButton,
  dismissActivityPanel,
  glide,
  sleep,
  smoothScroll,
  waitForReply,
  waitUntil,
} from "./record-browser.mjs";

export async function playIdea(ui, next, holdMs, startedAt) {
  await sleep(400);
  await glide(ui, 430, 250, 900);
  await sleep(700);
  await glide(ui, 900, 360, 1000);
  const scrollAt = Math.max(Date.now() + 200, startedAt + holdMs - 1300);
  await sleep(Math.max(0, scrollAt - Date.now()));
  if (next) await smoothScroll(ui, ".grid", -12, 900);
  await waitUntil(startedAt + holdMs + (next ? 250 : 0));
}

export async function playAllowed(ui, holdMs, startedAt) {
  await sleep(450);
  await clickButton(ui, "Allowed: 1.5 USDC");
  await sleep(300);
  const spot = await ui.page.evaluate(() => {
    const el = document.querySelector(".result");
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return { x: rect.right - 90, y: rect.top + 44 };
  });
  if (spot) await glide(ui, spot.x, spot.y, 650);
  await waitUntil(startedAt + holdMs);
}

export async function playBlocked(ui, holdMs, startedAt) {
  const presets = [
    "Over per-payment cap: 2.5 USDC",
    "Unlisted recipient: 1 USDC",
    "Over daily cap: 3.6 spent, then 1.5",
  ];
  const perPreset = Math.max(2200, Math.floor(holdMs / presets.length));
  for (const preset of presets) {
    await clickButton(ui, preset);
    await sleep(Math.max(700, perPreset - 900));
  }
  await waitUntil(startedAt + holdMs);
}

export async function playAgent(ui, holdMs, startedAt) {
  const { page } = ui;
  await smoothScroll(ui, ".agent-card", -12, 800);
  await sleep(700);
  const input = await page.$('[role="textbox"][contenteditable="true"]');
  if (!input) throw new Error("Aomi chat input not found");
  const box = await input.boundingBox();
  if (!box) throw new Error("Aomi chat input has no box");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await glide(ui, x, y, 800);
  await sleep(200);
  await page.mouse.click(x, y);
  await sleep(250);
  await page.keyboard.type(CHAT_PROMPT, { delay: 26 });
  await sleep(250);
  await page.keyboard.press("Enter");
  process.stdout.write("chat: prompt sent\n");
  let reply = "";
  try {
    reply = await waitForReply(ui, 90000);
  } catch (error) {
    await page.screenshot({ path: "/tmp/demo-chat-fail.png" }).catch(() => {});
    throw error;
  }
  process.stdout.write(
    `chat: verdict: ${reply.replace(/\s+/g, " ").slice(-260)}\n`,
  );
  const dismissed = await dismissActivityPanel(ui);
  if (dismissed) await sleep(800);
  const finishAt = Math.max(Date.now() + 2500, startedAt + holdMs);
  await waitUntil(finishAt);
}

export async function playScene(ui, scene, next, holdMs, startedAt) {
  if (scene.id === "idea") await playIdea(ui, next, holdMs, startedAt);
  else if (scene.id === "allowed") await playAllowed(ui, holdMs, startedAt);
  else if (scene.id === "blocked") await playBlocked(ui, holdMs, startedAt);
  else if (scene.id === "agent") await playAgent(ui, holdMs, startedAt);
}
