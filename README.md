# Bundle Lens

[Open the performance studio](https://xsanxxhez.github.io/bundle-lens/) · [AI Connect](https://github.com/tensorpass/aiconnect)

**A 52 KiB regression hides a 78 KiB dependency.** Find it on the map, trace the import that pulled it in and test a different loading strategy before touching production code. Bundle Lens compares two esbuild metafiles in the browser.

![Bundle Lens workspace](preview.png)

## Try it in 60 seconds

1. On the analytics example, select **Change**. Adding recharts and removing a 36 KiB dependency are both visible.
2. Open **Import graph**. Select recharts, then **Optimize this module**. Move the slider to 50% and simulate. The initial payload estimate drops from 296 to 257 KiB. Deferring bytes does not necessarily reduce total emitted code.
3. Switch to **Performance**. Compare the estimated time saved on slow 3G and Wi-Fi.
4. Open **AI agent**. Run the scripted demo with an empty question to exercise all six tools. Inspect the request log. Disable a tool and try again.
5. In **GitHub PR**, load the example or paste a public GitHub PR URL. Review the flagged lines and edit the suggested comment. The app never posts comments.

Press Cmd/Ctrl + K for commands, 1–6 to switch views, or / to search modules. The moon toggles dark mode.

## AI Connect integration

[The agent](studio.js) uses runConversation with a read-only ToolSource. The local scripted provider implements the same session interface and exercises the SDK without inference. AI Wallet uses the visitor's connected session and a tool-capable model. Provider usage can count against the visitor’s plan. Use HTTPS or localhost for the extension.

| Tool | Evidence available to the model |
| --- | --- |
| bundle_diff | Totals, unattributed byte change and eight largest absolute deltas |
| check_budget | Size cap and effect of reversing selected increases |
| inspect_import_chain | Shortest known paths for up to 12 inputs, represented as IDs |
| find_duplicates | Possible duplicate package paths and inputs in multiple chunks |
| lazy_candidates | Large JS inputs with a single importer, excluding known entries |
| simulate_optimization | Estimated initial bytes after user-selected deferrals |

Tool results contain local IDs and measurements. The browser resolves IDs to paths after the answer. Free text and up to six previous messages are shared as written. Check the preview before sending. Disabling a tool removes it from the agent's list and blocks execution. A permission change clears conversation context. The in-memory audit log can be cleared separately. Overview uses a smaller two-tool workflow. Both results are required there.

For a registered site, set window.TENSORPASS_SITE_KEY to the public site key before loading app.js. See [site registration](https://github.com/tensorpass/aiconnect#the-site-key). The hosted demo uses the wallet path without guest credits.

## Measure your own builds

Run the same build command on both revisions. Save each JSON file separately.

    npx esbuild src/index.ts --bundle --minify --outfile=out.js --metafile=before.json

Repeat with after.json, then select **Import builds**. Each file can be up to 10 MiB. The previous total sets the initial budget. Use the pencil to change it.

- Raw JS and CSS bytes across all routes. Excludes maps, assets, compression and network timing. Matching uses exact paths. Renames appear as removal plus addition. Generated wrappers can leave a residual.
- Map areas use attributed bytes before gutters. Large graphs group inputs after the largest 39. The searchable table retains every input.
- The graph shows the selected module’s direct neighborhood. Drag to pan, use +/− to zoom, or select an adjacent input. A shortest path from any emitted entry may start at a dynamically loaded entry.
- Rollback reverses positive deltas. Optimize models percentages of the full current inputs deferred from a hypothetical all-loaded first visit. The refactor is illustrative. Confirm with a production rebuild. The timing model adds one round trip, transfer at the selected bitrate and a fixed device processing rate.
- GitHub PR uses unauthenticated GET requests to api.github.com for metadata and up to 300 files. Patch matching can miss multiline changes and flag false positives. Attach unzipped base and head metafiles to include measurements. Verify their revisions yourself. No PR code is executed.
- Three samples are synthetic. The real comparison uses the original minified baseline and the current application including dynamic JS chunks. Fixture data and styles are excluded. Exported Markdown contains local paths. Anonymous JSON contains only the two Overview results.

## Development

Use Node 22 and Python 3 for the local server.

    npm ci
    npm test
    npm run build
    npm start

Open http://127.0.0.1:8080. The web build defers AI Connect and example data until requested. For a self-contained offline copy open dist/standalone.html. To repeat the Chrome smoke test, install playwright-core with npm install --no-save --package-lock=false playwright-core and run node smoke.mjs after building. Use a clean Chrome profile without a wallet for the fallback check.

## CI size gate

    node cli.js before.json after.json 260

The CLI emits a path-free JSON summary. Exit codes are 0 within budget, 1 over budget and 2 for invalid arguments or files. Limits are in KiB. Error messages may include local paths.

The workflow checks static JS imports against 150 KiB and the entire JS graph including optional chunks against 230 KiB. It uploads current.json as an artifact for comparisons.
