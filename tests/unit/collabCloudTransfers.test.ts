import { beforeEach, describe, expect, it } from 'vitest';
import { summarizeCloudUpload } from '../../src/services/collab/media/cloudUploadSummary';
import type { CloudFileUpload } from '../../src/services/collab/media/cloudUploadFiles';
import {
  downloadsPaused,
  pauseDownloads,
  setDownloadPauseRoom,
  useDownloadPause,
  waitWhileDownloadsPaused,
} from '../../src/services/collab/media/downloadPause';

const file = (id: string, stage: CloudFileUpload['stage'], done = 0, total = 0): CloudFileUpload => ({ id, name: `${id}.mov`, stage, done, total });

describe('the line about media going into the cloud', () => {
  const files = [file('a', 'done', 3, 3), { ...file('b', 'original', 40, 100), original: true }, file('c', 'waiting'), file('d', 'skipped')];

  it('counts the files of this device, not the skipped ones, with the bytes of the originals', () => {
    const status = { state: 'uploading', what: 'Originals', file: 'b.mov', done: 0, total: 1, files: 3, filesDone: 1 } as const;
    expect(summarizeCloudUpload(status, false, files, 123)).toEqual({
      state: 'uploading', files: 3, filesDone: 1, line: 'Uploading to cloud: 1 of 3 files', why: null, updatedAt: 123, bytesDone: 40, bytesTotal: 100,
      percent: 40, problems: 0,
    });
    expect(summarizeCloudUpload({ state: 'waiting', why: 'Waits while you edit.' }, false, files, null)).toMatchObject({
      state: 'waiting', line: 'Uploading to cloud: 1 of 3 files', why: 'Waits while you edit.',
    });
  });

  it('says a pause, a refusal and a failure with their sentence, and nothing while off', () => {
    expect(summarizeCloudUpload({ state: 'done', files: 3, skipped: [] }, true, files, null)).toMatchObject({ state: 'paused', line: 'Cloud upload paused' });
    expect(summarizeCloudUpload({ state: 'refused', message: 'The credits would not carry a month.' }, false, [], null)).toMatchObject({
      state: 'refused', line: 'Cloud upload refused', why: 'The credits would not carry a month.',
    });
    expect(summarizeCloudUpload({ state: 'failed', message: 'The cloud did not answer.' }, false, [], null)).toMatchObject({ state: 'failed' });
    expect(summarizeCloudUpload({ state: 'done', files: 1, skipped: [] }, false, [file('a', 'done', 1, 1)], 5)).toMatchObject({
      state: 'done', line: 'In the cloud', why: null,
    });
    expect(summarizeCloudUpload({ state: 'off' }, true, files, null)).toMatchObject({ state: 'off', line: '' });
  });
});

describe('pausing the originals that come to this device', () => {
  beforeEach(() => {
    localStorage.clear();
    setDownloadPauseRoom(null);
    setDownloadPauseRoom('room-a');
  });

  it('holds the next range until the person continues, and shows the file meanwhile', async () => {
    pauseDownloads(true);
    let held = 0, through = false;
    const waiting = waitWhileDownloadsPaused('m1', 'Take.mov', () => held++).then(() => {
      through = true;
    });
    // Several ranges of one file wait together; the file is named once.
    const second = waitWhileDownloadsPaused('m1', 'Take.mov', () => held++);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(through).toBe(false);
    expect(held).toBe(1);
    expect(useDownloadPause.getState()).toMatchObject({ paused: true, held: { m1: 'Take.mov' } });
    pauseDownloads(false);
    await Promise.all([waiting, second]);
    expect(through).toBe(true);
    expect(useDownloadPause.getState().held).toEqual({});
    // Not paused: through at once.
    await waitWhileDownloadsPaused('m2', 'Other.mov');
  });

  it('outlives a reload, per project', () => {
    pauseDownloads(true);
    setDownloadPauseRoom(null);
    expect(downloadsPaused()).toBe(false);
    setDownloadPauseRoom('room-b');
    expect(downloadsPaused()).toBe(false);
    setDownloadPauseRoom('room-a');
    expect(downloadsPaused()).toBe(true);
    pauseDownloads(false);
    setDownloadPauseRoom('room-b');
    setDownloadPauseRoom('room-a');
    expect(downloadsPaused()).toBe(false);
  });
});
