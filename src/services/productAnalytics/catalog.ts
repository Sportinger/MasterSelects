import {
  PRODUCT_ANALYTICS_CHECKOUT_FAILURE_STAGES,
  PRODUCT_ANALYTICS_EXPORT_FAILURE_STAGES,
  PRODUCT_ANALYTICS_FAILURE_CODES,
  PRODUCT_ANALYTICS_MEDIA_IMPORT_FAILURE_STAGES,
  PRODUCT_ANALYTICS_PROJECT_FAILURE_STAGES,
} from './failureClassification';

export type ProductAnalyticsPropertyRule =
  | {
      kind: 'boolean';
    }
  | {
      integer?: boolean;
      kind: 'number';
      maximum: number;
      minimum: number;
    }
  | {
      allowed?: readonly string[];
      kind: 'string';
      maximumLength: number;
      pattern?: RegExp;
    };

export interface ProductAnalyticsEventDefinition {
  properties: Readonly<Record<string, ProductAnalyticsPropertyRule>>;
}

export const PRODUCT_ANALYTICS_EDIT_ACTIONS = [
  'add',
  'adjust',
  'animate',
  'apply',
  'bake',
  'bypass',
  'clear',
  'connect',
  'create',
  'cut',
  'delete',
  'disable',
  'disconnect',
  'duplicate',
  'edit',
  'enable',
  'extract',
  'fit',
  'group',
  'lift',
  'link',
  'mark',
  'move',
  'nudge',
  'paste',
  'remove',
  'rename',
  'reorder',
  'replace',
  'resize',
  'reset',
  'restore',
  'retime',
  'ripple_delete',
  'ripple_trim',
  'roll',
  'rotate',
  'set',
  'slide',
  'slip',
  'soften',
  'split',
  'sync',
  'toggle',
  'trim',
  'unbake',
  'unlink',
  'update',
  'upgrade',
  'use',
  'other',
] as const;

export const PRODUCT_ANALYTICS_EDIT_OPERATIONS = [
  'add',
  'delete',
  'trim',
  'timing',
  'visual',
  'audio',
  'animation',
  'text',
  'storyboard',
  'music',
  'organize',
  'other',
] as const;

export const PRODUCT_ANALYTICS_EDIT_ORIGINS = ['user', 'agent'] as const;

export const PRODUCT_ANALYTICS_EDIT_TARGETS = [
  'adjustment',
  'audio',
  'camera',
  'caption',
  'clip',
  'color',
  'composition',
  'dock',
  'effect',
  'fade',
  'hook',
  'keyframe',
  'light',
  'mask',
  'material',
  'media',
  'midi',
  'model',
  'motion_path',
  'node',
  'panel',
  'project',
  'scene',
  'spectral_layer',
  'stem',
  'text',
  'track',
  'transcript',
  'transform',
  'transition',
  'other',
] as const;

export const PRODUCT_ANALYTICS_CONTROL_AREAS = [
  'audio',
  'camera',
  'caption',
  'color',
  'effect',
  'light',
  'mask',
  'model',
  'motion',
  'node',
  'text',
  'transform',
  'transition',
  'other',
] as const;

export const PRODUCT_ANALYTICS_CONTROL_INTERACTIONS = [
  'add',
  'change',
  'disable',
  'enable',
  'remove',
  'reorder',
  'reset',
  'toggle',
] as const;

export const PRODUCT_ANALYTICS_GPU_INIT_FAILURES = [
  'unsupported',
  'adapter_unavailable',
  'adapter_timeout',
  'device_timeout',
  'device_failed',
  'initialization_failed',
  'worker_failed',
] as const;

export const PRODUCT_ANALYTICS_GPU_VENDORS = [
  'nvidia',
  'amd',
  'intel',
  'apple',
  'qualcomm',
  'arm',
  'imagination',
  'samsung',
  'microsoft',
  'software',
  'other',
  'unknown',
] as const;

export const PRODUCT_ANALYTICS_BROWSERS = ['chrome', 'edge', 'firefox', 'safari', 'samsung', 'opera', 'other'] as const;

export type ProductAnalyticsGpuVendor = typeof PRODUCT_ANALYTICS_GPU_VENDORS[number];
export type ProductAnalyticsBrowser = typeof PRODUCT_ANALYTICS_BROWSERS[number];

export type ProductAnalyticsEditAction = typeof PRODUCT_ANALYTICS_EDIT_ACTIONS[number];
export type ProductAnalyticsEditOperation = typeof PRODUCT_ANALYTICS_EDIT_OPERATIONS[number];
export type ProductAnalyticsEditOrigin = typeof PRODUCT_ANALYTICS_EDIT_ORIGINS[number];
export type ProductAnalyticsEditTarget = typeof PRODUCT_ANALYTICS_EDIT_TARGETS[number];
export type ProductAnalyticsControlArea = typeof PRODUCT_ANALYTICS_CONTROL_AREAS[number];
export type ProductAnalyticsControlInteraction = typeof PRODUCT_ANALYTICS_CONTROL_INTERACTIONS[number];

const identifier = (maximumLength = 80): ProductAnalyticsPropertyRule => ({
  kind: 'string',
  maximumLength,
  pattern: /^[a-z0-9][a-z0-9._:-]*$/i,
});

const choice = (allowed: readonly string[]): ProductAnalyticsPropertyRule => ({
  allowed,
  kind: 'string',
  maximumLength: Math.max(...allowed.map((value) => value.length)),
});

const count = (maximum = 100_000): ProductAnalyticsPropertyRule => ({
  integer: true,
  kind: 'number',
  maximum,
  minimum: 0,
});

const durationBucket = choice([
  'under_1s',
  '1_5s',
  '5_15s',
  '15_60s',
  '1_5m',
  '5_15m',
  '15m_plus',
] as const);

/** Millisecond fields of project_load_phases (rounded by the client, capped at 10 minutes). */
export const PROJECT_LOAD_TIMING_FIELDS = [
  'total_ms', 'queue_ms', 'prepare_ms', 'handoff_ms', 'target_ms', 'storage_open_ms', 'session_read_ms',
  'initialize_ms', 'views_ms', 'workspace_ms', 'activation_ms', 'close_previous_ms', 'sync_ms', 'publish_ms',
  'long_task_ms', 'long_task_max_ms', 'frame_gap_max_ms', 'first_frame_ms',
] as const;
export const OPERATION_STAGES = ['selection', 'create', 'load', 'sync', 'save', 'preparing', 'rendering', 'video', 'audio', 'muxing', 'encoding', 'download', 'unknown'] as const;
export const OPERATION_CONTEXT_EVENTS = ['app_opened', 'project_created', 'project_opened', 'project_action_failed', 'project_action_cancelled', 'media_import_completed', 'media_import_failed', 'playback_started', 'playback_stopped', 'export_started', 'export_completed', 'export_failed', 'export_cancelled'] as const;
const operationProperties = {
  operation_id: identifier(80),
  operation: choice(['project_create', 'project_open', 'export'] as const),
  stage: choice(OPERATION_STAGES),
  state: choice(['started', 'progress', 'completed', 'cancelled', 'failed', 'interrupted', 'resumed'] as const),
  signal: choice(['user_cancel', 'picker_cancel', 'runner_no_result', 'exception', 'page_hidden', 'page_left', 'page_cached', 'page_visible'] as const),
  progress_bucket: count(10),
  step: count(100),
  elapsed_ms: count(86_400_000),
  stage_elapsed_ms: count(86_400_000),
  failure_code: choice(PRODUCT_ANALYTICS_FAILURE_CODES),
  preceding_events: { kind: 'string', maximumLength: 240, pattern: new RegExp(`^(?:${OPERATION_CONTEXT_EVENTS.join('|')})(?:>(?:${OPERATION_CONTEXT_EVENTS.join('|')})){0,7}$`) },
} as const satisfies Readonly<Record<string, ProductAnalyticsPropertyRule>>;

const exportProperties = {
  container: identifier(24),
  duration_bucket: choice(['under_10s', '10_60s', '1_5m', '5_30m', '30m_plus'] as const),
  encoder: identifier(32),
  fps_bucket: choice(['under_24', '24_30', '31_60', 'over_60'] as const),
  kind: choice(['video', 'audio', 'gif', 'still', 'image_sequence', 'fcpxml'] as const),
  resolution_bucket: choice(['sd', 'hd', 'fhd', 'qhd', 'uhd', 'over_uhd'] as const),
  run_id: identifier(80),
  runtime_bucket: durationBucket,
} as const satisfies Readonly<Record<string, ProductAnalyticsPropertyRule>>;

export const PRODUCT_ANALYTICS_EVENT_DEFINITIONS = {
  workflow_operation: { properties: operationProperties },
  landing_viewed: {
    properties: {
      entry_source: choice(['direct', 'navigation', 'return'] as const),
    },
  },
  landing_option_selected: {
    properties: {
      experience: choice(['editor', 'chat', 'medium'] as const),
      mode: choice(['easy', 'medium', 'hard'] as const),
    },
  },
  app_opened: {
    properties: {
      build_id: identifier(32),
      source_revision: { kind: 'string', maximumLength: 40, pattern: /^[a-f0-9]{40}$/ },
      source_dirty: { kind: 'boolean' },
      release_id: { kind: 'string', maximumLength: 100, pattern: /^masterselects-\d+\.\d+\.\d+-[a-f0-9]{40}$/ },
      acquisition_campaign: identifier(64),
      acquisition_content: identifier(64),
      acquisition_medium: choice([
        'community',
        'email',
        'organic-social',
        'referral',
        'social',
        'video',
      ] as const),
      acquisition_source: choice([
        'bluesky',
        'discord',
        'facebook',
        'instagram',
        'linkedin',
        'reddit',
        'threads',
        'tiktok',
        'x',
        'youtube',
      ] as const),
      device_class: choice(['desktop', 'tablet', 'mobile'] as const),
      experience: choice(['editor', 'chat', 'medium', 'phone'] as const),
      language: identifier(16),
      platform: choice(['windows', 'macos', 'linux', 'ios', 'android', 'other'] as const),
    },
  },
  // One per page and render host: the real WebGPU startup success rate per
  // browser, OS and GPU family. Error reports alone only see the failures.
  gpu_init_outcome: {
    properties: {
      outcome: choice(['ready', 'failed'] as const),
      failure: choice(PRODUCT_ANALYTICS_GPU_INIT_FAILURES),
      host: choice(['main', 'worker'] as const),
      webgpu_api: { kind: 'boolean' },
      gpu_vendor: choice(PRODUCT_ANALYTICS_GPU_VENDORS),
      feature_level: choice(['core', 'compatibility'] as const),
      browser: choice(PRODUCT_ANALYTICS_BROWSERS),
      browser_major: count(1_000),
      in_app_browser: { kind: 'boolean' },
      os_major: count(100),
      platform: choice(['windows', 'macos', 'linux', 'ios', 'android', 'other'] as const),
      device_class: choice(['desktop', 'tablet', 'mobile'] as const),
      init_ms: count(120_000),
    },
  },
  analytics_preference_changed: {
    properties: {
      enabled: { kind: 'boolean' },
    },
  },
  setup_started: {
    properties: {},
  },
  setup_background_selected: {
    properties: {
      background: choice(['premiere', 'davinci', 'finalcut', 'aftereffects', 'beginner'] as const),
    },
  },
  setup_completed: {
    properties: {
      background: choice(['premiere', 'davinci', 'finalcut', 'aftereffects', 'beginner'] as const),
    },
  },
  setup_cancelled: {
    properties: {
      stage: choice(['background', 'confirmation'] as const),
    },
  },
  tutorial_started: {
    properties: {
      step_count: count(500),
      tutorial_id: identifier(),
    },
  },
  tutorial_step_viewed: {
    properties: {
      step_count: count(500),
      step_id: identifier(),
      step_index: count(500),
      tutorial_id: identifier(),
    },
  },
  tutorial_completed: {
    properties: {
      step_count: count(500),
      tutorial_id: identifier(),
    },
  },
  tutorial_skipped: {
    properties: {
      step_count: count(500),
      step_index: count(500),
      tutorial_id: identifier(),
    },
  },
  tutorial_cancelled: {
    properties: {
      step_count: count(500),
      step_index: count(500),
      tutorial_id: identifier(),
    },
  },
  project_created: {
    properties: {
      backend: choice(['fsa', 'native'] as const),
      runtime_bucket: durationBucket,
    },
  },
  project_opened: {
    properties: {
      backend: choice(['fsa', 'native'] as const),
      runtime_bucket: durationBucket,
      source: choice(['picker', 'browser_storage'] as const),
    },
  },
  // Phase timings of one project open, create, duplicate (Save As), scratch recovery open or explicit
  // save, in rounded milliseconds, plus what the main thread did meanwhile. No project names or IDs.
  project_load_phases: {
    properties: {
      kind: choice(['open', 'create', 'duplicate', 'scratch', 'save'] as const),
      outcome: choice(['ready', 'failed', 'cancelled', 'superseded'] as const),
      storage: choice(['opfs', 'indexeddb', 'fsa', 'native', 'unknown'] as const),
      platform: choice(['windows', 'macos', 'linux', 'ios', 'android', 'other'] as const),
      device_class: choice(['desktop', 'tablet', 'mobile'] as const),
      writable: { kind: 'boolean' },
      page_hidden: { kind: 'boolean' },
      recovered_records: count(100_000_000),
      long_task_count: count(100_000),
      ...Object.fromEntries(PROJECT_LOAD_TIMING_FIELDS.map(field => [field, count(600_000)])),
    },
  },
  project_closed: {
    properties: {
      backend: choice(['fsa', 'native'] as const),
    },
  },
  project_action_failed: {
    properties: {
      action: choice(['create', 'open', 'save'] as const),
      backend: choice(['fsa', 'native'] as const),
      failure_code: choice(PRODUCT_ANALYTICS_FAILURE_CODES),
      failure_stage: choice(PRODUCT_ANALYTICS_PROJECT_FAILURE_STAGES),
      reason: choice(['cancelled', 'storage_error', 'unknown'] as const),
      runtime_bucket: durationBucket,
    },
  },
  project_action_cancelled: {
    properties: {
      action: choice(['create', 'open', 'save'] as const),
      backend: choice(['fsa', 'native'] as const),
      failure_code: choice(['cancelled'] as const),
      failure_stage: choice(PRODUCT_ANALYTICS_PROJECT_FAILURE_STAGES),
      reason: choice(['cancelled'] as const),
      runtime_bucket: durationBucket,
    },
  },
  media_import_started: {
    properties: {
      audio_count: count(),
      file_count: count(),
      image_count: count(),
      other_count: count(),
      size_bucket: choice(['zero', 'under_10mb', '10_100mb', '100mb_1gb', '1_10gb', '10gb_plus'] as const),
      source: choice(['input_or_drop', 'picker', 'handles'] as const),
      video_count: count(),
    },
  },
  media_import_completed: {
    properties: {
      imported_count: count(),
      requested_count: count(),
      runtime_bucket: durationBucket,
      source: choice(['input_or_drop', 'picker', 'handles'] as const),
    },
  },
  media_import_failed: {
    properties: {
      failure_code: choice(PRODUCT_ANALYTICS_FAILURE_CODES),
      failure_stage: choice(PRODUCT_ANALYTICS_MEDIA_IMPORT_FAILURE_STAGES),
      requested_count: count(),
      runtime_bucket: durationBucket,
      source: choice(['input_or_drop', 'picker', 'handles'] as const),
    },
  },
  media_import_cancelled: {
    properties: {
      source: choice(['picker'] as const),
    },
  },
  timeline_edit_committed: {
    properties: {
      action: choice(PRODUCT_ANALYTICS_EDIT_ACTIONS),
      operation: choice(PRODUCT_ANALYTICS_EDIT_OPERATIONS),
      origin: choice(PRODUCT_ANALYTICS_EDIT_ORIGINS),
      target: choice(PRODUCT_ANALYTICS_EDIT_TARGETS),
    },
  },
  editor_control_committed: {
    properties: {
      area: choice(PRODUCT_ANALYTICS_CONTROL_AREAS),
      control_id: identifier(80),
      control_kind: choice(['button', 'checkbox', 'drag', 'number', 'select', 'slider', 'toggle'] as const),
      input_method: choice(['click', 'drag', 'keyboard', 'reset', 'select', 'type'] as const),
      interaction: choice(PRODUCT_ANALYTICS_CONTROL_INTERACTIONS),
      item_id: identifier(80),
      item_kind: choice(['audio_effect', 'effect', 'property', 'preset', 'other'] as const),
    },
  },
  editor_surface_viewed: {
    properties: {
      surface: identifier(48),
    },
  },
  timeline_history_used: {
    properties: {
      action: choice(['undo', 'redo', 'restore'] as const),
    },
  },
  playback_started: {
    properties: {
      speed_bucket: choice(['reverse', 'slow', 'normal', 'fast'] as const),
    },
  },
  playback_stopped: {
    properties: {
      reason: choice(['pause', 'stop', 'ended'] as const),
      runtime_bucket: durationBucket,
    },
  },
  preview_health: {
    properties: {
      build_id: identifier(32),
      telemetry_version: count(10),
      renderer: choice(['main', 'worker-shadow', 'worker-presenting', 'worker-only', 'worker-gpu-only', 'unknown'] as const),
      compared_samples: count(86_400),
      slow_samples: count(86_400),
      idle_samples: count(86_400),
      drop_resets: count(86_400),
      black_longest_s: count(86_400),
      black_s: count(86_400),
      decoder: identifier(32),
      drops: count(1_000_000),
      first_frame_ms: {
        integer: true,
        kind: 'number',
        maximum: 600_000,
        minimum: -1,
      },
      fps_avg: { kind: 'number', maximum: 1_000, minimum: 0 },
      fps_min: { kind: 'number', maximum: 1_000, minimum: 0 },
      fps_target: { kind: 'number', maximum: 1_000, minimum: 0 },
      frozen_s: count(86_400),
      kind: choice(['window', 'black_alert', 'black_recovered'] as const),
      layers: count(1_000),
      samples: count(86_400),
      window_s: count(86_400),
    },
  },
  panel_opened: {
    properties: {
      panel: identifier(48),
    },
  },
  // Sharing a project: only these choices, never a room, key, name, file or message text.
  collab_project_shared: {
    properties: { room: choice(['cloud', 'lan'] as const) },
  },
  collab_joined: {
    properties: {
      as: choice(['guest', 'account'] as const),
      line: choice(['direct', 'relay', 'lan', 'alone'] as const),
    },
  },
  collab_chat_opened: {
    properties: { tab: choice(['everyone', 'person', 'dev'] as const) },
  },
  collab_messages_sent: {
    properties: { count: { integer: true, kind: 'number', maximum: 500, minimum: 1 }, tab: choice(['everyone', 'person', 'dev'] as const) },
  },
  collab_original_fetched: {
    properties: {
      line: choice(['direct', 'relay'] as const),
      outcome: choice(['done', 'failed', 'cancelled'] as const),
      size: choice(['under_10mb', '10_100mb', '100mb_1gb', 'over_1gb'] as const),
    },
  },
  pricing_viewed: {
    properties: {},
  },
  checkout_started: {
    properties: {
      plan: identifier(32),
    },
  },
  checkout_redirected: {
    properties: {
      plan: identifier(32),
    },
  },
  checkout_failed: {
    properties: {
      failure_code: choice(PRODUCT_ANALYTICS_FAILURE_CODES),
      failure_stage: choice(PRODUCT_ANALYTICS_CHECKOUT_FAILURE_STAGES),
      plan: identifier(32),
    },
  },
  checkout_returned: {
    properties: {
      plan: identifier(32),
    },
  },
  export_started: {
    properties: exportProperties,
  },
  export_completed: {
    properties: exportProperties,
  },
  export_failed: {
    properties: {
      ...exportProperties,
      error_category: choice(['codec', 'memory', 'media', 'permission', 'cancelled', 'unknown'] as const),
      failure_code: choice(PRODUCT_ANALYTICS_FAILURE_CODES),
      failure_stage: choice(PRODUCT_ANALYTICS_EXPORT_FAILURE_STAGES),
    },
  },
  export_cancelled: {
    properties: exportProperties,
  },
} as const satisfies Readonly<Record<string, ProductAnalyticsEventDefinition>>;

export type ProductAnalyticsEventName = keyof typeof PRODUCT_ANALYTICS_EVENT_DEFINITIONS;
export type ProductAnalyticsProperties = Record<string, boolean | number | string>;

export function isProductAnalyticsEventName(value: unknown): value is ProductAnalyticsEventName {
  return typeof value === 'string' && value in PRODUCT_ANALYTICS_EVENT_DEFINITIONS;
}

function sanitizeProperty(
  value: unknown,
  rule: ProductAnalyticsPropertyRule,
): boolean | number | string | undefined {
  if (rule.kind === 'boolean') {
    return typeof value === 'boolean' ? value : undefined;
  }

  if (rule.kind === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
    const bounded = Math.max(rule.minimum, Math.min(rule.maximum, value));
    return rule.integer ? Math.round(bounded) : bounded;
  }

  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().slice(0, rule.maximumLength);
  if (!normalized) return undefined;
  if (rule.allowed && !rule.allowed.includes(normalized)) return undefined;
  if (rule.pattern && !rule.pattern.test(normalized)) return undefined;
  return normalized;
}

export function sanitizeProductAnalyticsProperties(
  eventName: ProductAnalyticsEventName,
  properties: unknown,
): ProductAnalyticsProperties {
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) return {};
  const definition = PRODUCT_ANALYTICS_EVENT_DEFINITIONS[eventName];
  const input = properties as Record<string, unknown>;
  const sanitized: ProductAnalyticsProperties = {};

  for (const [propertyName, rule] of Object.entries(definition.properties)) {
    const value = sanitizeProperty(input[propertyName], rule);
    if (value !== undefined) sanitized[propertyName] = value;
  }

  return sanitized;
}
