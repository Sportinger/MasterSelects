// Top bar of a selected solid clip: its color and its pixel size. A solid is as large as its
// composition unless it has an own size (e.g. PAL 768×576); then its picture and every effect
// on it have exactly that many pixels, and it is placed like an image of that size.

import { useState, type KeyboardEvent } from 'react';
import { useMediaStore } from '../../../stores/mediaStore';
import { useTimelineStore } from '../../../stores/timeline';
import type { SolidClipSize } from '../../../types/timeline';
import { InspectorSelect, type InspectorSelectOption } from '../../inspector/InspectorSelect';
import { ResolveInspectorIconButton, ResolveInspectorRow, ResolveResetIcon } from './resolveInspector/ResolveInspectorPrimitives';
import { normalizeSolidClipSize, SOLID_CLIP_SIZE_PRESETS } from '../../../services/timeline/solidClipSize';
import { t } from '../../../i18n';

interface SolidClipBarProps {
  clipId: string;
  color: string;
  solidSize: SolidClipSize | undefined;
}

const COMPOSITION = 'composition';
const CUSTOM = 'custom';

function sizeMode(size: SolidClipSize | undefined): string {
  if (!size) return COMPOSITION;
  return SOLID_CLIP_SIZE_PRESETS.find(preset => preset.width === size.width && preset.height === size.height)?.id ?? CUSTOM;
}

export function SolidClipBar({ clipId, color, solidSize }: SolidClipBarProps) {
  const updateSolidSize = useTimelineStore(state => state.updateSolidSize);
  const updateSolidColor = useTimelineStore(state => state.updateSolidColor);
  const composition = useMediaStore(state => state.getActiveComposition());
  const compWidth = composition?.width ?? 1920;
  const compHeight = composition?.height ?? 1080;
  const shown = solidSize ?? { width: compWidth, height: compHeight };
  // The pixel fields show the size, or what is being typed until Enter/blur commits it (Escape drops it).
  const [typed, setTyped] = useState<{ width: string; height: string } | null>(null);
  const draft = typed ?? { width: String(shown.width), height: String(shown.height) };
  const setDraft = (update: (current: { width: string; height: string }) => { width: string; height: string }) => setTyped(update(draft));

  const setSize = (size: SolidClipSize | null) => updateSolidSize(clipId, size);
  const mode = sizeMode(solidSize);
  const options: InspectorSelectOption[] = [
    { value: COMPOSITION, label: t('Composition ({width}×{height})', { width: compWidth, height: compHeight }) },
    ...SOLID_CLIP_SIZE_PRESETS.map(preset => ({ value: preset.id, label: t(preset.label) })),
    { value: CUSTOM, label: t('Custom') },
  ];
  const selectMode = (value: string) => {
    if (value === COMPOSITION) setSize(null);
    // Custom starts from the size shown now and keeps it when the composition changes.
    else if (value === CUSTOM) setSize(normalizeSolidClipSize(shown) ?? null);
    else {
      const preset = SOLID_CLIP_SIZE_PRESETS.find(item => item.id === value);
      if (preset) setSize({ width: preset.width, height: preset.height });
    }
  };
  const commitDraft = () => {
    const width = Number(typed?.width), height = Number(typed?.height);
    const next = typed && width >= 1 && height >= 1 ? normalizeSolidClipSize({ width, height }) : undefined;
    setTyped(null);
    if (next && (next.width !== shown.width || next.height !== shown.height)) setSize(next);
  };
  const onDraftKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') { event.preventDefault(); commitDraft(); }
    else if (event.key === 'Escape') setTyped(null);
  };
  const resetSize = (
    <ResolveInspectorIconButton ariaLabel={t('Reset Size')} className="resolve-inspector-reset-button" disabled={!solidSize}
      onClick={() => selectMode(COMPOSITION)}>
      <ResolveResetIcon />
    </ResolveInspectorIconButton>
  );

  return (
    <div className="solid-color-bar">
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 10px' }}>
        <input
          type="color"
          aria-label={t('Solid color')}
          value={color.slice(0, 7)}
          onChange={event => updateSolidColor(clipId, event.target.value)}
          style={{ width: '28px', height: '22px', padding: '0', border: '1px solid #3a3a3a', borderRadius: '3px', cursor: 'pointer', background: 'transparent' }}
        />
        <span style={{ fontSize: '11px', color: '#aaa', fontFamily: 'monospace' }}>{color}</span>
      </div>
      <div className="solid-size-rows">
        <ResolveInspectorRow label={t('Size')} actions={resetSize}
          title={t('Pixel size of the solid. Composition = as large as the composition; a fixed size keeps its pixels (and effect resolution) at any displayed size.')}>
          <InspectorSelect ariaLabel={t('Solid size')} value={mode} options={options} onChange={selectMode} />
        </ResolveInspectorRow>
        {mode !== COMPOSITION && (
          <ResolveInspectorRow label={t('Pixels')} title={t('Width × height in pixels (1 to 16384).')}>
            <span className="resolve-inspector-values resolve-inspector-values--pair">
              <input type="text" inputMode="numeric" className="resolve-inspector-text-input" aria-label={t('Solid width in pixels')}
                value={draft.width} onChange={event => setDraft(current => ({ ...current, width: event.target.value }))}
                onBlur={commitDraft} onKeyDown={onDraftKey} />
              <input type="text" inputMode="numeric" className="resolve-inspector-text-input" aria-label={t('Solid height in pixels')}
                value={draft.height} onChange={event => setDraft(current => ({ ...current, height: event.target.value }))}
                onBlur={commitDraft} onKeyDown={onDraftKey} />
            </span>
          </ResolveInspectorRow>
        )}
      </div>
    </div>
  );
}
