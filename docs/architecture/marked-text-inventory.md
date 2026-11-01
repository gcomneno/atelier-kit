# Marked text field inventory

`src/lib/marked-text.js` is the executable inventory for Studio-managed public text. Plain YAML strings remain valid: Atelier Mark is opt-in syntax and no client migration is required.

**Current implementation:** the table below includes News `body` as Atelier
Mark. Issue #374 Phase 1 documents a future format-aware exception in
[News body Markdown contract](news-markdown-contract.md); the executable
registry, validators and renderers are not changed by this documentation phase.

The canonical token registry is `EDITORIAL_MARK_TOKENS` in `src/lib/editorial-markup.js`:
theme colors `accent`, `intro`, `heading`, `muted`; explicit colors `white`, `black`;
single-level sizes `larger`, `smaller`; semantic emphasis `strong`, `em`; plus allowlisted
`font:<preset>`. Tokens never nest. `transformMarkedTextSelection` is the shared
apply/replace/remove contract used by
the local Studio toolbar; `EditorialText` is shared by Studio preview and the visitor.

## Marked editorial fields

| Source / YAML path | Studio | Mode | Public visual consumers | Plain-text consumers |
|---|---|---|---|---|
| `site.header_title`, `site.tagline`, `site.intro_title`, `site.hero_intro`, `site.hero_signature`, `site.footer_note` | Site identity | single-line except intro/signature multiline | header, home hero/footer | title/description, OG, RSS, accessibility |
| `site.hero_banner.description`, `.caption` | Hero banner | multiline / single-line | home banner | accessibility fallbacks where used |
| `catalog.eyebrow`, `.intro` | Catalog | single-line / multiline | home and `/catalog` | metadata |
| `about.title`, `.intro`, `.sections[*].heading`, `.body` | About | heading single-line; copy multiline | home projection and `/about` | metadata and JSON-LD |
| item `title`, `subtitle`, `description`, `notice` | Items new/edit | title/subtitle single-line; copy multiline | cards and item detail | metadata, search, breadcrumbs, aria/contact brief |
| collection `title`, `description` | Collections new/edit | single-line / multiline | home/list/detail | metadata and breadcrumbs |
| news `title`, `excerpt`, `body` | News new/edit | title single-line; copy multiline | home/list/detail | metadata, search, JSON-LD and RSS |
| footer `copyright`, `legal_line`, column `title`, link `label` | Footer | single-line | public footer | navigation/accessibility labels |
| `layout.blocks.*.label` | Layout | single-line | existing block-label render sites | menu/navigation labels; provenance is unchanged |
| contact email/WhatsApp `label` | Contact | single-line | Visitor Brief actions | aria/message fallbacks; address, phone and subject prefix stay plain |
| Signal Cloud `question`, `hint`, option `label`, FAQ `answer`, `group` | Signal Clouds | answer multiline; others single-line | item signals and `/faq` | Visitor Brief and FAQ JSON-LD |

All marked paths use `MarkedTextField`, pre-write server validation, the same parser in `content:validate` and `content:doctor`, `EditorialText` (inline inside headings; paragraph-aware for multiline copy), `markedTextToPlainText` at non-visual boundaries, and registry-driven public font discovery.

## News body exception planned by issue #374

The combined News row above records the current implementation. Once the
documented format-aware integration is implemented, use this narrower split:

| News field / resolved format | Visual and Studio ownership | Validation and plain consumers |
| --- | --- | --- |
| `title`, `excerpt` | Existing Atelier Mark controls and `EditorialText` | Existing Mark validation, plain projection and font discovery |
| Standard `body`, absent `body_format` or explicit `atelier-mark` | Legacy Atelier Mark, permanently | Existing Mark rules and `markedTextToPlainText` |
| Standard `body`, explicit `markdown` | Atelier-Kit editor/integration using Giada UI safe Markdown rendering | Atelier-Kit format/schema validation using Giada UI plain projection for body-derived text |
| Standard `body`, any other explicit format value | Error; no inference or alternate-parser fallback | Reject invalid explicit values, including empty/null/non-string values |

New standard News records must explicitly persist `body_format: markdown`.
An ordinary edit must not turn a missing field into Markdown. No conversion or
automatic existing-content migration follows from the new default. Existing
Club content requires separate explicit adoption. `BookReading`, its route
selection and structured/legacy reading content remain unchanged.

Preserve Markdown source whitespace; exclude Markdown bodies from Atelier Mark
toolbar transformations, validation and font-token discovery. Tokens that look
like Atelier Mark in Markdown are text, not a second parser pass. All unchanged
marked fields retain their current rules.

Giada UI owns generic safe Markdown rendering and plain projection; Atelier-Kit
owns News resolution, Studio, validation/Doctor, YAML persistence and consumer
integration. Audit body-derived fallback excerpts, metadata, search, JSON-LD,
RSS and accessibility text through format-aware dispatch. Title and explicit
excerpt projections remain Mark-based; final output escaping stays with each
consumer serializer. Package hooks cannot override security restrictions.

The CommonMark profile, `markdown-it`, component root export and helper-only
`/markdown` Node export are proposals requiring verification. No such API is
implemented or finalized by this inventory update; package artifact migration
must be immutable and verified separately before consumer integration.

## Deliberately plain-only fields

IDs and slugs; dates, numbers, order values and enums; URL/email/telephone/href values; paths, filenames, files and uploads; every image alt; appearance/configuration/status tokens; search/checkbox/select controls; item price mode/status/preset and structured meta; catalog singular/plural machine labels; Signal Cloud IDs, enabled/order/visibility flags; social network IDs/URLs. These values are identifiers, transport data, accessibility descriptions, configuration, or machine-readable controls and must never be parsed as Atelier Mark.

About portrait caption is intentionally absent: issue #150 owns that new field. Eyebrow provenance is unchanged because issue #149 owns Layout-label precedence.
