# Wivre source changes

Wivre is independently maintained from the credited upstream snapshot at `6a11623f8f9b77339b3a3f7154dc701bec9448fe`. Wivre contributors changed the files identified in the [file register](MODIFICATIONS.tsv) in December 2026 and January 2027. The register compares import paths, file contents and tracked executable modes against the imported source. It excludes private project notes and maintainer-only probes. Untouched files retain their original provenance.

- Go module paths, build entry points, packaging, default data paths and UI branding use the Wivre name. The process reads WIVRE_* environment variables. GraphQL IDs, cache keys, diagnostics, telemetry and the page bridge use Wivre namespaces. The `llm` module remains a replaceable local module, with namespace changes and upstream notices retained.
- Dashboard volumes count all request statuses while preserving legacy usage counts. Analytics and trace summaries distinguish priced records from unknown amounts, keep explicit zero prices and select costs alongside the same ranked usage groups. Shared desktop and web administration adds responsive navigation, client setup, channel and request cards, plugin discovery, storage controls, accessible filters and preferences. The desktop launcher manages local and remote gateways. Android supports an HTTPS management connection or a local gateway. The server executable also includes an interactive command-line client.
- The request log now uses a responsive table, conversation reader and JSON export. The Android shell supports saving log documents, and public Android packages use the release build and a stable signature. A separate LAN connection guide explains API access without exposing administration. Desktop workspaces include loopback HTTPS for Codex.
- Storage changes add selectable compression preferences, scoped chunking adjustments, response retrieval with partial GraphQL selections, footprint reporting, and an offline SQLite copy and verification utility.
- The seven interface languages cover the web console, native desktop controls, Windows installer and Android launcher. LAN sharing opens a separate, authenticated API listener on request. Channel setup adds a searchable directory, Wivre and CSV imports, grouped tool checks, key concurrency observations and price previews from model or relay catalogs. The local workspace opens native LAN controls.
- The editor now groups connection, routing, model rules, transport and verification. Draft proxy selection applies to model discovery and supported account sign-ins. Provider checks cover protocol and tool support, parallel requests, usage receipts and group-specific prices.
- Windows desktop data and cache default to a writable directory beside the executable. The updater verifies downloaded assets and coordinates the restart with a separate process. Interactive CLI starts can prompt for a replacement port when the default is occupied.
- The plugin catalog, SDK, provider manifests, administration entry points, installation checks and bundled examples have changed. The distribution includes a signed catalog snapshot, the Wivre package format and an optional offline transfer envelope. Owner-only encrypted channel imports restore credentials and source states in a transaction. Owners can add signed HTTPS catalogs or turn off the bundled source. Existing installations keep their original publisher identity.
- Upstream workflows, private settings, demo-only chat and reset templates and obsolete catalog or logo files are excluded. Documentation, smoke checks and test fixtures are included to reproduce the review.

Refer to [NOTICE](../../NOTICE), [LICENSE](../../LICENSE), [frontend/NOTICE](../../frontend/NOTICE), [web notices](../../frontend/THIRD-PARTY-NOTICES.md), [llm/LICENSE](../../llm/LICENSE), [llm/COPYING](../../llm/COPYING) and [llm/bedrock/NOTICE](../../llm/bedrock/NOTICE). The project owner has authorized distribution of the supplied Wivre artwork with Wivre packages and container images.

## Regenerating the register

Use Python 3.10 or later from a development checkout. The reference can be any Git repository containing the pinned upstream commit and its trees. To prepare one without checking out files or fetching earlier history, run the following commands on the development server.

```sh
origin=$(awk '/^Source snapshot repository: / {print $4}' NOTICE)
git init --bare ../wivre-baseline.git
git -C ../wivre-baseline.git fetch --depth=1 --filter=blob:none --no-tags \
  "https://github.com/$origin.git" 6a11623f8f9b77339b3a3f7154dc701bec9448fe
python3 scripts/wivre/source-changes.py --baseline ../wivre-baseline.git
```

The tool compares paths, object IDs and executable modes with Wivre's Git index. By default it checks the staged register without writing files. After staging the intended changes, update the register and review the result before committing.

```sh
python3 scripts/wivre/source-changes.py --baseline ../wivre-baseline.git --write
git add docs/legal/MODIFICATIONS.tsv
python3 scripts/wivre/source-changes.py --baseline ../wivre-baseline.git
git diff --cached --stat
```

For offline use, save the unmodified binary output of `git -C ../wivre-baseline.git ls-tree -rz --full-tree 6a11623f8f9b77339b3a3f7154dc701bec9448fe` outside the repository. Supply that file using `--tree-list PATH` in place of `--baseline`. Both paths verify the same SHA-256 digest of the original tree listing. The hosted `snapshot` check uses the fixed upstream tree independently and reports the register digest.
