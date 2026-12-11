import { describe, expect, it } from 'vitest';
import { classifyAdjustmentEffect, listAdjustmentEffectClassifications } from '../../src/services/motionDesign/adjustment/adjustmentEffectClassification';
import { admitAdjustmentEffectsForRender } from '../../src/services/motionDesign/adjustment/adjustmentEffectRenderAdmission';
import { adjustmentReasonText } from '../../src/services/motionDesign/adjustment/adjustmentReasonText';

describe('adjustmentReasonText', () => {
  it('shows every unavailable reason as the same whole English sentence the data carries', () => {
    const unavailable = [...listAdjustmentEffectClassifications(), classifyAdjustmentEffect('audio-eq'), classifyAdjustmentEffect('no-such-effect')]
      .filter((entry) => !entry.admitted);
    expect(new Set(unavailable.map((entry) => entry.unavailableCode)).size).toBeGreaterThanOrEqual(4);
    for (const entry of unavailable) expect(adjustmentReasonText(entry), entry.effectType).toBe(entry.reason);
  });

  it('passes the code on to a bypassed effect, and shows a reason without a code as it is', () => {
    const admission = admitAdjustmentEffectsForRender('layer', [
      { id: 'a', name: 'flocking', type: 'flocking', enabled: true, params: {} },
      { id: 'a', name: 'flocking', type: 'flocking', enabled: true, params: {} },
    ] as never);
    expect(admission.bypassed[0].unavailableCode).toBe('scene-only');
    expect(adjustmentReasonText(admission.bypassed[0])).toBe(admission.bypassed[0].reason);
    expect(admission.bypassed[1].unavailableCode).toBeUndefined();
    expect(adjustmentReasonText(admission.bypassed[1])).toBe(admission.bypassed[1].reason);
  });
});
