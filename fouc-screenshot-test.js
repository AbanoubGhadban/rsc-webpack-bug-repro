const { chromium } = require("playwright");
const fs = require("fs");

async function captureWithScreenshots() {
  const browser = await chromium.launch({ headless: true }); // headless for faster screenshots
  const page = await browser.newPage();

  let releaseCss = () => {};
  const cssReleaseGate = new Promise((resolve) => {
    releaseCss = resolve;
  });

  // Intercept and hold PageRed CSS
  await page.route(/\.css(\?.*)?$/, async (route) => {
    const url = route.request().url();
    if (url.includes("page-red") || url.includes("client2")) {
      console.log(`[HOLDING] ${url}`);
      await cssReleaseGate;
      console.log(`[RELEASED] ${url}`);
    }
    await route.continue();
  });

  console.log("Navigating to Red page with CSS held...");
  page
    .goto("http://localhost:3100/fouc_test/red", {
      waitUntil: "domcontentloaded",
    })
    .catch(() => {});

  // Wait for content to appear
  await page.waitForTimeout(2000);

  // Take screenshot while CSS is held
  await page
    .screenshot({
      path: "FOUC-PROOF-unstyled.png",
      fullPage: true,
      timeout: 5000,
    })
    .catch(() => {
      console.log(
        "Screenshot during hold timed out, trying simpler capture...",
      );
    });

  const beforeState = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="page-red"]');
    return el ? window.getComputedStyle(el).backgroundColor : "not found";
  });
  console.log("Background BEFORE CSS:", beforeState);

  // Release CSS
  releaseCss();
  await page.waitForTimeout(2000);

  // Take screenshot after CSS loads
  await page.screenshot({ path: "FOUC-PROOF-styled.png", fullPage: true });

  const afterState = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="page-red"]');
    return el ? window.getComputedStyle(el).backgroundColor : "not found";
  });
  console.log("Background AFTER CSS:", afterState);

  console.log("\nFOUC Evidence:");
  console.log(`  Before: ${beforeState}`);
  console.log(`  After:  ${afterState}`);

  if (beforeState !== afterState && beforeState === "rgba(0, 0, 0, 0)") {
    console.log(
      "\n>>> FOUC CONFIRMED: Content was visible with no background, then styled after CSS loaded.",
    );
  }

  await browser.close();
}

captureWithScreenshots().catch(console.error);
