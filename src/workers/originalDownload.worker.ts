/// <reference lib="webworker" />
// Appends to a file in browser storage. Its length says where an interrupted download goes on.
let access: FileSystemSyncAccessHandle | null = null;
self.onmessage = async ({ data }: MessageEvent<{ open?: FileSystemFileHandle; bytes?: Uint8Array<ArrayBuffer>; close?: true }>) => {
  try {
    if (data.open) access = await data.open.createSyncAccessHandle();
    if (data.bytes) { const at = access!.getSize(); if (access!.write(data.bytes, { at }) !== data.bytes.length) { access!.truncate(at); throw new Error('The browser storage is full'); } }
    const size = access!.getSize();
    if (data.close) { access!.flush(); access!.close(); access = null; }
    self.postMessage({ size });
  } catch (error) { self.postMessage({ error: error instanceof Error ? error.message : String(error) }); }
};
