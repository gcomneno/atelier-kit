<script>
  import { untrack } from 'svelte';
  import { Button, FormActions, PageIntro, Surface } from 'giadaware-ui-components/studio';
  import { enhance } from '$app/forms';
  import StudioFieldLabel from '$lib/components/StudioFieldLabel.svelte';
  import StudioFormLegend from '$lib/components/StudioFormLegend.svelte';
  import StudioFormStatus from '$lib/components/AtelierFormStatus.svelte';
  import MarkedTextField from '$lib/components/MarkedTextField.svelte';
  import { useI18n } from '$lib/i18n/context.js';
  import { studioFormDirty, studioFormEnhanceDirty } from '$lib/studio-form-dirty.js';

  const t = useI18n();

  let { data, form } = $props();

  const clouds = $derived(form?.clouds ?? data.clouds);
  let faqVisibility = $state(
    untrack(() => (form?.clouds ?? data.clouds).map((cloud) => cloud.faq.visible))
  );
  let isDirty = $state(false);
  /** @type {import('$lib/studio-form-dirty.js').StudioFormDirtyControl} */
  const dirtyControl = {};

  $effect(() => {
    faqVisibility = clouds.map((cloud) => cloud.faq.visible);
    dirtyControl.resetBaseline?.();
  });

  /**
   * @param {string} id
   */
  function confirmRemove(id) {
    return confirm(t('studio.signals.removeConfirm', { id }));
  }
</script>

<svelte:head>
  <title>{t('studio.signals.pageTitle')}</title>
</svelte:head>

<PageIntro>
  {t('studio.signals.intro')}
</PageIntro>

<Surface class="atelier-studio-surface">
  <form
    method="POST"
    action="?/saveSignalClouds"
    use:studioFormDirty={{ setDirty: (value) => (isDirty = value), dirtyControl }}
    use:enhance={() => studioFormEnhanceDirty(dirtyControl)}
    class="studio-form"
  >
    <input type="hidden" name="authoring_revision" value={form?.authoring_revision ?? data.authoring_revision} />
    <StudioFormLegend />

    {#each clouds as cloud, cloudIndex}
      <fieldset>
        <legend>{cloud.id}</legend>
        <input type="hidden" name={`cloud_${cloudIndex}_id`} value={cloud.id} />

        <label class="checkbox">
          <input
            type="checkbox"
            name={`cloud_${cloudIndex}_enabled`}
            checked={cloud.enabled}
          />
          {t('studio.signals.enabled')}
        </label>

        <label>
          <StudioFieldLabel label={t('studio.signals.question')} optional />
          <MarkedTextField name={`cloud_${cloudIndex}_question`} value={cloud.question} />
        </label>

        <label>
          <StudioFieldLabel label={t('studio.signals.hint')} optional />
          <MarkedTextField name={`cloud_${cloudIndex}_hint`} value={cloud.hint} />
        </label>

        {#each cloud.options as option, optionIndex}
          <input type="hidden" name={`cloud_${cloudIndex}_option_${optionIndex}_id`} value={option.id} />
          <label>
            <StudioFieldLabel label={t('studio.signals.answer', { id: option.id })} optional />
            <MarkedTextField
              name={`cloud_${cloudIndex}_option_${optionIndex}_label`}
              value={option.label}
            />
          </label>
        {/each}

        <fieldset class="faq-fields">
          <legend>{t('studio.signals.faqTitle')}</legend>

          <p class="field-hint">
            {t('studio.signals.faqQuestionHint')}
          </p>

          <label class="checkbox">
            <input
              type="checkbox"
              name={`cloud_${cloudIndex}_faq_visible`}
              bind:checked={faqVisibility[cloudIndex]}
            />
            {t('studio.signals.faqVisible')}
          </label>

          <label>
            <StudioFieldLabel
              label={t('studio.signals.faqAnswer')}
              required={faqVisibility[cloudIndex]}
              hint={t('studio.signals.faqAnswerHint')}
            />
            <MarkedTextField
              name={`cloud_${cloudIndex}_faq_answer`}
              value={cloud.faq.answer}
              multiline
              rows={4}
              required={faqVisibility[cloudIndex]}
            />
          </label>

          <label>
            <StudioFieldLabel
              label={t('studio.signals.faqGroup')}
              optional
              hint={t('studio.signals.faqGroupHint')}
            />
            <MarkedTextField
              name={`cloud_${cloudIndex}_faq_group`}
              value={cloud.faq.group}
            />
          </label>

          <label>
            <StudioFieldLabel
              label={t('studio.signals.faqOrder')}
              optional
              hint={t('studio.signals.faqOrderHint')}
            />
            <input
              type="number"
              min="0"
              step="1"
              name={`cloud_${cloudIndex}_faq_order`}
              value={cloud.faq.order}
            />
          </label>
        </fieldset>

        <Button variant="danger"
          type="submit"
          class="remove-button"
          name="cloud_id"
          value={cloud.id}
          formaction="?/removeCloud"
          disabled={form?.requiresReload}
          onclick={(event) => {
            if (!confirmRemove(cloud.id)) {
              event.preventDefault();
            }
          }}
        >
          {t('studio.signals.remove')}
        </Button>
      </fieldset>
    {/each}

    <FormActions>
      <Button type="submit" disabled={!isDirty || form?.requiresReload}>{t('studio.signals.save')}</Button>
    </FormActions>

    {#if form?.requiresReload}
      <a href="/studio/signal-clouds" data-sveltekit-reload>{t('server.authoringReload')}</a>
    {/if}
    <StudioFormStatus message={form?.cloudMessage} status={form?.cloudStatus} />
  </form>
</Surface>

<style>
  fieldset {
    padding: 0 0 1rem;
    border-bottom: 1px solid var(--studio-border);
  }

  legend {
    text-transform: uppercase;
    letter-spacing: 0.06em;
    font-size: 0.85rem;
    color: var(--studio-muted);
  }

  .checkbox input {
    width: auto;
  }

  .faq-fields {
    margin-top: 1.25rem;
    padding: 1rem;
    border: 1px solid var(--studio-border);
    border-radius: 0.75rem;
  }

  .faq-fields legend {
    padding: 0 0.35rem;
  }

  .field-hint {
    margin: 0;
    color: var(--studio-muted);
    font-size: 0.9rem;
    line-height: 1.5;
  }

</style>
