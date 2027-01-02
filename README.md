# Atelier-Kit

Atelier-Kit is a lightweight configurable showcase kit for makers, artists, artisans and small creative activities.

It is designed for people who want a clean online catalog for handmade items without starting a full e-commerce project.

## Public vertical demos

[<img src="docs/images/lume-di-forgia-cover.webp" width="260" alt="Lume di Forgia: illustrative jewelry showcase">](https://lume-di-forgia-atelier-kit.light-lark-5639.chatgpt.site/) [<img src="docs/images/linea-infissi-cover.webp" width="260" alt="Linea Infissi: illustrative window showcase">](https://linea-infissi-anteprima.light-lark-5639.chatgpt.site/)

[Lume di Forgia](https://lume-di-forgia-atelier-kit.light-lark-5639.chatgpt.site/) · [Linea Infissi](https://linea-infissi-anteprima.light-lark-5639.chatgpt.site/)

## Core idea

Configure the site, add items and images, deploy the showcase.

No cart. No checkout. No accounts. No public comments. No contact-form swamp.

## Studio — local authoring

Atelier-Kit includes **Studio**, a browser-based editor for the whole site — no YAML by hand, no WordPress, no database.

From the project folder:

```bash
npm run studio
```

Opens `http://127.0.0.1:5173/studio` on localhost only. Studio writes directly to `config/`, `content/` and item images on disk.

**What you can edit in Studio**

- Site identity, appearance, layout, hero, footer, contact and social links
- Catalog items (with photo upload), collections, news, Signal Clouds and public FAQ answers
- About page and publish readiness (Content Doctor + **Put site online**)

**Ordinary Visitor production stays read-only.** Local Studio and **Atelier Desktop** (Tauri) remain the default authoring paths. Atelier-Kit also supports a separately configured **private Hosted Studio** with server-side authentication, persistent state and repository-backed authoring; it is not enabled by ordinary Visitor deployments.

→ Local Studio: [`docs/usage/studio.md`](docs/usage/studio.md) · Hosted Studio: [`docs/usage/hosted-studio.md`](docs/usage/hosted-studio.md) · Desktop: [`desktop/README.md`](desktop/README.md)

## Features

- SvelteKit application.
- Vercel-ready deployment.
- YAML-driven site identity.
- YAML-driven catalog settings.
- YAML-driven item/card content.
- File-based item/card CRUD.
- Nested item meta information.
- Static images.
- Configurable Signal Clouds.
- Single-choice Signal Cloud answers.
- Browser-local Signal Cloud selections.
- Copyable Visitor Brief generated from Signal Cloud selections.
- Public `/faq` page projected from selected Signal Cloud records.
- Conditional FAQ navigation and schema.org `FAQPage` JSON-LD.
- Placeholder image for quick setup.
- Content validation script.
- Content Doctor pre-publish warnings.
- Local studio for browser-based editing (`npm run studio`).
- Item photo upload in studio with automatic image paths.
- About page (`config/about.yaml`, `/about`).
- Publish prep script (`npm run publish`).
- Client site scaffolds and guided `site:wizard`.
- Client site upgrade command (`npm run site:upgrade`).
- Configurable site appearance from studio.
- Item meta presets for common creative showcase types.
- **Micro-CMS discovery:** XML sitemap (`/sitemap.xml`), `robots.txt`, RSS feed (`/news/rss.xml`), client-side search on items and news.
- **Structured data:** JSON-LD on news, about and eligible FAQ pages.
- **Atelier Desktop** (Tauri) for client authoring without exposing `/studio` on production (ADR 0007).
- **Put site online** — one-click publish from `/studio/readiness` without terminal commands for the client.

## Current release

Latest official release: **v0.6.0** — item-scoped Signal Clouds, Linux Desktop lifecycle hardening, and a patched Vite toolchain. Windows lifecycle hardening and macOS qualification remain incomplete.

See [GitHub Releases](https://github.com/gcomneno/atelier-kit/releases) for highlights and validation notes.

## Quick start

Requires Node.js 24 LTS, minimum 24.11.0 (`>=24.11.0 <25`), and npm.
Use a qualified patched Node 24.x for development; `.nvmrc` selects major 24
with `nvm use` without changing the NVM default. Windows ia32 is unsupported.

Install dependencies:

```bash
npm install
```

Run the development server:

```bash
npm run dev
```

Create a first item:

```bash
npm run item:new -- my-first-item "My First Item"
```

Validate content and build:

```bash
npm run item:validate
npm run check
npm run build
```

Preview the site locally:

```bash
npm run preview
```

Open Studio (local authoring UI):

```bash
npm run studio
```

## First customization path

For a first real setup, edit files in this order:

1. `config/site.yaml` for site name, tagline and footer text.
2. `config/catalog.yaml` for catalog vocabulary and visible fields.
3. `config/signal-clouds.yaml` for lightweight visitor preference questions.
4. `content/items/` for item records.
5. `static/images/items/` for item images.

The fastest useful path is:

```bash
npm run item:new -- ceramic-bowl "Ceramic Bowl"
npm run item:list
npm run item:validate
npm run dev
```

Then edit:

```text
content/items/ceramic-bowl.yaml
```

## Item/Card CRUD

Atelier-Kit 1.0 uses file-based CRUD.

Helper commands:

```bash
npm run item:new -- my-first-item "My First Item"
npm run item:list
npm run item:validate
```

- Create: run `npm run item:new -- <id> "<Title>"`, then edit the generated YAML file.
- Read: the homepage and `/items/<id>` pages are generated automatically.
- Update: edit the YAML file or replace the image.
- Delete: remove the YAML file and optionally remove the image.
- Validate: run `npm run item:validate`.

This keeps the template simple and avoids database, login and admin-dashboard complexity.

## Item relationships

Item YAML can optionally describe ordered, typed relationships to other item ids:

```yaml
relations:
  - type: "inspired-by"
    target: "earlier-work"
    label: "Earlier study"
  - type: "part-of"
    target: "summer-project"
```

`type` and `target` are required non-empty strings; `label` is an optional display label. Values are trimmed while loading, and a blank label is omitted. Item records without `relations` remain compatible and load with `relations: []`.

Relationship types are open and domain-neutral, not a fixed vocabulary. Validation requires targets to exist, rejects self-references by default, and rejects repeated edges with the same trimmed `type` and `target` (labels do not make an edge unique). Cycles between different items and one-way relationships remain valid.

## Nested meta information

Item detail pages can render configurable meta information from each item YAML file.

Example:

```yaml
meta:
  - label: "Material"
    value: "Ceramic"

  - label: "Object details"
    children:
      - label: "Finish"
        value: "Matte glaze"
      - label: "Care"
        value: "Dust gently"
```

Meta entries support:

- `label`;
- optional `value`;
- optional `children`.

Use nested children for simple submeta structures. Keep nesting shallow unless there is a clear reason.

## Signal Clouds

Signal Clouds are configurable word-cloud-style questions shown on item pages.

They let visitors express a lightweight preference or perception without accounts, comments, names or email addresses.

Rules:

- one cloud represents one question;
- each cloud is always single-choice;
- visitors may change their answer;
- changing an answer replaces the previous local selection;
- multiple-choice clouds are intentionally out of scope;
- no public counters are shown;
- no personal data is collected.

## Public FAQ

A Signal Cloud can optionally publish an official editorial answer on `/faq`.

The FAQ is configured inside the same record in `config/signal-clouds.yaml`; there is no separate FAQ content file.

A record appears publicly only when the cloud is enabled, `faq.visible` is true, and both the shared question and `faq.answer` are non-empty. Optional `faq.group` and non-negative `faq.order` values control presentation.

When at least one eligible entry exists, Atelier-Kit adds the FAQ link to public navigation, includes `/faq` in the XML sitemap, and emits schema.org `FAQPage` JSON-LD. Otherwise `/faq` shows an empty state, the navigation link stays hidden, and the sitemap omits `/faq`.

FAQ publishing is purely editorial: there is no visitor submission endpoint, inbox, moderation queue or stored message.

## Visitor Brief

Visitor Brief turns Signal Cloud selections into a short copyable plain-text note.

A visitor can select impressions on an item page, copy the generated brief and paste it into email, WhatsApp, Instagram, Signal or another external contact channel.

No account, textarea, form backend, database or server-side storage is required.

## Project structure

- `config/site.yaml` configures the site identity.
- `config/catalog.yaml` configures catalog vocabulary and visible fields.
- `config/signal-clouds.yaml` configures Signal Cloud questions and answers.
- `content/items/` contains item records.
- `static/images/items/` contains item images.
- `docs/` contains product, architecture and usage notes.
- `src/` contains the SvelteKit application.

## Development

Run all checks before pushing:

```bash
npm run item:validate
npm run check
npm run build
```

The repository also includes a GitHub Actions workflow that runs validation on pushes and pull requests.

## Content Doctor

Atelier-Kit includes a non-fatal pre-publish doctor.

The validator checks structural correctness:

```bash
npm run content:validate
```

The doctor checks publishing readiness:

```bash
npm run content:doctor
```

It warns about starter/demo content such as placeholder images, `Replace with` text, demo notices, test item ids and placeholder contact addresses.

Use strict mode when you want warnings to fail the command:

```bash
npm run content:doctor -- --strict
```

## Deploy

Atelier-Kit uses the Vercel adapter.

The Vercel CLI used for production deployment is locked in the repository
dependency graph. Install dependencies first:

```bash
npm ci
```

Production deploy:

```bash
npm run publish -- --deploy
```

The publish command uses only the repository-local Vercel CLI and fails closed
if that dependency is missing.

See `docs/usage/deploy-vercel.md` for the pre-deploy checklist.

## Documentation

- `docs/usage/configuration.md` explains the YAML configuration files.
- `docs/usage/customization.md` explains the first customization workflow.
- `docs/usage/editorial-markup.md` explains Atelier Mark inline text emphasis.
- `docs/usage/deploy-vercel.md` explains Vercel deployment.
- `docs/usage/public-demo.md` explains the isolated public Demo deployment, abuse boundaries and deterministic reset.
- `docs/usage/contact-flow.md` explains the no-textarea contact flow.
- `docs/usage/content-doctor.md` explains pre-publish checks.
- `docs/usage/item-presets.md` explains item meta presets.
- `docs/usage/collections.md` explains file-based collections.
- `docs/recipes/README.md` lists practical customization recipes.
- [`docs/recipes/zoo-client-handoff.md`](docs/recipes/zoo-client-handoff.md) — operator step-by-step for a zoo / wildlife park showcase (wizard + studio + deploy).
- `docs/client-intake.md` provides a reusable first-site client brief.
- `docs/usage/client-scaffold.md` explains how to create a separate client site scaffold.
- `docs/usage/scaffold-templates.md` explains supported scaffold templates and their boundaries.
- `docs/usage/manual-client-setup.md` explains manual client setup when no template fits.
- `docs/product/positioning.md` explains the product direction.
- `docs/product/micro-cms-positioning.md` explains the micro-CMS contract and WordPress comparison.
- `docs/product/micro-cms-epic.md` tracks the micro-CMS epic and issues.
- `docs/product/product-levels.md` explains developer-assisted, guided and no-code levels.
- `docs/product/customer-support-contract.md` explains customer support obligations and boundaries.
- `docs/product/no-code-roadmap.md` explains the staged no-code authoring roadmap.
- `docs/usage/site-wizard.md` explains the guided setup wizard.
- `docs/usage/studio.md` explains Studio and Atelier Desktop authoring.
- `docs/architecture/adr-0001-configurable-showcase-kit.md` explains the main architecture decision.
- `docs/architecture/adr-0002-local-studio-research.md` records local studio architecture research.
- `docs/architecture/adr-0007-production-safe-studio-desktop.md` records the production-safe authoring decision.

## Support

Atelier-Kit is open-source under the MIT license.

People who can configure it themselves can use it freely.

People who want help configuring, customizing or deploying it may support the author or request paid setup/customization work.

Customer support, when included by agreement or handoff, is bounded by
[`docs/product/customer-support-contract.md`](docs/product/customer-support-contract.md).

To report bugs, suggest scoped features or improve docs, see [`CONTRIBUTING.md`](CONTRIBUTING.md). Please use the GitHub issue templates — blank issues are disabled.

## Status

Atelier-Kit is an early-stage **micro-CMS for creative showcases** — file-based content, **local Studio** / Atelier Desktop authoring, and static-friendly deploy.

See [`docs/product/micro-cms-positioning.md`](docs/product/micro-cms-positioning.md) for scope and maturity.
