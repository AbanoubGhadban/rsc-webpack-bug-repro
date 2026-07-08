const { chromium } = require("playwright");

async function testFouc() {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();

  console.log("Navigating to FOUC test page...");
  await page.goto("http://localhost:3100/fouc_test");
  await page.waitForLoadState("networkidle");

  console.log("Taking screenshot of home page...");
  await page.screenshot({ path: "fouc-test-home.png" });

  console.log("Clicking on Red Page link...");

  // Set up a listener to capture screenshots during navigation
  let screenshotCount = 0;
  const captureInterval = setInterval(async () => {
    try {
      screenshotCount++;
      await page.screenshot({ path: `fouc-red-${screenshotCount}.png` });
      console.log(`Captured screenshot ${screenshotCount}`);
    } catch (e) {
      // Ignore errors during rapid screenshots
    }
  }, 100); // Capture every 100ms

  // Click the link to navigate
  await page.click('[data-testid="link-red"]');

  // Wait for a bit to capture the FOUC
  await page.waitForTimeout(3000);

  clearInterval(captureInterval);

  // Take a final screenshot
  await page.screenshot({ path: "fouc-red-final.png" });
  console.log("Final screenshot captured");

  // Check if we can see the red page content
  const redPage = await page.$('[data-testid="page-red"]');
  if (redPage) {
    console.log("Red page component found!");

    // Check computed styles
    const bgColor = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="page-red"]');
      if (!el) return null;
      return window.getComputedStyle(el).backgroundColor;
    });
    console.log("Background color:", bgColor);

    // If the background is transparent or white (default), FOUC is happening
    if (bgColor === "rgba(0, 0, 0, 0)" || bgColor === "rgb(255, 255, 255)") {
      console.log(">>> FOUC DETECTED! Background is unstyled.");
    } else {
      console.log(">>> Styles appear to be applied correctly.");
    }
  } else {
    console.log("Red page component NOT found - still loading?");
  }

  // Wait longer to see if CSS eventually loads
  console.log("Waiting 15 seconds to observe CSS loading...");
  await page.waitForTimeout(15000);

  await page.screenshot({ path: "fouc-red-after-css-delay.png" });
  console.log("Screenshot after CSS delay captured");

  // Check styles again
  const bgColorAfter = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="page-red"]');
    if (!el) return null;
    return window.getComputedStyle(el).backgroundColor;
  });
  console.log("Background color after wait:", bgColorAfter);

  await browser.close();
  console.log("Test complete!");
}

testFouc().catch(console.error);
