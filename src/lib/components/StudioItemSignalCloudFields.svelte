<script>
  import { Button } from 'giadaware-ui-components/studio';
  import { tick } from 'svelte';
  import StudioFieldLabel from './StudioFieldLabel.svelte';
  import { useI18n } from '$lib/i18n/context.js';
  import { resolveItemSignalClouds } from '$lib/item-signal-clouds.js';

  /** @typedef {Readonly<{ id: string, question: string, enabled?: boolean }>} CloudDefinition */
  /** @typedef {import('$lib/studio-item-signal-clouds.js').StudioItemSignalCloudSubmittedState} EditableState */
  /**
   * Supply the complete registry, including disabled definitions. Bind state to
   * recover parser result.state verbatim after errors, or replace it when loading
   * another item. IDs remain a custom draft while another mode is active.
   * For initial item data use modeValues ['inherit'], ['none'] or ['custom'];
   * never infer inheritance from malformed persisted content.
   * No effects copy props into local state: parent replacements are authoritative.
   * @type {{ registry: ReadonlyArray<CloudDefinition>, state?: EditableState, dirtyControl?: import('$lib/studio-form-dirty.js').StudioFormDirtyControl }}
   */
  let {
    registry,
    state = $bindable({ submitted: false, modeValues: [], ids: [] }),
    dirtyControl = {}
  } = $props();

  const t = useI18n();
  const uid = $props.id();
  /** @type {HTMLFieldSetElement | undefined} */
  let root;
  let mode = $derived(!state.submitted && state.modeValues.length === 0 ? 'inherit'
    : state.modeValues.length === 1 && ['inherit', 'custom', 'none'].includes(state.modeValues[0] ?? '')
      ? state.modeValues[0] : '');
  let diagnostics = $derived(resolveItemSignalClouds({ signal_clouds: state.ids }, registry).diagnostics);

  /** @param {CloudDefinition} cloud */
  function cloudText(cloud) {
    return `${cloud.question} (${cloud.id.trim()})${cloud.enabled === false ? ` — ${t('studio.itemSignalClouds.disabled')}` : ''}`;
  }

  /** @param {string | null} id */
  function recoveredText(id) {
    const cloud = typeof id === 'string' ? registry.find((entry) => entry.id.trim() === id.trim()) : undefined;
    const raw = t('studio.itemSignalClouds.recovered', { value: JSON.stringify(id) });
    return cloud ? `${cloudText(cloud)} — ${raw}` : raw;
  }

  /** @param {string} id @param {number} [except] */
  function unavailable(id, except = -1) {
    return registry.filter((cloud) => cloud.id.trim() === id).length !== 1
      || state.ids.some((value, index) => index !== except && typeof value === 'string' && value.trim() === id);
  }

  /** @param {number} index */
  function rowErrors(index) {
    return diagnostics.filter((entry) => entry.index === index || entry.code === 'registry-identity-ambiguous');
  }

  /** @param {number} [focusIndex] */
  async function notifyDirty(focusIndex) {
    await tick();
    dirtyControl.checkDirty?.();
    if (focusIndex !== undefined) {
      const rows = root?.querySelectorAll('select[data-cloud-row]');
      const target = rows?.[Math.min(focusIndex, rows.length - 1)] ?? root?.querySelector('[data-cloud-add]');
      if (target instanceof HTMLElement) target.focus();
    }
  }

  /** @param {string} next */
  function changeMode(next) {
    if (!['inherit', 'custom', 'none'].includes(next)) return;
    state = { ...state, submitted: true, modeValues: [next] };
    void notifyDirty();
  }

  /** @param {string} id @param {number} [index] */
  function choose(id, index = -1) {
    if (!id || unavailable(id, index)) return;
    const ids = [...state.ids];
    if (index < 0) ids.push(id);
    else ids[index] = id;
    state = { ...state, ids };
    void notifyDirty(index < 0 ? ids.length - 1 : index);
  }

  /** @param {number} index */
  function remove(index) {
    state = { ...state, ids: state.ids.filter((_, position) => position !== index) };
    void notifyDirty(index);
  }

  /** @param {number} index @param {number} offset */
  function move(index, offset) {
    const destination = index + offset;
    if (destination < 0 || destination >= state.ids.length) return;
    const ids = [...state.ids];
    [ids[index], ids[destination]] = [ids[destination], ids[index]];
    state = { ...state, ids };
    void notifyDirty(destination);
  }
</script>

<fieldset class="cloud-fields" bind:this={root}>
  <legend>{t('studio.itemSignalClouds.title')}</legend>
  <p id={`${uid}-hint`} class="hint">{t('studio.itemSignalClouds.hint')}</p>
  <label for={`${uid}-mode`}><StudioFieldLabel label={t('studio.itemSignalClouds.mode')} required /></label>
  <select id={`${uid}-mode`} name="signal_clouds_mode" value={mode} required
    aria-invalid={mode === '' ? 'true' : undefined}
    aria-describedby={`${uid}-hint${mode === '' ? ` ${uid}-mode-error` : ''}`}
    onchange={(event) => changeMode(event.currentTarget.value)}>
    {#if mode === ''}<option value="">{t('studio.itemSignalClouds.chooseMode')}</option>{/if}
    <option value="inherit">{t('studio.itemSignalClouds.inherit')}</option>
    <option value="custom">{t('studio.itemSignalClouds.custom')}</option>
    <option value="none">{t('studio.itemSignalClouds.none')}</option>
  </select>
  {#if mode === ''}
    <p id={`${uid}-mode-error`} class="error" role="alert">{t('studio.itemSignalClouds.invalidMode')} <code>{JSON.stringify(state.modeValues)}</code></p>
  {/if}

  {#if mode === 'custom'}
    <p id={`${uid}-order`} class="hint">{t('studio.itemSignalClouds.orderHint')}</p>
    {#if state.ids.length === 0}<p id={`${uid}-empty`} class="error" role="alert">{t('studio.itemSignalClouds.empty')}</p>{/if}
    <ol aria-describedby={`${uid}-order`}>
      {#each state.ids as id, index}
        <li>
          <div class="row-field">
            <label for={`${uid}-row-${index}`}><StudioFieldLabel label={t('studio.itemSignalClouds.selection', { position: index + 1 })} required /></label>
            <select id={`${uid}-row-${index}`} data-cloud-row value={typeof id === 'string' && id.trim() !== '' ? id : ''} required
              aria-invalid={rowErrors(index).length > 0 ? 'true' : undefined}
              aria-describedby={rowErrors(index).length > 0 ? `${uid}-error-${index}` : undefined}
              onchange={(event) => choose(event.currentTarget.value, index)}>
              {#if !registry.some((cloud) => cloud.id.trim() === id)}
                <option value={typeof id === 'string' && id.trim() !== '' ? id : ''} disabled>{recoveredText(id)}</option>
              {/if}
              {#each registry as cloud}
                <option value={cloud.id.trim()} disabled={unavailable(cloud.id.trim(), index)}>{cloudText(cloud)}</option>
              {/each}
            </select>
            <!-- Keep raw nonblank references successful even if their option is disabled.
                 Null/blank recovery rows require correction and emit no empty ID sentinel. -->
            {#if typeof id === 'string' && id.trim() !== ''}
              <input type="hidden" name="signal_cloud_ids" value={id} />
            {/if}
            {#if rowErrors(index).length > 0}
              <p id={`${uid}-error-${index}`} class="error" role="alert">
                {t('studio.itemSignalClouds.correct')}
                <code>{JSON.stringify(id)}</code>
                {#each rowErrors(index) as error}<span>{t(`studio.itemSignalClouds.errors.${error.code}`)}</span>{/each}
              </p>
            {/if}
          </div>
          <div class="actions">
            <Button type="button" variant="secondary" size="compact" disabled={index === 0}
              aria-label={t('studio.itemSignalClouds.moveUp', { position: index + 1 })} onclick={() => move(index, -1)}>↑</Button>
            <Button type="button" variant="secondary" size="compact" disabled={index === state.ids.length - 1}
              aria-label={t('studio.itemSignalClouds.moveDown', { position: index + 1 })} onclick={() => move(index, 1)}>↓</Button>
            <Button type="button" variant="danger" size="compact"
              aria-label={t('studio.itemSignalClouds.remove', { position: index + 1 })} onclick={() => remove(index)}>{t('studio.itemRelations.remove')}</Button>
          </div>
        </li>
      {/each}
    </ol>
    <label for={`${uid}-add`}><StudioFieldLabel label={t('studio.itemSignalClouds.add')} required={state.ids.length === 0} /></label>
    <select id={`${uid}-add`} data-cloud-add value="" required={state.ids.length === 0}
      aria-invalid={state.ids.length === 0 ? 'true' : undefined}
      aria-describedby={`${uid}-order${state.ids.length === 0 ? ` ${uid}-empty` : ''}`}
      onchange={(event) => { choose(event.currentTarget.value); event.currentTarget.value = ''; }}>
      <option value="">{t('studio.itemSignalClouds.choose')}</option>
      {#each registry as cloud}
        <option value={cloud.id.trim()} disabled={unavailable(cloud.id.trim())}>{cloudText(cloud)}</option>
      {/each}
    </select>
  {:else if state.ids.length > 0}
    <p class="hint">{t('studio.itemSignalClouds.draft')}</p>
  {/if}
</fieldset>

<style>
  .cloud-fields { display: grid; gap: .65rem; margin: 0; padding: 0; border: 0; min-width: 0; }
  .hint { margin: 0; color: var(--studio-muted); font-size: .92rem; line-height: 1.45; }
  ol { display: grid; gap: .75rem; list-style: none; margin: 0; padding: 0; }
  li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .65rem; align-items: start; padding: .85rem .9rem; border: 1px solid var(--studio-border); border-radius: .75rem; background: #fff; }
  .row-field { display: grid; gap: .35rem; min-width: 0; }
  select { min-width: 0; max-width: 100%; }
  .actions { display: flex; flex-wrap: wrap; gap: .35rem; }
  .error { margin: 0; color: #8b2020; font-size: .9rem; overflow-wrap: anywhere; }
  .error span { display: block; }
  @media (max-width: 720px) { li { grid-template-columns: 1fr; } }
</style>
