<script>
  import { onDestroy, tick } from 'svelte';
  import MetaInfo from '$lib/components/MetaInfo.svelte';
  import ImageLightbox from '$lib/components/ImageLightbox.svelte';
  import PageSocialMeta from '$lib/components/PageSocialMeta.svelte';
  import SignalCloud from '$lib/components/SignalCloud.svelte';
  import VisitorBrief from '$lib/components/VisitorBrief.svelte';
  import EditorialText from '$lib/components/EditorialText.svelte';
  import { markedTextToPlainText } from '$lib/marked-text.js';
  import { splitEditorialParagraphs } from '$lib/editorial-markup.js';
  import { getItemCoverImage, getItemCoverIndex, normalizeItemImages } from '$lib/item-images.js';
  import { resolveItemCoverFallbackSrc } from '$lib/item-cover.js';
  import { createOverflowDisclosure, getOverflowDisclosureView } from '$lib/element-overflow.js';
  import { useVisitorI18n } from '$lib/i18n/visitor-context.js';

  /** @type {import('./$types').PageData} */
  export let data;

  const t = useVisitorI18n();

  $: item = /** @type {NonNullable<import('./$types').PageData['item']>} */ (data.item);
  $: signalClouds = data.signalClouds;
  $: signalCloudEntries = createSignalCloudEntries(signalClouds);
  $: nextItem = data.neighbors?.next ?? null;
  $: previousItem = data.neighbors?.previous ?? null;
  $: itemImages = normalizeItemImages(item);
  $: coverImage = getItemCoverImage(item);
  $: coverIndex = getItemCoverIndex(itemImages);

  /**
   * Separate render identity from the legacy normalized cloud ID.
   * @param {import('./$types').PageData['signalClouds']} clouds
   */
  function createSignalCloudEntries(clouds) {
    /** @type {Map<string, number>} */
    const occurrences = new Map();
    return clouds.map((cloud) => {
      const occurrence = occurrences.get(cloud.id) ?? 0;
      occurrences.set(cloud.id, occurrence + 1);
      return {
        cloud,
        key: JSON.stringify([cloud.id, occurrence])
      };
    });
  }

  let descriptionExpanded = false;
  /** @type {HTMLParagraphElement | undefined} */
  let descriptionEl;
  let descriptionCanToggle = false;
  /** @type {ReturnType<typeof createOverflowDisclosure> | undefined} */
  let descriptionDisclosure;
  let lightboxOpen = false;
  let lightboxIndex = 0;
  let descriptionActive = true;

  $: descriptionView = getOverflowDisclosureView(descriptionCanToggle, descriptionExpanded, {
    readMore: t('item.synopsisReadMore'),
    showLess: t('item.synopsisShowLess')
  });

  onDestroy(() => {
    descriptionActive = false;
  });

  $: item.id, item.description, descriptionEl, resetDescription();

  async function resetDescription() {
    descriptionExpanded = false;
    descriptionDisclosure?.collapse();
    await tick();
    await measureDescription();
  }

  async function measureDescription() {
    await tick();

    if (!descriptionActive || !descriptionEl) {
      descriptionCanToggle = false;
      return;
    }

    if (descriptionExpanded) return;

    descriptionDisclosure?.measure();
  }

  async function toggleDescription() {
    descriptionDisclosure?.toggle();

    if (!descriptionExpanded) {
      await measureDescription();
    }
  }

  function openImageLightbox(index = coverIndex) {
    lightboxIndex = index;
    lightboxOpen = true;
  }

  /**
   * @param {HTMLParagraphElement} node
   */
  function trackDescription(node) {
    descriptionEl = node;
    measureDescription();

    const disclosure = createOverflowDisclosure(node, (state) => {
      descriptionCanToggle = state.canToggle;
      descriptionExpanded = state.expanded;
    });
    descriptionDisclosure = disclosure;
    disclosure.measure();

    return {
      update() {
        measureDescription();
      },
      destroy() {
        disclosure.destroy();

        if (descriptionEl === node && descriptionDisclosure === disclosure) {
          descriptionEl = undefined;
          descriptionDisclosure = undefined;
        }
      }
    };
  }
</script>

<svelte:head>
  <title>{markedTextToPlainText(item.title)}</title>
  <meta name="description" content={markedTextToPlainText(item.description)} />
</svelte:head>

<PageSocialMeta
  title={data.seo?.ogTitle}
  description={data.seo?.ogDescription}
  image={data.seo?.ogImage}
/>

<main class="item-page">
  <nav class="item-nav" aria-label={t('item.pageNavAriaLabel')}>
    {#if previousItem}
      <a
        class="nav-link back-link"
        href={`/items/${previousItem.id}`}
        aria-label={t('item.previousItemAria', { title: markedTextToPlainText(previousItem.title) })}
      >
        {t('item.previousItem')}
      </a>
    {:else}
      <a class="nav-link back-link" href="/">{t('common.backToShowcase')}</a>
    {/if}

    {#if nextItem}
      <a
        class="nav-link next-link"
        href={`/items/${nextItem.id}`}
        aria-label={t('item.nextItemAria', { title: markedTextToPlainText(nextItem.title) })}
      >
        {t('item.nextItem')}
      </a>
    {/if}
  </nav>

  <article class="item-detail">
    <section class="hero" aria-labelledby="item-title">
      <div class="image-column">
        <button
          type="button"
          class="image-frame image-trigger"
          aria-label={t('imageLightbox.enlarge', { title: markedTextToPlainText(item.title) })}
          on:click={() => openImageLightbox(coverIndex)}
        >
          <img
            src={coverImage.file}
            alt={coverImage.alt || item.title}
            width="600"
            height="900"
            on:error={(event) => {
              const img = /** @type {HTMLImageElement} */ (event.currentTarget);

              if (img.dataset.fallbackApplied === 'true') {
                return;
              }

              img.dataset.fallbackApplied = 'true';
              img.src = resolveItemCoverFallbackSrc(item);
            }}
          />
        </button>
        <ImageLightbox
          bind:open={lightboxOpen}
          bind:index={lightboxIndex}
          images={itemImages}
          src={coverImage.file}
          alt={coverImage.alt || item.title}
        />

        {#if itemImages.length > 1}
          <div class="image-gallery" aria-label="Item image gallery">
            {#each itemImages as image, imageIndex}
              <button
                type="button"
                class="image-thumb"
                class:active={imageIndex === lightboxIndex}
                aria-label={`View image ${imageIndex + 1}`}
                on:click={() => openImageLightbox(imageIndex)}
              >
                <img src={image.file} alt={image.alt || item.title} loading="lazy" />
              </button>
            {/each}
          </div>
        {/if}
      </div>

      <div class="content-column">
        <header class="item-header">
          {#if item.status}
            <p class="status">{item.status}</p>
          {/if}

          <h1 id="item-title"><EditorialText value={item.title} /></h1>

          {#if item.subtitle}
            <EditorialText tag="p" class="subtitle" value={item.subtitle} />
          {/if}
        </header>

        <div class="description-block">
          <div
            class="description-shell"
            class:expanded={descriptionExpanded}
            class:truncated={descriptionView.truncated}
          >
            <div class="description" use:trackDescription>
              {#each splitEditorialParagraphs(item.description) as paragraph}
                <EditorialText tag="p" value={paragraph} />
              {/each}
            </div>

            {#if descriptionView.showToggle}
              <div class="description-actions">
                <button
                  type="button"
                  class="description-toggle"
                  aria-expanded={descriptionView.ariaExpanded}
                  on:click={toggleDescription}
                >
                  {descriptionView.label}
                </button>
              </div>
            {/if}
          </div>
        </div>
      </div>

      <div class="hero-footer">
        <MetaInfo meta={item.meta} />

        {#if item.external_cta || item.preview}
          <div class="item-actions">
            {#if item.external_cta}
              <a
                class="item-action primary-action"
                href={item.external_cta.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {item.external_cta.label}
              </a>
            {/if}

            {#if item.preview}
              <a
                class:item-action={true}
                class:primary-action={!item.external_cta}
                class:secondary-action={Boolean(item.external_cta)}
                href={item.preview.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {item.preview.label}
              </a>
            {/if}
          </div>
        {/if}

        {#if item.notice}
          {#each splitEditorialParagraphs(item.notice) as paragraph}
            <EditorialText tag="p" class="notice" value={paragraph} />
          {/each}
        {/if}
      </div>
    </section>

    {#if data.relatedItems.length > 0}
      <section class="related-items" aria-labelledby="related-items-title">
        <h2 id="related-items-title">
          {t('item.relatedTitle', { itemPlural: data.catalog.item_name_plural })}
        </h2>
        <ul>
          {#each data.relatedItems as related (`${related.relation.type}-${related.item.id}`)}
            <li>
              <a href={`/items/${related.item.id}`}>
                <span class="relation-label">{related.relation.label || related.relation.type}</span>
                <EditorialText tag="strong" value={related.item.title} />
                {#if related.item.subtitle}
                  <EditorialText tag="span" class="related-subtitle" value={related.item.subtitle} />
                {/if}
              </a>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if signalClouds.length > 0}
      <section class="visitor-zone" aria-labelledby="visitor-zone-title">
        <header class="visitor-header">
          <p class="eyebrow">{t('item.visitorBriefEyebrow')}</p>
          <h2 id="visitor-zone-title">{t('item.talkAboutTitle')}</h2>
          <p class="visitor-intro">
            {t('item.talkAboutIntro')}
          </p>
        </header>

        <div class="visitor-grid">
          {#each signalCloudEntries as { cloud, key } (key)}
            <div class="signal-item">
              <SignalCloud itemId={item.id} {cloud} />
            </div>
          {/each}

          <div class="visitor-brief-row">
            <VisitorBrief
              {item}
              {signalClouds}
              contact={data.contact}
              socialProfiles={data.socialProfiles}
            />
          </div>
        </div>
      </section>
    {/if}
  </article>
</main>

<style>
  .item-page {
    width: min(1120px, calc(100% - 2rem));
    margin: 0 auto;
    padding: 2rem 0 4rem;
  }

  .item-nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1.25rem;
  }

  .nav-link {
    color: inherit;
    text-decoration: none;
    opacity: 0.72;
  }

  .nav-link:hover {
    opacity: 1;
  }

  .next-link {
    margin-left: auto;
    text-align: right;
  }

  .item-detail {
    display: grid;
    gap: 2.5rem;
  }

  .hero {
    display: grid;
    grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
    gap: clamp(1.5rem, 4vw, 3rem);
    align-items: start;
  }

  .image-column,
  .content-column {
    display: grid;
    gap: 1.25rem;
    min-width: 0;
  }

  .hero-footer {
    grid-column: 1 / -1;
    display: grid;
    gap: 1.25rem;
  }

  .image-column {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.85rem;
    min-width: 0;
  }

  .image-frame {
    display: block;
    width: min(100%, 16.5rem);
    aspect-ratio: 2 / 3;
    overflow: hidden;
    border-radius: 1.35rem;
    border: 1px solid var(--site-border-color, color-mix(in srgb, var(--site-text-color, #2f281f) 12%, transparent));
    background: var(--site-surface-color, rgb(255 255 255 / 0.72));
    box-shadow: 0 24px 60px color-mix(in srgb, var(--site-base-color, #0f0e0d) 35%, black);
  }

  .image-trigger {
    padding: 0;
    cursor: zoom-in;
    font: inherit;
    color: inherit;
  }

  .image-trigger:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--site-accent-color, #8c3a44) 45%, transparent);
    outline-offset: 4px;
  }

  .image-gallery {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.55rem;
    width: min(100%, 22rem);
  }

  .image-thumb {
    width: 4rem;
    aspect-ratio: 1;
    overflow: hidden;
    border: 1px solid color-mix(in srgb, var(--site-text-color, #2f281f) 18%, transparent);
    border-radius: 0.7rem;
    padding: 0;
    background: var(--site-surface-color, rgb(255 255 255 / 0.72));
    cursor: zoom-in;
    opacity: 0.74;
  }

  .image-thumb.active,
  .image-thumb:hover {
    opacity: 1;
    border-color: var(--site-accent-color, #8c3a44);
  }

  .image-thumb:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--site-accent-color, #8c3a44) 45%, transparent);
    outline-offset: 3px;
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center;
  }

  .item-header {
    display: grid;
    gap: 0.5rem;
  }

  h1 {
    margin: 0;
    font-size: clamp(2rem, 5vw, 3.25rem);
    line-height: 1.02;
    letter-spacing: -0.04em;
  }

  :global(.subtitle),
  .description,
  :global(.notice),
  .status {
    margin: 0;
  }

  :global(.subtitle) {
    color: color-mix(in srgb, var(--site-text-color, #2f281f) 68%, transparent);
    font-size: 1.1rem;
  }

  .description-block {
    max-width: 38rem;
  }

  .description-shell {
    position: relative;
    display: grid;
    gap: 0.35rem;
  }

  .description-shell:not(.expanded) .description {
    max-height: 14rem;
    overflow: hidden;
    padding-bottom: 0.15rem;
  }

  .description-shell.truncated::after {
    content: '';
    position: absolute;
    inset: auto 0 1.85rem;
    height: 3.5rem;
    pointer-events: none;
    background: linear-gradient(
      to bottom,
      transparent,
      color-mix(in srgb, var(--site-base-color, #0f0e0d) 88%, transparent)
    );
  }

  .description-shell.expanded .description {
    max-height: none;
  }

  .description {
    margin: 0;
    color: color-mix(in srgb, var(--site-text-color, #2f281f) 82%, transparent);
    font-size: 1.05rem;
    line-height: 1.7;
    white-space: pre-line;
  }

  .description-actions {
    display: flex;
    justify-content: flex-end;
  }

  .description-toggle {
    width: fit-content;
    border: 0;
    padding: 0;
    background: none;
    color: var(--site-accent-color, #8c3a44);
    cursor: pointer;
    font: inherit;
    font-size: 0.95rem;
    font-weight: 700;
    line-height: 1.4;
    text-decoration: underline;
    text-underline-offset: 0.18em;
  }

  .description-toggle:hover {
    color: color-mix(in srgb, var(--site-accent-color, #8c3a44) 78%, white);
  }

  .description-toggle:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--site-accent-color, #8c3a44) 45%, transparent);
    outline-offset: 3px;
  }

  .status {
    max-width: 100%;
    width: fit-content;
    border: 1px solid color-mix(in srgb, var(--site-text-color, #2f281f) 16%, transparent);
    border-radius: 999px;
    padding: 0.3rem 0.65rem;
    background: var(--site-surface-color, rgb(255 255 255 / 0.72));
    color: color-mix(in srgb, var(--site-text-color, #2f281f) 62%, transparent);
    font-size: 0.8rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    line-height: 1.35;
    text-transform: uppercase;
    overflow-wrap: anywhere;
    white-space: normal;
  }

  :global(.notice) {
    border-left: 3px solid color-mix(in srgb, var(--site-text-color, #2f281f) 24%, transparent);
    padding-left: 0.85rem;
    color: color-mix(in srgb, var(--site-text-color, #2f281f) 68%, transparent);
    line-height: 1.5;
  }

  .item-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
  }

  .item-action {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--site-accent-color, #8c3a44);
    border-radius: 999px;
    padding: 0.65rem 1rem;
    font-weight: 700;
    text-decoration: none;
  }

  .primary-action {
    background: var(--site-accent-color, #8c3a44);
    color: #fff;
  }

  .primary-action:hover {
    background: color-mix(in srgb, var(--site-accent-color, #8c3a44) 82%, black);
    border-color: color-mix(in srgb, var(--site-accent-color, #8c3a44) 82%, black);
  }

  .secondary-action {
    background: transparent;
    color: var(--site-accent-color, #8c3a44);
  }

  .secondary-action:hover {
    background: color-mix(in srgb, var(--site-accent-color, #8c3a44) 10%, transparent);
  }

  .item-action:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--site-accent-color, #8c3a44) 45%, transparent);
    outline-offset: 3px;
  }

  .related-items {
    display: grid;
    gap: 1rem;
    padding: clamp(1.25rem, 3vw, 2rem);
    border: 1px solid var(--site-border-color, color-mix(in srgb, var(--site-text-color, #2f281f) 12%, transparent));
    border-radius: 1.35rem;
    background: var(--site-card-color, rgb(255 250 242 / 0.88));
  }

  .related-items h2 {
    margin: 0;
    font-size: clamp(1.35rem, 3vw, 1.85rem);
  }

  .related-items ul {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
    gap: 0.75rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .related-items a {
    display: grid;
    gap: 0.25rem;
    min-height: 100%;
    padding: 1rem;
    border: 1px solid color-mix(in srgb, var(--site-text-color, #2f281f) 14%, transparent);
    border-radius: 0.9rem;
    color: inherit;
    text-decoration: none;
  }

  .related-items a:hover {
    border-color: var(--site-accent-color, #8c3a44);
  }

  .relation-label,
  :global(.related-subtitle) {
    color: color-mix(in srgb, var(--site-text-color, #2f281f) 65%, transparent);
  }

  .relation-label {
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .visitor-zone {
    display: grid;
    gap: 1.5rem;
    padding: clamp(1.25rem, 3vw, 2rem);
    border-radius: 1.35rem;
    border: 1px solid var(--site-border-color, color-mix(in srgb, var(--site-text-color, #2f281f) 12%, transparent));
    background: var(--site-card-color, rgb(255 250 242 / 0.88));
  }

  .visitor-header {
    display: grid;
    gap: 0.45rem;
    max-width: 42rem;
  }

  .eyebrow {
    margin: 0;
    color: color-mix(in srgb, var(--site-text-color, #2f281f) 55%, transparent);
    font-size: 0.78rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .visitor-header h2 {
    margin: 0;
    font-size: clamp(1.35rem, 3vw, 1.85rem);
  }

  .visitor-intro {
    margin: 0;
    color: color-mix(in srgb, var(--site-text-color, #2f281f) 68%, transparent);
    line-height: 1.55;
  }

  .visitor-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.5rem;
    align-items: start;
  }

  .signal-item,
  .visitor-brief-row {
    min-width: 0;
  }

  .visitor-brief-row {
    grid-column: 1 / -1;
  }

  @media (max-width: 900px) {
    .hero {
      grid-template-columns: 1fr;
    }

    .hero-footer {
      grid-column: auto;
    }

    .visitor-grid {
      grid-template-columns: 1fr;
    }

    .image-frame {
      width: min(100%, 14rem);
    }
  }
</style>
