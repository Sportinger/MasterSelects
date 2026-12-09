import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const collab = vi.hoisted(() => ({
  inviteToProject: vi.fn(async (role: string) => `https://example.test/join#${role}`),
  manageRoom: vi.fn(),
  shareProject: vi.fn(async () => {}),
  pauseLan: vi.fn(),
  getActiveProject: () => null,
}));
vi.mock('../../src/services/collab/editorCollab', () => collab);
vi.mock('../../src/services/project/repository/lifecycle/editorRepositoryLifecycle', () => ({ getActiveRepositorySession: () => null }));

import { ShareDialog } from '../../src/components/collab/ShareDialog';
import { useAccountStore } from '../../src/stores/accountStore';
import { useCollabStore } from '../../src/stores/collabStore';

const ann = { memberId: 'ann', name: 'Ann', kind: 'person' as const, role: 'manage' as const };
const bob = { memberId: 'bob', name: 'Bob', kind: 'person' as const, role: 'edit' as const };
const flush = () => act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); });

function shareRoom(features: string[] = ['guests']) {
  useCollabStore.setState({
    roomId: 'room-1', available: true, features: features as never, connection: 'live', member: ann, lanRoom: null, relayed: false, watchers: [],
    room: { online: true, mode: 'device', host: null, members: [ann, bob], peers: [{ memberId: 'ann' }] as never, invites: [], relay: 'ok' as never, locked: false },
  });
}

describe('sharing window', () => {
  beforeEach(() => {
    collab.inviteToProject.mockClear(); collab.manageRoom.mockClear();
    useAccountStore.setState({ session: { authenticated: true } as never });
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async () => {}) } });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); useCollabStore.setState({ roomId: null, room: null, member: null }); });

  it('invites in three steps: choose the access, copy the link, send it', async () => {
    shareRoom();
    render(<ShareDialog onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: 'People in this project' });
    const steps = within(dialog).getByRole('list', { name: 'Invitation steps' });
    expect(within(steps).getAllByRole('listitem').map(item => item.textContent)).toEqual(['1 Choose access', '2 Copy link', '3 Send it']);
    expect(steps.querySelector('[aria-current="step"]')?.textContent).toBe('1 Choose access');
    const access = within(dialog).getByRole('radiogroup', { name: 'Access for the invitation' });
    expect(within(access).getByRole('radio', { name: 'Can edit' })).toBeChecked();
    fireEvent.click(within(access).getByRole('radio', { name: 'Can manage' }));
    expect(screen.getByText('Managing needs an account; without one people can edit.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    await flush();
    expect(collab.inviteToProject).toHaveBeenCalledWith('manage');
    expect((screen.getByRole('textbox', { name: 'Invitation link' }) as HTMLInputElement).value).toBe('https://example.test/join#manage');
    expect(steps.querySelector('[aria-current="step"]')?.textContent).toBe('3 Send it');
    expect(screen.getByRole('status').textContent).toBe('Copied. Send it by message or email. Works for 30 days.');
  });

  it('lists the people with who is here and lets a managing person change access', async () => {
    shareRoom();
    render(<ShareDialog onClose={vi.fn()} />);
    const people = screen.getByRole('region', { name: 'People' });
    expect(people.textContent).toContain('1 here now');
    expect(people.textContent).toContain('Ann (you)');
    expect(people.textContent).toContain('Here now');
    expect(people.textContent).toContain('Away');
    fireEvent.change(within(people).getByRole('combobox', { name: 'Access of Bob' }), { target: { value: 'remove' } });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    expect(collab.manageRoom).toHaveBeenCalledWith({ type: 'member-role', memberId: 'bob', role: null });
  });

  it('shows no invitation to people who do not manage, and their own access as a label', () => {
    shareRoom();
    useCollabStore.setState({ member: bob });
    render(<ShareDialog onClose={vi.fn()} />);
    expect(screen.queryByRole('region', { name: 'Invite' })).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('region', { name: 'People' }).textContent).toContain('Can manage');
  });

  it('closes with Close and Escape', () => {
    shareRoom();
    const onClose = vi.fn();
    render(<ShareDialog onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('asks to sign in before sharing over the internet', () => {
    useAccountStore.setState({ session: { authenticated: false } as never });
    useCollabStore.setState({ roomId: null, available: true, features: [] });
    render(<ShareDialog onClose={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: 'Edit together' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in to share' })).toBeTruthy();
  });
});
