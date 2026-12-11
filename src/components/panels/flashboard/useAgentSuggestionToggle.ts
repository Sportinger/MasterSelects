import type { MouseEvent } from 'react';
import { useCollabStore } from '../../../stores/collabStore';
import { useAgentSuggestionStore } from '../../../stores/agentSuggestionStore';
import { t } from '../../../i18n';

/** The chat button that chooses between editing live and suggesting in a variant. */
export function useAgentSuggestionToggle() {
  const suggest = useAgentSuggestionStore((state) => state.suggest);
  const offered = useCollabStore((state) => state.features.includes('assistants') && state.features.includes('variants'));
  if (!offered) return null;
  return {
    label: suggest ? t('Suggest') : t('Live'),
    props: {
      'aria-label': t('Assistant edits: {mode}', { mode: suggest ? t('Suggest') : t('Live') }),
      'aria-pressed': suggest,
      onClick: (event: MouseEvent<HTMLButtonElement>) => {
        if (event.detail) event.currentTarget.blur();
        useAgentSuggestionStore.setState({ suggest: !suggest });
      },
      title: suggest
        ? t('The assistant edits a variant. You take its clips over one by one in the History panel.')
        : t('The assistant edits the open composition. Click to get suggestions in a variant instead.'),
    },
  };
}
