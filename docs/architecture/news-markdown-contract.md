# News body Markdown contract

## Status and scope

**Status:** Phase 1 documentation contract for Atelier-Kit
[#374](https://github.com/gcomneno/atelier-kit/issues/374). This records the
approved ownership and compatibility rules for later implementation. It does
not implement Markdown, change dependencies or exports, migrate content, or
claim that the Club reproduction is fixed.

The current standard News route splits `body` into editorial paragraphs and
renders them through `EditorialText`. Studio, validation and plain projections
currently treat that field as Atelier Mark. The proposed integration changes
only the standard News body path; News `title` and `excerpt` remain Atelier
Mark. `BookReading`, `reading_format`, `reading_blocks`, their selection rules
and legacy compatibility remain unchanged under the
[structured-reading contract](structured-reading-contract.md).

## Ownership

| Concern | Owner | Boundary |
| --- | --- | --- |
| Safe generic Markdown parsing/rendering | Giada UI | Neutral source input; no News model, routes, YAML or Atelier Mark grammar |
| Markdown plain-text projection | Giada UI | Same syntax and security profile as visual rendering; usable from Node |
| News schema and `body_format` resolution | Atelier-Kit | Resolve the record before selecting a renderer or plain projection |
| Studio editor, preview and operator help | Atelier-Kit | Choose the correct editor from the resolved format; own localization and form state |
| Structural validation and Content Doctor | Atelier-Kit | Validate the field contract and dispatch to the correct format rules |
| YAML persistence, creation and edit merge | Atelier-Kit | Preserve source and unrelated client-owned data; enforce write boundaries |
| Visitor rendering, excerpts, search, metadata, JSON-LD and RSS | Atelier-Kit | Integrate the generic renderer/projection and retain consumer output escaping |
| Theme, layout, heading placement and navigation | Atelier-Kit | Map neutral presentation hooks without weakening package security |

Giada UI must not depend on Atelier-Kit. Atelier Mark parsing, authoring,
validation and font discovery remain Atelier-Kit concerns. Generic Markdown is
a separate admitted responsibility, not extraction of `EditorialText`,
`MarkedTextField` or `BookReading`.

## Persisted format and permanent compatibility

`body` remains a YAML string. The additional optional `body_format` field is
an explicit discriminator, not a new content storage system.

| Persisted `body_format` | Standard News body interpretation |
| --- | --- |
| Field absent | Legacy Atelier Mark, permanently |
| `atelier-mark` | Explicit legacy Atelier Mark |
| `markdown` | Safe Markdown using the Giada UI contract |
| Any other explicit value | Validation/resolution error; no renderer fallback |

An explicit empty string, `null`, non-string value, unknown spelling or casing
is invalid. Absence alone selects the compatibility default. Do not infer the
format from source punctuation, dates, IDs, client names or apparent Markdown.
Do not retry with another parser after failure.

Once implemented, every new standard News record must explicitly persist
`body_format: markdown`. Creation defaults must not be reused to interpret
existing records. Editing a record with no discriminator must keep it on the
legacy path and must not add `markdown` implicitly; explicit `atelier-mark`
must also remain legacy. Ordinary save, reorder, upload, scaffold upgrade and
publication must not convert formats or migrate existing content.

The following is a future standard News example, not a claim of current
runtime support:

```yaml
id: studio-update
title: "{strong}Studio update{/strong}"
date: "2026-11-01"
body_format: markdown
excerpt: "A short {em}editorial{/em} introduction."
body: |-
  ## Work in progress

  **New work**, *small details*, and `process notes`.

  - First study
  - Second study
```

Atelier Mark tokens inside a Markdown body are ordinary source text, not a
second formatting pass. Markdown delimiters in a legacy body remain subject
to existing Atelier Mark behavior. Title and excerpt never inherit the body
format. Book reading content does not acquire Markdown through this work.

## Source preservation and authoring

Preserve the decoded Markdown source string through load, form submission,
validation, preview and save. Leading indentation, tabs, blank lines, trailing
spaces, line breaks and terminal newlines can be meaningful. Do not apply
unconditional `trim()`, split-and-rejoin paragraphs, fold whitespace, or
serialize rendered HTML back into `body`. A non-empty check may inspect a
trimmed copy without replacing the persisted source.

YAML serialization must round-trip the source string; retaining identical YAML
quoting or scalar style is not required by this source-value contract. Literal
block scalars are suitable examples; avoid folded scalars when line breaks
matter. Existing trusted client-owned fields must retain the established News
edit-merge behavior. Browser-submitted unrelated fields do not become
canonical News fields.

The future Markdown editor and preview must use the same package profile as
the visitor. The legacy `MarkedTextField` and toolbar remain appropriate only
for Atelier Mark fields. A format switch or conversion workflow is outside
this phase; previewing or saving must not silently provide one.

## Generic profile and safety

The package-side design is recorded in Giada UI's
[Markdown contract](https://github.com/gcomneno/giadaware-ui-components/blob/main/docs/architecture/markdown-contract.md).
That link identifies the companion document, not evidence of merged code.

A bounded CommonMark profile and `markdown-it` are **proposals subject to
verification**. No parser dependency, version or complete dialect has been
selected by this documentation phase. The useful target includes emphasis,
inline code, links, paragraphs, headings, ordered/unordered lists, blockquotes,
code blocks and thematic breaks. Line-break behavior, exact supported syntax
and presentation must be characterized before implementation is accepted.

Required safety rules apply regardless of engine: raw HTML must not execute;
text and code must be escaped; executable or otherwise unsafe URL schemes must
not become active links or resources. MDX, scripts, arbitrary HTML/CSS,
consumer-supplied parser plugins and executable embeds are outside this
bounded feature. Consumer presentation hooks cannot override escaping, URL
checks, disabled constructs or any other package security restriction.

## Plain consumers

Atelier-Kit must resolve format once and dispatch both visual rendering and
plain projection consistently. Markdown bodies use Giada UI's plain helper;
legacy bodies, titles and explicit excerpts retain `markedTextToPlainText`.
Do not strip Markdown with consumer regexes or run Markdown through the
Atelier Mark parser.

Fallback excerpts must project the body with its resolved format before
consumer truncation or first-line selection. Audit visitor lists/cards,
search, document descriptions, social metadata, JSON-LD, RSS and accessibility
fallbacks wherever they consume body-derived text. Existing plain-only fields
such as image alt text stay plain-only. XML, JSON and HTML attribute escaping
remain the responsibility of their respective consumer serializers; plain
projection is not an output-context sanitizer.

## Package artifact and consumer adoption

The Markdown component's root export and a helper-only
`giadaware-ui-components/markdown` Node entry are **PROPOSED**, not implemented
or finalized. Exact names, signatures, export conditions, types and graph
rules require package review and real packed-consumer verification. Node
helpers must not pull Svelte components, browser APIs or CSS into feeds and
other server consumers.

Package implementation, immutable artifact migration and Atelier-Kit adoption
are separate reviewable steps. A new artifact must have its own source commit,
path/filename and checksum; never overwrite a previously pinned tarball even
when the package version is unchanged. Verify the exact new bytes in a clean
consumer before updating the kit's dependency, lockfile and integration.
Retain the prior artifact and pin for rollback. No artifact work occurs in
Phase 1, and no registry publication is authorized.

Existing Club content requires separate explicit adoption after package and
kit support are verified. Do not rewrite its published source, infer Markdown
from visible `**`, or claim the original reproduction passes merely because
new records default to Markdown. An adoption change must explicitly select
the format and verify the actual page and downstream projections.

## Future acceptance evidence

These are gates for later work, not tests run or results obtained in Phase 1:

- package syntax, Unicode, whitespace, nested emphasis, line breaks and code
  fixtures; deterministic SSR, hydration, accessibility and responsive output;
- denial cases for raw HTML, unsafe and obfuscated URLs, malformed input and
  attempted safety bypass through presentation hooks;
- format resolution for absent, explicit legacy, Markdown and invalid values;
  new-record persistence and legacy edit preservation without migration;
- YAML source round trips, client-field preservation, validation/Doctor,
  matching Studio preview and visitor output, plain projections and feeds;
- unchanged title/excerpt behavior and BookReading characterization coverage;
- manifest, dependency/entry graphs, helper-only Node imports and exact packed
  artifact verification, followed separately by kit integration and rollback;
- explicit downstream Club adoption and verification of the reported article.

Related boundaries: [Giada UI ownership](giada-ui-boundaries.md),
[package follow-up plan](giada-ui-package-plan.md),
[marked-field inventory](marked-text-inventory.md) and
[operator guidance](../usage/editorial-markup.md).
