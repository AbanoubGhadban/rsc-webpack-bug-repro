# CSS Fetching, Discovery & FOUC Prevention in React on Rails

**Date:** 2026-07-08  
**Purpose:** Comprehensive reference of all CSS-related code paths in react_on_rails, react-on-rails-pro, and react-on-rails-rsc

---

## Table of Contents

1. [Overview](#overview)
2. [Package Architecture](#package-architecture)
3. [react-on-rails-rsc Package](#react-on-rails-rsc-package)
4. [react-on-rails-pro Package](#react-on-rails-pro-package)
5. [react_on_rails Ruby Gem](#react_on_rails-ruby-gem)
6. [CSS Discovery Flow](#css-discovery-flow)
7. [FOUC Prevention Mechanisms](#fouc-prevention-mechanisms)
8. [Data Structures](#data-structures)
9. [React 19 Integration](#react-19-integration)
10. [Bundler Integration](#bundler-integration)
11. [Appendix: Code Snippets](#appendix-code-snippets)

---

## Overview

React on Rails has a multi-layered approach to CSS handling:

| Layer             | Package              | Responsibility                                         |
| ----------------- | -------------------- | ------------------------------------------------------ |
| Build-time        | `react-on-rails-rsc` | Discover CSS files, build manifests, emit Flight hints |
| Server SSR        | `react-on-rails-pro` | Inject CSS `<link>` tags before HTML streaming         |
| Client Hydration  | `react-on-rails-pro` | Wait for CSS before mounting components                |
| Rails Integration | `react_on_rails` gem | Generate preload links, manage asset paths             |

---

## Package Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                         BUILD TIME                                   │
│  ┌─────────────────────────────────────────────────────────────┐    │
│  │  Webpack/Rspack Build                                        │    │
│  │  ├── RSCWebpackPlugin (react-on-rails-rsc)                  │    │
│  │  │   └── Scans chunks for CSS, builds manifest              │    │
│  │  ├── MiniCssExtractPlugin                                   │    │
│  │  │   └── Extracts CSS to separate files                     │    │
│  │  └── Output:                                                │    │
│  │      ├── react-client-manifest.json  (CSS per module)       │    │
│  │      └── loadable-stats.json         (CSS per chunk)        │    │
│  └─────────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────┐
│                         SERVER RUNTIME                               │
│  ┌─────────────────────────────────────────────────────────────┐    │
│  │  Rails Request                                               │    │
│  │  └── react_on_rails Helper                                  │    │
│  │      ├── Generates preload <link> tags                      │    │
│  │      └── Calls Node Renderer                                │    │
│  │                                                              │    │
│  │  Node Renderer (react-on-rails-pro)                         │    │
│  │  ├── Flight Server (react-on-rails-rsc)                     │    │
│  │  │   └── Emits "S" hints for client component CSS           │    │
│  │  └── injectRSCPayload.ts                                    │    │
│  │      ├── Loads loadable-stats.json                          │    │
│  │      ├── Infers CSS from Flight data                        │    │
│  │      ├── Creates <link data-precedence="rsc-css">           │    │
│  │      └── Flushes CSS BEFORE HTML                            │    │
│  └─────────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────┐
│                         CLIENT RUNTIME                               │
│  ┌─────────────────────────────────────────────────────────────┐    │
│  │  Browser                                                     │    │
│  │  ├── Flight Client (react-on-rails-rsc)                     │    │
│  │  │   └── Processes "S" hints → calls preinitStyle()         │    │
│  │  ├── ClientSideRenderer.ts (react-on-rails-pro)             │    │
│  │  │   └── waitForGeneratedComponentStylesheets()             │    │
│  │  └── Webpack Runtime                                        │    │
│  │      └── miniCss handler for async chunk CSS                │    │
│  └─────────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────────┘
```

---

## react-on-rails-rsc Package

### 1. RSCWebpackPlugin - CSS Manifest Building

**File:** `node_modules/react-on-rails-rsc/dist/webpack/RSCWebpackPlugin.js`

#### CSS Collection (Lines 293-312)

Scans each chunk's files to collect CSS independently of order:

```javascript
for (const chunk of chunkGroup.chunks) {
  for (const file of chunk.files) {
    if (
      file.endsWith(".css") &&
      !file.endsWith(".hot-update.css") &&
      cssPrefix !== null &&
      (this.isServer || !runtimeChunkFiles.has(file))
    ) {
      cssFiles.add(cssPrefix + file);
    }
  }
}
```

**Key behaviors:**

- Excludes `.hot-update.css` files (HMR artifacts)
- Prepends `publicPath` to CSS URLs
- Excludes runtime chunk CSS on client builds (but keeps on server)

#### Manifest Entry Structure (Lines 276-291)

Records CSS in the client manifest for each module:

```javascript
filePathToModuleMetadata[href] = {
  id,
  chunks: chunks.slice(),
  css: Array.from(cssFiles), // CSS array per module
  name: "*",
};
```

#### publicPath Handling (Lines 244-250)

```javascript
let cssPrefix =
  typeof compilation.outputOptions.publicPath === "string" &&
  compilation.outputOptions.publicPath !== "auto"
    ? compilation.outputOptions.publicPath
    : null;
if (cssPrefix && !cssPrefix.endsWith("/")) {
  cssPrefix += "/";
}
```

### 2. Flight Server - CSS Hint Emission

**File:** `node_modules/react-on-rails-rsc/dist/react-server-dom-webpack/cjs/react-server-dom-webpack-server.node.production.js`

#### resolveClientReferenceCSS (Lines 967-978)

Looks up CSS files for a client component from the manifest:

```javascript
function resolveClientReferenceCSS(request, clientReference) {
  var config = request.bundlerConfig;
  config = config.filePathToModuleMetadata || config;
  var modulePath = clientReference.$$id;
  var resolvedModuleData = config[modulePath];
  return resolvedModuleData ? resolvedModuleData.css : null;
}
```

#### emitClientReferenceCSS (Lines 979-987)

Emits "S" (stylesheet) Flight hints:

```javascript
function emitClientReferenceCSS(request, clientReference) {
  var css = resolveClientReferenceCSS(request, clientReference);
  if (css && 0 !== css.length)
    for (var hints = request.hints, i = 0; i < css.length; i++) {
      var href = css[i],
        key = "S|" + href;
      hints.has(key) ||
        (hints.add(key), emitHint(request, "S", [href, "rsc-css"]));
    }
}
```

**Key behaviors:**

- Uses `"rsc-css"` as precedence value
- Deduplicates using `hints` Set with `"S|href"` keys
- Called when rendering client component elements

#### preinitStyle Interception (Lines 293-313)

Intercepts React's `preinitStyle` calls:

```javascript
function preinitStyle(href, precedence, options) {
  if ("string" === typeof href) {
    var request = resolveRequest();
    if (request) {
      var hints = request.hints,
        key = "S|" + href;
      if (hints.has(key)) return;
      hints.add(key);
      return emitHint(request, "S", [href, precedence || 0]);
    }
    previousDispatcher.S(href, precedence, options);
  }
}
```

#### emitHint Serialization (Lines 867-873)

Serializes hints into Flight stream format:

```javascript
function emitHint(request, code, model) {
  model = stringify(model);
  var id = request.nextChunkId++;
  code = "H" + code; // "HS" for stylesheet
  code = id.toString(16) + ":" + code;
  request.completedHintChunks.push(code + model + "\n");
  enqueueFlush(request);
}
```

**Output format:** `0:HS["/packs/css/client1.css","rsc-css"]\n`

### 3. Flight Client - Hint Processing

**File:** `node_modules/react-on-rails-rsc/dist/react-server-dom-webpack/cjs/react-server-dom-webpack-client.browser.development.js`

#### resolveHint (Lines 1535-1573)

Processes incoming "S" hints:

```javascript
function resolveHint(response, code, model) {
  response = parseModel(response, model);
  model = ReactDOMSharedInternals.d;
  switch (code) {
    case "S": // Stylesheet
      "string" === typeof response
        ? model.S(response)
        : model.S(
            response[0],
            0 === response[1] ? void 0 : response[1],
            3 === response.length ? response[2] : void 0,
          );
      break;
  }
}
```

Calls `ReactDOM.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE.d.S()` which is `preinitStyle`.

### 4. Type Definitions

**File:** `node_modules/react-on-rails-rsc/dist/types.d.ts`

```typescript
type ImportManifestEntry = {
  id: string;
  chunks: Array<string>;
  css?: Array<string>; // Optional CSS array per module
  name: string;
  async?: boolean;
};
```

---

## react-on-rails-pro Package

### 1. injectRSCPayload.ts - Server-Side RSC CSS Streaming

**File:** `packages/react-on-rails-pro/src/injectRSCPayload.ts`

#### Constants (Lines 116-123)

```typescript
const RSC_CLIENT_CHUNK_STYLESHEET_PATH = /\/css\/client\d+-[^/]+\.css$/;
const RSC_CLIENT_CHUNK_NAME_WITH_JS_ASSET =
  /"((?:client)\d+)"\s*,\s*"js\/client\d+-[^"]+\.chunk\.js"/g;
const LOADABLE_STATS_FILE_NAME = "loadable-stats.json";
const RSC_CLIENT_STYLESHEET_INFERENCE_TIMEOUT_MS = 100;
```

#### Types (Lines 131-144)

```typescript
type LoadableStats = {
  publicPath?: string;
  assetsByChunkName?: Record<string, string | string[]>;
};

type RSCClientChunkStylesheetHrefsByChunkName = Map<string, string[]>;

type RSCClientChunkStylesheetHrefsLoadState = {
  state: "loading" | "loaded" | "error";
  result: RSCClientChunkStylesheetHrefsByChunkName;
  retryDelayMs: number;
};
```

#### loadRSCClientChunkStylesheetHrefsByChunkName (Lines 263-324)

Reads `loadable-stats.json` and maps chunk names to CSS hrefs:

```typescript
function loadRSCClientChunkStylesheetHrefsByChunkName(): RSCClientChunkStylesheetHrefsByChunkName {
  const loadableStatsPath = resolve(
    moduleDir,
    "public",
    clientBundle,
    LOADABLE_STATS_FILE_NAME,
  );

  const loadableStats = JSON.parse(
    readFileSync(loadableStatsPath, "utf8"),
  ) as LoadableStats;
  const stylesheetHrefsByChunkName: RSCClientChunkStylesheetHrefsByChunkName =
    new Map();

  Object.entries(loadableStats.assetsByChunkName ?? {}).forEach(
    ([chunkName, assets]) => {
      if (!/^client\d+$/.test(chunkName)) return;

      const stylesheetHrefs = (Array.isArray(assets) ? assets : [assets])
        .filter((asset) => typeof asset === "string" && asset.endsWith(".css"))
        .map((asset) => assetHref(asset, loadableStats.publicPath));

      if (stylesheetHrefs.length > 0) {
        stylesheetHrefsByChunkName.set(chunkName, stylesheetHrefs);
      }
    },
  );

  return stylesheetHrefsByChunkName;
}
```

**Retry behavior:** Starts at 100ms, doubles up to 30s max, logs warning on failure.

#### createStylesheetTag (Lines 330-332)

Creates stylesheet tags with React 19 precedence:

```typescript
function createStylesheetTag(href: string) {
  return `<link rel="stylesheet" href="${escapeAttributeValue(href)}" data-precedence="rsc-css">`;
}
```

#### stylesheetTagsForRSCClientChunks (Lines 388-410)

Extracts CSS hrefs from Flight data and generates tags:

```typescript
function stylesheetTagsForRSCClientChunks(
  flightData: string,
  stylesheetHrefsByChunkName: RSCClientChunkStylesheetHrefsByChunkName,
  emittedStylesheetHrefs: Set<string>,
): string {
  const stylesheetTags: string[] = [];

  let match: RegExpExecArray | null;
  while ((match = RSC_CLIENT_CHUNK_NAME_WITH_JS_ASSET.exec(flightData))) {
    const chunkName = match[1];
    const cssHrefs = stylesheetHrefsByChunkName.get(chunkName) ?? [];

    for (const href of cssHrefs) {
      if (!emittedStylesheetHrefs.has(href)) {
        emittedStylesheetHrefs.add(href);
        stylesheetTags.push(createStylesheetTag(href));
      }
    }
  }

  return stylesheetTags.join("");
}
```

#### Preload to Stylesheet Promotion (Lines 1435-1456)

Converts `<link rel="preload" as="style">` to blocking stylesheet:

```typescript
function promoteStylesheetPreloadTag(preloadTag: string): string {
  return preloadTag
    .replace(/\brel=(["'])([^"']*)\1/i, (_, quote, relValue) => {
      const newRel =
        relValue.replace(/\bpreload\b/gi, "").trim() || "stylesheet";
      return `rel=${quote}${newRel}${quote}`;
    })
    .replace(/\s+as=(["'])style\1/gi, "")
    .replace(/>$/, ' data-precedence="rsc-css">');
}
```

#### shouldPromoteStylesheetPreloadTag (Lines 246-249)

```typescript
function shouldPromoteStylesheetPreloadTag(linkTag: string): boolean {
  const hrefMatch = linkTag.match(/\bhref=(["'])([^"']+)\1/i);
  return hrefMatch != null && isRSCClientChunkStylesheetHref(hrefMatch[2]);
}
```

#### isRSCClientChunkStylesheetHref (Lines 238-244)

```typescript
function isRSCClientChunkStylesheetHref(href: string): boolean {
  try {
    return RSC_CLIENT_CHUNK_STYLESHEET_PATH.test(
      new URL(href, "http://x").pathname,
    );
  } catch {
    return false;
  }
}
```

#### Buffer Flush Order (Lines 1786-1802)

Critical for FOUC prevention - CSS flushed before HTML:

```typescript
// 1. RSC initialization scripts FIRST
// 2. RSC client stylesheets SECOND (gates reveal HTML)
// 3. HTML chunks THIRD
// 4. RSC payload scripts LAST

if (rscClientStylesheetBuffers.length > 0) {
  buffers.push(...rscClientStylesheetBuffers);
  rscClientStylesheetBuffers.length = 0;
}
buffers.push(htmlBuffer);
```

#### Reveal HTML Deferral (Lines 1717-1724)

Defers React's `$RC()` reveal scripts until CSS inference completes:

```typescript
const shouldDeferRevealHtml =
  rscPromise &&
  shouldInferRSCClientStylesheets &&
  pendingRSCClientStylesheetInferenceStreams > 0 &&
  includesReactSuspenseRevealScript(gatedHtmlBuffer);
```

### 2. ClientSideRenderer.ts - Client-Side FOUC Prevention

**File:** `packages/react-on-rails-pro/src/ClientSideRenderer.ts`

#### Constants (Lines 49-50)

```typescript
const GENERATED_STYLESHEET_HREFS_ATTRIBUTE = "data-generated-stylesheet-hrefs";
const STYLESHEET_LOAD_TIMEOUT_MS = 10_000;
```

#### normalizeStylesheetHref (Lines 52-58)

```typescript
function normalizeStylesheetHref(href: string): string {
  try {
    return new URL(href, document.baseURI).href;
  } catch {
    return href;
  }
}
```

#### generatedStylesheetMatchesComponent (Lines 67-80)

```typescript
function generatedStylesheetMatchesComponent(
  link: HTMLLinkElement,
  componentName: string,
  explicitHrefs: string[],
): boolean {
  if (
    explicitHrefs.some((href) => generatedStylesheetHrefMatches(link, href))
  ) {
    return true;
  }

  const linkPathname = new URL(link.href).pathname;
  return (
    linkPathname.includes(`/generated/${componentName}-`) ||
    linkPathname.includes(`/generated/${componentName}.`)
  );
}
```

#### generatedStylesheetHrefsForComponent (Lines 82-98)

Extracts CSS hrefs from data attribute:

```typescript
function generatedStylesheetHrefsForComponent(
  componentSpec: Element,
): string[] {
  const attr = componentSpec.getAttribute(GENERATED_STYLESHEET_HREFS_ATTRIBUTE);
  if (!attr) return [];

  try {
    const parsed = JSON.parse(attr);
    return Array.isArray(parsed)
      ? parsed.filter((h) => typeof h === "string")
      : [];
  } catch {
    return [];
  }
}
```

#### stylesheetAlreadyLoaded (Lines 100-104)

```typescript
function stylesheetAlreadyLoaded(link: HTMLLinkElement): boolean {
  if (link.sheet) return true;
  return Array.from(document.styleSheets).some(
    (sheet) => sheet.href && generatedStylesheetHrefMatches(link, sheet.href),
  );
}
```

#### waitForStylesheet (Lines 106-129)

Promise-based stylesheet load waiting with timeout:

```typescript
function waitForStylesheet(link: HTMLLinkElement): Promise<void> {
  if (stylesheetAlreadyLoaded(link)) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      link.removeEventListener("load", onLoad);
      link.removeEventListener("error", onError);
      resolve(); // Fail open after timeout
    }, STYLESHEET_LOAD_TIMEOUT_MS);

    const onLoad = () => {
      clearTimeout(timeout);
      resolve();
    };

    const onError = () => {
      clearTimeout(timeout);
      resolve(); // Fail open on error
    };

    link.addEventListener("load", onLoad);
    link.addEventListener("error", onError);
  });
}
```

#### waitForGeneratedComponentStylesheets (Lines 131-143)

Main entry point for FOUC prevention:

```typescript
function waitForGeneratedComponentStylesheets(
  componentName: string,
  componentSpec: Element,
): Promise<void> {
  const generatedStylesheetHrefs =
    generatedStylesheetHrefsForComponent(componentSpec);
  const stylesheetLinks = Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"][href]'),
  ).filter((link) =>
    generatedStylesheetMatchesComponent(
      link,
      componentName,
      generatedStylesheetHrefs,
    ),
  );

  if (stylesheetLinks.length === 0) {
    return Promise.resolve();
  }

  return Promise.all(stylesheetLinks.map(waitForStylesheet)).then(
    () => undefined,
  );
}
```

#### Integration in Render (Line 306)

```typescript
const [componentObj] = await Promise.all([
  ComponentRegistry.getOrWaitForComponent(name),
  waitForGeneratedComponentStylesheets(name, el), // CSS wait
]);
```

---

## react_on_rails Ruby Gem

### 1. helper.rb - Preload Link Generation

**File:** `lib/react_on_rails/helper.rb`

#### append_stylesheet_pack_tag (Line 454)

Appends stylesheet pack tags for generated components.

#### react_on_rails_preload_links (Lines 249-258)

Generates preload link tags for components.

#### preload_sources_for_stylesheet_pack (Lines 543-547)

```ruby
def preload_sources_for_stylesheet_pack(pack_name)
  return [] unless ReactOnRails.configuration.preload_links
  return [] unless shakapacker_version_6_or_later?

  Shakapacker.manifest.lookup(pack_name, type: :stylesheet).then do |path|
    path ? preload_source_from_manifest(path, as: 'style') : []
  end
end
```

#### preload_link_for_stylesheet_source (Lines 595-596)

```ruby
def preload_link_for_stylesheet_source(source, href:)
  tag.link(**preload_link_attributes(source, href:).merge(rel: "preload", as: "style"))
end
```

### 2. pro_helper.rb - Generated Stylesheet Hrefs

**File:** `lib/react_on_rails/pro_helper.rb`

#### generated_stylesheet_hrefs_json (Lines 50-58)

```ruby
def generated_stylesheet_hrefs_json(render_options)
  return unless ReactOnRails::Utils.react_on_rails_pro?
  return unless render_options.auto_load_bundle

  pack_name = "generated/#{render_options.react_component_name}"
  sources = preload_sources_for_stylesheet_pack(pack_name)
  hrefs = unique_preload_sources_by_href(sources).map { |source| source.fetch(:href) }
  hrefs.to_json if hrefs.present?
end
```

#### data-generated-stylesheet-hrefs Attribute (Lines 24-25)

Added to component script tags to pass CSS hrefs to client.

### 3. font_helper.rb - Font CSS Generation

**File:** `lib/react_on_rails/font_helper.rb`

#### react_on_rails_font_face (Lines 72-78)

```ruby
def react_on_rails_font_face(font_spec, inline_font_face: true)
  preloads = preload_link(font_spec)
  face = font_face_rule(font_spec)
  fallback = fallback_font_face_rule(font_spec) if font_spec[:fallback]

  safe_join([preloads, tag.style(safe_join([face, fallback].compact))].compact)
end
```

#### preload_link (Lines 119-121)

```ruby
def preload_link(font_spec)
  tag.link(rel: 'preload', href: font_spec[:src], as: 'font', type: font_mime_type(font_spec), crossorigin: 'anonymous')
end
```

#### font_face_rule (Lines 123-135)

Generates `@font-face` CSS with `font-display: swap`.

---

## CSS Discovery Flow

### Build Time

```
1. Webpack/Rspack compiles source files
   └── MiniCssExtractPlugin extracts CSS to separate files

2. RSCWebpackPlugin runs
   ├── Scans each chunk for CSS files
   ├── Maps module IDs to CSS arrays
   └── Outputs:
       ├── react-client-manifest.json (module → CSS mapping)
       └── loadable-stats.json (chunk → CSS mapping)
```

### Server Runtime (SSR)

```
1. Rails receives request
   └── react_on_rails helper generates preload <link> tags

2. Node Renderer starts
   ├── Flight Server renders RSC tree
   │   ├── For each client component:
   │   │   ├── Lookup CSS in react-client-manifest.json
   │   │   └── Emit "S" hint: ["css/clientN.css", "rsc-css"]
   │   └── Serialize hints to Flight stream
   │
   └── injectRSCPayload.ts processes stream
       ├── Load CSS mapping from loadable-stats.json
       ├── Parse Flight data for client chunk references
       ├── Generate <link data-precedence="rsc-css"> tags
       ├── Promote <link rel="preload" as="style"> to stylesheet
       └── Flush: CSS → HTML → JS (in order)
```

### Client Runtime

```
1. Browser receives HTML
   ├── Parses <link data-precedence="rsc-css"> tags
   ├── Downloads CSS before revealing Suspense content
   └── React 19 coordinates stylesheet loading

2. Client hydration starts
   ├── ClientSideRenderer.ts
   │   ├── Reads data-generated-stylesheet-hrefs from DOM
   │   ├── Finds matching <link> elements
   │   └── Waits for all to load (10s timeout)
   │
   └── Component renders after CSS ready
```

---

## FOUC Prevention Mechanisms

### Mechanism 1: Server-Side CSS Injection (SSR)

**Location:** `injectRSCPayload.ts`

| Step | Action                     | Purpose                                       |
| ---- | -------------------------- | --------------------------------------------- |
| 1    | Load `loadable-stats.json` | Map chunk names to CSS files                  |
| 2    | Parse Flight data          | Find client component references              |
| 3    | Generate `<link>` tags     | Create stylesheet tags with `data-precedence` |
| 4    | Flush CSS before HTML      | Ensure CSS loads before content visible       |
| 5    | Defer `$RC()` scripts      | Gate Suspense reveals until CSS ready         |

### Mechanism 2: Client-Side Stylesheet Waiting (Hydration)

**Location:** `ClientSideRenderer.ts`

| Step | Action                                 | Purpose                      |
| ---- | -------------------------------------- | ---------------------------- |
| 1    | Read `data-generated-stylesheet-hrefs` | Get expected CSS hrefs       |
| 2    | Query `link[rel~="stylesheet"]`        | Find stylesheet elements     |
| 3    | Filter by component name               | Match hrefs or path patterns |
| 4    | Wait for `load`/`error` events         | Block until CSS loaded       |
| 5    | 10 second timeout                      | Fail open if stuck           |

### Mechanism 3: React 19 data-precedence

**Location:** Flight stream + React DOM

| Step | Action                         | Purpose                      |
| ---- | ------------------------------ | ---------------------------- |
| 1    | Flight emits "S" hints         | Signal CSS dependencies      |
| 2    | Client calls `preinitStyle()`  | Insert `<link>` tags         |
| 3    | React tracks `data-precedence` | Coordinate loading order     |
| 4    | Suspense boundary waits        | Don't reveal until CSS ready |

### Mechanism 4: Webpack Runtime CSS Loading

**Location:** Runtime chunk `miniCss` handler

| Step | Action                             | Purpose             |
| ---- | ---------------------------------- | ------------------- |
| 1    | `__webpack_require__.e()` called   | Load async chunk    |
| 2    | `ensureChunkHandlers.miniCss` runs | Check for chunk CSS |
| 3    | `loadStylesheet()` adds promise    | Wait for CSS        |
| 4    | Chunk ready when CSS + JS loaded   | Parallel loading    |

---

## Data Structures

### react-client-manifest.json

```json
{
  "file:///path/to/PageRedClient.jsx": {
    "id": "client2",
    "chunks": ["client2.chunk.js"],
    "css": ["css/client2.css", "css/page-red-styles.css"],
    "name": "*"
  }
}
```

### loadable-stats.json

```json
{
  "publicPath": "/packs/",
  "assetsByChunkName": {
    "client1": ["js/client1.chunk.js", "css/client1.css"],
    "client2": ["js/client2.chunk.js", "css/client2.css"],
    "page-red-styles": ["css/page-red-styles.css"]
  }
}
```

### Flight Stream "S" Hint

```
0:HS["/packs/css/client2.css","rsc-css"]
```

Format: `{id}:HS[{href},{precedence}]\n`

### data-generated-stylesheet-hrefs Attribute

```html
<script
  type="application/json"
  data-generated-stylesheet-hrefs='["/packs/css/generated/PageRed.css"]'
>
  ...
</script>
```

---

## React 19 Integration

### data-precedence Attribute

React 19 uses `data-precedence` to coordinate stylesheet loading:

```html
<link
  rel="stylesheet"
  href="/packs/css/client1.css"
  data-precedence="rsc-css"
/>
```

**How it works:**

1. React tracks stylesheets with `data-precedence`
2. Suspense boundaries wait for stylesheets to load
3. `precedence` value determines order (lexicographic)
4. `"rsc-css"` ensures RSC stylesheets load before content

### preinitStyle API

```typescript
ReactDOM.preinitStyle(href, { precedence: "rsc-css" });
```

Called by Flight client when processing "S" hints. Creates `<link>` tag with `data-precedence`.

### Suspense Reveal Coordination

React's `$RC()` function (Suspense reveal) checks for pending stylesheets:

```javascript
// In React's runtime
function revealSuspense(suspenseId) {
  const stylesheets = pendingStylesheetsForBoundary(suspenseId);
  if (stylesheets.length > 0) {
    return; // Wait for CSS
  }
  // Reveal content
}
```

---

## Bundler Integration

### MiniCssExtractPlugin Configuration

```javascript
// webpack.config.js
const MiniCssExtractPlugin = require("mini-css-extract-plugin");

module.exports = {
  plugins: [
    new MiniCssExtractPlugin({
      filename: "css/[name].css",
      chunkFilename: "css/[name].css",
    }),
  ],
  module: {
    rules: [
      {
        test: /\.css$/,
        use: [MiniCssExtractPlugin.loader, "css-loader"],
      },
    ],
  },
};
```

### RSCWebpackPlugin Configuration

```javascript
const { RSCWebpackPlugin } = require("react-on-rails-rsc/WebpackPlugin");

module.exports = {
  plugins: [
    new RSCWebpackPlugin({
      isServer: false,
      clientReferences: [
        /* ... */
      ],
    }),
  ],
};
```

### splitChunks for CSS Isolation

```javascript
// Separate CSS per route
optimization: {
  splitChunks: {
    cacheGroups: {
      pageRedStyles: {
        name: 'page-red-styles',
        test: /PageRed.*\.css$/,
        chunks: 'all',
        enforce: true,
      },
    },
  },
},
```

---

## Appendix: Code Snippets

### A. Complete waitForGeneratedComponentStylesheets

```typescript
// packages/react-on-rails-pro/src/ClientSideRenderer.ts

const GENERATED_STYLESHEET_HREFS_ATTRIBUTE = "data-generated-stylesheet-hrefs";
const STYLESHEET_LOAD_TIMEOUT_MS = 10_000;

function normalizeStylesheetHref(href: string): string {
  try {
    return new URL(href, document.baseURI).href;
  } catch {
    return href;
  }
}

function generatedStylesheetHrefMatches(
  link: HTMLLinkElement,
  expectedHref: string,
): boolean {
  return (
    link.href === expectedHref ||
    normalizeStylesheetHref(link.href) === normalizeStylesheetHref(expectedHref)
  );
}

function generatedStylesheetMatchesComponent(
  link: HTMLLinkElement,
  componentName: string,
  explicitHrefs: string[],
): boolean {
  if (
    explicitHrefs.some((href) => generatedStylesheetHrefMatches(link, href))
  ) {
    return true;
  }
  const linkPathname = new URL(link.href).pathname;
  return (
    linkPathname.includes(`/generated/${componentName}-`) ||
    linkPathname.includes(`/generated/${componentName}.`)
  );
}

function generatedStylesheetHrefsForComponent(
  componentSpec: Element,
): string[] {
  const attr = componentSpec.getAttribute(GENERATED_STYLESHEET_HREFS_ATTRIBUTE);
  if (!attr) return [];
  try {
    const parsed = JSON.parse(attr);
    return Array.isArray(parsed)
      ? parsed.filter((h) => typeof h === "string")
      : [];
  } catch {
    return [];
  }
}

function stylesheetAlreadyLoaded(link: HTMLLinkElement): boolean {
  if (link.sheet) return true;
  return Array.from(document.styleSheets).some(
    (sheet) => sheet.href && generatedStylesheetHrefMatches(link, sheet.href),
  );
}

function waitForStylesheet(link: HTMLLinkElement): Promise<void> {
  if (stylesheetAlreadyLoaded(link)) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      link.removeEventListener("load", onLoad);
      link.removeEventListener("error", onError);
      resolve();
    }, STYLESHEET_LOAD_TIMEOUT_MS);

    const onLoad = () => {
      clearTimeout(timeout);
      resolve();
    };
    const onError = () => {
      clearTimeout(timeout);
      resolve();
    };

    link.addEventListener("load", onLoad);
    link.addEventListener("error", onError);
  });
}

export function waitForGeneratedComponentStylesheets(
  componentName: string,
  componentSpec: Element,
): Promise<void> {
  const generatedStylesheetHrefs =
    generatedStylesheetHrefsForComponent(componentSpec);
  const stylesheetLinks = Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"][href]'),
  ).filter((link) =>
    generatedStylesheetMatchesComponent(
      link,
      componentName,
      generatedStylesheetHrefs,
    ),
  );

  if (stylesheetLinks.length === 0) {
    return Promise.resolve();
  }
  return Promise.all(stylesheetLinks.map(waitForStylesheet)).then(
    () => undefined,
  );
}
```

### B. Complete stylesheetTagsForRSCClientChunks

```typescript
// packages/react-on-rails-pro/src/injectRSCPayload.ts

const RSC_CLIENT_CHUNK_STYLESHEET_PATH = /\/css\/client\d+-[^/]+\.css$/;
const RSC_CLIENT_CHUNK_NAME_WITH_JS_ASSET =
  /"((?:client)\d+)"\s*,\s*"js\/client\d+-[^"]+\.chunk\.js"/g;

function createStylesheetTag(href: string): string {
  return `<link rel="stylesheet" href="${escapeAttributeValue(href)}" data-precedence="rsc-css">`;
}

function stylesheetTagsForRSCClientChunks(
  flightData: string,
  stylesheetHrefsByChunkName: Map<string, string[]>,
  emittedStylesheetHrefs: Set<string>,
): string {
  const stylesheetTags: string[] = [];
  RSC_CLIENT_CHUNK_NAME_WITH_JS_ASSET.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = RSC_CLIENT_CHUNK_NAME_WITH_JS_ASSET.exec(flightData))) {
    const chunkName = match[1];
    const cssHrefs = stylesheetHrefsByChunkName.get(chunkName) ?? [];

    for (const href of cssHrefs) {
      if (!emittedStylesheetHrefs.has(href)) {
        emittedStylesheetHrefs.add(href);
        stylesheetTags.push(createStylesheetTag(href));
      }
    }
  }

  return stylesheetTags.join("");
}
```

### C. Ruby Preload Link Generation

```ruby
# lib/react_on_rails/helper.rb

def preload_sources_for_stylesheet_pack(pack_name)
  return [] unless ReactOnRails.configuration.preload_links
  return [] unless shakapacker_version_6_or_later?

  Shakapacker.manifest.lookup(pack_name, type: :stylesheet).then do |path|
    path ? preload_source_from_manifest(path, as: 'style') : []
  end
end

def preload_link_for_stylesheet_source(source, href:)
  tag.link(**preload_link_attributes(source, href:).merge(rel: "preload", as: "style"))
end

# lib/react_on_rails/pro_helper.rb

def generated_stylesheet_hrefs_json(render_options)
  return unless ReactOnRails::Utils.react_on_rails_pro?
  return unless render_options.auto_load_bundle

  pack_name = "generated/#{render_options.react_component_name}"
  sources = preload_sources_for_stylesheet_pack(pack_name)
  hrefs = unique_preload_sources_by_href(sources).map { |source| source.fetch(:href) }
  hrefs.to_json if hrefs.present?
end
```

---

## Summary

React on Rails employs a **defense-in-depth strategy** for FOUC prevention:

| Layer    | Technique                                    | Coverage         |
| -------- | -------------------------------------------- | ---------------- |
| Build    | CSS extraction, manifest generation          | All CSS tracked  |
| Server   | CSS injection before HTML, `data-precedence` | SSR streaming    |
| Client   | Stylesheet wait before hydration             | Client hydration |
| React 19 | Suspense + precedence coordination           | All rendering    |
| Webpack  | Parallel CSS+JS loading                      | Async chunks     |

The key insight is that **multiple layers cooperate**: the server ensures CSS is in the HTML stream early, React 19 coordinates loading order, and the client waits for stylesheets before mounting components.
