const { chromium } = require("playwright");

async function testFoucDirectNavigation() {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();

  let releaseCss = () => {};
  const cssReleaseGate = new Promise((resolve) => {
    releaseCss = resolve;
  });

  const heldCssUrls = [];

  // Intercept and hold PageRed CSS
  await page.route(/\.css(\?.*)?$/, async (route) => {
    const url = route.request().url();

    if (url.includes("page-red") || url.includes("client2")) {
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

  console.log("1. Navigating DIRECTLY to Red page (CSS will be held)...");
  page
    .goto("http://localhost:3100/fouc_test/red", { waitUntil: "commit" })
    .catch(() => {});

  console.log("2. Waiting 3 seconds while CSS is held...");
  await page.waitForTimeout(3000);

  // Check state while CSS held - use evaluate which doesn't wait for fonts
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

  console.log("\n3. State while CSS held:", stateWhileHeld);
  console.log(`   Held CSS URLs: ${heldCssUrls.length}`);

  if (heldCssUrls.length > 0) {
    if (stateWhileHeld.exists && stateWhileHeld.visible) {
      const bgColor = stateWhileHeld.backgroundColor;
      if (bgColor === "rgba(0, 0, 0, 0)" || bgColor === "rgb(255, 255, 255)") {
        console.log(
          "\n>>> FOUC DETECTED! Content visible WITHOUT red background styling.",
        );
        console.log(`    Background color: ${bgColor}`);
      } else if (bgColor === "rgb(255, 240, 240)") {
        console.log(
          "\n>>> NO FOUC: Content has correct red background even with CSS held.",
        );
        console.log("    (CSS might be from another source or inline)");
      } else {
        console.log(`\n>>> Unexpected background: ${bgColor}`);
      }
    } else if (stateWhileHeld.exists && !stateWhileHeld.visible) {
      console.log("\n>>> FOUC PREVENTED: Content hidden until CSS loads.");
    } else {
      console.log("\n>>> Content not yet rendered.");
    }
  }

  console.log("\n4. Releasing CSS...");
  releaseCss();
  await page.waitForTimeout(2000);

  const finalState = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="page-red"]');
    if (!el) return { exists: false };
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return {
      exists: true,
      visible: rect.width > 0 && rect.height > 0,
      backgroundColor: style.backgroundColor,
    };
  });

  console.log("5. Final state after CSS released:", finalState);

  await browser.close();
  console.log("\nTest complete!");
}

testFoucDirectNavigation().catch(console.error);
