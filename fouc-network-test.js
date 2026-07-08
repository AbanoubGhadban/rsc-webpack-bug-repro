const { chromium } = require("playwright");

async function testNetworkRequests() {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();

  // Track ALL network requests
  const allRequests = [];
  page.on("request", (request) => {
    allRequests.push({
      url: request.url(),
      type: request.resourceType(),
      time: Date.now(),
    });
  });

  console.log("1. Navigating to FOUC test home page...");
  await page.goto("http://localhost:3100/fouc_test");
  await page.waitForLoadState("networkidle");

  const initialRequestCount = allRequests.length;
  console.log(`   Initial page loaded with ${initialRequestCount} requests`);

  // Log all initial CSS/JS requests
  const initialCssJs = allRequests.filter(
    (r) =>
      r.url.includes(".css") ||
      r.url.includes(".js") ||
      r.url.includes("/packs"),
  );
  console.log("\n   Initial CSS/JS requests:");
  initialCssJs.forEach((r) => console.log(`     - [${r.type}] ${r.url}`));

  // Clear request tracking for navigation
  const navStartIndex = allRequests.length;

  console.log("\n2. Clicking on Red Page link...");
  await page.click('[data-testid="link-red"]');

  // Wait for navigation to complete
  await page.waitForTimeout(3000);
  await page.waitForLoadState("networkidle");

  // Get requests made during navigation
  const navRequests = allRequests.slice(navStartIndex);
  console.log(`\n3. Navigation triggered ${navRequests.length} new requests:`);

  // Group by type
  const byType = {};
  navRequests.forEach((r) => {
    const type = r.type;
    if (!byType[type]) byType[type] = [];
    byType[type].push(r.url);
  });

  Object.entries(byType).forEach(([type, urls]) => {
    console.log(`\n   [${type}] (${urls.length}):`);
    urls.forEach((url) => console.log(`     - ${url}`));
  });

  // Specifically check for CSS
  const cssRequests = navRequests.filter((r) => r.url.includes(".css"));
  console.log(`\n4. CSS requests during navigation: ${cssRequests.length}`);
  if (cssRequests.length > 0) {
    cssRequests.forEach((r) => console.log(`   - ${r.url}`));
  }

  // Check current page state
  const pageState = await page.evaluate(() => {
    const redPage = document.querySelector('[data-testid="page-red"]');
    if (!redPage) return { exists: false };

    const style = window.getComputedStyle(redPage);
    const allStyleSheets = Array.from(document.styleSheets).map(
      (ss) => ss.href || "inline",
    );
    const linkTags = Array.from(
      document.querySelectorAll('link[rel="stylesheet"]'),
    ).map((l) => l.href);

    return {
      exists: true,
      backgroundColor: style.backgroundColor,
      styleSheetCount: document.styleSheets.length,
      styleSheets: allStyleSheets,
      linkTags: linkTags,
    };
  });

  console.log("\n5. Page state after navigation:");
  console.log("   Red page exists:", pageState.exists);
  console.log("   Background color:", pageState.backgroundColor);
  console.log("   StyleSheet count:", pageState.styleSheetCount);
  console.log("   StyleSheets:", pageState.styleSheets);
  console.log("   Link tags:", pageState.linkTags);

  await page.screenshot({ path: "network-test-result.png" });

  await browser.close();
  console.log("\nTest complete!");
}

testNetworkRequests().catch(console.error);
