import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const baseUrl = process.env.BASE_URL ?? "http://127.0.0.1:8787";
const executablePath =
  process.env.BROWSER_EXE ??
  [
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
  ].find((candidate) => existsSync(candidate));

if (!executablePath) {
  console.error("未找到 Edge/Chrome。请设置 BROWSER_EXE 后重试。");
  process.exit(1);
}

mkdirSync("tmp/ui", { recursive: true });
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ["--disable-gpu", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
page.on("pageerror", (error) => errors.push(error.message));

try {
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.locator(".demo-card button").click();
  await page.waitForSelector(".word-report", { timeout: 20_000 });
  const sectionCount = await page.locator(".report-content [data-export-section]").count();
  if (sectionCount !== 6) throw new Error(`预期 6 个章节，实际 ${sectionCount}`);

  await page.locator(".report-end-cta button").click();
  await page.waitForSelector(".preview-window img.long-preview", { timeout: 60_000 });
  const downloadPromise = page.waitForEvent("download", { timeout: 180_000 });
  await page.locator(".export-download-button").click();
  const download = await downloadPromise;
  const target = "tmp/ui/smoke-a4-2x.png";
  await download.saveAs(target);
  const png = readFileSync(target);
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  if (width !== 2480 || height !== 4800) {
    throw new Error(`2× A4 宽长页尺寸异常：${width}×${height}`);
  }
  if (errors.length > 0) throw new Error(`浏览器错误：${errors.join(" | ")}`);
  console.log(
    JSON.stringify(
      { ok: true, sections: sectionCount, export: { width, height, bytes: png.length } },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
