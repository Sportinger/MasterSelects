import { beforeEach, describe, expect, it } from 'vitest';
import { summarizeCloudUpload } from '../../src/services/collab/media/cloudUploadSummary';
import {
  beginUploadFiles,
  finishUploadFiles,
  foldCloudTransfers,
  openCloudTransfers,
  readCloudUploadFiles,
  showCloudTransfersOnce,
  updateUploadFile,
  type CloudFileUpload,
} from '../../src/services/collab/media/cloudUploadFiles';
import { foldedLine, stageText, transferRows } from '../../src/components/collab/cloudTransferRows';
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
      percent: 40, problems: 0, originalsLine: null,
    });
    expect(summarizeCloudUpload({ state: 'waiting', why: 'Stopped on this device.' }, false, files, null)).toMatchObject({
      state: 'waiting', line: 'Uploading to cloud: 1 of 3 files', why: 'Stopped on this device.',
    });
    expect(summarizeCloudUpload({ ...status, slower: 'Slower while playing or exporting.' }, false, files, null)).toMatchObject({
      state: 'uploading', why: 'Slower while playing or exporting.',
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

describe('the transfers window', () => {
  beforeEach(() => {
    openCloudTransfers(false);
    beginUploadFiles([]);
  });

  it('opens large once, folds itself, and stays unfolded for the pass once someone unfolds it', () => {
    beginUploadFiles([{ id: 'a', name: 'a.mov' }]);
    showCloudTransfersOnce();
    expect(readCloudUploadFiles()).toMatchObject({ open: true, collapsed: false });
    foldCloudTransfers(true, false);
    expect(readCloudUploadFiles().collapsed).toBe(true);
    foldCloudTransfers(false);
    foldCloudTransfers(true, false);
    expect(readCloudUploadFiles()).toMatchObject({ collapsed: false, unfoldedInPass: true });
    // Folded by hand it folds; the next pass may fold itself again.
    foldCloudTransfers(true);
    expect(readCloudUploadFiles().collapsed).toBe(true);
    beginUploadFiles([{ id: 'a', name: 'a.mov' }]);
    expect(readCloudUploadFiles().unfoldedInPass).toBe(false);
    // Opened from the toolbar or the menu: large, and it stays so.
    openCloudTransfers();
    expect(readCloudUploadFiles()).toMatchObject({ open: true, collapsed: false, unfoldedInPass: true });
  });

  it('puts problems and running files on top and counts many files in the cloud in one line', () => {
    const many = [
      ...Array.from({ length: 14 }, (_, index) => file(`done${index}`, 'done', 1, 1)),
      file('run', 'original', 5, 10), file('wait', 'waiting'), { ...file('bad', 'waiting'), problem: 'A preview of bad.mov could not be made at 0:46.' },
    ];
    const { listed, inCloud } = transferRows(many);
    expect(listed.map(row => row.id)).toEqual(['bad', 'run', 'wait']);
    expect(inCloud).toBe(14);
    expect(transferRows(many.slice(10)).inCloud).toBe(4);
    expect(transferRows(many.slice(12)).inCloud).toBe(0);
    expect(transferRows([file('x', 'done', 1, 1), file('y', 'waiting')]).listed).toHaveLength(2);
    expect(foldedLine(summarizeCloudUpload(
      { state: 'uploading', what: 'Originals', file: 'run.mov', done: 0, total: 1, files: many.length, filesDone: 14 }, false, many, null,
    ))).toMatch(/^Uploading 14 of 17 · \d+ %$/);
  });

  it('says what holds for a file without previews instead of "Previews 0 of 0"', () => {
    expect(stageText({ ...file('m', 'previews'), note: 'No preview needed' })).toBe('No preview needed');
    expect(stageText(file('m', 'previews'))).toBe('No preview needed');
    expect(stageText({ ...file('v', 'waiting'), problem: 'x' })).toBe('Preview could not be made');
    beginUploadFiles([{ id: 'glb', name: 'model.glb' }, { id: 'mp4', name: 'clip.mp4' }]);
    updateUploadFile('glb', { stage: 'previews', done: 0, total: 0, note: 'No preview needed' });
    updateUploadFile('mp4', { stage: 'previews', done: 3, total: 3 });
    finishUploadFiles(false);
    const [glb, mp4] = readCloudUploadFiles().files;
    expect(stageText(glb)).toBe('Stays on the devices: originals are not kept in the cloud.');
    expect(stageText(mp4)).toBe('Previews in the cloud; the original stays on the devices.');

    // Originals switched on later: the next pass puts the original up, and the old note goes with its stage.
    beginUploadFiles([{ id: 'mp4', name: 'clip.mp4' }], true);
    updateUploadFile('mp4', { stage: 'done', original: true, done: 10, total: 10 });
    expect(stageText(readCloudUploadFiles().files[0]!)).toBe('In the cloud');
  });
});
