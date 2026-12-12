# Leaf — local LaTeX workspace

Leaf is a local-first LaTeX writing workspace with real PDF compilation and live project rooms. It has no subscription tiers or feature gates. Your projects are stored in this browser; shared rooms are stored on the machine running the Leaf server.

## Start Leaf

Install a supported [Node.js LTS release (22 or newer)](https://nodejs.org/en/about/previous-releases) and [Tectonic](https://tectonic-typesetting.github.io/). Leaf has no npm dependencies. From this directory, run:

```sh
npm start
```

Open <http://localhost:4173>. Set `TECTONIC_BIN` if the `tectonic` command is not on `PATH`.

Run the repository's syntax checks with:

```sh
npm run check
```

GitHub Actions runs the same checks on pushes and pull requests. The repository intentionally does not include your `.leaf-data/` directory, local compiler cache, or imported project files.

## Compile PDFs

Leaf opens in **Split** mode with the source and compiled PDF side by side. **Auto compile** is on by default: after you pause typing for about one second, Leaf builds the selected main `.tex` file with Tectonic and refreshes the PDF. Choose the main document beside the editor title. Turn auto compile off to compile manually with **Compile PDF** or `Ctrl+Enter` / `⌘+Enter`. Double-click or double-tap a PDF page to jump to its matching source file and line; SyncTeX data is generated with Tectonic and interpreted by the local PDF.js viewer. Compilation logs are available from the PDF pane, and recognized source locations open at the relevant line. Newer edits replace stale build results, and collaborator edits follow the same compile flow. Tectonic runs locally in an isolated temporary directory, disables known insecure TeX features, and stops a compile after 180 seconds. Tectonic can download missing TeX packages on the first compile; after they are cached, offline compilation works. To require cached packages only, start with `TECTONIC_OFFLINE=1`.

On PowerShell:

```powershell
$env:TECTONIC_OFFLINE = '1'
node server.js
```

Compile output is a real PDF shown beside the editor in Split mode. Source and Preview modes are available from the toolbar; the HTML draft preview updates instantly while the PDF recompiles. PDF.js, its worker, CMaps, fonts, and image decoders are bundled locally for offline use. The Metropolis starter uses `\usetheme{metropolis}` from the [matze/mtheme](https://github.com/matze/mtheme) Beamer theme; compile requires the `beamer` and `metropolis` packages in Tectonic's package cache or access to the package bundle.

## Collaborate live

Select **Collaborate** to create a room and copy its invite link. Anyone with that link can join and edit. Connected browsers synchronize source changes, comments anchored to source lines, room chat, and presence. Room state is persisted in `.leaf-data/rooms/` on the server machine.

To let another device on the same trusted network connect, start Leaf bound to the LAN interface:

```powershell
$env:HOST = '0.0.0.0'
node server.js
```

Open Leaf on the host using its LAN IP and share the generated link. Allow the chosen port through the host firewall if needed. This is a local collaboration server, not an Internet-hosted service. The invite URL is a bearer link: anyone who has it can edit the room. Whole-file updates are synchronized live; simultaneous edits to the same text can conflict because Leaf does not yet have Overleaf's operational-transform conflict handling. Save a revision before large collaborative changes.

## Other features

- Multiple local projects, files, autosave, JSON backup import/export, full project ZIP export, and `.tex` download
- Upload individual files or folders, and import an Overleaf project `.zip` with paths, `.tex`/`.bib` files, custom style files, and binary graphics preserved
- Labeled project revisions, comparison, and full-project restore
- Project-wide find/replace with jump-to-source results, a LaTeX section outline, word count, browser spellcheck toggle, command completion, and paired delimiters
- Insert helpers for common section, equation, figure, table, citation, reference, formatting, and symbol snippets
- Resizable source/PDF split pane, source-line comments, selected-text edit suggestions with accept/reject, and room chat
- Main document selection for multi-file projects, clickable compiler source locations, file rename, and automatic indentation for LaTeX environments
- Article and Metropolis Beamer starter projects
- Installable app shell and offline editing after loading the app; PDF compilation requires the local server to be running, and collaboration requires connected clients to reach that server

Use **Import project** in the sidebar to open an Overleaf `.zip` or a Leaf `.leaf.json` backup. **Download ZIP** exports the source files and assets as a standard ZIP. ZIP files up to 100 MB are accepted; expanded contents are limited to 90 MB. ZIP images, PDFs, and other binary assets are retained and included during compilation. The file list can open text files in the editor; binary assets are preserved as read-only items. Project and revision storage uses IndexedDB and is subject to the browser's available storage.

## Current feature gaps

Leaf is not yet a full Overleaf replacement. It does not include a WYSIWYG visual editor, inline automatic Track Changes mode (Leaf has manually selected source edit proposals), Git/GitHub or cloud-storage integrations, a template marketplace, multiple TeX engines, or operational-transform conflict resolution. The HTML draft preview is a lightweight fallback; full document fidelity comes from compiling and viewing the PDF. These features need substantial editor, integration, or compiler work beyond adding controls.

`morluto/rea` is a reverse engineering toolkit, not an Overleaf implementation. `matze/mtheme` is a LaTeX Beamer presentation theme and informs the optional presentation starter.

## Hosting and license

GitHub Pages can host only the static app files; it cannot run Leaf's Node server, Tectonic compiler, ZIP API, or collaboration WebSocket. For full functionality, run Leaf on a machine with Node.js and Tectonic installed.

No license has been selected for Leaf's own source yet. The bundled PDF.js distribution and its component notices have separate licenses listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Choose a project license before inviting others to reuse or redistribute Leaf.

See [SECURITY.md](SECURITY.md) before enabling LAN access and [CONTRIBUTING.md](CONTRIBUTING.md) for local development and repository hygiene.
