# Wivre source changes

Wivre is independently maintained from the AxonHub source snapshot at `6a11623f8f9b77339b3a3f7154dc701bec9448fe`. Wivre contributors changed the files identified in the [file register](MODIFICATIONS.tsv) in December 2026. The register compares import paths, file contents and tracked executable modes against the imported source. It excludes private project notes and maintainer-only probes. Untouched files retain their original provenance.

- Go module paths, build entry points, packaging, default data paths and UI branding use the Wivre name. Legacy environment names and certain wire and database markers are retained for compatibility. The `llm` module remains a replaceable local module, with namespace changes and upstream notices retained.
- Dashboard volumes count all request statuses while preserving legacy usage counts. Shared desktop and web administration adds responsive navigation, client setup, channel and request cards, plugin discovery, storage controls, accessible filters and preferences. The desktop launcher manages local and remote gateways. Android is a separate HTTPS management application.
- Storage changes add selectable compression preferences, scoped chunking adjustments, response retrieval with partial GraphQL selections, footprint reporting, and an offline SQLite copy and verification utility.
- The plugin catalog, SDK, provider manifests, administration entry points, installation checks and bundled examples have changed. The separate registry revision used for this snapshot is `e9cd246b8751c3a57fd2e6315fc50bfcba8a8030`.
- Upstream workflows, private settings, demo-only chat and reset templates and obsolete catalog or logo files are excluded. Documentation, smoke checks and test fixtures are included to reproduce the review.

Refer to [NOTICE](NOTICE), [LICENSE](LICENSE), [frontend/NOTICE](frontend/NOTICE), [web notices](frontend/THIRD-PARTY-NOTICES.md), [llm/LICENSE](llm/LICENSE), [llm/COPYING](llm/COPYING) and [llm/bedrock/NOTICE](llm/bedrock/NOTICE). The supplied Wivre artwork is used for this evaluation. Confirm branding and distribution rights before public release.
