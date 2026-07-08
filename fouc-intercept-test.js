const { chromium } = require("playwright");

async function testFoucWithCssDelay() {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();

  let holdCssEnabled = false;
  let releaseCss = () => {};
  let cssReleaseGate = Promise.resolve();
  const heldCssUrls = [];

  // Intercept CSS - only hold when enabled
  await page.route(/\.css(\?.*)?$/, async (route) => {
    const url = route.request().url();

    if (
      holdCssEnabled &&
      (url.includes("page-red") || url.includes("client2"))
    ) {
      console.log(`[HOLDING CSS] ${url}`);
      heldCssUrls.push(url);
      await cssReleaseGate;
      console.log(`[RELEASED CSS] ${url}`);
    }

    await route.continue();
  });

  // Record paint states
  await page.addInitScript(() => {
    window.__probePaints = [];
    const sample = () => {
      const el = document.querySelector('[data-testid="page-red"]');
      if (el) {
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        window.__probePaints.push({
          time: Date.now(),
          visible:
            rect.width > 0 && rect.height > 0 && style.display !== "none",
          backgroundColor: style.backgroundColor,
        });
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });

  console.log("1. Navigating to home page (CSS flows normally)...");
  await page.goto("http://localhost:3100/fouc_test");
  await page.waitForLoadState("networkidle");
  console.log("   Home page loaded.");

  // Now enable CSS holding for navigation
  console.log("\n2. Enabling CSS hold for client navigation...");
  cssReleaseGate = new Promise((resolve) => {
    releaseCss = resolve;
  });
  holdCssEnabled = true;

  console.log("3. Clicking Red Page link...");
  page.click('[data-testid="link-red"]').catch(() => {});

  console.log("4. Waiting 3 seconds while CSS would be held (if requested)...");
  await page.waitForTimeout(3000);

  // Check state
  const stateWhileHeld = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="page-red"]');
    if (!el) return { exists: false };
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return {
      exists: true,
      visible: rect.width > 0 && rect.height > 0 && style.display !== "none",
      backgroundColor: style.backgroundColor,
      visiblePaints: window.__probePaints.filter((p) => p.visible).length,
    };
  });

  await page.screenshot({ path: "fouc-intercept-during-hold.png" });

  console.log("\n5. State while CSS held:", stateWhileHeld);
  console.log(`   Held CSS URLs: ${heldCssUrls.length}`);
  heldCssUrls.forEach((url) => console.log(`   - ${url}`));

  if (heldCssUrls.length === 0) {
    console.log(
      "\n>>> NO CSS REQUESTS during navigation - CSS was already preloaded!",
    );
    console.log("   This means FOUC cannot occur because CSS is cached.");
  } else if (stateWhileHeld.exists && stateWhileHeld.visible) {
    if (
      stateWhileHeld.backgroundColor === "rgba(0, 0, 0, 0)" ||
      stateWhileHeld.backgroundColor === "rgb(255, 255, 255)"
    ) {
      console.log(
        "\n>>> FOUC DETECTED! Content visible without proper styling.",
      );
    } else {
      console.log("\n>>> Content visible WITH styling while CSS held.");
    }
  } else if (stateWhileHeld.exists && !stateWhileHeld.visible) {
    console.log("\n>>> FOUC PREVENTED: Content hidden until CSS loads.");
  } else {
    console.log("\n>>> Content not rendered yet.");
  }

  console.log("\n6. Releasing CSS...");
  releaseCss();
  holdCssEnabled = false;
  await page.waitForTimeout(2000);

  await page.screenshot({ path: "fouc-intercept-after-release.png" });

  const finalState = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="page-red"]');
    if (!el) return null;
    const style = window.getComputedStyle(el);
    return { backgroundColor: style.backgroundColor };
  });

  console.log("7. Final state:", finalState);

  await browser.close();
  console.log("\nTest complete!");
}

testFoucWithCssDelay().catch(console.error);
