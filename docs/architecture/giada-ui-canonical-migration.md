# Canonical Giada UI package migration (#383)

- Source: `gcomneno/giadaware-ui-components`, exact merged commit `2a4f13188eca7ce84473bd3d55fc0283ce21cba8` (#88).
- Artifact: `vendor/giadaware-ui-components/2a4f131/giadaware-ui-components-0.1.0.tgz`.
- SHA-256: `b5a82eda06adafe2b22c75acb4aa5a09a9a846168cd6682a276a6416e0569617`.
- Build: from a clean source revision with locked dependencies, `npm ci` then `npm pack`; package prepack includes package build and publint. No publishing.

Decision: use the canonical root API for both Studio and Visitor, `/styles.css` once at the layout, and `/markdown` for the Node-only plain projection. No aliases, dual package identities, or duplicated Svelte runtime. The root stylesheet includes the former Studio focal-point declarations. The previous `3980787` artifact and identity remain byte-for-byte; the upgrade transaction pins the exact new artifact and retains checksum/preservation guards. Preserved custom source or retained conflicting tests using removed split entry imports stop the upgrade before mutation; migrate their imports to the canonical root API (and CSS to `/styles.css`) or remove the relevant preserve rule after review. Compatible preserved source remains byte-identical. No custom source is rewritten by this check.

Existing source imports are mechanical entry-point replacements; Studio and Visitor retain ownership of domain state, labels, focus, row mutations and serialization. The only new behavior is the bounded standard News format contract needed to qualify consumption: explicit persisted discriminator, source-preserving editor/preview, Visitor rendering, body-derived first-line projection, and structural/Doctor dispatch. Titles, excerpts, legacy records and BookReading remain on their established paths. No public-site data migration; #374 Club acceptance remains separate.

Expected evidence: clean install and one Svelte runtime; exact root inventory; Gallery/Meta focus/serialization and accessible controls; package SSR Markdown and safety; existing-site upgrade with prior artifact retained; canonical tests/check/validation/build; isolated real-browser Studio/Visitor qualification. See the accompanying PR for observed results.
