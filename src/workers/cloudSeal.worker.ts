/// <reference lib="webworker" />
// Seals the parts of an original for the cloud and opens the blocks read back, off the editor's main thread.
import { openBlocks, sealPartBlocks } from '../collab/media/cloudBlocks';

export type CloudSealJob =
  | { id: number; seal: { file: Blob; fileKey: string; name: string; number: number } }
  | { id: number; open: { fileKey: string; name: string; first: number; bytes: Uint8Array<ArrayBuffer> } };

self.onmessage = async ({ data }: MessageEvent<CloudSealJob>) => {
  try {
    if ('seal' in data) {
      const { file, fileKey, name, number } = data.seal, bytes = await sealPartBlocks(file, fileKey, name, number);
      self.postMessage({ id: data.id, bytes }, [bytes.buffer]);
    } else {
      const { fileKey, name, first, bytes } = data.open, blocks = await openBlocks(fileKey, name, first, bytes);
      self.postMessage({ id: data.id, blocks }, blocks ? blocks.map(block => block.buffer) : []);
    }
  } catch (error) {
    self.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};
