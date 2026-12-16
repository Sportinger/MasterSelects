// Production 3.4.3 (iPad, /m): opening the assistant in a read-only tab threw "This project is read-only in
// this tab" from its first write, and the sheet host reported that expected refusal as the error "Sheet
// failed" (the reason only in the data). The host now gives an edit rejection the read-only notice and a
// warning; the assistant opens anyway on the conversation shown.
import { act, render } from '@testing-library/react';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

const sheet = vi.hoisted(() => ({ error: null as Error | null }));
vi.mock('../../src/components/mobileSkin/sheets/phoneSheetRegistry', () => {
  const Throwing = () => { if (sheet.error) throw sheet.error; return null; };
  return { PHONE_SHEET_REGISTRY: { assistant: Throwing }, isPhoneSheetId: (value: string | null) => value === 'assistant' };
});

import { PhoneSheetHost } from '../../src/components/mobileSkin/sheets/PhoneSheetHost';
import { activatePrimaryChatWorkspace } from '../../src/components/mobileSkin/assistant/phoneAssistantWorkspace';
import { usePhoneUiStore } from '../../src/components/mobileSkin/state/phoneUiStore';
import { READ_ONLY_PROJECT_MESSAGE, subscribeEditRejections, type EditRejection } from '../../src/services/editRejection';
import { RepositoryError } from '../../src/services/project/repository/contracts';
import { Logger } from '../../src/services/logger';

const readOnly = () => new RepositoryError('ownership', READ_ONLY_PROJECT_MESSAGE);
const notices: EditRejection[] = [];
const unsubscribe = subscribeEditRejections(rejection => notices.push(rejection));
afterAll(unsubscribe);

function renderHost() {
  const skin = document.createElement('div');
  skin.className = 'mobile-skin';
  skin.innerHTML = '<div class="phone-shell"></div>';
  document.body.append(skin);
  const view = render(<PhoneSheetHost />, { container: skin.appendChild(document.createElement('div')) });
  return { view, skin };
}

afterEach(() => {
  notices.length = 0;
  sheet.error = null;
  Logger.clear();
  usePhoneUiStore.setState({ activeSheet: null, toast: null });
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('a sheet refused by a read-only tab', () => {
  it('shows the read-only notice and logs a warning, not "Sheet failed"', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    sheet.error = readOnly();
    const { view } = renderHost();
    await act(async () => { usePhoneUiStore.getState().openSheet('assistant'); });
    expect(Logger.getBuffer('ERROR').filter(entry => entry.module === 'PhoneSheetHost')).toEqual([]);
    expect(notices.map(notice => notice.message)).toEqual([READ_ONLY_PROJECT_MESSAGE]);
    expect(usePhoneUiStore.getState().activeSheet).toBeNull();
    view.unmount();
  });

  it('still reports any other sheet failure as an error, with its reason in the message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    sheet.error = new Error('chunk exploded');
    const { view } = renderHost();
    await act(async () => { usePhoneUiStore.getState().openSheet('assistant'); });
    const errors = Logger.getBuffer('ERROR').filter(entry => entry.module === 'PhoneSheetHost');
    expect(errors.map(entry => entry.message)).toEqual(['Sheet failed: chunk exploded']);
    expect(usePhoneUiStore.getState().toast?.tone).toBe('error');
    expect(notices).toEqual([]);
    view.unmount();
  });
});

describe('the assistant choosing its chat workspace', () => {
  it('opens on the conversation shown when a read-only tab refuses the switch', () => {
    const store = {
      aiWorkspaces: [{ id: 'chat-1', kind: 'chat' }],
      activateAIWorkspace: vi.fn(() => { throw readOnly(); }),
      createAIWorkspace: vi.fn(),
    };
    expect(() => activatePrimaryChatWorkspace(store as never)).not.toThrow();
    expect(store.activateAIWorkspace).toHaveBeenCalledWith('chat-1');
    expect(notices).toHaveLength(1);
    expect(Logger.getBuffer('ERROR')).toEqual([]);
  });

  it('lets every other failure through', () => {
    const store = { aiWorkspaces: [], activateAIWorkspace: vi.fn(), createAIWorkspace: vi.fn(() => { throw new Error('quota'); }) };
    expect(() => activatePrimaryChatWorkspace(store as never)).toThrow('quota');
    expect(notices).toEqual([]);
  });
});
