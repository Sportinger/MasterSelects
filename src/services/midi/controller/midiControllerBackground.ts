// The MIDI Controller panel's background photo: a picture of the user's own unit, chosen by the
// user, saved inside the project folder (Raw/midi-controller/) so it travels with the project and
// is not left in browser storage the browser may evict. Without a saved project it is kept for this
// session only. The image is stretched to the device outline: crop it to the device edges first.

import { captureRepositoryDomainPublication, type RepositoryDomainPublication } from '../../project/repository/artifacts/RepositoryDomainPublication';
import {
  getActiveRepositorySession,
  isScratchRepository,
  subscribeRepositoryLifecycle,
} from '../../project/repository/lifecycle/editorRepositoryLifecycle';
import { Logger } from '../../logger';
import { t } from '../../../i18n';

const log = Logger.create('MIDIControllerBackground');

const MANIFEST_PATH = 'midi-controller/backgrounds.json';
const SUPPORTED_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/avif': '.avif',
};

export type MIDIControllerBackgroundStorage = Pick<RepositoryDomainPublication, 'readFile' | 'writeFile' | 'deleteFile'>;

interface StoredBackground {
  file: string;
  name: string;
  type: string;
  size: number;
  updatedAt: number;
}

interface BackgroundManifest {
  version: 1;
  backgrounds: Record<string, StoredBackground>;
}

export interface MIDIControllerBackgroundSnapshot {
  projectKey: string | null;
  /** Object URLs per profile id. */
  urls: Record<string, string>;
  /** Where the photos live: the project folder, or only this session. */
  persistence: 'project' | 'session';
  busy: boolean;
  error: string | null;
}

function emptySnapshot(projectKey: string | null, persistence: 'project' | 'session'): MIDIControllerBackgroundSnapshot {
  return { projectKey, urls: {}, persistence, busy: false, error: null };
}

function isStoredBackground(value: unknown): value is StoredBackground {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<StoredBackground>;
  return typeof entry.file === 'string' && /^midi-controller\/[a-z0-9-]+-background\.[a-z]+$/u.test(entry.file)
    && typeof entry.name === 'string' && typeof entry.type === 'string'
    && Number.isSafeInteger(entry.size) && Number.isFinite(entry.updatedAt);
}

export async function readMIDIControllerBackgroundManifest(storage: MIDIControllerBackgroundStorage): Promise<BackgroundManifest> {
  const file = await storage.readFile('RAW', MANIFEST_PATH);
  if (!file) return { version: 1, backgrounds: {} };
  const parsed = JSON.parse(await file.text()) as Partial<BackgroundManifest>;
  const backgrounds: Record<string, StoredBackground> = {};
  if (parsed && parsed.version === 1 && parsed.backgrounds && typeof parsed.backgrounds === 'object') {
    for (const [profileId, entry] of Object.entries(parsed.backgrounds)) {
      if (isStoredBackground(entry)) backgrounds[profileId] = entry;
    }
  }
  return { version: 1, backgrounds };
}

export function getMIDIControllerBackgroundFileName(profileId: string, type: string): string | null {
  const extension = SUPPORTED_TYPES[type];
  if (!extension || !/^[a-z0-9-]+$/u.test(profileId)) return null;
  return `midi-controller/${profileId}-background${extension}`;
}

class MIDIControllerBackgroundManager {
  private snapshot = emptySnapshot(null, 'session');
  private listeners = new Set<() => void>();
  private storage: MIDIControllerBackgroundStorage | null = null;
  private generation = 0;

  getSnapshot = (): MIDIControllerBackgroundSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  activate(storage: MIDIControllerBackgroundStorage | null, projectKey: string | null): void {
    if (this.storage === storage && this.snapshot.projectKey === projectKey) return;
    this.revokeAll();
    this.storage = storage;
    const generation = ++this.generation;
    this.update({ ...emptySnapshot(projectKey, storage ? 'project' : 'session'), busy: Boolean(storage) });
    if (!storage) return;
    void (async () => {
      try {
        const manifest = await readMIDIControllerBackgroundManifest(storage);
        const urls: Record<string, string> = {};
        for (const [profileId, entry] of Object.entries(manifest.backgrounds)) {
          const file = await storage.readFile('RAW', entry.file);
          if (file) urls[profileId] = URL.createObjectURL(new Blob([file], { type: entry.type }));
        }
        if (generation !== this.generation) {
          Object.values(urls).forEach((url) => URL.revokeObjectURL(url));
          return;
        }
        this.update({ ...this.snapshot, urls, busy: false });
      } catch (error) {
        if (generation !== this.generation) return;
        log.warn('Could not read the controller background', { error: String(error) });
        this.update({ ...this.snapshot, busy: false, error: t('The saved controller photo could not be read.') });
      }
    })();
  }

  /** Use `file` as the background of a profile; saved into the project folder when one is open. */
  async setBackground(profileId: string, file: File): Promise<void> {
    const fileName = getMIDIControllerBackgroundFileName(profileId, file.type);
    if (!fileName) {
      this.update({ ...this.snapshot, error: t('Choose a JPEG, PNG, WebP or AVIF image.') });
      return;
    }
    const storage = this.storage;
    const generation = this.generation;
    this.update({ ...this.snapshot, busy: true, error: null });
    try {
      if (storage) {
        if (!await storage.writeFile('RAW', fileName, file)) throw new Error('write failed');
        const manifest = await readMIDIControllerBackgroundManifest(storage);
        const previous = manifest.backgrounds[profileId];
        manifest.backgrounds[profileId] = { file: fileName, name: file.name, type: file.type, size: file.size, updatedAt: Date.now() };
        if (!await storage.writeFile('RAW', MANIFEST_PATH, JSON.stringify(manifest))) throw new Error('manifest write failed');
        if (previous && previous.file !== fileName) await storage.deleteFile('RAW', previous.file);
      }
      if (generation !== this.generation) return;
      this.replaceUrl(profileId, URL.createObjectURL(file));
      this.update({ ...this.snapshot, busy: false });
    } catch (error) {
      if (generation !== this.generation) return;
      log.warn('Could not save the controller background', { error: String(error) });
      this.update({ ...this.snapshot, busy: false, error: t('The photo could not be saved in the project folder.') });
    }
  }

  async removeBackground(profileId: string): Promise<void> {
    const storage = this.storage;
    try {
      if (storage) {
        const manifest = await readMIDIControllerBackgroundManifest(storage);
        const previous = manifest.backgrounds[profileId];
        if (previous) {
          delete manifest.backgrounds[profileId];
          await storage.writeFile('RAW', MANIFEST_PATH, JSON.stringify(manifest));
          await storage.deleteFile('RAW', previous.file);
        }
      }
    } catch (error) {
      log.warn('Could not remove the controller background', { error: String(error) });
    }
    this.replaceUrl(profileId, null);
    this.update({ ...this.snapshot });
  }

  private replaceUrl(profileId: string, url: string | null): void {
    const urls = { ...this.snapshot.urls };
    if (urls[profileId]) URL.revokeObjectURL(urls[profileId]);
    if (url) urls[profileId] = url;
    else delete urls[profileId];
    this.snapshot = { ...this.snapshot, urls };
  }

  private revokeAll(): void {
    Object.values(this.snapshot.urls).forEach((url) => URL.revokeObjectURL(url));
  }

  private update(next: MIDIControllerBackgroundSnapshot): void {
    this.snapshot = next;
    for (const listener of [...this.listeners]) listener();
  }
}

const hot = import.meta.hot?.data as { midiControllerBackground?: MIDIControllerBackgroundManager } | undefined;
export const midiControllerBackgroundManager = hot?.midiControllerBackground ?? new MIDIControllerBackgroundManager();
if (hot?.midiControllerBackground) Object.setPrototypeOf(midiControllerBackgroundManager, MIDIControllerBackgroundManager.prototype);

const synchronize = () => {
  const session = getActiveRepositorySession();
  const storage = session && !isScratchRepository() ? captureRepositoryDomainPublication() : null;
  midiControllerBackgroundManager.activate(storage, session?.coordinator.sessionEpoch ?? null);
};
const unsubscribe = subscribeRepositoryLifecycle(synchronize);
synchronize();
if (import.meta.hot) {
  import.meta.hot.accept();
  import.meta.hot.dispose((data) => {
    data.midiControllerBackground = midiControllerBackgroundManager;
    unsubscribe();
  });
}
