import { writeFileSync } from "node:fs";
import { join } from "node:path";

export const VIEWPORT = { width: 1440, height: 900 };
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function waitUntil(targetMs) {
  const remaining = targetMs - Date.now();
  if (remaining > 0) await sleep(remaining);
}

export async function glide(ui, x, y, durationMs = 500) {
  const steps = Math.max(6, Math.round(durationMs / 16));
  const from = { ...ui.pos };
  for (let i = 1; i <= steps; i += 1) {
    const p = i / steps;
    const eased = 1 - Math.pow(1 - p, 3);
    await ui.page.mouse.move(
      from.x + (x - from.x) * eased,
      from.y + (y - from.y) * eased,
    );
    await sleep(14);
  }
  ui.pos.x = x;
  ui.pos.y = y;
}

async function scrollTarget(page, selector, offset) {
  return page.evaluate(
    (target, pad) => {
      const el = document.querySelector(target);
      if (!el) return null;
      return Math.max(0, el.getBoundingClientRect().top + window.scrollY + pad);
    },
    selector,
    offset,
  );
}

export async function smoothScroll(ui, selector, offset, durationMs = 800) {
  const y = await scrollTarget(ui.page, selector, offset);
  if (y === null) return;
  await ui.page.evaluate(
    ({ targetY, duration }) =>
      new Promise((resolve) => {
        const startY = window.scrollY;
        const delta = targetY - startY;
        const startAt = performance.now();
        function step(now) {
          const p = Math.min(1, (now - startAt) / duration);
          const eased = 1 - Math.pow(1 - p, 3);
          window.scrollTo(0, startY + delta * eased);
          if (p < 1) requestAnimationFrame(step);
          else resolve();
        }
        requestAnimationFrame(step);
      }),
    { targetY: y, duration: durationMs },
  );
}

async function locateButton(page, text) {
  const handle = await page.evaluateHandle((label) => {
    return (
      [...document.querySelectorAll("button")].find((el) =>
        el.innerText.trim().includes(label),
      ) ?? null
    );
  }, text);
  const element = handle.asElement();
  if (!element) throw new Error(`button not found: ${text}`);
  let box = await element.boundingBox();
  const visible =
    box && box.y > 8 && box.y + box.height < VIEWPORT.height - 120;
  if (!visible) {
    await element.evaluate((el) =>
      el.scrollIntoView({ block: "center", behavior: "smooth" }),
    );
    await sleep(450);
    box = await element.boundingBox();
  }
  if (!box) throw new Error(`button has no box: ${text}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export async function clickButton(ui, text, approachMs = 450) {
  const point = await locateButton(ui.page, text);
  await glide(ui, point.x, point.y, approachMs);
  await sleep(140);
  await ui.page.mouse.click(point.x, point.y);
}

function activityButtons(page) {
  return page.evaluate(() => {
    const frame = document.querySelector(".agent-frame");
    const buttons = [...(frame?.querySelectorAll("button") ?? [])].map((el) => {
      const rect = el.getBoundingClientRect();
      return {
        label: el.getAttribute("aria-label") ?? "",
        visible: rect.width > 0 && rect.height > 0,
        x: Math.round(rect.x + rect.width / 2),
        y: Math.round(rect.y + rect.height / 2),
      };
    });
    return buttons.filter((b) => /^(hide chat activity|close)$/i.test(b.label));
  });
}

export async function dismissActivityPanel(ui) {
  const { page } = ui;
  const button = (await activityButtons(page)).find((b) => b.visible);
  if (!button) return false;
  await glide(ui, button.x, button.y, 500);
  await sleep(120);
  await page.mouse.click(button.x, button.y);
  await sleep(400);
  let open = await page.$('button[aria-label="Hide chat activity"]');
  if (open) {
    await page.evaluate(() => {
      document.querySelector('button[aria-label="Hide chat activity"]')?.click();
    });
    process.stdout.write("activity: closed via DOM click\n");
    await sleep(300);
    open = await page.$('button[aria-label="Hide chat activity"]');
  }
  return !open;
}

export async function waitForReply(ui, timeoutMs) {
  const { page } = ui;
  const deadline = Date.now() + timeoutMs;
  let lastText = "";
  let stableSince = null;
  while (Date.now() < deadline) {
    await sleep(500);
    const state = await page.evaluate(() => {
      const frame = document.querySelector(".agent-frame");
      return {
        text: frame?.innerText ?? "",
        running: Boolean(frame?.querySelector('[aria-label="Working time"]')),
      };
    });
    if (/too many|rate limit|guest session|try again/i.test(state.text)) {
      const snippet = state.text.replace(/\s+/g, " ").slice(0, 200);
      throw new Error(`Aomi guest rate limit hit: ${snippet}`);
    }
    const done =
      !state.running &&
      /Worked (for|it out)/.test(state.text) &&
      /USDC/i.test(state.text);
    const settled = done && state.text === lastText;
    if (!settled) {
      lastText = state.text;
      stableSince = null;
      continue;
    }
    stableSince ??= Date.now();
    if (Date.now() - stableSince > 1500) return state.text;
  }
  const snippet = lastText.replace(/\s+/g, " ").slice(-240);
  throw new Error(`no Aomi verdict within timeout; frame text: ${snippet}`);
}

export async function startScreencast(page, framesDir) {
  const client = await page.createCDPSession();
  const frames = [];
  let firstFrameNodeMs = 0;
  let firstTs = null;
  let resolveFirst;
  const firstFrame = new Promise((resolve) => {
    resolveFirst = resolve;
  });
  client.on("Page.screencastFrame", (event) => {
    if (firstTs === null) {
      firstTs = event.metadata.timestamp;
      firstFrameNodeMs = Date.now();
    }
    const file = `frame_${String(frames.length).padStart(5, "0")}.jpg`;
    writeFileSync(join(framesDir, file), Buffer.from(event.data, "base64"));
    const tsMs = Math.round((event.metadata.timestamp - firstTs) * 1000);
    frames.push({ file, tsMs: Math.max(0, tsMs) });
    if (frames.length === 1) resolveFirst();
    client
      .send("Page.screencastFrameAck", { sessionId: event.sessionId })
      .catch(() => {});
  });
  await client.send("Page.startScreencast", {
    format: "jpeg",
    quality: 88,
    maxWidth: VIEWPORT.width,
    maxHeight: VIEWPORT.height,
    everyNthFrame: 1,
  });
  await Promise.race([
    firstFrame,
    sleep(6000).then(() => {
      throw new Error("no screencast frame received");
    }),
  ]);
  return { client, frames, firstFrameNodeMs };
}
