// @vitest-environment node

import { describe, expect, it, vi } from 'vitest';
import { bindHostedAgentFastV2Turn, HostedAgentK0BillingError } from '../../functions/lib/hostedAgent/billing';
import {
  HOSTED_AGENT_FAST_V2_BUDGET_POLICY_VERSION,
  HOSTED_AGENT_FAST_V2_CAPABILITY_BUNDLE_VERSION,
  HOSTED_AGENT_FAST_V2_EXECUTION_CONTRACT_DIGEST,
  HOSTED_AGENT_FAST_V2_EXECUTION_CONTRACT_VERSION,
  HOSTED_AGENT_FAST_V2_MODEL_POLICY_VERSION,
  HOSTED_AGENT_FAST_V2_PROMPT_VERSION,
  HOSTED_AGENT_FAST_V2_SERVICE_ENVELOPE_VERSION,
  parseHostedAgentFastV2StartRequest,
  type HostedAgentFastV2EdgePins,
} from '../../src/services/kernelClient/hostedAgent/fastV2StartContract';
import { createMigratedD1 } from '../helpers/migratedD1';

// The binding insert is INSERT OR IGNORE: a retried turn keeps its first binding. A row the schema refuses
// (CHECK on the profile and the revision) was skipped the same way and reported as "conflicts with an
// existing request". Now nothing stored is binding_rejected, and only a different stored row is a conflict.

const FINGERPRINT = `sha256:${'a'.repeat(64)}`;

function input(overrides: { turnId?: string; revision?: number; profile?: string; editorBuildId?: string | null } = {}) {
  const browserRequest = parseHostedAgentFastV2StartRequest({
    clientInstanceId: 'client:v2:test',
    compactSnapshot: { payload: { clips: [], selectedClipIds: [] }, schemaVersion: 1, stateFingerprint: FINGERPRINT, timelineRevision: 12 },
    editorBuildId: '3.6.9',
    executionContractDigest: HOSTED_AGENT_FAST_V2_EXECUTION_CONTRACT_DIGEST,
    executionContractVersion: HOSTED_AGENT_FAST_V2_EXECUTION_CONTRACT_VERSION,
    protocolVersion: 'fast-agent-v2',
    request: 'Remove the selected range.',
    requestedExecutionMode: 'normal',
    requestedModelClass: 'fast',
    runSource: 'ui',
    turnId: overrides.turnId ?? 'turn:v2:test',
    userPreferences: { locale: 'de-DE', preserveLinkedAudio: true },
    visualReferences: [],
  });
  if (overrides.revision !== undefined) browserRequest.compactSnapshot.timelineRevision = overrides.revision;
  if (overrides.editorBuildId !== undefined) (browserRequest as { editorBuildId: string | null }).editorBuildId = overrides.editorBuildId;
  const edge = {
    budgetPolicyVersion: HOSTED_AGENT_FAST_V2_BUDGET_POLICY_VERSION,
    capabilityBundleVersion: HOSTED_AGENT_FAST_V2_CAPABILITY_BUNDLE_VERSION,
    executionProfile: overrides.profile ?? 'fast',
    maximumIterations: 8,
    maxTurnSpendCredits: 100,
    modelPolicyVersion: HOSTED_AGENT_FAST_V2_MODEL_POLICY_VERSION,
    promptVersion: HOSTED_AGENT_FAST_V2_PROMPT_VERSION,
    schemaVersion: HOSTED_AGENT_FAST_V2_SERVICE_ENVELOPE_VERSION,
    sessionId: 'session:test',
  } as HostedAgentFastV2EdgePins;
  return { browserRequest, browserRequestDigest: 'sha256:request', edge };
}

/** The binding references a K0 turn, which references a billing turn and a user: the parents of one turn. */
function migratedWithTurns(...turnIds: string[]) {
  const migrated = createMigratedD1();
  migrated.sqlite.exec("INSERT INTO users (id, email) VALUES ('user:test', 'test@example.invalid')");
  for (const turnId of turnIds) {
    migrated.sqlite.prepare(`INSERT INTO ai_chat_turns (id, user_id, model, protocol, max_spend_credits)
      VALUES (?, 'user:test', 'model', 'openai-responses', 100)`).run(`billing:${turnId}`);
    migrated.sqlite.prepare(`INSERT INTO hosted_agent_k0_turns (turn_id, billing_turn_id, user_id, session_id, client_instance_id,
      model, provider_protocol, protocol_version, requested_max_spend_credits, accepted_max_spend_credits, maximum_iterations,
      prompt_version, history_format_version, tool_schema_version, assertion_nonce)
      VALUES (?, ?, 'user:test', ?, 'client', 'model', 'openai-responses', 'v2', 100, 100, 8, 'p', 'h', 't', 'nonce')`)
      .run(turnId, `billing:${turnId}`, `session:${turnId}`);
  }
  return migrated;
}

async function codeOf(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise;
    return null;
  } catch (error) {
    return error instanceof HostedAgentK0BillingError ? error.code : `unexpected: ${String(error)}`;
  }
}

describe('Fast V2 turn binding against the real schema', () => {
  it('stores a binding once and accepts the same retried turn', async () => {
    const { db, sqlite } = migratedWithTurns('turn:v2:test');
    await expect(bindHostedAgentFastV2Turn(db, input())).resolves.toMatchObject({ execution_profile: 'fast', snapshot_timeline_revision: 12 });
    await expect(bindHostedAgentFastV2Turn(db, input())).resolves.toMatchObject({ execution_profile: 'fast' });
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM hosted_agent_fast_v2_bindings').get()).toEqual({ n: 1 });
  });

  it('reports a different stored binding of the same turn as a billing conflict', async () => {
    const { db } = migratedWithTurns('turn:v2:test');
    await bindHostedAgentFastV2Turn(db, input());
    expect(await codeOf(bindHostedAgentFastV2Turn(db, input({ revision: 13 })))).toBe('billing_conflict');
  });

  it('rejects a profile or revision the table cannot store before writing, with an honest message', async () => {
    const { db, sqlite } = migratedWithTurns('turn:v2:test', 'turn:v2:negative');
    expect(await codeOf(bindHostedAgentFastV2Turn(db, input({ profile: 'turbo' })))).toBe('binding_rejected');
    expect(await codeOf(bindHostedAgentFastV2Turn(db, input({ turnId: 'turn:v2:negative', revision: -1 })))).toBe('binding_rejected');
    await expect(bindHostedAgentFastV2Turn(db, input({ profile: 'turbo' }))).rejects.toThrow(/execution profile 'turbo'/);
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM hosted_agent_fast_v2_bindings').get()).toEqual({ n: 0 });
  });

  it('calls a row the database skipped "not stored", not a conflict', async () => {
    const { db } = migratedWithTurns('turn:v2:test');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    // editor_build_id is NOT NULL: INSERT OR IGNORE skips such a row without an error.
    expect(await codeOf(bindHostedAgentFastV2Turn(db, input({ editorBuildId: null })))).toBe('binding_rejected');
    expect(error).toHaveBeenCalledWith(expect.stringContaining('was not stored'));
    error.mockRestore();
  });
});
