import { IconMovie, IconX } from '@tabler/icons-react';

import { SeedancePreproductionWizard } from '../../marketing/SeedancePreproductionWizard';
import { useDockStore } from '../../stores/dockStore';
import { useSeedanceEditorWorkflow } from './seedanceEditorWorkflowState';
import '../../marketing/landing.css';
import './StoryPanel.css';
import { t, tx } from '../../i18n';
import type { SeedancePreproductionPhase } from '../../services/seedancePreproduction/contracts';

const PHASE_LABELS: Record<SeedancePreproductionPhase, string> = {
  idle: tx('story phase', 'idle'),
  'generating-ideas': tx('story phase', 'generating ideas'),
  'choosing-idea': tx('story phase', 'choosing idea'),
  'writing-story': tx('story phase', 'writing story'),
  'planning-assets': tx('story phase', 'planning assets'),
  researching: tx('story phase', 'researching'),
  'reviewing-media': tx('story phase', 'reviewing media'),
  'implementing-edit': tx('story phase', 'implementing edit'),
  'edit-ready': tx('story phase', 'edit ready'),
  'generating-masters': tx('story phase', 'generating masters'),
  'choosing-master': tx('story phase', 'choosing master'),
  'generating-keyframes': tx('story phase', 'generating keyframes'),
  'reviewing-keyframes': tx('story phase', 'reviewing keyframes'),
  ready: tx('story phase', 'ready'),
  failed: tx('story phase', 'failed'),
};

export function StoryPanel() {
  const hidePanelType = useDockStore((state) => state.hidePanelType);
  const seedance = useSeedanceEditorWorkflow();
  const run = seedance.run;
  const statusLabel = run
    ? PHASE_LABELS[run.phase] ?? run.phase.replaceAll('-', ' ')
    : t('Waiting');

  return (
    <aside className="story-panel" aria-label={t('Story')} data-story-panel="seedance">
      <header className="story-panel-header">
        <span className="story-panel-icon" aria-hidden="true"><IconMovie /></span>
        <div className="story-panel-heading">
          <div className="story-panel-title-row">
            <h2>{t('Story')}</h2>
            <span className={`story-panel-status ${run ? 'is-active' : ''}`}>
              {statusLabel}
            </span>
          </div>
          <p>{t('Direction, treatment and visual review')}</p>
        </div>
        <button
          className="story-panel-close"
          type="button"
          aria-label={t('Close Story panel')}
          title={t('Close Story panel')}
          onClick={() => hidePanelType('story')}
        >
          <IconX aria-hidden="true" />
        </button>
      </header>

      <div className="story-panel-body">
        {!run ? (
          <div className="story-panel-empty">
            <IconMovie aria-hidden="true" />
            <h3>{t('Start Story from Media')}</h3>
            <p>{t('Open the Media AI chat, describe the film and choose Story. Direction choices, treatment, sources, master looks, keyframes, progress and review will stay here.')}</p>
          </div>
        ) : (
          <SeedancePreproductionWizard
            chooseIdea={seedance.chooseIdea}
            chooseMaster={seedance.chooseMaster}
            continueFromMedia={seedance.continueFromMedia}
            moreIdeas={seedance.moreIdeas}
            readyKeyframeCount={seedance.readyKeyframeCount}
            regenerateMasters={seedance.regenerateMasters}
            regenerateSelected={seedance.regenerateSelected}
            replanAssets={seedance.replanAssets}
            retrySourceResearch={seedance.retrySourceResearch}
            resume={seedance.resume}
            reset={seedance.reset}
            run={run}
            setSceneExpanded={seedance.setSceneExpanded}
            setStoryExpanded={seedance.setStoryExpanded}
            toggleKeyframe={seedance.toggleKeyframe}
            toggleSourceAsset={seedance.toggleSourceAsset}
          />
        )}
      </div>
    </aside>
  );
}
