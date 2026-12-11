import { describe, expect, it } from 'vitest';

import { buildFlashBoardParameterOptions } from '../../src/components/panels/flashboard/FlashBoardParameterOptionsPlanner';

const baseEntry = {
  aspectRatios: ['16:9'],
  durations: [5, 10],
  modes: ['720p', '1080p'],
  outputType: 'video' as const,
};

describe('FlashBoard parameter options planner', () => {
  it('labels Kling modes as resolutions', () => {
    const options = buildFlashBoardParameterOptions({
      activePopover: 'mode',
      aspectRatio: '16:9',
      duration: 5,
      effectiveGenerateAudio: false,
      hasVideoReferenceInput: false,
      imageSize: '1K',
      mode: 'std',
      multiShots: false,
      providerId: 'kling-3.0',
      selectedEntry: {
        ...baseEntry,
        modes: ['std', 'pro', '4K'],
        modeLabels: { std: '720p', pro: '1080p', '4K': '4K' },
      },
      service: 'cloud',
    });

    expect(options.modeOptions.map((option) => option.label)).toEqual(['720p', '1080p', '4K']);
  });

  it('offers only the automatic GPT Image 2.5 background above 1K', () => {
    const build = (imageSize: string) => buildFlashBoardParameterOptions({
      activePopover: 'mode',
      aspectRatio: '1:1',
      duration: 5,
      effectiveGenerateAudio: false,
      hasVideoReferenceInput: false,
      imageSize,
      mode: 'auto',
      multiShots: false,
      providerId: 'gpt-image-2-5-flare-text-to-image',
      selectedEntry: {
        aspectRatios: ['1:1'],
        durations: [],
        imageSizes: ['1K', '2K', '4K'],
        modes: ['auto', 'opaque', 'transparent'],
        outputType: 'image' as const,
      },
      service: 'cloud',
    }).modeOptions.map((option) => option.id);

    expect(build('1K')).toEqual(['auto', 'opaque', 'transparent']);
    expect(build('2K')).toEqual(['auto']);
  });

  it('hides GPT Image 2 ratios Kie rejects at 2K', () => {
    const aspectOptions = buildFlashBoardParameterOptions({
      activePopover: 'aspect',
      aspectRatio: '1:1',
      duration: 5,
      effectiveGenerateAudio: false,
      hasVideoReferenceInput: false,
      imageSize: '2K',
      mode: '',
      multiShots: false,
      providerId: 'gpt-image-2-text-to-image',
      selectedEntry: {
        aspectRatios: ['1:1', '5:4', '16:9'],
        durations: [],
        imageSizes: ['1K', '2K', '4K'],
        modes: [],
        outputType: 'image' as const,
      },
      service: 'cloud',
    }).aspectOptions;

    expect(aspectOptions.map((option) => option.id)).toEqual(['1:1', '16:9']);
  });
});
