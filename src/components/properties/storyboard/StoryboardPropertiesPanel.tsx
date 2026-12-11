import { useCallback, useState } from 'react';

import { useTimelineStore } from '../../../stores/timeline';
import type { StoryboardClipProperties } from '../../../types/storyboard';
import {
  createStoryboardPropertiesClipUpdate,
  STORYBOARD_SCENE_STATUSES,
  type StoryboardPropertiesEditablePatch,
} from './storyboardPropertiesModel';
import './StoryboardPropertiesPanel.css';
import { StoryboardSceneInsights } from './coverage';
import { t, tx, msg } from '../../../i18n';

export interface StoryboardPropertiesPanelProps {
  clipId: string;
}

interface StoryboardTextFieldProps {
  label: string;
  value: string;
  multiline?: boolean;
  onCommit: (value: string) => void;
}

/** The status ids stay in the project; only the shown word is translated. */
function statusLabel(status: StoryboardClipProperties['status']): string {
  switch (status) {
    case 'draft': return tx('storyboard status', 'draft');
    case 'ready': return tx('storyboard status', 'ready');
    case 'gathering': return tx('storyboard status', 'gathering');
    case 'generating': return tx('storyboard status', 'generating');
    case 'review': return tx('storyboard status', 'review');
    case 'accepted': return tx('storyboard status', 'accepted');
    case 'filled': return tx('storyboard status', 'filled');
    case 'blocked': return tx('storyboard status', 'blocked');
    default: return status;
  }
}

function StoryboardTextField({
  label,
  value,
  multiline = false,
  onCommit,
}: StoryboardTextFieldProps) {
  const [draft, setDraft] = useState(value);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  const common = {
    value: draft,
    'aria-label': label,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDraft(event.currentTarget.value),
    onBlur: commit,
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (!multiline && event.key === 'Enter') event.currentTarget.blur();
    },
  };
  return (
    <label className="storyboard-properties-field">
      <span>{label}</span>
      {multiline ? <textarea {...common} rows={3} /> : <input {...common} type="text" />}
    </label>
  );
}

function StoryboardNumberField({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const commit = () => {
    const next = Number(draft);
    if (Number.isFinite(next) && next > 0 && next !== value) {
      onCommit(next);
    } else {
      setDraft(String(value));
    }
  };
  return (
    <label className="storyboard-properties-field">
      <span>{label}</span>
      <input
        aria-label={label}
        type="number"
        min="0.04"
        step="0.1"
        value={draft}
        onChange={event => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={event => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
    </label>
  );
}

export function StoryboardPropertiesPanel({
  clipId,
}: StoryboardPropertiesPanelProps) {
  const clip = useTimelineStore(state => state.clips.find(candidate => candidate.id === clipId));
  const updateStoryboardScene = useTimelineStore(state => state.updateStoryboardScene);
  const properties = clip?.storyboardProperties;

  const commit = useCallback((
    patch: StoryboardPropertiesEditablePatch,
    label: string,
  ) => {
    if (!clip) return;
    const update = createStoryboardPropertiesClipUpdate(clip, patch);
    if (!update) return;
    const before = JSON.stringify(clip.storyboardProperties);
    const after = JSON.stringify(update.storyboardProperties);
    if (before === after && (!update.name || update.name === clip.name)) return;
    updateStoryboardScene(
      clip.storyboardProperties!.sceneId,
      patch,
      { historyLabel: label },
    );
  }, [clip, updateStoryboardScene]);

  if (!clip || clip.source?.type !== 'storyboard' || !properties) {
    return <div className="storyboard-properties-empty">{t('Scene card is unavailable.')}</div>;
  }

  const commitField = <K extends keyof StoryboardClipProperties>(
    key: K,
    value: StoryboardClipProperties[K],
    label: string,
  ) => commit({ [key]: value } as StoryboardPropertiesEditablePatch, label);

  return (
    <section className="storyboard-properties" aria-label={t('Storyboard scene properties')}>
      <div className="storyboard-properties-identities">
        <div><span>{t('Plan')}</span><code>{properties.planId}</code></div>
        <div><span>{t('Scene')}</span><code>{properties.sceneId}</code></div>
      </div>

      <StoryboardTextField
        key={`title:${properties.title}`}
        label={t('Title')}
        value={properties.title}
        onCommit={value => commitField('title', value, msg('Rename storyboard scene'))}
      />
      <StoryboardTextField
        key={`description:${properties.description}`}
        label={t('Description')}
        value={properties.description}
        multiline
        onCommit={value => commitField('description', value, msg('Edit storyboard description'))}
      />
      <StoryboardTextField
        key={`intent:${properties.intent ?? ''}`}
        label={t('Intent')}
        value={properties.intent ?? ''}
        multiline
        onCommit={value => commitField('intent', value || undefined, msg('Edit storyboard intent'))}
      />
      <StoryboardTextField
        key={`visual-direction:${properties.visualDirection ?? ''}`}
        label={t('Visual direction')}
        value={properties.visualDirection ?? ''}
        multiline
        onCommit={value => commitField('visualDirection', value || undefined, msg('Edit visual direction'))}
      />
      <StoryboardTextField
        key={`audio-direction:${properties.audioDirection ?? ''}`}
        label={t('Audio direction')}
        value={properties.audioDirection ?? ''}
        multiline
        onCommit={value => commitField('audioDirection', value || undefined, msg('Edit audio direction'))}
      />
      <StoryboardTextField
        key={`transition-intent:${properties.transitionIntent ?? ''}`}
        label={t('Transition intent')}
        value={properties.transitionIntent ?? ''}
        onCommit={value => commitField('transitionIntent', value || undefined, msg('Edit transition intent'))}
      />

      <div className="storyboard-properties-grid">
        <StoryboardTextField
          key={`scene-kind:${properties.sceneKind ?? ''}`}
          label={t('Scene kind')}
          value={properties.sceneKind ?? ''}
          onCommit={value => commitField('sceneKind', value || undefined, msg('Edit scene kind'))}
        />
        <StoryboardTextField
          key={`beat-id:${properties.beatId ?? ''}`}
          label={t('Beat ID')}
          value={properties.beatId ?? ''}
          onCommit={value => commitField('beatId', value || undefined, msg('Edit beat ID'))}
        />
        <label className="storyboard-properties-field">
          <span>{t('Status')}</span>
          <select
            aria-label={t('Status')}
            value={properties.status}
            onChange={event => commitField(
              'status',
              event.currentTarget.value as StoryboardClipProperties['status'],
              msg('Change storyboard status'),
            )}
          >
            {STORYBOARD_SCENE_STATUSES.map(status => (
              <option key={status} value={status}>{statusLabel(status)}</option>
            ))}
          </select>
        </label>
        <StoryboardNumberField
          key={`target-duration:${properties.targetDurationSeconds}`}
          label={t('Target duration')}
          value={properties.targetDurationSeconds}
          onCommit={value => commitField(
            'targetDurationSeconds',
            value,
            msg('Change storyboard target duration'),
          )}
        />
        <label className="storyboard-properties-field">
          <span>{t('Actual duration')}</span>
          <output aria-label={t('Actual duration')}>{clip.duration.toFixed(2)} s</output>
        </label>
        <label className="storyboard-properties-field">
          <span>{t('Card color')}</span>
          <input
            aria-label={t('Card color')}
            type="color"
            value={properties.color ?? '#6657d9'}
            onChange={event => commitField('color', event.currentTarget.value, msg('Change storyboard color'))}
          />
        </label>
      </div>

      <StoryboardTextField
        key={`notes:${properties.notes ?? ''}`}
        label={t('Notes')}
        value={properties.notes ?? ''}
        multiline
        onCommit={value => commitField('notes', value || undefined, msg('Edit storyboard notes'))}
      />
      <StoryboardSceneInsights clipId={clipId} />
    </section>
  );
}
