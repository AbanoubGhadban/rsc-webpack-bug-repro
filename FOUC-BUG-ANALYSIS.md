# FOUC (Flash of Unstyled Content) Bug Analysis in React on Rails Pro

**Date:** 2026-07-08  
**Author:** Analysis based on deep code investigation  
**Demo Location:** `~/demos/rsc-fouc-test`

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [What is FOUC?](#what-is-fouc)
3. [Test Results Summary](#test-results-summary)
4. [Architecture Overview](#architecture-overview)
5. [FOUC Prevention Mechanisms](#fouc-prevention-mechanisms)
6. [The Bug: Client-Side Navigation Gap](#the-bug-client-side-navigation-gap)
7. [Code Walkthrough](#code-walkthrough)
8. [Reproduction Steps](#reproduction-steps)
9. [Test Scenarios](#test-scenarios)
10. [Root Cause Analysis](#root-cause-analysis)
11. [Potential Fixes](#potential-fixes)
12. [Related Files](#related-files)

---

## Executive Summary

**FOUC occurs on direct SSR navigation to RSC pages** when CSS loading is delayed. However, **client-side navigation does NOT exhibit FOUC** because CSS is preloaded on initial page load.

| Scenario                | FOUC Occurs?  | Reason                                              |
| ----------------------- | ------------- | --------------------------------------------------- |
| Direct navigation (SSR) | **YES**       | CSS loads separately from HTML, can be delayed      |
| Client-side navigation  | **NO**        | CSS preloaded on initial page, already cached       |
| Initial page load (SSR) | **Protected** | `injectRSCPayload.ts` gates content until CSS loads |

---

## What is FOUC?

**Flash of Unstyled Content (FOUC)** occurs when:

1. HTML content renders and becomes visible to the user
2. CSS styles have not yet loaded or been applied
3. User briefly sees unstyled content (default fonts, no backgrounds, broken layouts)
4. CSS eventually loads and page "jumps" to styled state

In RSC (React Server Components) context:

- Server streams HTML content progressively
- CSS for client components may load separately
- If content reveals before CSS arrives = FOUC

---

## Test Results Summary

### Test 1: Direct Navigation with CSS Delay

```
Background BEFORE CSS: rgba(0, 0, 0, 0)  (transparent = UNSTYLED)
Background AFTER CSS:  rgb(255, 240, 240) (correct red background)

>>> FOUC CONFIRMED
```

### Test 2: Client-Side Navigation

```
CSS requests during navigation: 0
Background color: rgb(255, 240, 240)  (styled - CSS was cached)

>>> NO FOUC (CSS preloaded)
```

### Test 3: Paint Sample Analysis

- **150 paint samples** captured showing visible content with `rgba(0, 0, 0, 0)` background
- Content was visible and interactive while unstyled

---

## Architecture Overview

### Component Structure

```
RSC Page Flow:
┌─────────────────────────────────────────────────────────────┐
│  Rails Controller                                            │
│  └── stream_react_component("PageComponent")                │
│       └── Node Renderer (RSC)                               │
│            └── Flight Payload + HTML Stream                 │
│                 └── Client Component References             │
│                      └── CSS Chunks (separate files)        │
└─────────────────────────────────────────────────────────────┘
```

### File Organization

```
app/javascript/src/
├── PageRed/
│   ├── components/
│   │   ├── PageRedClient.jsx   # 'use client' component
│   │   └── PageRed.css         # Static CSS import
│   └── ror_components/
│       └── PageRed.jsx         # RSC entry point
│
├── PageBlue/
│   ├── components/
│   │   ├── PageBlueClient.jsx
│   │   └── PageBlue.css
│   └── ror_components/
│       └── PageBlue.jsx
│
└── FoucTestRouter/
    ├── components/
    │   └── FoucTestRouter.jsx  # React Router with RSCRoute
    └── ror_components/
        ├── FoucTestRouter.client.jsx  # BrowserRouter wrapper
        └── FoucTestRouter.server.jsx  # StaticRouter wrapper
```

### Bundler Output

```
public/packs-test/
├── js/
│   ├── runtime.js                    # Webpack runtime with CSS loading
│   ├── generated/FoucTestRouter.js   # Router entry
│   ├── client1.chunk.js              # PageBlue JS
│   ├── client2.chunk.js              # PageRed JS
│   └── page-red-styles.chunk.js      # PageRed CSS loader
│
└── css/
    ├── page-red-styles.css           # PageRed styles (separate file)
    ├── page-blue-styles.css          # PageBlue styles (separate file)
    ├── client1.css                   # PageBlue (alternate chunk name)
    └── client2.css                   # PageRed (alternate chunk name)
```

---

## FOUC Prevention Mechanisms

### 1. Server-Side: `injectRSCPayload.ts`

**Location:** `packages/react-on-rails-pro/src/injectRSCPayload.ts`

This is the **primary FOUC prevention mechanism** for SSR streaming.

#### Key Functions:

```typescript
// Lines 263-324: Load CSS mappings from loadable-stats.json
function loadRSCClientChunkStylesheetHrefsByChunkName(): Map<string, string[]>;

// Lines 330-331: Create stylesheet tags with React precedence
function createStylesheetTag(href: string) {
  return `<link rel="stylesheet" href="${href}" data-precedence="rsc-css">`;
}

// Lines 388-409: Extract CSS hrefs from Flight data
function stylesheetTagsForRSCClientChunks(
  flightData: string,
  stylesheetHrefsByChunkName: Map<string, string[]>,
  emittedStylesheetHrefs: Set<string>,
): string;
```

#### Buffer Ordering (Critical for FOUC Prevention):

```typescript
// Lines 1660-1671: Flush order ensures CSS before HTML
// Order: RSC init scripts → CSS stylesheets → HTML → RSC payload scripts

const bufferFlushOrder = [
  rscInitScriptsBuffer, // 1. Initialize RSC
  rscClientStylesheetBuffers, // 2. CSS FIRST
  htmlBuffer, // 3. Then HTML
  rscPayloadScriptsBuffer, // 4. Finally JS
];
```

#### React Suspense Reveal Gating:

```typescript
// Lines 1717-1724: Defer reveal until CSS is ready
const shouldDeferRevealHtml =
  rscPromise &&
  shouldInferRSCClientStylesheets &&
  pendingRSCClientStylesheetInferenceStreams > 0 &&
  includesReactSuspenseRevealScript(gatedHtmlBuffer);
```

### 2. Client-Side Hydration: `ClientSideRenderer.ts`

**Location:** `packages/react-on-rails-pro/src/ClientSideRenderer.ts`

```typescript
// Lines 52-143: Wait for CSS before hydrating
async function waitForGeneratedComponentStylesheets(
  componentName: string,
  componentSpec: Element,
): Promise<void> {
  const stylesheetLinks = document.querySelectorAll('link[rel~="stylesheet"]');
  return Promise.all(stylesheetLinks.map(waitForStylesheet));
}

// Lines 303-307: Render flow waits for CSS
const [componentObj] = await Promise.all([
  ComponentRegistry.getOrWaitForComponent(name),
  waitForGeneratedComponentStylesheets(name, el), // ← CSS wait
]);
```

### 3. React's `data-precedence` Attribute

When stylesheet tags include `data-precedence="rsc-css"`:

- React knows to wait for these styles before revealing content
- Works with React 19's streaming SSR
- Coordinates with Suspense boundaries

### 4. Webpack Runtime CSS Loading

**In `runtime.js`:**

```javascript
// miniCss chunk handler
__webpack_require__.ensureChunkHandlers.miniCss = (chunkId, promises) => {
  if (installedCssChunks[chunkId]) return;

  const cssHref = cssChunks[chunkId];
  if (cssHref) {
    promises.push(loadStylesheet(chunkId)); // Async CSS load
  }
};
```

---

## The Bug: Client-Side Navigation Gap

### What's Protected (SSR Path)

```
Browser Request → Rails → Node Renderer → injectRSCPayload.ts
                                              ↓
                               ┌──────────────────────────┐
                               │ 1. Parse Flight data     │
                               │ 2. Find client chunks    │
                               │ 3. Lookup CSS in stats   │
                               │ 4. Inject <link> tags    │
                               │ 5. THEN send HTML        │
                               └──────────────────────────┘
```

### What's NOT Protected (Client Navigation Path)

```
React Router Link Click → RSCRoute.tsx → getReactServerComponent.client.ts
                               ↓
                    ┌────────────────────────┐
                    │ fetchRSC() via HTTP    │
                    │         ↓              │
                    │ Flight client parses   │
                    │         ↓              │
                    │ __webpack_chunk_load__ │
                    │         ↓              │
                    │ JS + CSS load in       │
                    │ PARALLEL (race!)       │  ← NO FOUC PREVENTION
                    │         ↓              │
                    │ Component renders      │
                    │ (possibly before CSS)  │
                    └────────────────────────┘
```

### Why It Doesn't Show in Our Tests

In our demo, **CSS is preloaded on initial page**:

```
Initial page load:
  ├── page-red-styles.css    ← PRELOADED
  ├── page-blue-styles.css   ← PRELOADED
  └── ... other chunks

Client navigation to /red:
  ├── RSC payload fetch
  └── CSS already in cache! ← No new request needed
```

This is because rspack's runtime **eagerly preloads CSS for all async chunks** that might be needed.

---

## Code Walkthrough

### RSCRoute Component

**File:** `packages/react-on-rails-pro/src/RSCRoute.tsx`

```tsx
// Lines 270-285: RSCRouteContent
function RSCRouteContent({ componentName, componentProps, ssr }) {
  const { getComponent } = useRSC();

  // On client navigation, this fetches new RSC payload
  const componentPromise = getComponent(componentName, componentProps);

  // React.use() suspends until promise resolves
  return React.use(componentPromise);
}
```

**Problem:** No CSS handling here. Delegates entirely to Flight client.

### getReactServerComponent (Client)

**File:** `packages/react-on-rails-pro/src/getReactServerComponent.client.ts`

```typescript
// Lines 219-285: fetchRSC
async function fetchRSC(url, signal) {
  const response = await fetch(url, { signal });
  const stream = response.body;

  // Parse length-prefixed stream
  const parser = new LengthPrefixedStreamParser(stream);

  // Create React element from Flight data
  // NO CSS HANDLING HERE!
  return createFromReadableStream(parser.getFlightStream());
}
```

### React Flight Hints

When Flight server emits client component references:

```javascript
// In react-server-dom-webpack-server
if (css && css.length > 0) {
  emitHint(request, "S", [href, "rsc-css"]); // Stylesheet hint
}
```

Client processes via `preinitStylesheet`:

```javascript
// In react-server-dom-webpack-client
case "S": // Stylesheet
  ReactDOMSharedInternals.d.S(hint[0], hint[1]);
  break;
```

**But:** `preinitStylesheet` only creates `<link rel="preload">`, doesn't block rendering.

---

## Reproduction Steps

### Setup Demo

```bash
# Demo already created at:
cd ~/demos/rsc-fouc-test

# Install and build
npm install
bundle install
RAILS_ENV=test NODE_ENV=test bin/shakapacker-precompile-hook
RAILS_ENV=test NODE_ENV=test bin/shakapacker

# Start servers
RENDERER_PORT=3900 node renderer/node-renderer.js &
REACT_RENDERER_URL=http://localhost:3900 PORT=3100 RAILS_ENV=test bundle exec rails s
```

### Run FOUC Tests

```bash
# Test 1: Direct navigation (shows FOUC)
node fouc-direct-nav-test.js

# Test 2: Client-side navigation (no FOUC - CSS cached)
node fouc-intercept-test.js

# Test 3: Network analysis
node fouc-network-test.js
```

### Manual Verification

1. Open browser to `http://localhost:3100/fouc_test`
2. Open DevTools → Network → Disable cache
3. Enable "Slow 3G" throttling
4. Click "Go to Red Page" link
5. Observe: Content appears styled (CSS was preloaded)

For direct navigation FOUC:

1. Open DevTools → Network → Block `page-red-styles.css`
2. Navigate directly to `http://localhost:3100/fouc_test/red`
3. Observe: Content appears WITHOUT red background
4. Unblock CSS → background appears

---

## Test Scenarios

### Scenario 1: SSR with CSS Delay (FOUC OCCURS)

```javascript
// fouc-direct-nav-test.js
await page.route(/page-red.*\.css/, async (route) => {
  await cssReleaseGate; // Hold CSS
  await route.continue();
});

page.goto("http://localhost:3100/fouc_test/red");
await page.waitForTimeout(3000);

// Result: Content visible with rgba(0,0,0,0) background
// FOUC CONFIRMED
```

### Scenario 2: Client Navigation (NO FOUC)

```javascript
// fouc-intercept-test.js
// Start on home page (CSS preloads)
await page.goto("http://localhost:3100/fouc_test");

// Enable CSS hold for navigation
holdCssEnabled = true;

// Click Red page link
await page.click('[data-testid="link-red"]');

// Result: 0 CSS requests - CSS already cached
// NO FOUC
```

### Scenario 3: Initial Page Load (PROTECTED)

```javascript
// injectRSCPayload.ts handles this
// CSS injected BEFORE HTML in stream
// React's data-precedence gates reveal
// NO FOUC (when working correctly)
```

---

## Root Cause Analysis

### Why FOUC Happens on Direct Navigation

1. **HTML streams before CSS is ready**
   - `injectRSCPayload.ts` injects CSS tags, but browser may not block on them
   - Network latency for CSS > HTML parsing time

2. **React Suspense reveal timing**
   - `$RC()` reveal script may run before CSS loads
   - `data-precedence` should prevent this, but race conditions exist

3. **No synchronous CSS loading**
   - CSS is always async/non-blocking by default
   - `<link rel="stylesheet">` doesn't block rendering without special handling

### Why Client Navigation is Protected (in our case)

1. **Rspack preloads all async chunk CSS**
   - On initial page load, runtime preloads CSS for all chunks
   - Client navigation finds CSS already in browser cache

2. **No new CSS requests needed**
   - `miniCss` handler sees CSS already in `installedCssChunks`
   - Returns immediately without network request

### The Real Gap

If CSS was **NOT preloaded** (e.g., truly lazy-loaded per route):

```
Client navigation → RSC payload → Load client chunk
                                       ↓
                         __webpack_require__.e("client2")
                                       ↓
                         ┌─────────────────────────┐
                         │ Promise.all([           │
                         │   loadScript(js),       │ ← PARALLEL
                         │   loadStylesheet(css)   │ ← RACE!
                         │ ])                      │
                         └─────────────────────────┘
                                       ↓
                         Component renders when JS ready
                         CSS might still be loading = FOUC
```

---

## Potential Fixes

### Fix 1: CSS-First Loading for Client Components

Modify webpack runtime to load CSS before JS:

```javascript
// In miniCss handler
__webpack_require__.ensureChunkHandlers.cssFirst = async (
  chunkId,
  promises,
) => {
  const cssHref = cssChunks[chunkId];
  if (cssHref) {
    await loadStylesheet(chunkId); // Wait for CSS FIRST
  }
  // Then JS loads
};
```

### Fix 2: Client-Side CSS Gating

Add CSS waiting in `getReactServerComponent.client.ts`:

```typescript
async function fetchRSC(url, signal) {
  const response = await fetch(url, { signal });
  const element = await createFromReadableStream(...);

  // NEW: Wait for CSS before returning
  const cssHrefs = extractCssFromFlightData(response);
  await Promise.all(cssHrefs.map(waitForStylesheet));

  return element;
}
```

### Fix 3: Flight Server CSS Hints

Ensure Flight server emits "S" (stylesheet) hints for all client components:

```typescript
// In RSC server rendering
for (const clientRef of clientComponentRefs) {
  const cssFiles = getCssForClientComponent(clientRef);
  for (const css of cssFiles) {
    emitHint("S", [css, "rsc-css"]);
  }
}
```

### Fix 4: React 19 `<link precedence>`

Use React 19's built-in stylesheet coordination:

```tsx
// In client component
import css from "./PageRed.css?url";

function PageRedClient() {
  return (
    <>
      <link rel="stylesheet" href={css} precedence="rsc-css" />
      <div className="page-red-container">...</div>
    </>
  );
}
```

---

## Related Files

### Core FOUC Prevention

| File                                                                | Purpose                          |
| ------------------------------------------------------------------- | -------------------------------- |
| `packages/react-on-rails-pro/src/injectRSCPayload.ts`               | SSR streaming with CSS injection |
| `packages/react-on-rails-pro/src/ClientSideRenderer.ts`             | Client hydration CSS waiting     |
| `packages/react-on-rails-pro/src/RSCRoute.tsx`                      | RSC route component              |
| `packages/react-on-rails-pro/src/getReactServerComponent.client.ts` | Client-side RSC fetching         |

### Bundler Configuration

| File                                   | Purpose                          |
| -------------------------------------- | -------------------------------- |
| `config/rspack/clientWebpackConfig.js` | Client bundle with CSS splitting |
| `config/rspack/commonWebpackConfig.js` | Shared webpack config            |
| `config/shakapacker.yml`               | CSS extraction settings          |

### Test Infrastructure

| File                                                       | Purpose                     |
| ---------------------------------------------------------- | --------------------------- |
| `react_on_rails_pro/spec/dummy/e2e-tests/rsc_fouc.spec.ts` | FOUC E2E tests              |
| `fouc-direct-nav-test.js`                                  | Direct navigation FOUC test |
| `fouc-intercept-test.js`                                   | Client navigation test      |
| `fouc-network-test.js`                                     | Network request analysis    |

### Generated Assets

| File                                           | Purpose                          |
| ---------------------------------------------- | -------------------------------- |
| `public/packs-test/react-client-manifest.json` | Client component → chunk mapping |
| `public/packs-test/loadable-stats.json`        | Chunk → CSS mapping for SSR      |
| `public/packs-test/css/page-red-styles.css`    | PageRed component CSS            |
| `public/packs-test/css/page-blue-styles.css`   | PageBlue component CSS           |

---

## Conclusion

**FOUC is a real issue** in React on Rails Pro, specifically:

1. ✅ **SSR Initial Load**: Protected by `injectRSCPayload.ts` + `data-precedence`
2. ⚠️ **Direct SSR Navigation**: FOUC possible if CSS delayed
3. ✅ **Client Navigation**: Protected by CSS preloading (in current bundler config)

The gap exists in scenarios where:

- CSS is not preloaded
- Network is slow
- CSS and JS race during async chunk loading

The pro dummy's E2E tests verify FOUC protection for SSR streaming, but there's no equivalent test for client-side navigation scenarios where CSS might not be preloaded.
