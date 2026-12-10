/// <reference lib="webworker" />
// Seals the parts of an original for the cloud and opens the blocks read back, off the editor's main thread.
import { openBlocks, sealPartBlocks } from '../collab/media/cloudBlocks';

export type CloudSealJob =
  | { id: number; seal: { file: Blob; fileKey: string; name: string; number: number; put?: string } }
  | { id: number; open: { fileKey: string; name: string; first: number; bytes: Uint8Array<ArrayBuffer> } };

self.onmessage = async ({ data }: MessageEvent<CloudSealJob>) => {
  try {
    if ('seal' in data) {
      const { file, fileKey, name, number, put } = data.seal, bytes = await sealPartBlocks(file, fileKey, name, number);
      if (!put) {
        self.postMessage({ id: data.id, bytes }, [bytes.buffer]);
        return;
      }
      // Sent from here: handing 64 MB to the main thread and its fetch held the editor for seconds.
      const response = await fetch(put, { method: 'PUT', credentials: 'same-origin', body: bytes }).catch(() => null);
      const body = response && !response.ok ? ((await response.json().catch(() => ({}))) as { error?: string }) : {};
      const sent = response?.ok ? { status: response.status } : { status: response?.status ?? 0, reason: body.error ?? 'failed' };
      self.postMessage({ id: data.id, sent });
    } else {
      const { fileKey, name, first, bytes } = data.open, blocks = await openBlocks(fileKey, name, first, bytes);
      self.postMessage({ id: data.id, blocks }, blocks ? blocks.map(block => block.buffer) : []);
    }
  } catch (error) {
    self.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};
