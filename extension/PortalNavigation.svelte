<script lang="ts">
  import { ToggleGroup } from '@skeletonlabs/skeleton-svelte';
  import Hint from './Hint.svelte';
  import { tooltipAttributes } from './tooltip-attributes';
  import { i18n } from './i18n.js';
  import { panelIds, type NavigationCommand, type NavigationState } from './portal-bridge';
  import tasks from './assets/list-checks.svg?raw';
  import calendar from './assets/calendar-days.svg?raw';
  let { state, oncommand }: { state: NavigationState; oncommand: (command: NavigationCommand) => void } = $props();
  const icons = { 'inbox-and-tasks': tasks, calendar };
  const labels = { 'inbox-and-tasks': 'Inbox & Tasks', calendar: 'Calendar' };
  const t = (key: string) => i18n.t(key, state.language);
</script>

<div class="portal-header" lang={state.language}>
  {#if state.page === 'settings'}
    <button class="btn btn-sm hover:preset-tonal" onclick={() => oncommand({ action: 'home' })}>← {t('Back')}</button>
  {:else}
    <ToggleGroup ids={{item: id => 'portal-tab-' + id}} class="portal-navigation" aria-label={t('Portal sections')} multiple value={state.panels}
      onValueChange={({value}) => {
        if (value.length === 0) return;
        const panel = panelIds.find(id => value.includes(id) !== state.panels.includes(id));
        if (panel) oncommand({ action: 'toggle', panel });
      }}>
      {#each panelIds as id}
        <Hint text={t(labels[id])} triggerId={'portal-tab-' + id}>
          {#snippet children(attributes)}
            <ToggleGroup.Item {...tooltipAttributes(attributes)} value={id} class="portal-tab" aria-disabled={state.panels.length === 1 && state.panels[0] === id} aria-label={t(labels[id])}>
              {@html icons[id]}
            </ToggleGroup.Item>
          {/snippet}
        </Hint>
      {/each}
    </ToggleGroup>
  {/if}
</div>
