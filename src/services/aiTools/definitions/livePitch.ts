// Live Notes tool definitions: list, create, update, start and stop live
// pitch analyses (JIT-MPE). Each analysis is a virtual MIDI device; its notes
// and CCs drive parameters through the existing MIDI mappings. Not part of
// the kernel's pinned editor catalog (runtime control, no project data).

import type { ToolDefinition } from '../types';

const SETTINGS_PROPERTIES = {
  label: { type: 'string', description: 'Display and virtual MIDI device name, e.g. "Live Notes 1".' },
  deviceId: { type: 'string', description: 'Audio input deviceId for source "input" ("" = default input).' },
  trackId: { type: 'string', description: 'Timeline track id for source "track".' },
  channel: { type: 'integer', description: 'Source channel, 0-based; -1 = mono sum of all channels (default).' },
  deadlineMs: {
    type: 'number',
    description: 'Output deadline 0-200 ms (default 50). Longer = later but more accurate notes; picks the delay head 0/20/40/80/160 ms.',
  },
  midiChannel: { type: 'integer', description: 'MIDI channel 1-16 of the virtual device (default: next free from 16 down).' },
  sensitivity: { type: 'number', description: 'Decision threshold shift -2..2 (default 0 = calibrated).' },
  outputs: {
    type: 'object',
    description: 'Which values the device sends: notes, level (CC20), onset (CC21/22), count (CC23), range (CC24/25), pitchClass (CC26), chroma (CC102-113), drums (kick CC27, snare CC28, hi-hat CC29), pattern (learned groove, CC30), tempo (CC31, 60 BPM = 1, 200 BPM = 127), bands (bass CC114, mids CC115, highs CC116), beat (pulse CC117, beat phase CC118, bar phase CC119), voices (bass note/strength CC14/15, melody CC16/17), parts (split drums/bass/vocals/rest CC80-83), instruments (piano CC85, guitar CC86, synth CC87, strings CC89, winds CC90, voice CC9), both only while the user has Split instruments on, and taught (parts the user taught in the panel: playing CC40-47, position CC48-55, one per slot).',
    properties: {
      notes: { type: 'boolean' },
      level: { type: 'boolean' },
      onset: { type: 'boolean' },
      count: { type: 'boolean' },
      range: { type: 'boolean' },
      pitchClass: { type: 'boolean' },
      chroma: { type: 'boolean' },
      drums: { type: 'boolean' },
      bands: { type: 'boolean' },
      beat: { type: 'boolean' },
      tempo: { type: 'boolean' },
      pattern: { type: 'boolean' },
      voices: { type: 'boolean' },
      parts: { type: 'boolean' },
      instruments: { type: 'boolean' },
      taught: { type: 'boolean' },
    },
  },
} as const;

export const livePitchToolDefinitions: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'listLiveNoteAnalyses',
      description: 'List the Live Notes analyses (live note detection per audio source) with their settings and runtime status: state, held notes, level, tempo, latency.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'createLiveNoteAnalysis',
      description: 'Add a Live Notes analysis for an audio source; it appears as a virtual MIDI device. Sources: "input" (audio interface/microphone), "track" (post-fader timeline track), "master" (editor output), "tab" (browser tab; can only be started from the Live Notes panel because the browser needs a click).',
      parameters: {
        type: 'object',
        properties: {
          source: { type: 'string', enum: ['input', 'tab', 'track', 'master'] },
          ...SETTINGS_PROPERTIES,
          start: { type: 'boolean', description: 'Start it right away (default false; not possible for "tab").' },
        },
        required: ['source'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'updateLiveNoteAnalysis',
      description: 'Change settings of a Live Notes analysis; a running analysis picks them up at once (a changed source, input or track needs a restart).',
      parameters: {
        type: 'object',
        properties: {
          analysisId: { type: 'string' },
          ...SETTINGS_PROPERTIES,
        },
        required: ['analysisId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'startLiveNoteAnalysis',
      description: 'Start a Live Notes analysis (opens its source and begins sending notes and CCs on its virtual MIDI device).',
      parameters: {
        type: 'object',
        properties: { analysisId: { type: 'string' } },
        required: ['analysisId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'stopLiveNoteAnalysis',
      description: 'Stop a Live Notes analysis; held notes get their Note-Off.',
      parameters: {
        type: 'object',
        properties: { analysisId: { type: 'string' } },
        required: ['analysisId'],
      },
    },
  },
];
