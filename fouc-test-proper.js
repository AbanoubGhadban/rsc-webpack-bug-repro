const { chromium } = require("playwright");

const FOUC_PATH = "/fouc_test";
const RED_TEST_ID = "page-red";

async function testFoucOnClientNavigation() {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();

  // Track CSS requests
  const cssRequests = [];
  let holdCss = false;
  let releaseCss = () => {};
  let cssReleaseGate = Promise.resolve();

  // Intercept CSS requests
  await page.route(/\.css(\?.*)?$/, async (route) => {
    const url = route.request().url();
    console.log(`[CSS Request] ${url}`);
    cssRequests.push(url);

    if (holdCss) {
      console.log("[CSS] Holding CSS response...");
      await cssReleaseGate;
      console.log("[CSS] Releasing CSS response");
    }

    await route.continue();
  });

  // Record paint states using requestAnimationFrame
  await page.addInitScript(() => {
    window.__probePaints = [];

    const isVisible = (element, style) => {
      const rect = element.getBoundingClientRect();
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        style.opacity !== "0"
      );
    };

    const sample = () => {
      const element = document.querySelector('[data-testid="page-red"]');
      if (element) {
        const style = window.getComputedStyle(element);
        window.__probePaints.push({
          timestamp: Date.now(),
          visible: isVisible(element, style),
          backgroundColor: style.backgroundColor,
          sentinel: style.getPropertyValue("--fouc-sentinel").trim(),
        });
      }
      window.requestAnimationFrame(sample);
    };

    window.requestAnimationFrame(sample);
  });

  console.log("1. Navigating to FOUC test home page...");
  await page.goto(`http://localhost:3100${FOUC_PATH}`);
  await page.waitForLoadState("networkidle");
  console.log(`   CSS requests so far: ${cssRequests.length}`);

  console.log("2. Taking screenshot of home page...");
  await page.screenshot({ path: "proper-fouc-home.png" });

  // Reset tracking
  cssRequests.length = 0;
  await page.evaluate(() => {
    window.__probePaints = [];
  });

  // Now enable CSS holding for the client navigation
  console.log("3. Enabling CSS hold for client-side navigation...");
  cssReleaseGate = new Promise((resolve) => {
    releaseCss = resolve;
  });
  holdCss = true;

  console.log("4. Clicking on Red Page link...");
  // Click without waiting for navigation to complete
  page.click('[data-testid="link-red"]').catch(() => {});

  // Wait for CSS request and some time for content to potentially render
  console.log("5. Waiting 3 seconds while CSS is held...");
  await page.waitForTimeout(3000);

  // Take a screenshot while CSS is still held
  await page.screenshot({ path: "proper-fouc-during-hold.png" });

  // Check the current state
  const redPageVisible = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="page-red"]');
    if (!el) return { visible: false, exists: false };
    const rect = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return {
      exists: true,
      visible: rect.width > 0 && rect.height > 0 && style.display !== "none",
      backgroundColor: style.backgroundColor,
      sentinel: style.getPropertyValue("--fouc-sentinel").trim(),
    };
  });

  console.log("6. Red page state while CSS held:", redPageVisible);

  if (redPageVisible.exists && redPageVisible.visible) {
    if (redPageVisible.sentinel !== "loaded") {
      console.log(
        ">>> FOUC DETECTED! Red page is visible but CSS not applied.",
      );
      console.log(`   Background: ${redPageVisible.backgroundColor}`);
    } else {
      console.log(
        ">>> No FOUC: CSS was applied before content became visible.",
      );
    }
  } else if (redPageVisible.exists && !redPageVisible.visible) {
    console.log(
      ">>> FOUC PREVENTED: Content exists but is hidden until CSS loads.",
    );
  } else {
    console.log(
      ">>> Red page element not found yet - RSC payload may still be loading.",
    );
  }

  // Check recorded paints
  const paintsWhileHeld = await page.evaluate(() => {
    return window.__probePaints.filter((p) => p.visible);
  });
  console.log(
    `7. Visible paint samples while CSS held: ${paintsWhileHeld.length}`,
  );

  // Release CSS
  console.log("8. Releasing CSS...");
  releaseCss();
  holdCss = false;

  // Wait for everything to settle
  await page.waitForTimeout(2000);

  // Take final screenshot
  await page.screenshot({ path: "proper-fouc-after-release.png" });

  // Final style check
  const finalStyle = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="page-red"]');
    if (!el) return null;
    const style = window.getComputedStyle(el);
    return {
      backgroundColor: style.backgroundColor,
      sentinel: style.getPropertyValue("--fouc-sentinel").trim(),
    };
  });

  console.log("9. Final style after CSS released:", finalStyle);
  console.log(`10. CSS requests during navigation: ${cssRequests.length}`);
  cssRequests.forEach((url) => console.log(`    - ${url}`));

  await browser.close();
  console.log("\nTest complete!");
}

testFoucOnClientNavigation().catch(console.error);
