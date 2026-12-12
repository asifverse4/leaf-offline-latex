# Contributing

## Local setup

Install Node.js 22 or newer and Tectonic, then run `npm start` from the repository root. Leaf has no npm runtime dependencies.

Run `npm run check` before opening a pull request. This checks the syntax of the server, browser scripts, PDF viewer, and service worker.

## Keep private project data out of commits

Do not commit `.leaf-data/`, `.leaf.json` backups, ZIP project archives, compiler output, secrets, or collaborators' source files. The repository's `.gitignore` covers the common local-data paths. Keep the third-party notices with the bundled PDF.js files.
