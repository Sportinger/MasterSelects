import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  MediaContextActionsMenu,
  type MediaContextActionsMenuProps,
} from '../../src/components/panels/media/context/MediaContextActionsMenu';
import { flashBoardMediaBridge } from '../../src/services/flashboard/FlashBoardMediaBridge';
import { useMediaStore, type Composition, type MediaFile } from '../../src/stores/mediaStore';

const mediaFile = {
  id: 'media-generated',
  name: 'AI generated video.mp4',
  type: 'video',
} as MediaFile;

function createProps(overrides: Partial<MediaContextActionsMenuProps> = {}): MediaContextActionsMenuProps {
  const noop = vi.fn();
  return {
    showBoardAnnotationAction: false,
    hasClipboard: false,
    hasSelection: true,
    multiSelect: false,
    selectedCount: 1,
    selectedItem: mediaFile,
    selectedIds: [mediaFile.id],
    availableFolders: [],
    aiReferenceMediaFileIds: [],
    allContextMediaReferenced: false,
    composition: null,
    solidItem: null,
    mediaFile,
    canRegenerateMediaArtifacts: false,
    isVideoFile: true,
    isImageFile: false,
    isGenerating: false,
    hasProxy: false,
    hasAudio: false,
    isAudioProxyGenerating: false,
    hasAudioProxy: false,
    isSourceAudioAnalysisGenerating: false,
    hasSourceWaveform: false,
    hasSourceSpectrogram: false,
    proxyFolderName: null,
    onNewBoardAnnotation: noop,
    onClose: noop,
    onImport: noop,
    onPaste: noop,
    onToggleAiPromptReferences: noop,
    onCopyPrompt: noop,
    onStartRename: noop,
    onMoveToFolder: noop,
    onOpenCompositionSettings: noop,
    onCreateCompositionFromItem: noop,
    onOpenImageCrop: noop,
    onOpenSolidSettings: noop,
    onCancelProxyGeneration: noop,
    onGenerateProxy: noop,
    onRegenerateThumbnails: noop,
    onRegenerateAudioProxy: noop,
    onRegenerateWaveform: noop,
    onRegenerateSpectrogram: noop,
    onExtractVideoFrame: vi.fn(async () => undefined),
    onDownloadMediaFile: vi.fn(async () => undefined),
    onShowRawInExplorer: vi.fn(async () => undefined),
    onShowProxyInExplorer: vi.fn(async () => undefined),
    onPickProxyFolder: vi.fn(async () => undefined),
    onCopy: noop,
    onDuplicate: noop,
    onDelete: noop,
    onNewComposition: noop,
    onNewFolder: noop,
    onNewText: noop,
    onNewSolid: noop,
    onNewMesh: noop,
    onNewText3D: noop,
    onNewCamera: noop,
    onNewSplatEffector: noop,
    onImportGaussianSplat: noop,
    onNewMathScene: noop,
    onNewMotionShape: noop,
    ...overrides,
  };
}

describe('MediaContextActionsMenu', () => {
  afterEach(() => {
    cleanup();
    flashBoardMediaBridge.hydrateMetadata({});
  });

  it('enables Copy Prompt only when the media item has generation prompt metadata', () => {
    const onCopyPrompt = vi.fn();
    flashBoardMediaBridge.hydrateMetadata({
      [mediaFile.id]: {
        mediaFileId: mediaFile.id,
        providerId: 'kling-3.0',
        version: 'latest',
        prompt: 'A copied generation prompt.',
        referenceMediaFileIds: [],
        createdAt: '2026-07-02T00:00:00.000Z',
      },
    });

    const { rerender } = render(<MediaContextActionsMenu {...createProps({ onCopyPrompt })} />);
    const enabledItem = screen.getByText('Copy Prompt');
    expect(enabledItem).not.toHaveClass('disabled');
    fireEvent.click(enabledItem);
    expect(onCopyPrompt).toHaveBeenCalledWith('A copied generation prompt.');

    flashBoardMediaBridge.hydrateMetadata({});
    rerender(<MediaContextActionsMenu {...createProps({ onCopyPrompt })} />);
    const disabledItem = screen.getByText('Copy Prompt');
    expect(disabledItem).toHaveClass('disabled');
    fireEvent.click(disabledItem);
    expect(onCopyPrompt).toHaveBeenCalledTimes(1);
  });

  it.each(['audio', 'image', 'model', 'gaussian-splat'] as const)(
    'offers Create Comp for an imported %s', type => {
      const source = { ...mediaFile, type, file: new File(['source'], 'source') };
      const onCreateCompositionFromItem = vi.fn(async () => undefined);
      render(<MediaContextActionsMenu {...createProps({
        selectedItem: source, mediaFile: source, isVideoFile: false,
        isImageFile: type === 'image', onCreateCompositionFromItem,
      })} />);
      fireEvent.click(screen.getByText('Create Comp'));
      expect(onCreateCompositionFromItem).toHaveBeenCalledWith(source);
    },
  );

  it('offers Create Comp for an existing composition and passes it through', () => {
    const composition: Composition = {
      id: 'comp-source',
      name: 'Nested Scene',
      type: 'composition',
      parentId: null,
      createdAt: 1,
      width: 2048,
      height: 858,
      frameRate: 48,
      duration: 12,
      backgroundColor: '#123456',
    };
    const onCreateCompositionFromItem = vi.fn(async () => undefined);

    render(<MediaContextActionsMenu {...createProps({
      selectedItem: composition,
      selectedIds: [composition.id],
      composition,
      mediaFile: null,
      isVideoFile: false,
      onCreateCompositionFromItem,
    })} />);

    fireEvent.click(screen.getByText('Create Comp'));

    expect(onCreateCompositionFromItem).toHaveBeenCalledWith(composition);
  });

  it('switches a composition to slot output and back', () => {
    const composition: Composition = {
      id: 'comp-screens', name: 'Slot-Ausgang', type: 'composition', parentId: null, createdAt: 1,
      width: 3840, height: 800, frameRate: 25, duration: 60, backgroundColor: '#000000',
    };
    const updateComposition = vi.fn();
    const useMediaStoreMock = vi.mocked(useMediaStore) as unknown as ReturnType<typeof vi.fn>;
    const previousImplementation = useMediaStoreMock.getMockImplementation();
    useMediaStoreMock.mockImplementation((selector?: (state: unknown) => unknown) => (
      selector ? selector({ updateComposition }) : { updateComposition }
    ));
    const onClose = vi.fn();
    const props = (comp: Composition) => createProps({
      selectedItem: comp, selectedIds: [comp.id], composition: comp, mediaFile: null, isVideoFile: false, onClose,
    });

    try {
      const { rerender } = render(<MediaContextActionsMenu {...props(composition)} />);
      const item = screen.getByRole('menuitemcheckbox', { name: /Use as Slot Output/ });
      expect(item).toHaveAttribute('aria-checked', 'false');
      fireEvent.click(item);
      expect(updateComposition).toHaveBeenLastCalledWith('comp-screens', { slotOutput: true });
      expect(onClose).toHaveBeenCalledTimes(1);

      rerender(<MediaContextActionsMenu {...props({ ...composition, slotOutput: true })} />);
      const checked = screen.getByRole('menuitemcheckbox', { name: /Use as Slot Output/ });
      expect(checked).toHaveAttribute('aria-checked', 'true');
      fireEvent.click(checked);
      expect(updateComposition).toHaveBeenLastCalledWith('comp-screens', { slotOutput: undefined });
    } finally {
      if (previousImplementation) useMediaStoreMock.mockImplementation(previousImplementation);
    }
  });

  it('offers Create Comp for a camera live input', () => {
    const liveCamera = {
      ...mediaFile,
      id: 'live-camera',
      name: 'iPad Camera',
      liveInput: { kind: 'video-device' as const, deviceId: 'camera-1' },
    };
    const onCreateCompositionFromItem = vi.fn(async () => undefined);

    render(<MediaContextActionsMenu {...createProps({
      selectedItem: liveCamera,
      selectedIds: [liveCamera.id],
      mediaFile: liveCamera,
      isVideoFile: false,
      onCreateCompositionFromItem,
    })} />);

    fireEvent.click(screen.getByText('Create Comp'));

    expect(onCreateCompositionFromItem).toHaveBeenCalledWith(liveCamera);
  });
});
