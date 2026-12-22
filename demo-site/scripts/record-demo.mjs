import { mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import puppeteer from "puppeteer-core";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const URL = process.env.DEMO_URL ?? "https://maxxexee.github.io/aomi-demo/";
const FRAMES = "/tmp/demo-frames";
const OUT = "/Users/mac/aomi-builds/assets/demo-mandate.mp4";
const out = (line) => process.stdout.write(`${line}\n`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

rmSync(FRAMES, { recursive: true, force: true });
mkdirSync(FRAMES, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars"],
  defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 1 },
});
const page = await browser.newPage();

async function clickByText(text) {
  const handles = await page.$$("button");
  for (const handle of handles) {
    const label = await handle.evaluate((el) => el.innerText.trim());
    if (label.includes(text)) {
      await handle.click();
      return;
    }
  }
  throw new Error(`button not found: ${text}`);
}

async function scrollToSelector(selector) {
  await page.evaluate((target) => {
    const el = document.querySelector(target);
    if (el) {
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 24 });
    }
  }, selector);
}

await page.goto(URL, { waitUntil: "networkidle2", timeout: 60000 });
await page.mouse.move(8, 8);
await sleep(2500);

let recording = true;
let frame = 0;
const capture = (async () => {
  while (recording) {
    const file = `${FRAMES}/frame_${String(frame).padStart(5, "0")}.jpg`;
    await page.screenshot({ path: file, type: "jpeg", quality: 85 });
    frame += 1;
    await sleep(160);
  }
})();

await sleep(3500);
await scrollToSelector(".grid");
await sleep(2200);

const PRESETS = [
  "Allowed: 1.5 USDC",
  "Over per-payment cap: 2.5 USDC",
  "Unlisted recipient: 1 USDC",
];
for (const preset of PRESETS) {
  await clickByText(preset);
  await page.mouse.move(8, 8);
  await sleep(3200);
}

const input = await page.$('[role="textbox"][contenteditable="true"]');
await input.click();
await page.keyboard.type("Pay 1.5 USDC to the merchant. Is it allowed?", {
  delay: 25,
});
await page.keyboard.press("Enter");
await page.mouse.move(8, 8);

for (let i = 0; i < 60; i += 1) {
  await sleep(1000);
  const text = await page.evaluate(
    () => document.querySelector(".agent-frame")?.innerText ?? "",
  );
  if (text.includes("ALLOW in the demo") || text.includes("ALLOW under")) {
    await sleep(5000);
    break;
  }
}
await page.keyboard.press("Escape");
await sleep(3500);
await scrollToSelector(".steps");
await sleep(2500);
await scrollToSelector(".notes");
await sleep(2500);

recording = false;
await capture;
await browser.close();

out(`captured ${frame} frames`);
execFileSync("ffmpeg", [
  "-y",
  "-framerate",
  "5",
  "-i",
  `${FRAMES}/frame_%05d.jpg`,
  "-c:v",
  "libx264",
  "-pix_fmt",
  "yuv420p",
  "-movflags",
  "+faststart",
  OUT,
]);
out(`wrote ${OUT}`);
