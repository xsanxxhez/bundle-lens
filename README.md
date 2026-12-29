# Bundle Lens

[Open the demo](https://xsanxxhez.github.io/bundle-lens/) · [AI Connect SDK](https://github.com/tensorpass/aiconnect)

A 52 KiB increase can hide a new 78 KiB dependency. Bundle Lens compares two esbuild metafiles, ranks inputs by absolute size change and lets a visitor review the numbers with their own AI account.

**Try it in one click.** Choose **Run scripted demo** on the sample report. The SDK runs a real tool round trip with a deterministic local session. Expand **Inspect tool response** to see exactly what the tool returns. The scripted answer uses no model or network request.

## Bring your own builds

Run the following command on two revisions with identical flags, saving each JSON file separately.

    npx esbuild src/index.ts --bundle --minify --outfile=out.js --metafile=before.json

Select both files (up to 10 MiB each). The report sums emitted JS and CSS bytes across chunks, including repeated code. It matches inputs by exact path. Renames appear as removal plus addition. Unattributed bytes are output size minus summed input contributions. These are raw sizes across all routes, not compressed transfer sizes.

## How AI Connect fits

1. **Review with AI Wallet** initializes AiConnect on demand and waits for a connected session. Use an installed wallet with a tool-capable model. Provider usage may count against your plan.
2. [The review loop](lens.js) passes the session and a read-only tool to runConversation. The app supplies fixed instructions and one tool result containing totals and up to eight changes. Local IDs let you match the answer to paths without including filenames or source in the prompt.
3. The page renders the final answer as plain text. If the model skips the measurement tool, the page discards its review.

The hosted example targets AI Wallet. It has no TensorPass site key or guest credits. For a registered deployment set window.TENSORPASS_SITE_KEY to your public site key before loading app.js in index.html. See [site registration](https://github.com/tensorpass/aiconnect#the-site-key).

## Local development

Use Node 22 and Python 3.

    npm ci
    npm test
    npm start

Open http://127.0.0.1:8080. For static hosting, run npm run build and publish dist/. Tests cover accounting, malformed inputs, redaction, and the SDK conversation with a scripted provider. Live account behavior requires a wallet.
