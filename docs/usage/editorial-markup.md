# Atelier Mark — editorial inline tokens

**Atelier Mark** lets operators emphasize words in short site texts using **semantic emphasis, theme colors and registered font presets**, not CSS or HTML.

ADR: [`docs/adr/0008-atelier-mark-editorial-inline-tokens.md`](../adr/0008-atelier-mark-editorial-inline-tokens.md)

## Where it works

Studio → **Site identity**:

- Tagline
- Intro title
- Home intro text (per paragraph)
- Multiline hero signature (validated per paragraph and rendered in its existing single signature element)

The same contract is used by every Studio field rendered with `MarkedTextField`, including
hero banner copy, catalog and collection copy, About, items, news, footer/layout labels,
contact labels and Signal Cloud editorial text. The canonical field-by-field list is
[`docs/architecture/marked-text-inventory.md`](../architecture/marked-text-inventory.md).

News currently uses Atelier Mark for title, excerpt and standard body. The
planned body-only Markdown contract is explained [below](#planned-news-body-markdown-issue-374);
this documentation phase does not enable it in Studio or on the visitor site.

Plain text without `{` is unchanged.

## Syntax

| Markup | Visitor effect |
|--------|----------------|
| `{accent}…{/accent}` | Accent (`--site-accent-color`) |
| `{intro}…{/intro}` | Intro title color |
| `{heading}…{/heading}` | Heading color |
| `{muted}…{/muted}` | Muted text |
| `{white}…{/white}` | Explicit white (`#fff`) |
| `{black}…{/black}` | Explicit black (`#000`) |
| `{larger}…{/larger}` | One controlled increase (`1.2em`) |
| `{smaller}…{/smaller}` | One controlled decrease (`0.85em`) |
| `{strong}…{/strong}` | Semantic strong emphasis (`font-weight: 700`) |
| `{em}…{/em}` | Semantic italic emphasis (`font-style: italic`) |
| `{font:fraunces}…{/font}` | Fraunces font preset |

Font IDs are exactly the presets from Site appearance: `system`, `inter`, `source-serif`, `fraunces`, `dm-sans`, `lora`. Inline fonts override the site-wide font only for the wrapped text. `system` uses the device sans-serif and makes no external request; Google Fonts are loaded only for presets actually used by the site-wide setting or inline markup. URLs, free-form family names, CSS and unknown presets are rejected.

- Literal braces: `{{` and `}}`
- **No nesting**, including between color and font tags
- Unknown or unclosed tags are rejected on save
- Size tokens have one semantic level only: there are no numeric values or arbitrary sizes.
- `strong` and `em` are fixed semantic-emphasis tokens; they accept no values, HTML or custom styles.
- White and black are explicit presets, not theme colors. The operator must check contrast against the chosen background.

### Example

```yaml
site:
  tagline: "{accent}Narrativa breve e seriale tra la satira ed il surreale.{/accent}"
```

## Studio

Use the toolbar buttons and font selector to format a non-empty selection. Preview and visitor both use `EditorialText` and the same parser/class mapping.

- An empty selection changes nothing and leaves commands disabled with an accessible instruction.
- A partial plain-text selection is wrapped while surrounding text is preserved.
- Applying the same token to its already marked inner text is a no-op.
- Applying a different token replaces the complete surrounding token; nesting is never produced.
- A selection inside a token is accepted only when it contains all of that token's inner text. Cutting inner text, a delimiter, `{{` or `}}` is rejected.
- A selection may contain plain text, complete tokens and complete escaped-brace pairs. Replacement removes only the included controlled delimiters and preserves the escaped source before applying one outer token.
- **Remove formatting** strips supported Atelier Mark tokens from the selection without deleting its text or decoding escaped braces. Selecting the complete field removes all supported markup.
- Incomplete or unknown markup is shown as an error, blocks save, and must be fixed before toolbar transformations continue.

Open **Studio → Help** (`/studio/help`) for a short operator summary in the studio UI.

## Validation

- Studio **Save** fails on invalid markup
- `npm run content:doctor` warns before publish
- Metadata, search, feeds, JSON-LD and accessible labels use the parser's safe plain projection. Invalid control delimiters are omitted while explicitly escaped braces remain visible.

## Limitations

- Structural Markdown formatting (headings, lists, links and code blocks) is
  not provided by Atelier Mark. The original v1 exclusion of item/news bodies
  is historical: the current [inventory](../architecture/marked-text-inventory.md)
  includes marked item description/notice and standard News body.
- Custom hex colors or HTML
- Custom font names, URLs or CSS
- Nested tags
- Arbitrary sizes or colors

## News body Markdown (#383 / #374)

New standard News entries created in Studio store `body_format: markdown` with the original `body` string. The Markdown text area and its expandable preview use the same safe profile as the Visitor. Titles and excerpts still use Atelier Mark. BookReading keeps its existing structured or legacy behavior.

Existing News without `body_format` permanently retain Atelier Mark, as do records explicitly marked `atelier-mark`. Unknown, empty or null values are rejected. Saving does not convert an older article. To adopt a specific existing article, an operator must make and verify an explicit editorial decision; this Kit migration does not change the Club's published article.

The shared Giada UI bounded CommonMark profile supports inline emphasis, code and safe links; paragraphs, headings, lists, blockquotes, fenced code and thematic breaks. Raw HTML is displayed as inert text, unsafe URLs do not become links, and Markdown image syntax produces alternative text rather than loading resources. Atelier Mark tokens inside Markdown are ordinary text.

The source string is preserved in YAML, including indentation, trailing spaces, blank lines and terminal newlines. The browser textarea uses LF line endings (multipart CRLF is normalized at the input boundary; unchanged existing source round-trips exactly). Do not remove Markdown markers manually. Use literal YAML blocks (`|`, `|-`, `|+`) for readable external editing when needed.

See the [News body contract](../architecture/news-markdown-contract.md) and [migration record](../architecture/giada-ui-canonical-migration.md). No registry publication or Club adoption is included.

## Legacy tagline display configuration

`tagline_display.wrap` and `tagline_display.quote_color` are retired. Existing YAML files
that still contain them continue to load: the visitor and Studio ignore the object, and a
normal Studio save leaves it untouched instead of rewriting client-owned legacy data. New
scaffolds do not generate it. It can be removed manually whenever that file is next reviewed.
