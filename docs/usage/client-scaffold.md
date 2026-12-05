# Client site scaffold

Atelier-Kit can be copied into a separate client site folder with a small starter template.

This is useful when you want to use Atelier-Kit as a product base instead of editing the framework repository directly.

## Command

```bash
npm run site:scaffold -- ../atelier-noir --template writing
npm run site:scaffold -- ../artist-site --template artwork
npm run site:scaffold -- ../quiet-clay --template handmade
npm run site:scaffold -- ../tiny-silver --template jewelry
npm run site:scaffold -- ../my-shelf --template collector
npm run site:scaffold -- ../quiet-room --template furniture
npm run site:scaffold -- ../family-archive --template genealogy
```

The target path is relative to the Atelier-Kit repository.

## Supported templates

See [`scaffold-templates.md`](scaffold-templates.md) for template boundaries, planned templates and when to use manual setup instead.

### `writing`

Creates a starter author/writing showcase.

It maps Atelier-Kit concepts like this:

- Item = novel, short story or narrative project.
- Collection = writing desk, reading path or curated group of works.
- Signal Clouds = atmosphere, reader interest and tone.
- Visitor Brief = a copyable message based on the visitor's selections.
- Contact actions = configured email and optional WhatsApp.

### `artwork`

Creates a starter visual-art showcase for painters, sculptors, illustrators and installation artists.

It maps Atelier-Kit concepts like this:

- Item = artwork, sculpture, piece or installation.
- Collection = series, recent works, available works or exhibitions.
- Signal Clouds = material, presence and visitor interest.
- Visitor Brief = request information about a piece, commission, studio visit or collaboration.
- Contact actions = configured email and optional WhatsApp.

### `handmade`

Creates a starter craft showcase for makers and small handmade-object catalogs.

It maps Atelier-Kit concepts like this:

- Item = handmade object.
- Collection = curated selection, available pieces or seasonal group.
- Signal Clouds = material, use case, style and visitor interest.
- Visitor Brief = request information about an object or custom work.
- Contact actions = configured email and optional WhatsApp.

### `jewelry`

Creates a starter jewelry showcase for rings, pendants, earrings and small wearable collections.

It maps Atelier-Kit concepts like this:

- Item = jewelry piece.
- Collection = collection, available pieces or custom pieces.
- Signal Clouds = material, size, occasion and visitor interest.
- Visitor Brief = request information about a piece, sizing, availability or custom work.
- Contact actions = configured email and optional WhatsApp.

### `collector`

Creates a starter personal collection showcase for trading cards, figurines, stickers, pins and other small collectibles.

It maps Atelier-Kit concepts like this:

- Item = collectible.
- Collection = personal shelf, set group or trade list.
- Signal Clouds = trade intent, meetup preference, looking-for and condition.
- Visitor Brief = a copyable message to start an offline swap conversation.
- Contact actions = configured email and optional WhatsApp (parent-friendly).

### `furniture`

Creates a starter furniture and object-design showcase for chairs, tables, shelves, lamps and interior pieces.

It maps Atelier-Kit concepts like this:

- Item = furniture piece or interior object.
- Collection = room, material group, available pieces or custom work.
- Signal Clouds = material, room, use case and visitor interest.
- Visitor Brief = request information about a piece, dimensions, availability or commission.
- Contact actions = configured email and optional WhatsApp.

### `genealogy`

Creates a public family-history showcase from ordinary Atelier-Kit items.

It maps Atelier-Kit concepts like this:

- Item = person record with biography, dates, places, images and an optional document link.
- Collection = generation, family branch or reviewed research group.
- Item relationship = a directed editorial connection; the demo uses free-form `parent` and `spouse` types.
- `/relationships` = generic relationship overview rendered by the shared visitor graph component.
- Contact and Signal Clouds = disabled by default because this is an archive, not an enquiry catalog.

The generated relationships are not a genealogy schema. Cycles, lateral connections, one-way links and other free-form meanings remain valid. Read [`genealogy-scaffold.md`](genealogy-scaffold.md) for safe demo replacement, privacy and publication steps.

## What the scaffold does

The scaffold command:

- copies Atelier-Kit into a separate target folder;
- excludes `.git`, `node_modules`, `.svelte-kit` and `.vercel`;
- replaces starter item and collection content for the chosen template;
- configures starter Signal Clouds for the chosen use case;
- exposes the generic relationship overview in navigation when item relations exist;
- keeps the generated site file-based and editable.

## What it does not do

The scaffold command does not:

- initialize Git;
- install dependencies;
- create a GitHub repository;
- deploy the site;
- read or parse a filled client intake brief;
- add a CMS, database, admin UI, ecommerce, blog or contact-form backend.

Those steps remain explicit and manual.

If no template fits, use [`manual-client-setup.md`](manual-client-setup.md).

## Replacing an existing target

By default, the command fails if the target already exists.

Use `--force` only when you intentionally want to delete and recreate the target folder:

```bash
npm run site:scaffold -- ../artist-site --template artwork --force
```

## After scaffolding

Fresh scaffolds inherit the Node 24 engine, exact Node 24 typings and lockfile,
`.nvmrc` selecting 24, and explicit Vercel `nodejs24.x` runtime from the Kit.
Use a qualified patched Node 24.x (minimum 24.11.0) before installing dependencies.

The scaffold detects the source checkout version and generates a canonical, Git-trackable
`.atelier-kit-version` file in the client. Atelier-Kit itself does not maintain that generated file.

Run the generated site checks from the new client folder:

```bash
cd ../artist-site

npm install

npm run content:validate
npm run item:validate
npm run content:doctor
npm run check
npm run build
```

`content:doctor` should warn about placeholders. That is expected until the scaffold content is replaced with real client content.

For a public launch pass, use:

```bash
npm run content:doctor -- --strict
```

## Recommended workflow

1. Fill `docs/client-intake.md` with the client.
2. Choose a scaffold template or manual setup path.
3. Run the scaffold command.
4. Replace placeholder identity, contact, item and collection content.
5. Run validation and build checks.
6. Initialize Git in the separate client folder.
7. Publish or deploy only when the content is ready.

## Upgrading an existing client site

The Node 24 baseline requires a separately reviewed migration for older consumers.
Run the **current Kit's** upgrader from the Kit checkout:

```bash
node scripts/site-upgrade.js --target ../client-site --from . --dry-run
```

Historical consumer-local upgrade scripts predate this refusal and must not be
used to cross the baseline. The current upgrader refuses before any writes
(including with `--yes` or `--dry-run`) unless consumer `package.json` already
declares exactly `engines.node: ">=24.11.0 <25"`. Missing, broader or differently
written ranges require manual review; semver equivalence is not inferred.
The separate migration must review the installed Node version, consumer-owned
manifest/lockfile, `.nvmrc` and deployment configuration, including Vercel build
Node 24.x and function runtime `nodejs24.x`. Ordinary upgrade does not migrate
those requirements or replace consumer-owned configuration. Updating only the
engine declaration is not a complete migration.

When Atelier-Kit ships new studio features or fixes, sync framework code into a client folder without touching client content:

```bash
cd ../client-site
npm run site:upgrade -- --from ../atelier-kit
```

The command:

- copies `src/` and `scripts/` from the kit;
- installs a missing `vite.config.js` and updates known, unmodified legacy Kit versions; customized,
  unrecognized Vite configs stay intact and are flagged for manual resolver adoption; preserved Vite
  configs stay intact because they are explicitly excluded from the upgrade;
- merges npm scripts from the kit `package.json`;
- synchronizes the finite Kit-owned runtime dependencies required by managed source (`@upstash/redis`, `yaml`, `@vercel/analytics`, `sharp`, and the vendored UI package) without replacing unrelated consumer dependencies;
- writes the tracked `.atelier-kit-version` file used by deployed builds, while retaining the ignored
  `.atelier-kit-upgrade.json` metadata for compatibility with historical clients;
- prints a diff summary and asks for confirmation (use `--yes` to skip);
- never overwrites `config/`, `content/` or `static/images/items/`.

Preview only:

```bash
npm run site:upgrade -- --from ../atelier-kit --dry-run
```

From the kit repository, target a client folder directly:

```bash
npm run site:upgrade -- --target ../luna-argento --from .
```

After upgrading, run `npm install` when the plan reports dependency changes, then run `npm run check` and `npm run build` in the client folder.

Tag the kit release (`git tag vX.Y.Z`) before upgrading clients so `.atelier-kit-version` and the
legacy-compatible `.atelier-kit-upgrade.json` metadata record the correct version.

For the customer maintenance contract governing this workflow, see [`../product/maintenance-and-upgrade-contract.md`](../product/maintenance-and-upgrade-contract.md).
