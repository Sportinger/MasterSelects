import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  CLIP_INTERACTION_SHELL_MODULE_SLOTS,
  CLIP_INTERACTION_SHELL_PARITY_MATRIX,
  CLIP_INTERACTION_SHELL_PARITY_STATES,
  ClipInteractionShell,
  getClipInteractionShellActiveSlots,
  type ClipInteractionShellActiveModules,
  type ClipInteractionShellProps,
  type ClipInteractionShellRect,
} from '../../src/components/timeline/interactionShell';
import { TimelinePickWhipProvider } from '../../src/components/timeline/TimelinePickWhipContext';

const repoRoot = process.cwd();
const videoBakeControlsPath = path.join(
  repoRoot,
  'src',
  'components',
  'timeline',
  'interactionShell',
  'ClipVideoBakeControls.tsx',
);
const stemControlsPath = path.join(
  repoRoot,
  'src',
  'components',
  'timeline',
  'interactionShell',
  'ClipStemControls.tsx',
);
const spectralRegionControlsPath = path.join(
  repoRoot,
  'src',
  'components',
  'timeline',
  'interactionShell',
  'ClipSpectralRegionControls.tsx',
);
const audioRegionControlsPath = path.join(
  repoRoot,
  'src',
  'components',
  'timeline',
  'interactionShell',
  'ClipAudioRegionControls.tsx',
);

const rect = (overrides: Partial<ClipInteractionShellRect> = {}): ClipInteractionShellRect => ({
  x: 0,
  y: 0,
  width: 120,
  height: 48,
  ...overrides,
});

function createShellProps(overrides: Partial<ClipInteractionShellProps> = {}): ClipInteractionShellProps {
  return {
    clip: {
      id: 'clip-a',
      trackId: 'track-video',
      name: 'Clip A',
      startTime: 1,
      duration: 4,
      inPoint: 0,
      outPoint: 4,
      source: { type: 'video' },
    },
    track: {
      id: 'track-video',
      type: 'video',
      locked: false,
      muted: false,
      visible: true,
    },
    geometry: {
      clip: rect({ x: 40, y: 8, width: 160 }),
      visibleClip: rect({ x: 40, y: 8, width: 160 }),
      track: rect({ width: 800, height: 64 }),
      viewport: rect({ width: 800, height: 64 }),
      trimHandles: { left: rect({ width: 8 }), right: rect({ x: 152, width: 8 }) },
      fadeHandles: { left: rect({ width: 10 }), right: rect({ x: 150, width: 10 }) },
      keyframeRows: [],
    },
    mountState: {
      clipId: 'clip-a',
      shouldMount: true,
      reasons: ['fade', 'context-menu-open', 'tool-preview'],
      isFading: true,
      hasOpenContextMenu: true,
      hasToolPreview: true,
    },
    activeModules: {
      fade: {
        slot: 'fade',
        enabled: true,
        state: null,
        activeEdges: ['left'],
        previewDurationSeconds: 0.4,
        fadeInDuration: 0.4,
        fadeOutDuration: 0,
        curveKeyframes: [
          { id: 'fade-start', time: 0, value: 0, easing: 'linear' },
          { id: 'fade-end', time: 0.4, value: 1, easing: 'linear' },
        ],
        curveKey: 'fade-start:0|fade-end:0.4',
        clipDuration: 4,
        isAudioClip: false,
      },
      contextMenu: {
        slot: 'context-menu',
        enabled: true,
        state: { x: 80, y: 24, clipId: 'clip-a' },
        isOpen: true,
      },
      toolPreview: {
        slot: 'tool-preview',
        enabled: true,
        toolId: 'select',
        label: 'Select',
      },
    },
    ...overrides,
  };
}

describe('ClipInteractionShell contract', () => {
  it('keeps video-bake shell controls routed through module command descriptors', () => {
    const source = readFileSync(videoBakeControlsPath, 'utf8');

    expect(source).toContain("'video-bake:bake-region'");
    expect(source).toContain("'video-bake:unbake-region'");
    expect(source).toContain("'video-bake:remove-region'");
    expect(source).not.toContain("from '../../../stores/timeline'");
    expect(source).not.toContain('useTimelineStore');
  });

  it('keeps stem shell controls routed through module command descriptors', () => {
    const source = readFileSync(stemControlsPath, 'utf8');

    expect(source).toContain("'stem:prewarm-source-media-files'");
    expect(source).toContain("'stem:set-clip-source'");
    expect(source).not.toContain("from '../../../stores/timeline'");
    expect(source).not.toContain("from '../../../stores/mediaStore'");
    expect(source).not.toContain('useTimelineStore');
    expect(source).not.toContain('useMediaStore');
  });

  it('keeps spectral-region shell controls routed through module command descriptors', () => {
    const source = readFileSync(spectralRegionControlsPath, 'utf8');

    expect(source).toContain("'spectral-region:apply-edit'");
    expect(source).toContain("'spectral-region:add-image-layer'");
    expect(source).not.toContain('stores/timeline');
    expect(source).not.toContain('stores/mediaStore');
    expect(source).not.toContain('useTimelineStore');
    expect(source).not.toContain('useMediaStore');
  });

  it('keeps audio-region shell controls routed through module command descriptors', () => {
    const source = readFileSync(audioRegionControlsPath, 'utf8');

    expect(source).toContain("'audio-region:set-selection'");
    expect(source).toContain("'audio-region:apply-edit'");
    expect(source).toContain("'audio-region:bake-stack'");
    expect(source).not.toContain("from '../../../stores/timeline'");
    expect(source).not.toContain('useTimelineStore');
  });

  it('defines the Phase 0 active module slots in stable render order', () => {
    expect(CLIP_INTERACTION_SHELL_MODULE_SLOTS).toEqual([
      'parenting',
      'trim',
      'fade',
      'keyframe',
      'audio-region',
      'spectral-region',
      'video-bake',
      'stem',
      'context-menu',
      'tool-preview',
    ]);
  });

  it('defines the selected/open/fade/keyframe/audio/spectral/video/stem parity states', () => {
    expect(CLIP_INTERACTION_SHELL_PARITY_STATES).toEqual([
      'selected',
      'open-context-menu',
      'fade',
      'keyframe',
      'audio-region',
      'spectral-region',
      'video-bake',
      'stem',
    ]);

    const casesByState = new Map(CLIP_INTERACTION_SHELL_PARITY_MATRIX.map((entry) => [entry.state, entry]));

    expect(casesByState.get('selected')).toMatchObject({
      shouldMount: false,
      expectedSlots: [],
    });
    expect(casesByState.get('open-context-menu')?.expectedSlots).toEqual(['context-menu']);
    expect(casesByState.get('fade')?.expectedSlots).toEqual(['fade']);
    expect(casesByState.get('keyframe')?.expectedSlots).toEqual(['keyframe']);
    expect(casesByState.get('audio-region')?.expectedSlots).toEqual(['audio-region']);
    expect(casesByState.get('spectral-region')?.expectedSlots).toEqual(['spectral-region']);
    expect(casesByState.get('video-bake')?.expectedSlots).toEqual(['video-bake']);
    expect(casesByState.get('stem')?.expectedSlots).toEqual(['stem']);
  });

  it('resolves enabled module slots without selected-only DOM mounting', () => {
    const activeModules: ClipInteractionShellActiveModules = {
      keyframe: {
        slot: 'keyframe',
        enabled: true,
        keyframes: [],
        keyframeGroups: [],
        selectedKeyframeIds: ['kf-a'],
      },
      audioRegion: {
        slot: 'audio-region',
        enabled: true,
        selection: null,
        mode: 'select',
      },
      stem: {
        slot: 'stem',
        enabled: false,
        stemState: null,
      },
    };

    expect(getClipInteractionShellActiveSlots(activeModules)).toEqual(['keyframe', 'audio-region']);
  });

  it('renders the parenting module through the shared interaction shell', () => {
    const clearParent = vi.fn();
    const props = createShellProps({
      mountState: {
        clipId: 'clip-a',
        shouldMount: true,
        reasons: ['parenting'],
      },
      activeModules: {
        parenting: {
          slot: 'parenting',
          enabled: true,
          parentClipId: 'parent-a',
          parentClipName: 'Parent A',
          locked: false,
        },
      },
    });
    render(
      <TimelinePickWhipProvider value={{
        drag: null,
        startDrag: vi.fn(),
        cancelDrag: vi.fn(),
        clearParent,
      }}>
        <ClipInteractionShell {...props} />
      </TimelinePickWhipProvider>,
    );

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Clear parent for Clip A' }));
    expect(clearParent).toHaveBeenCalledWith('clip-a');
  });

  it('renders a lightweight shell scaffold with built-in fade controls and remaining placeholders', () => {
    const { container } = render(<ClipInteractionShell {...createShellProps()} />);
    const shell = container.querySelector<HTMLElement>('.clip-interaction-shell');

    expect(shell).toBeTruthy();
    expect(shell?.dataset.clipId).toBe('clip-a');
    expect(shell?.dataset.activeSlots).toBe('fade context-menu tool-preview');
    expect(container.querySelectorAll('.shell-fade-handle')).toHaveLength(2);
    expect(container.querySelector('[data-shell-fade-curve="true"]')).toBeTruthy();

    const slots = Array.from(container.querySelectorAll<HTMLElement>('[data-clip-interaction-slot]'))
      .map((node) => node.dataset.clipInteractionSlot);
    expect(slots).toEqual(['context-menu', 'tool-preview']);
  });

  it('passes typed command context through root callbacks', () => {
    const onRootMouseDown = vi.fn();
    const props = createShellProps({
      commands: { onRootMouseDown },
    });
    const { container } = render(<ClipInteractionShell {...props} />);
    const shell = container.querySelector<HTMLElement>('.clip-interaction-shell');

    expect(shell).toBeTruthy();
    fireEvent.mouseDown(shell as HTMLElement);

    expect(onRootMouseDown).toHaveBeenCalledTimes(1);
    expect(onRootMouseDown.mock.calls[0][1].clip.id).toBe('clip-a');
    expect(onRootMouseDown.mock.calls[0][1].activeModules.fade?.slot).toBe('fade');
  });

  it('renders active trim handles and dispatches trim commands with edge context', () => {
    const onTrimStart = vi.fn();
    const props = createShellProps({
      geometry: {
        ...createShellProps().geometry,
        clip: rect({ x: 40, y: 8, width: 160 }),
        trimHandles: {
          left: rect({ x: 36, y: 8, width: 8, height: 56 }),
          right: rect({ x: 196, y: 8, width: 8, height: 56 }),
        },
      },
      mountState: {
        clipId: 'clip-a',
        shouldMount: true,
        reasons: ['trim'],
        isTrimming: true,
      },
      activeModules: {
        trim: {
          slot: 'trim',
          enabled: true,
          state: null,
          activeEdges: ['left'],
        },
      },
      commands: { onTrimStart },
    });

    const { container } = render(<ClipInteractionShell {...props} />);
    const left = container.querySelector<HTMLElement>('.shell-trim-handle.left');
    const right = container.querySelector<HTMLElement>('.shell-trim-handle.right');

    expect(left).toBeTruthy();
    expect(right).toBeTruthy();
    expect(left?.dataset.shellTrimEdge).toBe('left');
    expect(right?.dataset.shellTrimEdge).toBe('right');
    expect(left?.style.left).toBe('-4px');
    expect(right?.style.left).toBe('156px');
    expect(container.querySelectorAll('.trim-handle-arrow')).toHaveLength(2);

    fireEvent.mouseDown(right as HTMLElement, { button: 0 });

    expect(onTrimStart).toHaveBeenCalledTimes(1);
    expect(onTrimStart.mock.calls[0][1].clip.id).toBe('clip-a');
    expect(onTrimStart.mock.calls[0][2]).toBe('right');

    fireEvent.pointerDown(left as HTMLElement, {
      button: 0,
      pointerId: 7,
      pointerType: 'touch',
    });

    expect(onTrimStart).toHaveBeenCalledTimes(2);
    expect(onTrimStart.mock.calls[1][1].clip.id).toBe('clip-a');
    expect(onTrimStart.mock.calls[1][2]).toBe('left');
  });

  it('renders active fade handles and dispatches fade commands with edge context', () => {
    const onFadeStart = vi.fn();
    const props = createShellProps({
      geometry: {
        ...createShellProps().geometry,
        clip: rect({ x: 40, y: 8, width: 160 }),
        fadeHandles: {
          left: rect({ x: 40, y: 8, width: 12, height: 12 }),
          right: rect({ x: 188, y: 8, width: 12, height: 12 }),
        },
      },
      mountState: {
        clipId: 'clip-a',
        shouldMount: true,
        reasons: ['fade'],
        isFading: true,
      },
      activeModules: {
        fade: {
          slot: 'fade',
          enabled: true,
          state: null,
          activeEdges: ['right'],
          fadeInDuration: 1,
          fadeOutDuration: 0.5,
          curveKeyframes: [
            { id: 'fade-start', time: 0, value: 0, easing: 'linear' },
            { id: 'fade-mid', time: 1, value: 1, easing: 'linear' },
            { id: 'fade-end', time: 4, value: 0, easing: 'linear' },
          ],
          curveKey: 'fade-start:0|fade-mid:1|fade-end:4',
          clipDuration: 4,
          isAudioClip: false,
        },
      },
      commands: { onFadeStart },
    });

    const { container } = render(<ClipInteractionShell {...props} />);
    const left = container.querySelector<HTMLElement>('.shell-fade-handle.left');
    const right = container.querySelector<HTMLElement>('.shell-fade-handle.right');

    expect(left).toBeTruthy();
    expect(right).toBeTruthy();
    expect(left?.dataset.shellFadeEdge).toBe('left');
    expect(right?.dataset.shellFadeEdge).toBe('right');
    expect(left?.style.left).toBe('0px');
    expect(right?.style.right).toBe('0px');
    expect(right?.classList.contains('active')).toBe(true);
    expect(container.querySelector('.fade-curve-svg')).toBeTruthy();

    fireEvent.mouseDown(left as HTMLElement, { button: 0 });

    expect(onFadeStart).toHaveBeenCalledTimes(1);
    expect(onFadeStart.mock.calls[0][1].clip.id).toBe('clip-a');
    expect(onFadeStart.mock.calls[0][2]).toBe('left');
  });

  it('renders active keyframe ticks and dispatches grouped keyframe moves', () => {
    const onMoveKeyframeGroup = vi.fn();
    const props = createShellProps({
      mountState: {
        clipId: 'clip-a',
        shouldMount: true,
        reasons: ['selected-keyframes'],
        hasVisibleKeyframes: true,
      },
      activeModules: {
        keyframe: {
          slot: 'keyframe',
          enabled: true,
          activeProperty: 'opacity',
          keyframes: [
            {
              id: 'kf-a',
              clipId: 'clip-a',
              time: 1,
              property: 'opacity',
              value: 0.5,
              easing: 'linear',
            },
          ],
          keyframeGroups: [
            {
              time: 1,
              keyframeIds: ['kf-a'],
              properties: ['opacity'],
            },
          ],
          selectedKeyframeIds: ['kf-a'],
        },
      },
      commands: { onMoveKeyframeGroup },
    });

    const { container } = render(<ClipInteractionShell {...props} />);
    const shell = container.querySelector<HTMLElement>('.clip-interaction-shell');
    const tick = container.querySelector<HTMLElement>('.keyframe-tick');

    expect(shell?.dataset.activeSlots).toBe('keyframe');
    expect(tick).toBeTruthy();
    expect(tick?.style.left).toBe('25%');

    fireEvent.mouseDown(tick as HTMLElement, { button: 0, clientX: 40 });
    fireEvent.mouseMove(document, { clientX: 80 });
    fireEvent.mouseUp(document);

    expect(onMoveKeyframeGroup).toHaveBeenCalledTimes(3);
    expect(onMoveKeyframeGroup.mock.calls[0][0]).toEqual(['kf-a']);
    expect(onMoveKeyframeGroup.mock.calls[0][1]).toBeCloseTo(1);
    expect(onMoveKeyframeGroup.mock.calls[0][2].clip.id).toBe('clip-a');
    expect(onMoveKeyframeGroup.mock.calls[0][3]).toBe('begin');
    expect(onMoveKeyframeGroup.mock.calls[1][0]).toEqual(['kf-a']);
    expect(onMoveKeyframeGroup.mock.calls[1][1]).toBeCloseTo(2);
    expect(onMoveKeyframeGroup.mock.calls[1][2].clip.id).toBe('clip-a');
    expect(onMoveKeyframeGroup.mock.calls[1][3]).toBe('update');
    expect(onMoveKeyframeGroup.mock.calls[2][0]).toEqual(['kf-a']);
    expect(onMoveKeyframeGroup.mock.calls[2][1]).toBeCloseTo(2);
    expect(onMoveKeyframeGroup.mock.calls[2][2].clip.id).toBe('clip-a');
    expect(onMoveKeyframeGroup.mock.calls[2][3]).toBe('commit');
  });

  it('keeps keyframe ticks timeline-anchored during a live left trim', () => {
    const props = createShellProps({
      geometry: {
        ...createShellProps().geometry,
        clip: rect({ x: 80, y: 8, width: 120 }),
      },
      mountState: {
        clipId: 'clip-a',
        shouldMount: true,
        reasons: ['trim', 'selected-keyframes'],
        isTrimming: true,
        hasVisibleKeyframes: true,
      },
      activeModules: {
        trim: {
          slot: 'trim',
          enabled: true,
          state: {
            clipId: 'clip-a',
            edge: 'left',
            originalStartTime: 1,
            originalDuration: 4,
            originalInPoint: 0,
            originalOutPoint: 4,
            startX: 0,
            currentX: 40,
            altKey: false,
            snapIndicatorTime: null,
            isSnapping: false,
            appliedDelta: 1,
          },
          activeEdges: ['left'],
        },
        keyframe: {
          slot: 'keyframe',
          enabled: true,
          keyframes: [{
            id: 'kf-a',
            clipId: 'clip-a',
            time: 2,
            property: 'opacity',
            value: 0.5,
            easing: 'linear',
          }],
          keyframeGroups: [{ time: 2, keyframeIds: ['kf-a'], properties: ['opacity'] }],
          selectedKeyframeIds: ['kf-a'],
        },
      },
    });

    const { container } = render(<ClipInteractionShell {...props} />);

    expect(container.querySelector<HTMLElement>('.keyframe-tick')?.style.left).toBe('33.33333333333333%');
  });

  it('keeps opacity edge pairs attached to both clip edges during a live trim', () => {
    const keyframes = [0, 1, 4, 6, 8].map((time, index) => ({
      id: `opacity-${index}`,
      clipId: 'clip-a',
      time,
      property: 'opacity' as const,
      value: index % 2,
      easing: 'linear' as const,
    }));
    const props = createShellProps({
      clip: {
        ...createShellProps().clip,
        duration: 8,
        outPoint: 8,
      },
      mountState: {
        clipId: 'clip-a',
        shouldMount: true,
        reasons: ['trim', 'selected-keyframes'],
        isTrimming: true,
        hasVisibleKeyframes: true,
      },
      activeModules: {
        trim: {
          slot: 'trim',
          enabled: true,
          state: {
            clipId: 'clip-a',
            edge: 'left',
            originalStartTime: 1,
            originalDuration: 8,
            originalInPoint: 0,
            originalOutPoint: 8,
            startX: 0,
            currentX: 40,
            altKey: false,
            snapIndicatorTime: null,
            isSnapping: false,
            appliedDelta: 2,
          },
          activeEdges: ['left'],
        },
        keyframe: {
          slot: 'keyframe',
          enabled: true,
          keyframes,
          keyframeGroups: keyframes.map((keyframe) => ({
            time: keyframe.time,
            keyframeIds: [keyframe.id],
            properties: ['opacity'],
          })),
          selectedKeyframeIds: [],
        },
        fade: {
          slot: 'fade',
          enabled: true,
          state: null,
          activeEdges: [],
          fadeInDuration: 1,
          fadeOutDuration: 2,
          curveKeyframes: keyframes,
          curveKey: 'trim-opacity-preview',
          clipDuration: 8,
          isAudioClip: false,
        },
      },
    });

    const { container } = render(<ClipInteractionShell {...props} />);
    const positions = Array.from(container.querySelectorAll<HTMLElement>('.keyframe-tick'))
      .map((tick) => Number.parseFloat(tick.style.left));

    expect(positions).toHaveLength(5);
    [0, 100 / 6, 200 / 6, 400 / 6, 100].forEach((expected, index) => {
      expect(positions[index]).toBeCloseTo(expected, 6);
    });
    const curvePointXs = Array.from(container.querySelectorAll<SVGCircleElement>('.fade-curve-svg circle'))
      .map((point) => Number.parseFloat(point.getAttribute('cx') ?? 'NaN'));
    [0, 160 / 6, 320 / 6, 640 / 6, 160].forEach((expected, index) => {
      expect(curvePointXs[index]).toBeCloseTo(expected, 6);
    });
  });

  it('renders active audio-region visuals through the shell module', () => {
    const props = createShellProps({
      clip: {
        ...createShellProps().clip,
        source: { type: 'audio' },
        audioState: {
          editStack: [
            {
              id: 'gain-op',
              type: 'gain',
              enabled: true,
              timeRange: { start: 1, end: 3 },
              params: { gainDb: -6, fadeInSeconds: 0.2, fadeOutSeconds: 0.3 },
              createdAt: 1,
            },
          ],
        },
      },
      mountState: {
        clipId: 'clip-a',
        shouldMount: true,
        reasons: ['audio-region-active'],
        hasActiveAudioRegion: true,
      },
      activeModules: {
        audioRegion: {
          slot: 'audio-region',
          enabled: true,
          selection: {
            clipId: 'clip-a',
            trackId: 'track-video',
            startTime: 2,
            endTime: 4,
            sourceInPoint: 1,
            sourceOutPoint: 3,
          },
          mode: 'select',
        },
      },
    });

    const { container } = render(<ClipInteractionShell {...props} />);
    const shell = container.querySelector<HTMLElement>('.clip-interaction-shell');
    const module = container.querySelector<HTMLElement>('.shell-audio-region-module');
    const selection = container.querySelector<HTMLElement>('.clip-audio-region-selection');
    const gainValue = container.querySelector<HTMLElement>('.clip-audio-region-gain-value');

    expect(shell?.dataset.activeSlots).toBe('audio-region');
    expect(module?.dataset.clipInteractionSlot).toBe('audio-region');
    expect(selection).toBeTruthy();
    expect(selection?.classList.contains('read-only')).toBe(false);
    expect(selection?.style.left).toBe('40px');
    expect(selection?.style.width).toBe('80px');
    expect(gainValue?.textContent).toBe('-6.0 dB');
  });

  it('moves active audio regions from the shell selection geometry', () => {
    const onModuleCommand = vi.fn();
    const props = createShellProps({
      clip: {
        ...createShellProps().clip,
        source: { type: 'audio' },
      },
      mountState: {
        clipId: 'clip-a',
        shouldMount: true,
        reasons: ['audio-region-active'],
        hasActiveAudioRegion: true,
      },
      activeModules: {
        audioRegion: {
          slot: 'audio-region',
          enabled: true,
          selection: {
            clipId: 'clip-a',
            trackId: 'track-video',
            startTime: 2,
            endTime: 4,
            sourceInPoint: 1,
            sourceOutPoint: 3,
          },
          mode: 'select',
        },
      },
      commands: { onModuleCommand },
    });

    const { container } = render(<ClipInteractionShell {...props} />);
    const selection = container.querySelector<HTMLElement>('.clip-audio-region-selection');

    fireEvent.pointerDown(selection as HTMLElement, { button: 0, clientX: 40 });
    fireEvent.pointerMove(document, { clientX: 80 });
    fireEvent.pointerUp(document, { clientX: 80 });

    expect(onModuleCommand).toHaveBeenCalled();
    const [, command] = onModuleCommand.mock.calls.at(-1) ?? [];
    expect(command).toMatchObject({
      type: 'audio-region:set-selection',
      selection: {
        clipId: 'clip-a',
        startTime: 3,
        endTime: 5,
        sourceInPoint: 2,
        sourceOutPoint: 4,
      },
    });
  });

  it('runs audio-region context menu commands from the shell portal', () => {
    const onModuleCommand = vi.fn();
    const props = createShellProps({
      clip: {
        ...createShellProps().clip,
        name: 'clip.wav',
        source: { type: 'audio' },
      },
      mountState: {
        clipId: 'clip-a',
        shouldMount: true,
        reasons: ['audio-region-active'],
        hasActiveAudioRegion: true,
      },
      activeModules: {
        audioRegion: {
          slot: 'audio-region',
          enabled: true,
          selection: {
            clipId: 'clip-a',
            trackId: 'track-video',
            startTime: 2,
            endTime: 4,
            sourceInPoint: 1,
            sourceOutPoint: 3,
          },
          mode: 'select',
        },
      },
      commands: { onModuleCommand },
    });

    const { container } = render(<ClipInteractionShell {...props} />);
    const selection = container.querySelector<HTMLElement>('.clip-audio-region-selection');

    fireEvent.contextMenu(selection as HTMLElement, { clientX: 96, clientY: 48 });

    const menu = document.body.querySelector<HTMLElement>('.clip-audio-region-context-menu');
    const silenceCommand = document.body.querySelector<HTMLElement>('[data-audio-region-command="silence"]');

    expect(menu).toBeTruthy();
    expect(silenceCommand).toBeTruthy();

    fireEvent.pointerDown(silenceCommand as HTMLElement, { button: 0 });

    const applyCall = onModuleCommand.mock.calls.find(([, command]) =>
      command.type === 'audio-region:apply-edit'
    );
    expect(applyCall?.[0]).toBe('audio-region');
    expect(applyCall?.[1]).toMatchObject({
      type: 'audio-region:apply-edit',
      editType: 'silence',
      options: { keepSelection: true },
    });
    expect(document.body.querySelector('.clip-audio-region-context-menu')).toBeNull();
  });

  it('renders audio edit stack controls in the audio-region shell', () => {
    const onModuleCommand = vi.fn();
    let unmount: (() => void) | undefined;
    const props = createShellProps({
      clip: {
        ...createShellProps().clip,
        name: 'clip.wav',
        source: { type: 'audio' },
        audioState: {
          editStack: [
            {
              id: 'gain-op',
              type: 'gain',
              enabled: true,
              timeRange: { start: 0.5, end: 1.5 },
              params: { label: 'Boost', gainDb: 3 },
              createdAt: 1,
            },
          ],
        },
      },
      mountState: {
        clipId: 'clip-a',
        shouldMount: true,
        reasons: ['audio-region-active'],
        hasActiveAudioRegion: true,
      },
      activeModules: {
        audioRegion: {
          slot: 'audio-region',
          enabled: true,
          selection: {
            clipId: 'clip-a',
            trackId: 'track-video',
            startTime: 2,
            endTime: 4,
            sourceInPoint: 1,
            sourceOutPoint: 3,
          },
          mode: 'select',
          audioFocusMode: true,
        },
      },
      commands: { onModuleCommand },
    });

    try {
      const rendered = render(<ClipInteractionShell {...props} />);
      unmount = rendered.unmount;
      const { container } = rendered;
      const folded = container.querySelector<HTMLElement>('.clip-audio-edit-stack');

      // A 48 px clip is too low for the full bar: it folds into its count so the clip stays visible.
      expect(folded?.classList.contains('compact')).toBe(true);
      expect(folded?.querySelector('button[title*="Boost"]')).toBeNull();
      expect(folded?.textContent).not.toMatch(/Bake|Clear/);
      const count = folded?.querySelector<HTMLElement>('button.clip-audio-edit-stack-count');
      expect(count?.textContent).toBe('1/1');
      fireEvent.click(count as HTMLElement);

      const stack = container.querySelector<HTMLElement>('.clip-audio-edit-stack');
      const operationButton = stack?.querySelector<HTMLElement>('button[title*="Boost"]');
      expect(stack?.textContent).toMatch(/Bake.*Unbake.*Clear/);
      expect(operationButton).toBeTruthy();

      fireEvent.click(operationButton as HTMLElement);

      const toggleCall = onModuleCommand.mock.calls.find(([, command]) =>
        command.type === 'audio-region:toggle-operation'
      );
      expect(toggleCall?.[0]).toBe('audio-region');
      expect(toggleCall?.[1]).toMatchObject({
        type: 'audio-region:toggle-operation',
        operationId: 'gain-op',
        disabled: false,
      });
    } finally {
      unmount?.();
    }
  });

  it('shows the full audio edit bar at once on a tall clip', () => {
    const base = createShellProps();
    const props = createShellProps({
      clip: {
        ...base.clip,
        name: 'clip.wav',
        source: { type: 'audio' },
        audioState: {
          editStack: [
            { id: 'gain-op', type: 'gain', enabled: true, timeRange: { start: 0.5, end: 1.5 }, params: { label: 'Boost', gainDb: 3 }, createdAt: 1 },
          ],
        },
      },
      geometry: { ...base.geometry, clip: rect({ x: 40, y: 8, width: 160, height: 72 }) },
      mountState: { clipId: 'clip-a', shouldMount: true, reasons: ['audio-region-active'], hasActiveAudioRegion: true },
      activeModules: {
        audioRegion: {
          slot: 'audio-region',
          enabled: true,
          selection: { clipId: 'clip-a', trackId: 'track-video', startTime: 2, endTime: 4, sourceInPoint: 1, sourceOutPoint: 3 },
          mode: 'select',
          audioFocusMode: true,
        },
      },
      commands: { onModuleCommand: vi.fn() },
    });
    const { container, unmount } = render(<ClipInteractionShell {...props} />);
    const stack = container.querySelector<HTMLElement>('.clip-audio-edit-stack');
    expect(stack?.classList.contains('compact')).toBe(false);
    expect(stack?.querySelector('button[title*="Boost"]')).toBeTruthy();
    expect(stack?.textContent).toMatch(/Bake.*Unbake.*Clear/);
    unmount();
  });

  it('selects existing audio edit operation overlays from the shell', () => {
    const onModuleCommand = vi.fn();
    let unmount: (() => void) | undefined;
    const props = createShellProps({
      clip: {
        ...createShellProps().clip,
        name: 'clip.wav',
        source: { type: 'audio' },
        audioState: {
          editStack: [
            {
              id: 'silence-op',
              type: 'silence',
              enabled: true,
              timeRange: { start: 0.25, end: 0.75 },
              params: { label: 'Silence' },
              createdAt: 1,
            },
          ],
        },
      },
      mountState: {
        clipId: 'clip-a',
        shouldMount: true,
        reasons: ['audio-region-active'],
        hasActiveAudioRegion: true,
      },
      activeModules: {
        audioRegion: {
          slot: 'audio-region',
          enabled: true,
          selection: {
            clipId: 'clip-a',
            trackId: 'track-video',
            startTime: 2,
            endTime: 4,
            sourceInPoint: 1,
            sourceOutPoint: 3,
          },
          mode: 'select',
          audioFocusMode: true,
          showEditMarkers: true,
        },
      },
      commands: { onModuleCommand },
    });

    try {
      const rendered = render(<ClipInteractionShell {...props} />);
      unmount = rendered.unmount;
      const { container } = rendered;
      const operationOverlay = container.querySelector<HTMLElement>('.clip-audio-edit-operation-overlay');

      expect(operationOverlay).toBeTruthy();
      expect(operationOverlay?.dataset.audioEditType).toBe('silence');

      fireEvent.mouseDown(operationOverlay as HTMLElement, { button: 0 });

      const selectionCall = onModuleCommand.mock.calls.find(([, command]) =>
        command.type === 'audio-region:set-selection'
      );
      expect(selectionCall?.[0]).toBe('audio-region');
      expect(selectionCall?.[1]).toMatchObject({
        type: 'audio-region:set-selection',
        selection: {
          clipId: 'clip-a',
          sourceInPoint: 0.25,
          sourceOutPoint: 0.75,
        },
      });
    } finally {
      unmount?.();
    }
  });

  it('renders clip video-bake controls through the shell module', () => {
    const onModuleCommand = vi.fn();
    const props = createShellProps({
      mountState: {
        clipId: 'clip-a',
        shouldMount: true,
        reasons: ['video-bake-active'],
        hasActiveVideoBakeRegion: true,
      },
      activeModules: {
        videoBake: {
          slot: 'video-bake',
          enabled: true,
          selection: null,
          regions: [
            {
              id: 'region-a',
              scope: 'clip',
              clipId: 'clip-a',
              trackId: 'track-video',
              startTime: 2,
              endTime: 4,
              sourceInPoint: 1,
              sourceOutPoint: 3,
              status: 'marked',
              progress: undefined,
            },
          ],
        },
      },
      commands: { onModuleCommand },
    });

    const { container } = render(<ClipInteractionShell {...props} />);
    const module = container.querySelector<HTMLElement>('.shell-video-bake-module');
    const region = container.querySelector<HTMLElement>('.clip-video-bake-region');
    const bakeButton = container.querySelector<HTMLElement>('.clip-video-bake-btn:not(.remove)');

    expect(module?.dataset.clipInteractionSlot).toBe('video-bake');
    expect(region).toBeTruthy();
    expect(region?.style.left).toBe('40px');
    expect(region?.style.width).toBe('80px');
    expect(bakeButton?.textContent).toBe('Bake');

    fireEvent.click(bakeButton as HTMLElement);

    expect(onModuleCommand).toHaveBeenCalledWith(
      'video-bake',
      { type: 'video-bake:bake-region', regionId: 'region-a' },
      expect.objectContaining({ clip: expect.objectContaining({ id: 'clip-a' }) }),
    );
  });

  it('renders spectral region controls through the shell module', () => {
    const onModuleCommand = vi.fn();
    const selection = {
      clipId: 'clip-a',
      trackId: 'track-audio',
      startTime: 2,
      endTime: 4,
      sourceInPoint: 1,
      sourceOutPoint: 3,
      frequencyMinHz: 120,
      frequencyMaxHz: 2400,
    };

    const props = createShellProps({
      clip: {
        ...createShellProps().clip,
        trackId: 'track-audio',
        source: { type: 'audio' },
      },
      track: {
        id: 'track-audio',
        type: 'audio',
        locked: false,
        muted: false,
        visible: true,
      },
      mountState: {
        clipId: 'clip-a',
        shouldMount: true,
        reasons: ['spectral-region-active'],
        hasActiveSpectralRegion: true,
      },
      activeModules: {
        spectralRegion: {
          slot: 'spectral-region',
          enabled: true,
          selection,
          imageLayers: [],
          imageMediaFiles: [],
          selectedImageFile: null,
          canSelectRegion: true,
        },
      },
      commands: { onModuleCommand },
    });

    const { container } = render(<ClipInteractionShell {...props} />);
    const module = container.querySelector<HTMLElement>('.shell-spectral-region-module');
    const region = container.querySelector<HTMLElement>('.clip-spectral-region-selection');
    const maskButton = Array.from(container.querySelectorAll<HTMLButtonElement>('.clip-spectral-region-toolbar button'))
      .find(button => button.textContent === 'Mask');

    expect(module?.dataset.clipInteractionSlot).toBe('spectral-region');
    expect(region).toBeTruthy();
    expect(maskButton).toBeTruthy();

    fireEvent.click(maskButton as HTMLButtonElement);

    expect(onModuleCommand).toHaveBeenCalledWith(
      'spectral-region',
      { type: 'spectral-region:apply-edit', editType: 'spectral-mask' },
      expect.objectContaining({ clip: expect.objectContaining({ id: 'clip-a' }) }),
      expect.any(Object),
    );
  });

  it('renders active stem progress through the shell module', () => {
    const props = createShellProps({
      mountState: {
        clipId: 'clip-a',
        shouldMount: true,
        reasons: ['stem-active'],
        hasActiveStemControls: true,
      },
      activeModules: {
        stem: {
          slot: 'stem',
          enabled: true,
          stemState: null,
          job: {
            jobId: 'job-a',
            clipId: 'clip-a',
            requestedClipId: 'clip-a',
            modelId: 'htdemucs',
            phase: 'separating',
            progress: 0.42,
            message: 'Separating',
            startedAt: 1,
            updatedAt: 2,
          },
        },
      },
    });

    const { container } = render(<ClipInteractionShell {...props} />);
    const shell = container.querySelector<HTMLElement>('.clip-interaction-shell');
    const stemModule = container.querySelector<HTMLElement>('.shell-stem-module');

    expect(shell?.dataset.activeSlots).toBe('stem');
    expect(stemModule).toBeTruthy();
    expect(stemModule?.dataset.clipInteractionSlot).toBe('stem');
    expect(container.querySelector('.stem-percent')?.textContent).toBe('42%');
  });

  it('renders completed stem choices through the shell switcher', () => {
    const onModuleCommand = vi.fn();
    const props = createShellProps({
      clip: {
        ...createShellProps().clip,
        source: { type: 'audio', mediaFileId: 'source-audio' },
      },
      mountState: {
        clipId: 'clip-a',
        shouldMount: true,
        reasons: ['stem-active'],
        hasActiveStemControls: true,
      },
      activeModules: {
        stem: {
          slot: 'stem',
          enabled: true,
          sourceMediaFileId: 'source-audio',
          stemState: {
            activeSetId: 'set-a',
            modelId: 'htdemucs',
            modelVersion: '1',
            createdAt: 1,
            sourceFingerprint: 'fp',
            range: { start: 0, end: 4 },
            sampleRate: 48000,
            channelCount: 2,
            mixMode: 'stems',
            stems: [
              {
                id: 'stem-vocals',
                kind: 'vocals',
                label: 'Vocals',
                analysisArtifactId: 'analysis-a',
                manifestArtifactId: 'manifest-a',
                payloadRef: { kind: 'media-file', mediaFileId: 'stem-vocals-media' },
                mediaFileId: 'stem-vocals-media',
                enabled: true,
                gainDb: 0,
                phaseAligned: true,
                modelId: 'htdemucs',
                sourceFingerprint: 'fp',
              },
            ],
          },
        },
      },
      commands: { onModuleCommand },
    });

    const { container } = render(<ClipInteractionShell {...props} />);
    const badge = container.querySelector<HTMLElement>('.clip-stem-ready-badge');

    expect(badge).toBeTruthy();
    fireEvent.click(badge as HTMLElement);

    expect(container.querySelector('.clip-stem-menu')).toBeTruthy();
    expect(onModuleCommand).toHaveBeenCalledWith(
      'stem',
      { type: 'stem:prewarm-source-media-files', mediaFileIds: ['source-audio', 'stem-vocals-media'] },
      expect.objectContaining({ clip: expect.objectContaining({ id: 'clip-a' }) }),
    );

    const stemChoice = container.querySelector<HTMLElement>('[aria-label="Use Vocals stem"]');
    expect(stemChoice).toBeTruthy();

    fireEvent.click(stemChoice as HTMLElement);

    expect(onModuleCommand).toHaveBeenCalledWith(
      'stem',
      { type: 'stem:set-clip-source', stemMediaFileId: 'stem-vocals-media' },
      expect.objectContaining({ clip: expect.objectContaining({ id: 'clip-a' }) }),
      expect.any(Object),
    );
  });

  it('does not render when mount state says the shell is not active', () => {
    const { container } = render(
      <ClipInteractionShell
        {...createShellProps({
          mountState: {
            clipId: 'clip-a',
            shouldMount: false,
            reasons: [],
            isSelected: true,
          },
          activeModules: {},
        })}
      />,
    );

    expect(container.firstChild).toBeNull();
  });
});
