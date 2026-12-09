// A door call never leaves the agent waiting: a tool that does not answer becomes an error.
import { afterEach, describe, expect, it, vi } from 'vitest';

const hanging = vi.hoisted(() => ({ executeAITool: vi.fn(() => new Promise(() => undefined)) }));
vi.mock('../../src/services/aiTools/index', () => ({ executeAITool: hanging.executeAITool }));

import { agentAccessApi, AGENT_ACCESS_DEFAULT_TIMEOUT_MS } from '../../src/services/aiTools/agentAccess/pageAgentApi';
import { disableAgentAccess, enableAgentAccess } from '../../src/services/aiTools/agentAccess/agentAccessState';

afterEach(() => {
  vi.useRealTimers();
  disableAgentAccess();
});

describe('agent access time limit', () => {
  it('answers with an error after the default limit', async () => {
    vi.useFakeTimers();
    enableAgentAccess({ isTrusted: true });
    const pending = agentAccessApi.captureFrame({});
    await vi.advanceTimersByTimeAsync(AGENT_ACCESS_DEFAULT_TIMEOUT_MS);
    const result = await pending;
    expect(result.success).toBe(false);
    expect(result.error).toContain('did not answer within 120 s');
    expect(hanging.executeAITool).toHaveBeenCalledWith('captureFrame', {}, 'agentAccess');
  });

  it('takes a longer limit from the third argument', async () => {
    vi.useFakeTimers();
    enableAgentAccess({ isTrusted: true });
    let settled = false;
    const pending = agentAccessApi.call('getTimelineState', {}, { timeoutMs: 300_000 }).then((result) => { settled = true; return result; });
    await vi.advanceTimersByTimeAsync(AGENT_ACCESS_DEFAULT_TIMEOUT_MS);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(180_000);
    expect((await pending).error).toContain('within 300 s');
  });
});
