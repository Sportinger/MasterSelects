// 'variants' sheet (Timeline → Range → Compare alternatives, All tools): the editor's own storyboard
// variant comparison (StoryboardVariantComparisonTimelineDock, the desktop timeline's tray) inside a
// phone sheet. Options A/B/C switch the preview, play/scrub/loop stay synchronised, Accept commits
// the chosen option into the frozen range through commitTimelineVariantOption (one undo step; stale
// confirmations are refused by the editor and shown in the tray). Variant sets are made by the
// assistant, so with none open the sheet offers to ask it for alternatives of the marked range.

import { useStoryboardStore } from '../../../stores/storyboardStore';
import { useTimelineStore } from '../../../stores/timeline';
import { getActiveCompositionFrameRate } from '../../../stores/timeline/editOperations/activeCompositionFrameRate';
import { StoryboardVariantComparisonTimelineDock } from '../../storyboard/variants';
import { openPhoneAssistantWithPrompt } from '../assistant/phoneAssistantPrefill';
import type { PhoneSheetComponent } from '../contracts';
import { ProEmptyState } from '../compositions/phoneProControls';
import { PhoneSheet } from '../sheets/PhoneSheet';
import { usePhoneUiStore } from '../state/phoneUiStore';
import { formatPhoneRangeTime, phoneRangeSpan } from './phoneTimelinePrefs';
import { hasOpenPhoneVariantSet } from './phoneTimelineToolsModel';
import { PHONE_VARIANTS_TEST_IDS as IDS } from './phoneTimelineToolsTestIds';
import './PhoneTimelineTools.css';
import { t } from '../../../i18n';

export const PhoneVariantsSheet: PhoneSheetComponent = () => {
  const closeSheet = usePhoneUiStore((state) => state.closeSheet);
  const open = useStoryboardStore((state) => hasOpenPhoneVariantSet(state.variantSets));
  const inPoint = useTimelineStore((state) => state.inPoint);
  const outPoint = useTimelineStore((state) => state.outPoint);
  const duration = useTimelineStore((state) => state.duration);
  const fps = getActiveCompositionFrameRate();
  const span = phoneRangeSpan(inPoint, outPoint, duration);
  // The prompt goes to the assistant and stays English; the body is the same range in the interface language.
  const rangeText = span ? `${formatPhoneRangeTime(span.start, fps)} to ${formatPhoneRangeTime(span.end, fps)}` : 'the whole composition';
  const body = span
    ? t('The assistant builds versions A, B and C of {start} to {end}; play them here and accept one.', {
      start: formatPhoneRangeTime(span.start, fps), end: formatPhoneRangeTime(span.end, fps),
    })
    : t('The assistant builds versions A, B and C of the whole composition; play them here and accept one.');

  return (
    <PhoneSheet title={t('Compare alternatives')} height="tall" onCancel={closeSheet} cancelLabel={t('Close')}>
      <div className="phone-variants" data-testid={IDS.root} data-open={open ? 'true' : 'false'}>
        {open ? (
          <div data-testid={IDS.tray}>
            <StoryboardVariantComparisonTimelineDock />
          </div>
        ) : (
          <ProEmptyState
            icon="variants"
            testId={IDS.empty}
            title={t('No alternatives yet')}
            body={body}
            action={{
              label: t('Ask for three versions'),
              testId: IDS.ask,
              onPress: () => openPhoneAssistantWithPrompt(`Make three storyboard variants (A, B, C) of the timeline range ${rangeText} so I can compare them.`),
            }}
          />
        )}
      </div>
    </PhoneSheet>
  );
};
