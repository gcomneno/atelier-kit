<script>
  import NewsMarkdown from '$lib/components/NewsMarkdown.svelte';
  import { resolveNewsBodyFormat } from '$lib/news-body-format.js';
  import NewsDetailAfterBody from '$lib/client-extension/NewsDetailAfterBody.svelte';
  import BookReading from '$lib/components/BookReading.svelte';
  import ImageLightbox from '$lib/components/ImageLightbox.svelte';
  import JsonLd from '$lib/components/JsonLd.svelte';
  import PageSocialMeta from '$lib/components/PageSocialMeta.svelte';
  import { isBookReadingFormat } from '$lib/book-content.js';
  import { formatPageTitle } from '$lib/site-branding.js';
  import { useVisitorI18n } from '$lib/i18n/visitor-context.js';
  import EditorialText from '$lib/components/EditorialText.svelte';
  import { splitEditorialParagraphs } from '$lib/editorial-markup.js';
  import { markedTextToPlainText } from '$lib/marked-text.js';

  let { data } = $props();
  const t = useVisitorI18n();

  let lightboxOpen = $state(false);

  const pageTitle = $derived(
    formatPageTitle(markedTextToPlainText(data.post.title), data.site)
  );

  const isBookLayout = $derived(
    isBookReadingFormat(data.post.reading_format, data.post.id)
  );

  const paragraphs = $derived(
    resolveNewsBodyFormat(data.post) === 'markdown' ? [] : splitEditorialParagraphs(data.post.body)
  );

  function formatDate(/** @type {string} */ value) {
    const parsed = new Date(`${value}T12:00:00`);

    if (Number.isNaN(parsed.getTime())) {
      return value;
    }

    return parsed.toLocaleDateString(data.site.language || 'en', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }
</script>

<svelte:head>
  <title>{pageTitle}</title>
  <meta name="description" content={markedTextToPlainText(data.post.excerpt || data.post.title)} />
</svelte:head>

<PageSocialMeta
  title={data.seo?.ogTitle}
  description={data.seo?.ogDescription}
  image={data.seo?.ogImage}
/>

<JsonLd data={data.jsonLd} />

{#if isBookLayout}
  <BookReading
    post={data.post}
    backHref="/news"
    backLabel={t('common.backToNews')}
  />
{:else}
  <main class="news-detail">
    <a class="back-link" href="/news">{t('common.backToNews')}</a>

    <article>
      <header>
        <p class="eyebrow">{data.pageEyebrow}</p>
        <time datetime={data.post.date}>{formatDate(data.post.date)}</time>
        <h1><EditorialText value={data.post.title} /></h1>
      </header>

      {#if data.post.image_file}
        <figure class="hero-image">
          <button
            type="button"
            class="hero-image-trigger"
            aria-label={t('imageLightbox.enlarge', { title: markedTextToPlainText(data.post.title) })}
            onclick={() => (lightboxOpen = true)}
          >
            <img src={data.post.image_file} alt={data.post.image_alt || markedTextToPlainText(data.post.title)} />
          </button>
        </figure>
        <ImageLightbox
          bind:open={lightboxOpen}
          src={data.post.image_file}
          alt={data.post.image_alt || markedTextToPlainText(data.post.title)}
        />
      {/if}

      <div class="body">
        {#if resolveNewsBodyFormat(data.post) === 'markdown'}
          <NewsMarkdown source={data.post.body} />
        {:else}
          {#each paragraphs as paragraph}
            <EditorialText tag="p" value={paragraph} />
          {/each}
        {/if}
      </div>

      <NewsDetailAfterBody post={data.post} />
    </article>
  </main>
{/if}

<style>
  .news-detail {
    width: min(860px, calc(100% - 2rem));
    margin: 0 auto;
    padding: 2rem 0 4rem;
  }

  .back-link {
    display: inline-flex;
    margin-bottom: 1.25rem;
    color: inherit;
    text-decoration: none;
    opacity: 0.72;
  }

  article {
    display: grid;
    gap: 1.5rem;
  }

  header {
    display: grid;
    gap: 0.5rem;
  }

  .eyebrow {
    margin: 0;
    color: color-mix(in srgb, var(--site-text-color, #2f281f) 68%, transparent);
    font-size: 0.8rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  time {
    color: color-mix(in srgb, var(--site-text-color, #2f281f) 68%, transparent);
    font-size: 0.85rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  h1 {
    margin: 0;
    font-size: clamp(2.4rem, 8vw, 4rem);
    line-height: 1.05;
    letter-spacing: -0.05em;
  }

  .hero-image {
    margin: 0;
    overflow: hidden;
    border-radius: 1rem;
    border: 1px solid color-mix(in srgb, var(--site-text-color, #2f281f) 16%, transparent);
  }

  .hero-image-trigger {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    cursor: zoom-in;
    font: inherit;
    color: inherit;
  }

  .hero-image-trigger:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--site-accent-color, #8c3a44) 45%, transparent);
    outline-offset: 4px;
  }

  .hero-image img {
    display: block;
    width: 100%;
    max-height: 420px;
    object-fit: cover;
  }

  .body {
    display: grid;
    gap: 1.1rem;
    padding: clamp(1.25rem, 3vw, 2rem);
    border: 1px solid var(--site-border-color, #e4d8c7);
    border-radius: 1rem;
    background: var(--site-card-color, #fffaf2);
  }

  .body :global(p) {
    margin: 0;
    color: var(--site-text-color, #e8e0d4);
    font-size: clamp(1.12rem, 2.4vw, 1.25rem);
    line-height: 1.75;
    white-space: pre-line;
    text-align: justify;
    text-wrap: pretty;
    hyphens: auto;
  }
</style>
