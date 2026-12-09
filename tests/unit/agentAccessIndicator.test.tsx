import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AgentAccessIndicator } from '../../src/components/common/AgentAccessIndicator';
import { AgentAccessSettings } from '../../src/components/common/settings/AgentAccessSettings';
import {
  disableAgentAccess,
  enableAgentAccess,
  isAgentAccessEnabled,
  noteAgentAccessCall,
} from '../../src/services/aiTools/agentAccess/agentAccessState';

afterEach(() => {
  cleanup();
  disableAgentAccess();
});

describe('agent access indicator', () => {
  it('is absent while access is off and stays until access is closed', () => {
    render(<AgentAccessIndicator />);
    expect(screen.queryByTestId('agent-access-indicator')).toBeNull();

    act(() => { enableAgentAccess({ isTrusted: true }); });
    expect(screen.getByTestId('agent-access-indicator')).toHaveTextContent('Agent access is on');

    act(() => { noteAgentAccessCall('getTimelineState'); noteAgentAccessCall('splitClip'); });
    expect(screen.getByTestId('agent-access-indicator')).toHaveTextContent('2 calls');

    fireEvent.click(screen.getByTestId('agent-access-close'));
    expect(isAgentAccessEnabled()).toBe(false);
    expect(screen.queryByTestId('agent-access-indicator')).toBeNull();
  });
});

describe('agent access switch in Preferences', () => {
  it('ignores a click a script dispatches, and switches off on any click', () => {
    render(<AgentAccessSettings />);
    const toggle = screen.getByTestId('agent-access-switch') as HTMLInputElement;
    expect(toggle.checked).toBe(false);

    // fireEvent dispatches an untrusted event, like element.click() from a page script.
    fireEvent.click(toggle);
    expect(isAgentAccessEnabled()).toBe(false);
    expect(toggle.checked).toBe(false);

    act(() => { enableAgentAccess({ isTrusted: true }); });
    expect(toggle.checked).toBe(true);
    fireEvent.click(toggle);
    expect(isAgentAccessEnabled()).toBe(false);
  });
});
