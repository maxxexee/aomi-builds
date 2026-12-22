import puppeteer from "puppeteer-core";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const URL = process.env.DEMO_URL ?? "http://localhost:4173/aomi-demo/";
const out = (line) => process.stdout.write(`${line}\n`);

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
  defaultViewport: { width: 1440, height: 1600 },
});
const page = await browser.newPage();
page.on("requestfailed", (req) => {
  out(`REQFAIL ${req.url().slice(0, 160)} ${req.failure()?.errorText ?? ""}`);
});
page.on("response", (res) => {
  const url = res.url();
  if (res.status() >= 400 && !url.includes("/api/packages/")) {
    out(`HTTP ${res.status()} ${url.slice(0, 160)}`);
  }
});

await page.goto(URL, { waitUntil: "networkidle2", timeout: 60000 });
await new Promise((resolve) => setTimeout(resolve, 3000));

async function clickByText(text) {
  const handles = await page.$$("button");
  for (const handle of handles) {
    const label = await handle.evaluate((el) => el.innerText.trim());
    if (label.includes(text)) {
      await handle.click();
      return true;
    }
  }
  return false;
}

const PRESET_CASES = [
  ["Allowed: 1.5 USDC", "ALLOW"],
  ["Over per-payment cap: 2.5 USDC", "CapExceeded"],
  ["Unlisted recipient: 1 USDC", "NotAllowlisted"],
  ["Over daily cap: 3.6 spent, then 1.5", "PeriodExhausted"],
];

for (const [label, expected] of PRESET_CASES) {
  const clicked = await clickByText(label);
  await new Promise((resolve) => setTimeout(resolve, 250));
  const result = await page.evaluate(() => {
    const card = document.querySelector(".result");
    return card ? card.innerText.replace(/\s+/g, " ").trim() : "NO RESULT";
  });
  const ok = clicked && result.includes(expected);
  out(`PRESET ${ok ? "PASS" : "FAIL"} "${label}" -> ${result.slice(0, 180)}`);
}

await clickByText("Allowed: 1.5 USDC");
await new Promise((resolve) => setTimeout(resolve, 250));
await page.screenshot({ path: "/tmp/demo-policy-check.png" });

const SKIP_CHAT = process.env.SKIP_CHAT === "1";
const input = SKIP_CHAT
  ? null
  : await page.$('[role="textbox"][contenteditable="true"]');
if (SKIP_CHAT) {
  out("CHAT SKIPPED (SKIP_CHAT=1)");
} else if (!input) {
  out("CHAT FAIL: input not found");
} else {
  await input.click();
  await page.keyboard.type("Pay 1.5 USDC to the merchant. Is it allowed?");
  await page.keyboard.press("Enter");
  let reply = "";
  for (let i = 0; i < 40; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const frame = await page.evaluate(
      () => document.querySelector(".agent-frame")?.innerText ?? "",
    );
    if (frame.includes("ALLOW in the demo") || frame.includes("ALLOW under")) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      reply = await page.evaluate(
        () => document.querySelector(".agent-frame")?.innerText ?? "",
      );
      break;
    }
  }
  out(
    reply
      ? `CHAT PASS: ${reply.replace(/\s+/g, " ").slice(0, 600)}`
      : "CHAT FAIL: no reply in 60s",
  );
  await page.screenshot({ path: "/tmp/demo-chat.png" });
}
await browser.close();
