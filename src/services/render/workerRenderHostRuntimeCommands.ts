import type { WorkerSoftwareUvDistortAdjustment } from './workerSoftwareUvDistortEffects';
import type { WorkerSoftwareMirrorPixelAdjustment } from './workerSoftwareMirrorPixelEffects';
import type {
  RenderCommand,
  RenderCommandTarget,
  RenderGraphId,
  RenderGraphVector2,
} from '../../engine/render/contracts/workerRenderGraph';
import type {
  WorkerGpuRuntimeCommand,
  WorkerGpuWebCodecsFrameLayer,
} from './workerGpuRuntimeCommands';
import type { MotionAdjustmentWorkerGpuExecutionPlan } from '../motionDesign/adjustment/workerGpuAdjustmentPlan';
import type { ImageOperatorPlan } from '../operators/imageOperatorGraph';
import type { WorkerSoftwareImageGraphOwner } from './workerSoftwareImageGraphs';
import type { FrameHistoryDiscontinuity } from '../../effects/frameHistoryTransition';
import type {
  TransitionCenterAxis,
  TransitionPatternMask,
  TransitionProceduralMask,
  TransitionShapeMask,
  TransitionWipeDirection,
} from '../../transitions/types';
import type { RuntimePrimaryColorParams } from '../../types/colorCorrection';

export interface WorkerRenderHostTargetSurfaceCommand {
  readonly targetId: RenderGraphId;
  readonly canvas: OffscreenCanvas;
  readonly presentation: Extract<RenderCommandTarget['presentation'], 'offscreen-canvas' | 'software'>;
}

export interface WorkerRenderSoftwareBitmapLayerSource {
  readonly kind: 'bitmap';
  readonly bitmap: ImageBitmap;
  readonly width: number;
  readonly height: number;
  readonly cacheKey?: string;
  readonly retained?: boolean;
}

export interface WorkerRenderSoftwareCachedBitmapLayerSource {
  readonly kind: 'cached-bitmap';
  readonly cacheKey: string;
  readonly width: number;
  readonly height: number;
}

export interface WorkerRenderSoftwareSolidLayerSource {
  readonly kind: 'solid';
  readonly color: string;
}

/** Full-frame snapshot of the lower accumulator, processed by this layer. */
export interface WorkerRenderSoftwareAdjustmentLayerSource {
  readonly kind: 'adjustment';
}

export type WorkerRenderSoftwareLayerSource =
  | WorkerRenderSoftwareBitmapLayerSource
  | WorkerRenderSoftwareCachedBitmapLayerSource
  | WorkerRenderSoftwareSolidLayerSource
  | WorkerRenderSoftwareAdjustmentLayerSource;

export interface WorkerRenderSoftwareLayerGeometry {
  readonly position: RenderGraphVector2;
  readonly scale: RenderGraphVector2;
  readonly rotation: number;
  readonly sourceRect: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

export type WorkerRenderSoftwareTransition =
  | {
      readonly kind: 'wipe';
      readonly direction: TransitionWipeDirection;
      readonly progress: number;
    }
  | {
      readonly kind: 'soft-wipe';
      readonly direction: TransitionWipeDirection;
      readonly progress: number;
      readonly angle: number;
      readonly feather: number;
    }
  | {
      readonly kind: 'shape-mask';
      readonly shape: TransitionShapeMask;
      readonly progress: number;
    }
  | {
      readonly kind: 'center-mask';
      readonly axis: TransitionCenterAxis;
      readonly progress: number;
    }
  | {
      readonly kind: 'clock-mask';
      readonly progress: number;
    }
  | {
      readonly kind: 'procedural-mask';
      readonly procedural: TransitionProceduralMask;
      readonly progress: number;
      readonly seed: number;
    }
  | {
      readonly kind: 'pattern-mask';
      readonly pattern: TransitionPatternMask;
      readonly progress: number;
    };

export interface WorkerRenderSoftwarePixelEffects {
  readonly brightness: number;
  readonly imageOperatorPlans?: readonly ImageOperatorPlan[];
  readonly imageOperatorPlanOwners?: readonly WorkerSoftwareImageGraphOwner[];
  readonly acuarelaAdjustments?: readonly {
    readonly feedbackKey: string;
    readonly opacity: number;
    readonly gain: number;
    readonly speed: number;
    readonly detail: number;
    readonly strength: number;
    readonly density: number;
    readonly gainX: number;
    readonly gainY: number;
    readonly reset: boolean;
    readonly historyLoop?: 'reset' | 'continuous';
  }[];
  readonly rom1Adjustments?: readonly {
    readonly feedbackKey: string;
    readonly opacity: number;
    readonly gain: number;
    readonly speed: number;
    readonly detail: number;
    readonly strength: number;
    readonly density: number;
    readonly gainX: number;
    readonly gainY: number;
    /** Share of the trail kept per frame; hosts built before 2026-10-22 send none (0.98). */
    readonly trail?: number;
    readonly reset: boolean;
    readonly historyLoop?: 'reset' | 'continuous';
  }[];
  readonly exposureAdjustments?: readonly {
    readonly exposure: number;
    readonly offset: number;
    readonly gamma: number;
  }[];
  readonly temperatureAdjustments?: readonly {
    readonly temperature: number;
    readonly tint: number;
  }[];
  readonly vibranceAdjustments?: readonly {
    readonly amount: number;
  }[];
  readonly levelsAdjustments?: readonly {
    readonly inputBlack: number;
    readonly inputWhite: number;
    readonly gamma: number;
    readonly outputBlack: number;
    readonly outputWhite: number;
  }[];
  /** Current Threshold (effects/stylize/pointwiseModel.ts): Softness 0 is the strict step. */
  readonly thresholdAdjustments?: readonly {
    readonly level: number;
    readonly softness?: number;
  }[];
  /** Current Posterize (effects/stylize/pointwiseModel.ts): Softness rounds the steps, Brightness Only keeps hue. */
  readonly posterizeAdjustments?: readonly {
    readonly levels: number;
    readonly softness?: number;
    readonly brightnessOnly?: boolean;
  }[];
  /** Current Vignette (graphless effects): distance with the corners at 1, Roundness 0 = frame shape, 1 = circle in pixels. */
  readonly vignetteAdjustments?: readonly {
    readonly amount: number;
    readonly size: number;
    readonly softness: number;
    readonly roundness: number;
  }[];
  /** Chroma Key screen matte without the Edge kernel (see effects/keying/chroma-key/keyerCpu.ts). */
  readonly chromaKeyAdjustments?: readonly import('../../effects/keying/chroma-key/keyerCpu').ChromaKeyCpuSettings[];
  readonly edgeDetectAdjustments?: readonly {
    readonly strength: number;
    readonly invert: boolean;
  }[];
  readonly sharpenAdjustments?: readonly {
    readonly amount: number;
    readonly radius: number;
  }[];
  readonly glowAdjustments?: readonly {
    /** 'bloom': a graphless (current) Glow (workerSoftwareBloom.ts), Radius in 1080p pixels; otherwise the earlier ring Glow. */
    readonly recipe?: 'bloom';
    readonly amount: number;
    readonly threshold: number;
    readonly radius: number;
    readonly softness: number;
    readonly rings?: number;
    readonly samplesPerRing?: number;
  }[];
  /** Current Scanlines (effects/stylize/scanlines/scanlinesModel.ts): too dense lines fade into an even darkening. */
  readonly scanlineAdjustments?: readonly {
    readonly density: number;
    readonly opacity: number;
    readonly speed: number;
  }[];
  readonly grainAdjustments?: readonly {
    readonly amount: number;
    readonly size: number;
    readonly speed: number;
  }[];
  /** Untouched built-in Wave, Twirl and Bulge & Pinch (edited graphs run as imageOperatorPlans). */
  readonly uvDistortAdjustments?: readonly WorkerSoftwareUvDistortAdjustment[];
  readonly fisheyeAdjustments?: readonly {
    readonly projection: 'equidistant' | 'equisolid' | 'stereographic' | 'orthographic';
    readonly strength: number;
    readonly fieldOfView: number;
    readonly curveBias: number;
    readonly radius: number;
    readonly zoom: number;
    readonly centerX: number;
    readonly centerY: number;
    readonly squeeze: number;
    readonly rotation: number;
    readonly preserveAspect: boolean;
    readonly outside: 'original' | 'transparent';
    readonly feather: number;
    readonly edgeMode: 'transparent' | 'clamp' | 'mirror' | 'repeat';
    readonly edgeFeather: number;
    readonly chromaticAberration: number;
    readonly vignette: number;
    readonly vignetteSoftness: number;
    readonly samples: number;
  }[];
  /** Directional blurs follow effects/blur/blurSampling.ts (Motion/Radial pass through below 0, pixel-space Motion angle). */
  readonly motionBlurAdjustments?: readonly {
    readonly amount: number;
    readonly angle: number;
  }[];
  readonly radialBlurAdjustments?: readonly {
    readonly amount: number;
    readonly centerX: number;
    readonly centerY: number;
    readonly mode: 'zoom' | 'spin';
  }[];
  readonly zoomBlurAdjustments?: readonly {
    readonly amount: number;
    readonly centerX: number;
    readonly centerY: number;
  }[];
  /** Untouched built-in Kaleidoscope, Mirror, RGB Split and Pixelate, in stack order (edited graphs run as imageOperatorPlans). */
  readonly mirrorPixelAdjustments?: readonly WorkerSoftwareMirrorPixelAdjustment[];
  readonly colorGradePrimaryNodes?: readonly RuntimePrimaryColorParams[];
}

export interface WorkerRenderSoftwareLayer {
  readonly id: string;
  readonly visible: boolean;
  readonly opacity: number;
  readonly compositeOperation: GlobalCompositeOperation;
  readonly filter: string;
  readonly pixelEffects: WorkerRenderSoftwarePixelEffects;
  readonly transition?: WorkerRenderSoftwareTransition;
  readonly diagnosticContentKey?: string;
  readonly geometry: WorkerRenderSoftwareLayerGeometry;
  readonly source: WorkerRenderSoftwareLayerSource;
}

export interface WorkerRenderSoftwareFrame {
  readonly size: RenderGraphVector2;
  readonly layers: readonly WorkerRenderSoftwareLayer[];
}

export interface WorkerRenderHostRuntimeCapabilities {
  readonly workerNavigatorGpu: boolean;
  readonly workerWebGpuDevice: boolean;
  readonly offscreenCanvas: boolean;
  readonly offscreenCanvasWebGpuContext: boolean;
  readonly createImageBitmap: boolean;
  readonly videoDecoder: boolean;
  readonly videoFrame: boolean;
  readonly encodedVideoChunk: boolean;
  readonly videoDecoderConfigSupport: boolean;
  readonly canConstructVideoDecoder: boolean;
  readonly canDecodeVideoInWorker: boolean;
}

export type WorkerRenderHostWebCodecsSeekMode = 'seek' | 'scrub' | 'fast' | 'advance' | 'reverse' | 'stream';

export interface WorkerRenderHostWebCodecsStatus {
  readonly sourceId: string;
  readonly ready: boolean;
  readonly width: number;
  readonly height: number;
  readonly frameRate: number;
  readonly currentTime: number;
  readonly hasFrame: boolean;
  readonly pendingSeekTime: number | null;
  readonly decodePending: boolean;
  readonly decodeQueueSize?: number;
  readonly samplesLoaded?: number;
  readonly sampleIndex?: number;
  readonly feedIndex?: number;
  readonly frameBufferSize?: number;
  readonly decoderState?: string | null;
  readonly currentFrameTimestampSeconds?: number | null;
  readonly pendingSeekKind?: string | null;
  readonly pendingSeekTargetSeconds?: number | null;
  readonly pendingSeekFeedEndIndex?: number | null;
  readonly decodeErrorCount?: number;
  readonly lastDecodeError?: string | null;
  readonly lastError?: string | null;
  readonly decodedFrameCount?: number;
  readonly lastDecodedFrameTimestampSeconds?: number | null;
  readonly reverseFrameCacheSize?: number;
  readonly reverseCaptureTargetSeconds?: number | null;
  readonly reverseCaptureWindowMinSeconds?: number | null;
  readonly reverseCaptureWindowMaxSeconds?: number | null;
  readonly reverseFrameCacheMinTimestampSeconds?: number | null;
  readonly reverseFrameCacheMaxTimestampSeconds?: number | null;
  readonly lastSeekPlan?: {
    readonly targetIndex: number;
    readonly keyframeIndex: number;
    readonly feedEndIndex: number;
    readonly targetTimeSeconds: number;
    readonly targetSampleTimeSeconds: number | null;
    readonly keyframeTimeSeconds: number | null;
  } | null;
}

export interface WorkerRenderHostWebCodecsFrame {
  readonly sourceId: string;
  readonly bitmap: ImageBitmap;
  readonly width: number;
  readonly height: number;
  readonly timestampSeconds: number;
}

export interface WorkerRenderHostWebCodecsResult {
  readonly status: WorkerRenderHostWebCodecsStatus;
  readonly frame: WorkerRenderHostWebCodecsFrame | null;
}

export interface WorkerRenderHostGpuTransferredVideoFrameLayer extends WorkerGpuWebCodecsFrameLayer {
  readonly frame: ImageBitmap;
  readonly timestampSeconds?: number | null;
}

export type WorkerRenderHostRuntimeCommand =
  | import('./workerFlockControls').WorkerFlockControlCommand
  | RenderCommand
  | WorkerGpuRuntimeCommand
  | { readonly type: 'probeCapabilities'; readonly requestId: string }
  | {
      readonly type: 'loadWebCodecsSource';
      readonly requestId: string;
      readonly sourceId: string;
      readonly buffer: ArrayBuffer;
      readonly hardwareAcceleration?: HardwareAcceleration;
      readonly returnBitmap?: boolean;
    }
  | {
      readonly type: 'readWebCodecsFrame';
      readonly requestId: string;
      readonly sourceId: string;
      readonly timeSeconds: number;
      readonly mode: WorkerRenderHostWebCodecsSeekMode;
      readonly timeoutMs?: number;
    }
  | {
      readonly type: 'disposeWebCodecsSource';
      readonly requestId: string;
      readonly sourceId: string;
    }
  | {
      readonly type: 'presentGpuTransferredVideoFrames';
      readonly requestId: string;
      readonly targetId: RenderGraphId;
      readonly compositionId?: string;
      readonly timelineTime: number;
      readonly frameIndex: number;
      readonly layers: readonly WorkerRenderHostGpuTransferredVideoFrameLayer[];
      readonly adjustmentPlan?: MotionAdjustmentWorkerGpuExecutionPlan;
    }
  | { readonly type: 'attachTargetSurface'; readonly surface: WorkerRenderHostTargetSurfaceCommand }
  | { readonly type: 'detachTargetSurface'; readonly targetId: RenderGraphId }
  | {
      readonly type: 'presentSoftwareFrame';
      readonly requestId: string;
      readonly targetId: RenderGraphId;
      readonly timelineTime: number;
      readonly compositionId?: string;
      readonly frameHistory?: {
        readonly eventRevision: number;
        readonly discontinuity?: FrameHistoryDiscontinuity;
        readonly ownerRevision: number;
      };
      readonly frame: WorkerRenderSoftwareFrame;
      readonly readback?: boolean;
    };

export const WORKER_RENDER_HOST_PROVIDER_ID = 'render.host.worker-runtime';
export const WORKER_RENDER_HOST_COMMAND_HANDLER_ID = 'render.host.command';
