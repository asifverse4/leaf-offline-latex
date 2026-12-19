# Changelog

## 0.1.2 — Windows desktop app

- Add a standalone Windows x64 desktop executable that opens Leaf in its own application window.
- Keep projects and compiler data in the Windows user profile when replacing the executable.
- Publish a SHA-256 checksum with the Windows executable release asset.

## 0.1.1 — Preview security fix

- Treat literal angle brackets in source as text in the instant preview, so imported LaTeX cannot introduce active HTML into the Leaf page.

## 0.1.0 — First public release

- Local-first LaTeX editor with source, split, and PDF preview modes.
- Tectonic PDF compilation with SyncTeX links between the PDF and source.
- Import and export of Overleaf-compatible project ZIPs, including nested files and binary assets.
- Local project history, comments, suggestions, search, and document outline.
- Self-hosted collaboration rooms with live updates, presence, comments, and chat.
- Portable downloads for Windows x64, macOS Intel and Apple silicon, and Linux x64 and ARM64.

The app is under active development. Collaboration links grant edit access to anyone who has the link, and the collaboration server is intended for localhost or a trusted network. See [SECURITY.md](SECURITY.md) for the current deployment limits.
