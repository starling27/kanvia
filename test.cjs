const { chromium } = require("playwright-core");
const { pathToFileURL } = require("url");
const path = require("path");
const assert = require("node:assert/strict");
const url = pathToFileURL(
  path.resolve(process.argv[2] || "dist/Kanvia.html"),
).href;
async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      locale: "es-CO",
    });
    page.setDefaultTimeout(3500);
    page.on("pageerror", (e) => console.error(e));
    await page.goto(url);
    await page.waitForSelector(".card");
    const shot = (name) => page.screenshot({ path: name + ".png" });
    await shot("desktop");
    await page.getByTitle("Vista compacta").click();
    await page.waitForTimeout(150);
    await shot("compact");
    await page.getByTitle("Vista normal").click();
    await page.setViewportSize({ width: 390, height: 844 });
    await shot("mobile");
    await page.getByText("Factura #9321", { exact: true }).click();
    await shot("mobilecard");
    await page.setViewportSize({ width: 1366, height: 768 });
    await shot("form");
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
