# Orca Design

Local desktop plugin for Orca 1.4.276 or later. The editor runs OpenPencil in an isolated frame. Orca owns workspace file access and save conflicts. A trusted Node worker connects a canvas to a local stdio MCP server on demand.

## Build and verify

Use Node 24, Bun 1.3 and the repository's installed development dependencies. From the repository root, choose a dedicated build directory. Vite replaces its dist subdirectory.

```sh
export ORCA_BACKGROUND_LAUNCH=1
build=dist/orca-design
mkdir -p "$build"
cp plugins/design/{package.json,bun.lock} "$build/"
(cd "$build" && bun install --frozen-lockfile --ignore-scripts)
node --import tsx plugins/design/build.mjs "$build"
"${ORCA_CLI_COMMAND:-orca}" plugin check "$build/dist" --json
node plugins/design/verify.mjs "$build"
```

The verifier uses three hidden 960 × 640 Electron processes at scale 1, Orca's frame shell and CSP, the worker and a scripted MCP client over stdio. A harness supplies document, worker and Save As IPC. It checks four drawing batches, embedded art, PNG/SVG exports, a subsequent edit, layer data and canvas pixels across fresh profiles. It does not run a model or install a plugin.

## Use

1. Load the **built** plugin directory in Orca and review the trusted worker and MCP permissions. Keep this directory in place. The generated manifest uses the absolute path to the local MCP bundle and requires Node on PATH. Rebuild locally on each machine.
2. Choose **+ → Orca Design** or open an existing .orcadesign file. Select a frame before adding children. Drag layers to move them, drag the background to pan, scroll to zoom and click the percentage to fit. Use Orca's Save command to persist edits.
3. For agent access, enable orca_design for a local chat and start a new session if necessary. Click **Link agent** and copy the footer prompt into that chat. Treat the temporary key as private. Any local client with the key can inspect and edit this canvas. Disconnect when finished. The worker expires abandoned links after 30 seconds without a frame request.
4. Ask the agent to call design_read, then design_apply once per visible step. Each batch is one undo action. A batch accepts up to 100 operations and 200,000 bytes including the key. For example, pass the following operations with the key.

```json
[
  { "id": "card", "type": "FRAME", "props": { "width": 360, "height": 200, "fill": "#ffffff" } },
  {
    "id": "title",
    "parent": "card",
    "type": "TEXT",
    "props": { "x": 24, "y": 24, "text": "Hello", "fontSize": 32 }
  }
]
```

## Portability

Share the saved .orcadesign file to continue editing. Version 1 is a ZIP with document.json and embedded PNGs under assets/. The supported subset is a single page with nested frames, rectangles, ellipses and editable Inter or PingFang SC text. The canvas and exports use temporary system-rendered previews for PingFang SC, with bundled Noto Sans SC as fallback. The document retains the original text and font. The scene limit is 5,000 layers, 32 levels, 2 MB of document JSON and 16 MB total uncompressed. New edits allow 15 MB of images. View state, undo history and link credentials stay out of the file. PNG and SVG export the page.

The agent bridge uses local Unix sockets or Windows named pipes. Remote agent transport, mobile editing and concurrent multi-user merging are outside this release.
