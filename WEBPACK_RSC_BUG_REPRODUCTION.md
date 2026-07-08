# Webpack RSC Infinite Retry Bug - Reproduction Steps

## Bug Summary

When using React on Rails Pro with RSC (React Server Components) and **webpack** as the bundler, client-side RSC navigation causes an infinite retry loop. The Flight client fails to load client component chunks, triggering React error #419 and causing thousands of RSC payload requests.

## Environment

- React on Rails Pro: 17.0.0-rc.7
- React: 19.x
- Webpack: 5.108.x
- Shakapacker: 9.3.0
- Rails: 8.x
- Node: 22.x

## Reproduction Steps

### Step 1: Clone and Setup

```bash
cd /Users/abanoub/demos/rsc-fouc-test
```

### Step 2: Ensure webpack is the bundler

Edit `config/shakapacker.yml`:

```yaml
default: &default # ... other settings ...
  assets_bundler: webpack # NOT rspack
```

### Step 3: Build for production

```bash
npm run build
```

### Step 4: Clear all caches

```bash
rm -rf .node-renderer-bundles/*
RAILS_ENV=production bin/rails runner "Rails.cache.clear"
```

### Step 5: Start the node renderer

```bash
node renderer/node-renderer.js &
```

### Step 6: Start Rails server

```bash
REACT_ON_RAILS_SKIP_VALIDATION=true RAILS_ENV=production RAILS_SERVE_STATIC_FILES=true SECRET_KEY_BASE=test123 bin/rails server -p 3100
```

### Step 7: Reproduce the bug

1. Open http://localhost:3100/fouc_test in a browser
2. Open DevTools Network tab
3. Click "Go to Blue Page" link
4. **Observe:** Hundreds of requests to `/rsc_payload/PageBlue?props=%7B%7D`
5. **Observe:** Page shows "Loading Blue Page..." and never resolves
6. **Observe:** Console shows "Minified React error #419"

## Expected Behavior

- Single RSC payload request
- Blue Page content renders with styled client component

## Actual Behavior

- 1000+ RSC payload requests in seconds
- Page stuck on "Loading Blue Page..."
- React error #419 (chunk loading failure)
- Browser eventually shows `net::ERR_NETWORK_IO_SUSPENDED`

## Verification: Works with rspack

Change `config/shakapacker.yml`:

```yaml
assets_bundler: rspack
```

Rebuild and restart - the bug does NOT occur with rspack.

## Key Files Involved

### RSC Payload (from server)

```
1:I[292,[719,"js/client1-971985edf62881e59f2a.chunk.js"],"default"]
:HS["/packs/css/866-c4e5dccc.css","rsc-css"]
0:["$","main",null,{"children":["$","$L1",null,{}]}]
```

- References chunk ID `719` with filename `js/client1-*.chunk.js`
- This chunk should load the client component

### Client Manifest (public/packs/react-client-manifest.json)

```json
{
  "PageBlueClient": {
    "id": 292,
    "chunks": [719, "js/client1-971985edf62881e59f2a.chunk.js"],
    "css": ["/packs/css/866-c4e5dccc.css"]
  }
}
```

### Webpack Runtime (public/packs/js/runtime-\*.js)

Contains `f.u` function that maps chunk IDs to filenames.

### Flight Client Override (in chunk 267)

```javascript
var f = new Map(),
  d = r.u;
r.u = function (e) {
  var n = f.get(e);
  return void 0 !== n ? n : d(e);
};
```

Overrides webpack's chunk filename resolver to use RSC-provided filenames.

## Root Cause (Hypothesis)

The Flight client's chunk loading mechanism fails to properly load client component chunks when using webpack's runtime. The chunk Map lookup or the `__webpack_chunk_load__` call fails silently, causing the client component Promise to never resolve, which triggers React's error boundary and causes a re-render that fetches the RSC payload again - creating an infinite loop.

## Comparison: Why rspack Works

rspack's RSCRspackPlugin uses an "injection-loader" approach that:

1. Prepends actual `import()` statements to the bundle
2. Eagerly loads CSS and chunk dependencies at bundle load time
3. Bypasses the Flight client's runtime chunk resolution entirely

webpack's RSCWebpackPlugin uses AsyncDependenciesBlock which:

1. Only adds manifest metadata
2. Defers chunk loading to the Flight client's runtime resolution
3. Exposes the bug in chunk loading
