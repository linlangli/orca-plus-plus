# Orca Design feasibility probe

This isolated experiment runs OpenPencil in three hidden Electron processes. It makes no changes to the installed app, uses no model credentials and adds no dependencies to the desktop bundle.

## Reproduce

From the repository root with its normal development dependencies installed, use Node 24, Bun 1.3 and the Orca CLI. Use a fresh temporary directory for the SDK and all generated files. The Vite build replaces that directory's `dist`.

```sh
export ORCA_BACKGROUND_LAUNCH=1
probe=$(mktemp -d)
cp experiments/orca-design/{package.json,bun.lock} "$probe/"
(cd "$probe" && bun install --frozen-lockfile --ignore-scripts)
node --import tsx experiments/orca-design/build.mjs "$probe"
"${ORCA_CLI_COMMAND:-orca}" plugin check "$probe/dist" --json
node experiments/orca-design/verify.mjs "$probe"
```

The verifier prints a fresh output directory containing PNG captures, three sample archives and a JSON report. It uses a 960 × 640 CSS pixel viewport at scale 1. The same OpenPencil runtime, fonts and OS are used for each run.

- A scripted MCP client calls `design_apply` over an in-memory connection. The host forwards each batch as a plugin message. Four batches create a page with 13 editable layers including an embedded PNG and nested button text. Each batch must change the rendered pixels.
- A new process with an empty profile receives only the saved file. Both the scene projection and screenshot pixels must match. A fifth batch changes the title, caption and button fill.
- A third process checks the saved edits, parent relationships and pixel equality again.

The timing starts at the MCP handler and ends after canvas rendering and the host's file write acknowledgement. It excludes model generation and screenshot capture.

## Scope

The build imports Orca's editor shell, protocol settings, MIME types and content security policy. A small test host substitutes for Orca's window manager, plugin worker, transport and file service. The CLI separately checks the unwrapped editor bundle. No live chat session or second physical device is required.

Only use the generated fixtures. This experiment handles one page and a subset of node fields. Its ZIP contains `document.json` and image assets. It depends on the bundled Inter font. A production reader needs schema and archive limits, migrations, font fallback, conflict handling and full graph serialization. The fixture has no manual editing controls. Do not install it as a general file editor.
