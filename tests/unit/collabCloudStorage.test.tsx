import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CloudView } from '../../src/collab/cloudView';

const room = vi.hoisted(() => ({ setRoomMode: vi.fn(), cloudStateParts: vi.fn((): number | null => 9), getActiveProject: () => null }));
vi.mock('../../src/services/collab/editorCollab', () => room);
// The real media store only changes through the project's transactions; the dialog only reads the sizes.
vi.mock('../../src/stores/mediaStore', async () => {
  const { create } = await import('zustand');
  const files = [{ id: 'm1', fileSize: 2 * 1024 ** 3 }, { id: 'live', fileSize: 5 * 1024 ** 3, liveInput: true }];
  return { useMediaStore: create(() => ({ files })) };
});
import { CloudStorageSection } from '../../src/components/collab/CloudStorageSection';
import { cloudRoomRefusal } from '../../src/services/collab/cloudRoomRefusal';
import { useCloudUpload } from '../../src/services/collab/media/cloudUpload';
import { pauseDownloads, useDownloadPause } from '../../src/services/collab/media/downloadPause';

const base: CloudView = {
  tier: 'off', manages: true, payer: null, offeredToYou: false, offeredTo: null, bytes: 2 * 1024 ** 3, creditsPerMonth: 80, creditsThisMonth: 44,
  balance: 1000, months: 12, paidThrough: null, standing: null, terms: { creditsPerGbMonth: 40, minimumCreditsPerMonth: 20 },
};
const managers = [{ memberId: 'ann', name: 'Ann', kind: 'person' as const, role: 'manage' as const }, { memberId: 'bob', name: 'Bob', kind: 'person' as const, role: 'manage' as const }];

describe('Keep in the cloud, in the dialog', () => {
  let answers: Array<{ status: number; body: unknown }>, posted: unknown[];
  beforeEach(() => {
    answers = []; posted = []; room.setRoomMode.mockReset(); room.cloudStateParts.mockReturnValue(9);
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') posted.push(JSON.parse(String(init.body)));
      const next = answers.shift()!;
      return new Response(JSON.stringify(next.body), { status: next.status });
    }));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  const show = async (view: CloudView, me = 'ann') => {
    answers.push({ status: 200, body: view });
    render(<CloudStorageSection roomId="room-1" me={me} managers={managers} />);
    await act(async () => { await Promise.resolve(); });
  };
  const flush = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); await new Promise(resolve => setTimeout(resolve, 0)); });

  it('offers project data separately from full previews and confirms the selected tier', async () => {
    const view = { ...base, media: { bytes: 0, originalsOffAt: null } };
    await show(view);
    expect(screen.getByText('Project and previews')).toBeTruthy();
    fireEvent.click(screen.getByText('Project data only').closest('li')!.querySelector('button')!);
    expect(screen.getByText(/Relink missing originals locally/)).toBeTruthy();
    const keep = screen.getByRole('button', { name: 'Keep in the cloud' });
    expect(keep).toBeDisabled();
    fireEvent.click(screen.getByLabelText('I accept these costs'));
    answers.push({ status: 200, body: { ok: true, view: { ...view, tier: 'project', payer: 'you' } } });
    fireEvent.click(keep);
    await flush();
    expect(posted).toEqual([{ action: 'enable', tier: 'project', creditsPerMonth: 80 }]);
    expect(room.setRoomMode).toHaveBeenCalledWith('room');
    expect(screen.queryByRole('switch', { name: /Download originals here/ })).toBeNull();
    expect(screen.getByText('Project data only').closest('li')).toHaveAttribute('aria-current', 'true');
  });

  it('shows the costs first and switches on only after they are accepted, then moves the room into the cloud', async () => {
    await show(base);
    const section = screen.getByRole('region', { name: 'Keep in the cloud' });
    const cards = screen.getByRole('list', { name: 'Cloud options' });
    expect(cards.querySelector('[aria-current="true"]')?.textContent).toContain('Between devices');
    expect(cards.textContent).toContain('Free');
    expect(cards.textContent).toContain('80 credits a month');
    expect(screen.queryByRole('button', { name: 'Keep in the cloud' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Choose' }));
    expect(section.textContent).toContain('Only the project itself is kept there, not videos, sound or other media files');
    expect(section.textContent).toContain('About 80 credits a month at 2.0 GB (40 credits per GB, at least 20).');
    expect(section.textContent).toContain('Switching on now charges 44 credits for the rest of this month.');
    expect(section.textContent).toContain('Your credits: 1000, enough for 12 months.');
    const button = screen.getByRole('button', { name: 'Keep in the cloud' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('I accept these costs'));
    answers.push({ status: 200, body: { ok: true, charged: 44, view: { ...base, tier: 'edit', payer: 'you', paidThrough: '2026-12', standing: 'paid' } } });
    fireEvent.click(button); await flush();
    expect(posted).toEqual([{ action: 'enable', tier: 'edit', creditsPerMonth: 80 }]);
    expect(room.setRoomMode).toHaveBeenCalledWith('room');
    expect(screen.getByRole('region', { name: 'Keep in the cloud' }).textContent).toContain('Kept in the cloud, 80 credits a month, paid by you through 2026-12.');
    expect(screen.getByRole('list', { name: 'Cloud options' }).querySelector('[aria-current="true"]')?.textContent).toContain('Project in the cloud');
  });

  it('says before any upload that a project is too large for the cloud, and offers no switch', async () => {
    room.cloudStateParts.mockReturnValue(129);
    await show(base); await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    expect(screen.getByRole('alert').textContent).toContain('This project is too large to keep in the cloud: it has more than 32 MB of project data.');
    expect(screen.queryByRole('button', { name: 'Keep in the cloud' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Choose' })).toBeNull();
    expect(screen.queryByLabelText('I accept these costs')).toBeNull();
  });

  it('shows new costs and says so when they changed, without switching on', async () => {
    await show(base);
    fireEvent.click(screen.getByRole('button', { name: 'Choose' }));
    fireEvent.click(screen.getByLabelText('I accept these costs'));
    answers.push({ status: 409, body: { error: 'cost_changed', view: { ...base, creditsPerMonth: 120, months: 8 } } });
    fireEvent.click(screen.getByRole('button', { name: 'Keep in the cloud' })); await flush();
    expect(screen.getByRole('alert').textContent).toBe('The costs changed since you looked. Check them again.');
    expect(screen.getByRole('region').textContent).toContain('About 120 credits a month');
    // The new costs must be accepted again.
    expect((screen.getByRole('button', { name: 'Keep in the cloud' }) as HTMLButtonElement).disabled).toBe(true);
    expect(room.setRoomMode).not.toHaveBeenCalled();
  });

  it('lets the payer offer the payment, and the other managing person take it over after seeing the costs', async () => {
    const on: CloudView = { ...base, tier: 'edit', payer: 'you', paidThrough: '2026-12', standing: 'paid' };
    await show(on);
    answers.push({ status: 200, body: { ok: true, view: { ...on, offeredTo: 'bob' } } });
    fireEvent.change(screen.getByLabelText('Hand the payment to'), { target: { value: 'bob' } }); await flush();
    expect(posted).toEqual([{ action: 'offer', memberId: 'bob' }]);
    expect(screen.getByRole('region').textContent).toContain('Offered to Bob; you pay until they accept.');
    cleanup(); posted = [];

    await show({ ...on, payer: 'someone', offeredToYou: true, balance: 200, months: 2 }, 'bob');
    const region = screen.getByRole('region');
    expect(region.textContent).toContain('You are asked to take over the payment. Until you accept, the person paying now keeps paying.');
    expect(region.textContent).toContain('Your credits: 200, enough for 2 months.');
    expect(region.textContent).not.toContain('Switching on now');
    fireEvent.click(screen.getByLabelText('I accept these costs'));
    answers.push({ status: 200, body: { ok: true, view: { ...on } } });
    fireEvent.click(screen.getByRole('button', { name: 'Take over the payment' })); await flush();
    expect(posted).toEqual([{ action: 'accept', creditsPerMonth: 80 }]);
  });

  it('names the real dates only where the server enforces them, and lets the payer pay now or everyone go back to the devices', async () => {
    const locked: CloudView = { ...base, tier: 'edit', payer: 'you', standing: 'read-only', lockedAt: '2027-01-31T03:00:00Z', deleteOn: '2027-04-01T00:00:00Z', payNow: 80, leftContentDays: 30 };
    await show(locked);
    const alert = screen.getAllByRole('alert')[0]!.textContent!;
    expect(alert).toContain('Read-only in the cloud since 31 January 2027'); expect(alert).toContain('deleted on 1 April 2027 unless it is paid');
    expect(screen.getByRole('region').textContent).toContain('months that stayed unpaid are not charged');
    expect(screen.getByRole('region').textContent).toContain('a day or two after a device here has all of it, otherwise a little over 30 days after switching off');
    fireEvent.click(screen.getByRole('button', { name: 'Back to the devices (keep editing between the devices)' })); await flush();
    expect(room.setRoomMode).toHaveBeenCalledWith('device');
    answers.push({ status: 200, body: { ok: true, charged: 80, view: { ...locked, standing: 'paid', lockedAt: null, deleteOn: null, payNow: null } } });
    fireEvent.click(screen.getByRole('button', { name: 'Pay now (80 credits)' })); await flush();
    expect(posted).toEqual([{ action: 'pay' }]); expect(screen.queryByRole('alert')).toBeNull();
    cleanup();
    // Not enforced on this server: no dates, no threat.
    await show({ ...base, tier: 'edit', payer: 'someone', standing: 'grace' });
    expect(screen.getByRole('alert').textContent).not.toMatch(/\d{4}/);
  });

  it('switches off and moves the room back to the devices; shows nothing to people who cannot manage it while off', async () => {
    await show({ ...base, tier: 'edit', payer: 'someone', standing: 'grace' });
    expect(screen.getByRole('alert').textContent).toContain('could not be paid');
    // Stage 1 locks and deletes nothing: no notice may claim it does.
    for (const standing of ['read-only', 'deletion-due'] as const) {
      cleanup(); await show({ ...base, tier: 'edit', payer: 'someone', standing });
      expect(screen.getByRole('alert').textContent).toMatch(/needs more credits/);
      expect(screen.getByRole('alert').textContent).not.toMatch(/readable|read-only|deleted|locked/i);
    }
    cleanup(); await show({ ...base, tier: 'edit', payer: 'someone', standing: 'grace' });
    answers.push({ status: 200, body: { ok: true, view: base } });
    fireEvent.click(screen.getByRole('button', { name: /Stop keeping it in the cloud/ })); await flush();
    expect(posted).toEqual([{ action: 'disable' }]);
    expect(room.setRoomMode).toHaveBeenCalledWith('device');
    cleanup();
    await show({ ...base, manages: false });
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('says what goes up from this device and why it waits or was refused, and lets it be stopped', async () => {
    const on: CloudView = { ...base, tier: 'edit', payer: 'you', paidThrough: '2026-12', standing: 'paid', media: { bytes: 300 * 1024 ** 2, originalsOffAt: null } };
    useCloudUpload.setState({ paused: false, status: { state: 'uploading', what: 'Previews', file: 'Interview.mp4', done: 12, total: 40, files: 3, filesDone: 1 } });
    await show(on);
    const section = screen.getByRole('region', { name: 'Keep in the cloud' });
    expect(section.textContent).toContain('Project and media');
    expect(screen.getByRole('status').textContent).toBe(
      'Uploading previews of Interview.mp4: 12 of 40 (file 2 of 3). This goes on only while this tab is open.');
    const upload = screen.getByRole('switch', { name: /Upload from this device/ });
    expect(upload.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(upload);
    expect(useCloudUpload.getState().paused).toBe(true);
    expect(upload.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('switch', { name: /Download originals here/ }));
    expect(useDownloadPause.getState().paused).toBe(true);
    act(() => { pauseDownloads(false); });
    act(() => { useCloudUpload.setState({ status: { state: 'refused', message: 'The project reached the size limit of the cloud.' } }); });
    expect(screen.getByRole('alert').textContent).toBe('The project reached the size limit of the cloud.');
  });

  it('keeps the originals only after the managing person sees the costs and confirms the rights', async () => {
    const on: CloudView = { ...base, tier: 'edit', payer: 'you', paidThrough: '2026-12', standing: 'paid', bytes: 1024 ** 3, creditsPerMonth: 40,
      media: { bytes: 0, originalsOffAt: null } };
    useCloudUpload.setState({ paused: false, status: { state: 'off' } });
    await show(on);
    const section = screen.getByRole('region', { name: 'Keep in the cloud' });
    fireEvent.click(screen.getByRole('button', { name: 'Choose' }));
    expect(section.textContent).toContain('The originals of this project have 2.0 GB. With them it costs about 120 credits a month (now 40).');
    expect(section.textContent).toContain('Your credits: 1000, enough for 8 months.');
    const keep = screen.getByRole('button', { name: 'Keep the originals in the cloud' }) as HTMLButtonElement;
    expect(keep.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: /I hold the rights to this material/ }));
    answers.push({ status: 200, body: { ok: true, view: { ...on, tier: 'originals' } } });
    fireEvent.click(keep);
    await flush();
    expect(posted).toEqual([{ action: 'originals', on: true, rights: true }]);
    expect(section.textContent).toContain('Originals are kept in the cloud too.');
  });

  it('prices the cards from the terms the server sends, not from a fixed price', async () => {
    const on: CloudView = { ...base, tier: 'edit', payer: 'you', paidThrough: '2026-12', standing: 'paid', bytes: 1024 ** 3, creditsPerMonth: 60,
      terms: { creditsPerGbMonth: 60, minimumCreditsPerMonth: 20 }, media: { bytes: 0, originalsOffAt: null } };
    await show(on);
    // Originals card: 1 GB in the cloud plus 2 GB of local originals at 60 credits per GB.
    expect(screen.getByRole('list', { name: 'Cloud options' }).textContent).toContain('180 credits a month');
    fireEvent.click(screen.getByRole('button', { name: 'Choose' }));
    expect(screen.getByRole('region', { name: 'Keep in the cloud' }).textContent).toContain('it costs about 180 credits a month (now 60)');
  });

  it('shows "Needs a plan" instead of Choose for the originals, with the way to the plans only for your own plan', async () => {
    const onShowPlans = vi.fn();
    const needs: CloudView = { ...base, tier: 'edit', payer: 'you', paidThrough: '2026-12', standing: 'paid',
      media: { bytes: 0, originalsOffAt: null }, planNeededFor: 'originals', hasPlan: false, planEndedNote: null };
    answers.push({ status: 200, body: needs });
    render(<CloudStorageSection roomId="room-1" me="ann" managers={managers} onShowPlans={onShowPlans} />);
    await act(async () => { await Promise.resolve(); });
    const card = screen.getByRole('group', { name: 'Needs a plan' });
    expect(card.textContent).toContain('Keeping the originals in the cloud needs a plan.');
    expect(screen.queryByRole('button', { name: 'Choose' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'See plans' }));
    expect(onShowPlans).toHaveBeenCalledOnce();
    cleanup();

    // Someone else pays: their plan counts, so no button; the note after a plan ended is said.
    await show({ ...needs, payer: 'someone', planEndedNote: 'The plan of the paying person ended: new originals are not uploaded.' });
    const theirs = screen.getByRole('group', { name: 'Needs a plan' });
    expect(theirs.textContent).toContain('the person who pays for this project');
    expect(theirs.textContent).toContain('The plan of the paying person ended');
    expect(screen.queryByRole('button', { name: 'See plans' })).toBeNull();
    cleanup();

    // With a plan, or without media in the cloud, there is no card.
    await show({ ...needs, hasPlan: true });
    expect(screen.queryByRole('group', { name: 'Needs a plan' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Choose' })).toBeTruthy();
  });
});

it('shows what the project uses: storage by kind, credits per month, and traffic marked as free', async () => {
  const usage = { storage: { project: 3 * 1024 ** 2, previews: 40 * 1024 ** 2, originals: 0 }, credits: { thisMonth: 20, lastMonth: 18 },
    traffic: [{ month: '2026-12', up: 5 * 1024 ** 2, down: 0 }, { month: '2026-11', up: 0, down: 2 * 1024 ** 3 }], trafficCharged: false as const };
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ...base, tier: 'edit', payer: 'you', standing: 'paid', usage }), { status: 200 })));
  render(<CloudStorageSection roomId="room-1" me="ann" managers={managers} />);
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  const panel = screen.getByRole('region', { name: 'Usage' });
  expect(panel.textContent).toContain('Project 3.0 MB');
  expect(panel.textContent).toContain('Previews 40 MB');
  expect(panel.textContent).toContain('Originals 0 MB');
  expect(panel.textContent).toContain('This month 20');
  expect(panel.textContent).toContain('Last month 18');
  expect(panel.textContent).toMatch(/This month\s+up 5\.0 MB\s+down 0 MB/);
  expect(panel.textContent).toMatch(/Last month\s+up 0 MB\s+down 2\.0 GB/);
  expect(panel.textContent).toContain('No charge');
  cleanup();
  vi.unstubAllGlobals();
});

it('tells a refused move into the cloud where to switch Keep in the cloud on, only where the server offers it', () => {
  expect(cloudRoomRefusal(true)).toEqual({
    text: 'The always-on cloud room is not available for this project.',
    detail: 'Someone who manages it can switch on Keep in the cloud in People in this project.',
  });
  expect(cloudRoomRefusal(false)).toEqual({ text: 'The always-on cloud room is not available for this project.' });
  expect(cloudRoomRefusal(true, true)).toEqual({ text: 'This project is too large for the always-on cloud room.', detail: 'It stays shared between the devices as before. Nothing was uploaded.' });
});
