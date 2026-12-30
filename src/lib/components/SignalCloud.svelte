<script>
  import { onMount } from 'svelte';
  import { useVisitorI18n } from '$lib/i18n/visitor-context.js';
  import EditorialText from '$lib/components/EditorialText.svelte';
  import { markedTextToPlainText } from '$lib/marked-text.js';
  import { readVisitorSignalOption, visitorSignalStorageKey } from '$lib/visitor-signal-state.js';

  /**
   * @typedef {{ id: string, label: string }} SignalOption
   * @typedef {{ id: string, question: string, hint?: string, options: SignalOption[] }} SignalCloud
   */

  /** @type {string} */
  export let itemId;

  /** @type {SignalCloud} */
  export let cloud;

  const t = useVisitorI18n();

  /** @type {string | null} */
  let selectedOptionId = null;
  let mounted = false;

  $: storageKey = visitorSignalStorageKey(itemId, cloud.id);
  $: selectedOptionId = readVisitorSignalOption(itemId, cloud, mounted ? localStorage : null)?.id ?? null;
  $: headingId = `signal-cloud-${itemId}-${cloud.id}-heading`;
  $: hintId = `signal-cloud-${itemId}-${cloud.id}-hint`;
  $: selectedOption = cloud.options.find((option) => option.id === selectedOptionId);
  $: selectionMessage = selectedOption
    ? t('signalCloud.selected', { label: selectedOption.label })
    : t('signalCloud.noSelection');

  onMount(() => {
    mounted = true;
  });

  /**
   * @param {string} optionId
   */
  function choose(optionId) {
    selectedOptionId = optionId;
    localStorage.setItem(storageKey, optionId);

    window.dispatchEvent(
      new CustomEvent('atelier-kit:signal-change', {
        detail: {
          itemId,
          cloudId: cloud.id,
          optionId
        }
      })
    );
  }
</script>

<section class="signal-cloud" aria-labelledby={headingId} aria-describedby={hintId}>
  <div class="cloud-header">
    <h2 id={headingId}><EditorialText value={cloud.question} /></h2>
    <p id={hintId} class="cloud-hint">
      <EditorialText value={cloud.hint || t('signalCloud.defaultHint')} />
    </p>
  </div>

  <div class="options" role="group" aria-labelledby={headingId} aria-describedby={hintId}>
    {#each cloud.options as option}
      {@const isSelected = selectedOptionId === option.id}

      <button
        type="button"
        class:selected={isSelected}
        aria-pressed={isSelected}
        aria-label={t('signalCloud.chooseOption', { label: markedTextToPlainText(option.label) })}
        on:click={() => choose(option.id)}
      >
        <EditorialText value={option.label} />

        {#if isSelected}
          <span class="selected-mark" aria-hidden="true">✓</span>
        {/if}
      </button>
    {/each}
  </div>

  <p class="selection-status" aria-live="polite">{selectionMessage}</p>
</section>

<style>
  .signal-cloud {
    border: 1px solid var(--site-border-color, color-mix(in srgb, var(--site-text-color, #2f281f) 12%, transparent));
    border-radius: 1rem;
    padding: 1rem;
    background: var(--site-surface-color, rgb(255 255 255 / 0.72));
    color: var(--site-text-color, #2f281f);
    min-width: 0;
  }

  .cloud-header {
    display: grid;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }

  h2 {
    margin: 0;
    font-size: clamp(1.25rem, 2.8vw, 1.5rem);
    font-weight: 700;
    line-height: 1.25;
    color: var(--site-heading-color, var(--site-text-color, #2f281f));
  }

  .cloud-hint {
    margin: 0;
    color: color-mix(in srgb, var(--site-text-color, #2f281f) 62%, transparent);
    font-size: clamp(1rem, 2.2vw, 1.12rem);
    line-height: 1.45;
  }

  .options {
    display: flex;
    flex-wrap: wrap;
    gap: 0.55rem;
  }

  button {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    max-width: 100%;
    border: 1px solid color-mix(in srgb, var(--site-text-color, #2f281f) 16%, transparent);
    border-radius: 999px;
    padding: 0.55rem 0.85rem;
    background: var(--site-card-color, rgb(255 250 242 / 0.88));
    color: var(--site-text-color, #2f281f);
    cursor: pointer;
    font: inherit;
    line-height: 1.35;
    text-align: left;
    white-space: normal;
  }

  button > span:first-child {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  button:hover {
    border-color: var(--site-accent-color, #8c3a44);
    background: color-mix(in srgb, var(--site-accent-color, #8c3a44) 16%, var(--site-card-color, #fefdfc));
  }

  button:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--site-accent-color, #8c3a44) 45%, transparent);
    outline-offset: 3px;
  }

  button.selected {
    border-color: var(--site-accent-color, #8c3a44);
    background: color-mix(in srgb, var(--site-accent-color, #8c3a44) 34%, var(--site-card-color, #fefdfc));
    color: var(--site-text-color, #2f281f);
    font-weight: 700;
  }

  :global([data-signal-option-style='cloud']) .options button {
    --signal-option-image: url('./signal-option-assets/cloud-chiara.svg');
    position: relative;
    isolation: isolate;
    justify-content: center;
    min-width: min(6.7rem, 100%);
    min-height: 3.45rem;
    padding: 0.9rem 1.1rem;
    border-color: transparent;
    background: transparent;
    color: #34251d;
    font-size: 0.9375rem;
    text-align: center;
  }

  :global([data-signal-option-style='cloud']) .options button::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    background: var(--signal-option-image) center / 100% 100% no-repeat;
    filter: drop-shadow(0 2px 2px rgb(52 37 29 / 0.16));
  }

  :global([data-signal-option-style='cloud']) .options button:hover {
    --signal-option-image: url('./signal-option-assets/cloud-hover.svg');
  }

  :global([data-signal-option-style='cloud']) .options button.selected {
    --signal-option-image: url('./signal-option-assets/cloud-scelta.svg');
  }

  :global([data-signal-option-style='cloud']) .options button:focus-visible {
    outline-color: #89592f;
  }

  :global([data-signal-option-style='cloud']) .options .selected-mark {
    background: #89592f;
    color: white;
  }

  @media (forced-colors: active) {
    :global([data-signal-option-style='cloud']) .options button {
      border-color: ButtonText;
    }

    :global([data-signal-option-style='cloud']) .options button::before {
      display: none;
    }

    :global([data-signal-option-style='cloud']) .options button.selected {
      border-color: Highlight;
    }
  }

  .selected-mark {
    display: inline-grid;
    place-items: center;
    flex-shrink: 0;
    width: 1.15rem;
    height: 1.15rem;
    border-radius: 999px;
    background: var(--site-accent-color, #8c3a44);
    color: var(--site-base-color, #f8f0e4);
    font-size: 0.8rem;
    line-height: 1;
  }

  .selection-status {
    margin: 0.85rem 0 0;
    color: color-mix(in srgb, var(--site-text-color, #2f281f) 62%, transparent);
    font-size: 0.9rem;
  }
</style>
