# Security policy

## Reporting a vulnerability

Please do not post access links, project files, or exploit details in a public issue. If GitHub private vulnerability reporting is enabled for this repository, use it. Otherwise contact the repository owner privately.

## Deployment limits

Leaf is designed for one machine or a trusted local network. The portable launcher forces the server to bind to `127.0.0.1`; source runs also bind there by default. Collaboration links are bearer links: anyone who obtains one can access and edit that room. Leaf does not provide user accounts, room permissions, or TLS termination. Do not expose the server directly to the public Internet. Shared room data is stored under `.leaf-data/rooms/` for source runs or in the configured `LEAF_DATA_DIR` for portable runs.

Keep `.leaf-data/`, project archives, compiler caches, and local environment files out of Git. The repository `.gitignore` excludes these by default.
