<div align="center">
  <img src="assets/leaf-hero.svg" alt="Leaf: a local-first LaTeX workspace with source, PDF, and live collaboration" width="100%">
  <br>
  <p><strong>Write in flow. Compile on your machine. Bring your collaborators along.</strong></p>
  <p>
    <a href="#get-started">Get started</a> ·
    <a href="#what-you-can-do">Features</a> ·
    <a href="#live-collaboration">Live collaboration</a> ·
    <a href="#known-limits">Known limits</a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Node.js-22%2B-43853D?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 22 or newer">
    <img src="https://img.shields.io/badge/TeX-Tectonic-326C59?style=flat-square" alt="Tectonic PDF compilation">
    <img src="https://img.shields.io/badge/Storage-local--first-397C60?style=flat-square" alt="Local-first storage">
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-7B61FF?style=flat-square" alt="MIT License"></a>
  </p>
</div>

Leaf is a local-first LaTeX writing workspace. Edit source beside a real compiled PDF, jump between PDF pages and source locations, and work together in shared project rooms. There are no subscription tiers or feature gates; the compiler and collaboration server run on your machine.

> **Privacy by default:** projects stay in your browser. Collaborative room data stays on the machine running Leaf.

## Inside Leaf

The vector previews below show the split editor and shared-room workflow. They’re designed to stay crisp in the README at desktop and mobile widths.

<table>
  <tr>
    <td width="50%"><img src="assets/leaf-workspace.svg" alt="Leaf split workspace with LaTeX source and document preview" width="100%"></td>
    <td width="50%"><img src="assets/leaf-collaboration.svg" alt="Leaf shared project room with collaborators, source comments, chat, and PDF preview" width="100%"></td>
  </tr>
  <tr>
    <td align="center"><strong>Write and preview</strong><br>Source and document draft side by side, with a real PDF compile action one click away.</td>
    <td align="center"><strong>Review together</strong><br>See who’s in the room, discuss the work, and leave comments anchored to source lines.</td>
  </tr>
</table>

## Download Leaf

When a versioned release is published, download its ZIP for your computer from [GitHub Releases](https://github.com/asifverse4/leaf-offline-latex/releases). Portable builds include the Leaf app, Node.js, and Tectonic, so there is no separate Node install, `npm install`, TeX Live, or MacTeX setup.

- **Windows x64:** download `Leaf-v0.1.2-windows-x64.exe` and double-click it. The standalone desktop app opens in its own window; it does not require a separate Node.js or browser installation. The existing portable ZIP is also available.
- **macOS or Linux:** extract the ZIP, open a terminal in the extracted folder, and run `./launch-unix.sh`.

The Windows desktop app keeps projects, shared rooms, browser storage, and compiler files in `%LOCALAPPDATA%\\Leaf`, outside the application, so updating the executable does not erase your work. It uses a persistent local address so its browser storage survives restarts. To move projects from the browser-based portable version, export a JSON backup there and import it into the desktop app. The portable ZIP launcher continues to open Leaf in your browser.

The Windows executable is not Authenticode-signed unless the release is configured with a publisher certificate. Smart App Control may still block unsigned software; packaging as an `.exe` does not bypass that Windows protection. To enable signing, configure the GitHub Actions secrets `WINDOWS_CERTIFICATE_BASE64` (a trusted publisher PFX certificate encoded as base64) and `WINDOWS_CERTIFICATE_PASSWORD`. Do not disable Smart App Control to run an unverified download.

The first PDF build may need an internet connection to fetch the TeX packages used by that project. Tectonic stores those packages in the local cache, so later builds can work offline. The release includes the compiler itself, not a full TeX Live package mirror; arbitrary LaTeX projects can require different packages.

## Use Leaf in your browser

The hosted editor is available at <https://asifverse4.github.io/leaf-offline-latex/>. It saves projects in the current browser and supports source editing, draft preview, and JSON backups without installing or downloading Leaf. GitHub Pages is static hosting, so PDF compilation, ZIP archives, and live collaboration are available only in the Windows app or when running Leaf's local server.

### Run from source

For development, install [Node.js 22 or newer](https://nodejs.org/en/about/previous-releases) and [Tectonic](https://tectonic-typesetting.github.io/). Leaf has no npm package dependencies.

```sh
npm start
```

Open <http://localhost:4173>. If Tectonic isn’t on `PATH`, set `TECTONIC_BIN` to its executable before starting the server.

Check the source syntax with:

```sh
npm run check
```

The first PDF build may download Tectonic’s TeX bundle and required packages. After they’re cached, PDF compilation can run offline. To require cached files only, start Leaf with `TECTONIC_OFFLINE=1`.

```powershell
$env:TECTONIC_OFFLINE = '1'
npm start
```

## What you can do

### Edit and compile

- Work in **Source**, **Split**, or **Preview** mode; Split opens by default.
- Auto compile after a short pause, or use **Compile PDF** / `Ctrl+Enter` (`⌘+Enter` on Mac).
- Double-click or double-tap the compiled PDF to jump to its source location with SyncTeX.
- Click recognized source locations in compiler output to open the corresponding file and line.
- Choose the main `.tex` file for multi-file projects and use compilation logs to diagnose errors.
- Use command completion, paired delimiters, auto indentation, and insert helpers for common LaTeX structures.

### Keep projects portable

- Create projects with multiple source files and assets; Leaf autosaves in the current browser.
- Import an Overleaf project ZIP or a Leaf JSON backup. ZIP files up to 100 MB are accepted, with expanded contents limited to 90 MB.
- Preserve nested paths, bibliography and style files, images, PDFs, and other binary assets during ZIP import and export.
- Export a project ZIP, JSON backup, or `.tex` file. Compare labeled revisions and restore a saved revision.
- Navigate larger documents with the section outline, project-wide find and replace, and word count.

### Collaborate on your network

Select **Collaborate** to create a room and copy its invite link. Connected browsers share source updates, line comments, chat, and presence. Room state persists in `.leaf-data/rooms/` on the host.

For another device on the same trusted network, bind Leaf to the LAN interface:

```powershell
$env:HOST = '0.0.0.0'
npm start
```

Open Leaf on the host using its LAN IP and share the room link. Allow the chosen port through the host firewall if needed. Read [SECURITY.md](SECURITY.md) before enabling network access.

**Room links grant edit access.** Anyone who has the invite link can edit that room. Leaf currently syncs whole-file updates; simultaneous edits to the same text can conflict because operational-transform conflict resolution is not implemented yet. Save a revision before larger collaborative changes. This is a self-hosted network collaboration server, not an Internet-hosted service.

## What’s included

- Offline-ready installable app shell; source editing continues locally after the app is loaded.
- Local PDF viewer with bundled PDF.js, worker, character maps, fonts, and image decoders.
- Article and Metropolis Beamer starters, project history, file rename, spellcheck toggle, and edit suggestions.
- GitHub Actions syntax checks on pushes and pull requests, portable release bundles for Windows x64, macOS Intel and Apple silicon, and Linux x64 and ARM64, plus a standalone Windows desktop `.exe`.
- Release builds verify the Node.js archive against the official SHA-256 manifest and verify Tectonic against the digest published by GitHub for its pinned release asset. Each Leaf ZIP has a downloadable SHA-256 file.

The Metropolis starter uses `\usetheme{metropolis}` from [matze/mtheme](https://github.com/matze/mtheme). Its first build needs the `beamer` and `metropolis` packages in Tectonic’s cache or access to the TeX bundle.

## Known limits

Leaf is still under development. It does not yet include a WYSIWYG visual editor, multiple TeX engines, automatic Track Changes, a template marketplace, cloud storage integrations, or operational-transform conflict resolution. Edit suggestions are reviewed and accepted manually. The instant HTML draft is a lightweight aid; compiled PDF is the document-fidelity view.

Source editing and local autosave can work offline after the app has loaded. PDF builds need Tectonic and the required packages in its local cache; collaborators need to reach the machine running Leaf. GitHub Pages can serve the static app files but cannot run Leaf’s Node server, TeX compiler, ZIP API, or collaboration WebSocket.

## Project notes

`morluto/rea` is a reverse-engineering toolkit, not an Overleaf implementation. Leaf is an independent project; the `matze/mtheme` repository supplies a Beamer theme used by the optional starter.

The `.leaf-data/` directory, local compiler cache, and imported personal projects are intentionally excluded from Git. The release builder copies only an explicit list of app files and vendor assets, so local rooms, imported projects, and compiler caches are not part of release ZIPs. See [CONTRIBUTING.md](CONTRIBUTING.md) for development notes.

## License

Leaf’s original source code is licensed under the [MIT License](LICENSE). Bundled third-party components have their own terms; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
