# Local studio

The local studio is Atelier-Kit Level 3 authoring.

It provides a browser UI for editing file-based site content without opening YAML files manually.

## Recommended access — standalone Studio

Prefer `npm run studio:launch` for current operator handoff. P0 is Visitor and standalone Studio; P1 is Desktop Linux; P2 Desktop Windows hardening is suspended; P3 Desktop macOS hardening is backlog. Windows and macOS are not lifecycle-qualified. Prefer standalone Studio (`npm run studio:launch`) for operator handoff while Desktop qualification remains incomplete. See the [superseding ADR 0007 decision](../architecture/adr-0007-production-safe-studio-desktop.md#superseding-product-priority-decision--2026-12-06). The live site stays read-only; editing happens on the client machine only.

The Desktop workflow below remains available subject to platform qualification; Linux independent shutdown/tray qualification is pending. Windows and macOS retain direct-child cleanup and TCP readiness limitations.

1. Operator scaffolds the site and runs `npm install` once.
2. Client installs **Atelier Desktop** (see [`desktop/README.md`](../../desktop/README.md)).
3. Client chooses the site folder → **Open studio** — localhost starts with `ATELIER_STUDIO=1` and opens `/studio` in a webview.
4. Client edits in the browser UI; saves write YAML and images to disk.
5. Publish via `/studio/readiness` or operator-assisted deploy.

Operators can use `npm run studio:launch` instead of Desktop.

## Command (operators)

```bash
npm run studio
npm run studio:launch
```

This starts the dev server on `127.0.0.1` with studio mode enabled and opens the authoring UI at:

```text
http://127.0.0.1:5173/studio
```

During normal development you can also open `/studio` with:

```bash
npm run dev
```

For Local Studio, write routes remain disabled outside development unless
`ATELIER_STUDIO=1` is set.

## Security model

| | |
|---|---|
| **Who can write** | Operator or client with the site folder and an active local studio session |
| **When** | Local dev server running with `ATELIER_STUDIO=1` on `127.0.0.1` |
| **Where** | Localhost only — `config/`, `content/`, approved `static/images/` |
| **Ordinary visitor production** | `/studio` returns **404**. Never set `ATELIER_STUDIO=1` on Vercel or other hosted environments |

Implementation: `src/lib/server/studio-guard.js`. Full decision record: [ADR 0007](../architecture/adr-0007-production-safe-studio-desktop.md).

This Local Studio guide does not cover the private Hosted authoring deployment:
it is a separate, explicitly configured runtime with a deliberately limited
surface. See [the Hosted Studio operator runbook](./hosted-studio.md).

## Studio scope

The studio edits:

- site identity, header logo and favicon (`config/site.yaml`, `static/images/site/`)
- site appearance — background and text colors (`config/site.yaml` → `appearance`)
- contact actions (`config/contact.yaml`)
- about page (`config/about.yaml`)
- catalog labels and visible fields (`config/catalog.yaml`)
- items with photo upload (`content/items/*.yaml`, `static/images/items/`)
- collection-wide Home/page eyebrows (`config/collections.yaml`) and collections (`content/collections/*.yaml`)
- news posts (`content/news/*.yaml`)
- Signal Cloud questions, answer labels and optional public FAQ answers (`config/signal-clouds.yaml`)
- Signal Cloud answer shape in **Visitor appearance** (`site.appearance.signal_option_style` in `config/site.yaml`): **Standard** (the default) or **Clouds**. This changes presentation only.
- publish readiness via Content Doctor (`/studio/readiness`)

The studio does **not** yet:

- deploy the site (use `npm run publish -- --deploy`);
- edit Svelte layout or theme code;
- support multi-user permissions or revision history.

## What the studio does

- loads current site content;
- saves changes back to YAML files and item images;
- runs structural validation after each save;
- shows plain-language save results;
- links to the public site preview in a separate tab.

### Studio routes

| Route | Purpose |
|---|---|
| `/studio` | Site identity, appearance, contact settings |
| `/studio/about` | About page |
| `/studio/catalog` | Catalog vocabulary and visible fields |
| `/studio/items` | List items |
| `/studio/items/new` | Create a new item |
| `/studio/items/[id]` | Edit one item and upload its photo |
| `/studio/collections` | Edit collection-wide Home/page eyebrows, list and reorder collections |
| `/studio/collections/[id]` | Edit one collection |
| `/studio/news` | List news posts |
| `/studio/news/new` | Create a news post |
| `/studio/news/[id]` | Edit one news post |
| `/studio/signal-clouds` | Visitor questions, answer labels and public FAQ projection |
| `/studio/readiness` | Content Doctor publish review |
| `/studio/help` | Safe studio access and publishing guidance |

## News YAML ownership

Existing files under `content/news/*.yaml` may contain client-owned unrelated
top-level fields alongside the Studio-managed News fields. Normal Studio edits
to an existing News post preserve those unrelated top-level values, including
nested objects and arrays, but they are preserved data only: they are not form
fields in Studio and do not gain generic Atelier-Kit runtime semantics.

New News posts created in Studio contain only canonical News fields.

## Signal Clouds and the public FAQ

Open `/studio/signal-clouds` to edit each shared visitor question.

For every Signal Cloud, Studio exposes:

- whether the question is enabled on item pages;
- the shared question and hint;
- selectable answer labels;
- whether the same question is visible on `/faq`;
- the official public FAQ answer;
- an optional group heading;
- an optional non-negative integer order.

The public FAQ does not use a separate content file. Studio writes the nested `faq` object into the same record in `config/signal-clouds.yaml`.

A FAQ entry is published only when:

- the Signal Cloud is enabled;
- **Show on the public FAQ page** is selected;
- the shared question is non-empty;
- the public answer is non-empty.

Studio requires the public answer when FAQ visibility is selected and rejects invalid FAQ data before writing YAML. Structural validation applies the same rules when running `npm run content:validate`.

The FAQ link appears in public navigation only when at least one eligible entry exists. `/faq` itself remains available with an empty state when no FAQ is published. Eligible entries also generate schema.org `FAQPage` JSON-LD automatically.

There is no visitor inbox, submission queue or moderation workflow. FAQ content is entirely editorial.

## Item photos

Upload a JPG, PNG or WebP file from the item editor. The studio saves it under `static/images/items/` and updates the item `image_file` automatically using the item id.

Example result:

```text
static/images/items/anello-onda.jpg
```

```yaml
image_file: /images/items/anello-onda.jpg
```

## Item relationships

The new-item and item-edit forms share the same relationship editor in Studio and Atelier Desktop. Add any free-form relationship type, search the catalog by item title or id, and optionally add a display label. Studio shows titles to the operator but saves stable target ids:

```yaml
relations:
  - type: related-to
    target: matching-necklace
    label: Matching piece
```

Studio rejects incomplete rows, self-references, missing (including deleted or renamed) targets, and duplicate type/target pairs before writing. Removing the final relationship removes `relations` from the YAML rather than writing an empty field.

## Site appearance

From `/studio`, choose a color preset or set custom base, accent and text colors. Values are saved under `config/site.yaml`:

```yaml
site:
  name: "My Studio"
  appearance:
    preset: warm
```

Color presets: `warm` (default), `neutral`, `dark`, `noir`, `intimate`, `space`,
`funny-coloured`, and `custom` with explicit hex colors. The color preset and font preset are
separate settings: changing one does not change the other.

Optional **background image** upload (JPG/PNG/WebP) saved to `static/images/site/background.*`.

## Site favicon

Open **Site → Identity** to upload a custom browser tab icon. Studio accepts JPG, PNG and WebP files, saves them under `static/images/site/favicon.*`, and writes the public path to `config/site.yaml`:

```yaml
site:
  favicon: /images/site/favicon.png
```

Remove the custom favicon to fall back to the default Atelier-Kit `/favicon.svg`.

## Hero banner focal point

Open **Site → Hero** to control which part of a cropped hero image remains visually important across responsive layouts.

When a Hero image is available, Studio shows the shared GiadaWare UI focal-point control alongside the preview. Click or move the marker to choose the focal position, preview the resulting crop, and save it with the Hero configuration.

The persisted value is normalized:

```yaml
site:
  hero_banner:
    focal_point:
      x: 0.28
      y: 0.35
```

Use **Reset focal point to center** to return to the default centered behavior. Reset removes the optional `focal_point` field. The operation changes only configuration metadata; it does not crop, rewrite or replace the source image.

## Atelier Mark

**Atelier Mark** is inline text emphasis for short site identity fields. Operators wrap words with theme-color tokens or registered font presets instead of HTML or custom CSS.

**Studio:** open **Site → Identity**. Use the toolbar above **Tagline**, **Intro title**, **Home intro** and **Signature** to wrap a selection. A live preview shows the result with the current appearance preset.

**YAML fields:** `tagline`, `intro_title`, `hero_intro`, `hero_signature` in `config/site.yaml`.

| Token | Visitor color |
|-------|----------------|
| `{accent}…{/accent}` | Accent |
| `{intro}…{/intro}` | Intro title |
| `{heading}…{/heading}` | Heading |
| `{muted}…{/muted}` | Muted text |
| `{white}…{/white}` | Explicit white (check background contrast) |
| `{black}…{/black}` | Explicit black (check background contrast) |
| `{larger}…{/larger}` | One controlled size increase |
| `{smaller}…{/smaller}` | One controlled size decrease |
| `{font:fraunces}…{/font}` | Fraunces preset (or another Site appearance font ID) |

- Literal braces: `{{` and `}}`
- No nesting, including color + font
- Font URLs, free-form names, CSS and unknown presets are invalid; `system` makes no external request
- Invalid markup blocks Studio **Save**
- Commands require a selection. Use **Remove formatting** to preserve text while stripping supported tokens.
- `npm run content:doctor` warns before publish

Full operator guide: [`editorial-markup.md`](editorial-markup.md). In Studio, open **Help** (`/studio/help`) for a short summary.

## Operator language

Studio labels, save messages, Content Doctor output and `npm run publish` banners follow `site.language` in `config/site.yaml`. Supported operator locales: **English** (`en`) and **Italian** (`it`).

The Studio language selector changes presentation/configured language only. It does not grant authority or alter validation, save/mutation or runtime semantics. When localization is unsupported or missing, deterministic English fallback applies. See [ADR 0005](../architecture/adr-0005-operator-ui-i18n.md).

## Recommended access

The studio is **local authoring only**. Follow these rules:

1. **Clients:** use standalone Studio (`npm run studio:launch`) with operator assistance; Desktop remains subject to platform qualification (see [`desktop/README.md`](../../desktop/README.md)).
2. **Operators:** start with `npm run studio:launch` from the client site folder.
3. Bind to localhost only — do not expose the dev server on your network.
4. `/studio` write routes are disabled in ordinary visitor production builds.
   Never set `ATELIER_STUDIO=1` on Vercel or other hosted environments.
5. Preview visitor pages at `http://127.0.0.1:5173/` in a separate tab after saving.
6. **Publish:** open `/studio/readiness` and click **Put site online** (or **Metti online**). No terminal commands required.
7. Keep Git backups before large edits. Item photos live in `static/images/items/`.

Open `/studio/help` for this guidance in the studio UI.

## Related docs

- [`../architecture/adr-0007-production-safe-studio-desktop.md`](../architecture/adr-0007-production-safe-studio-desktop.md) — production-safe authoring decision (Path B)
- [`../architecture/adr-0002-local-studio-research.md`](../architecture/adr-0002-local-studio-research.md)

## What the studio does not do

- initialize Git (operator sets this up at handoff);
- link Vercel or GitHub (operator sets this up at handoff);
- expose write access on the public production URL.

## Before publishing

Open **`/studio/readiness`** in Atelier Desktop or local studio:

1. Review **Content Doctor** notes in plain language.
2. Click **Put site online** / **Metti online** when ready.

The studio runs content checks, build, save, and deploy in the background. You see plain-language success or failure messages; technical details are optional.

**Operator alternative:** from the project folder:

```bash
npm run publish
npm run publish -- --deploy
```

Requires Git `origin`, credentials and a linked Vercel project — configured during operator handoff, not by the client.

See [`deploy-vercel.md`](deploy-vercel.md) and [`../product/service-package.md`](../product/service-package.md).

## Related docs

- [`../architecture/adr-0007-production-safe-studio-desktop.md`](../architecture/adr-0007-production-safe-studio-desktop.md)
- [`../architecture/adr-0003-publishing-and-service-model.md`](../architecture/adr-0003-publishing-and-service-model.md)
- [`../product/product-levels.md`](../product/product-levels.md)
- [`../product/no-code-roadmap.md`](../product/no-code-roadmap.md)
- [`content-doctor.md`](content-doctor.md)
- [`editorial-markup.md`](editorial-markup.md)

## Item galleries

The item editor currently manages the legacy cover image fields: `image_file`, `image_alt`, and the single item upload control.

Multi-image item galleries are supported in YAML through `images`. When an existing item has `images`, Studio preserves the gallery on save and syncs the effective cover entry with the edited cover path and alt text.

Studio add, upload, reorder, and remove controls for gallery entries are not implemented yet. Edit galleries manually in `content/items/*.yaml` and run `npm run content:validate`.
