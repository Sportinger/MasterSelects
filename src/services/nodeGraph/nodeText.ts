import { msg, t, tx } from '../../i18n';
import { describeLocalizedText } from '../../utils/localizedDetail';
import type { NodeGraphNodeKind, NodeGraphRuntimeKind } from '../../types/nodeGraph';

/**
 * Shows a node, port, parameter, group or badge name that comes from node data. A name marked with
 * `msgx('node', …)` reads its `node|…` entry (3D "Light" is "Licht", the math node "Add" is "Addieren");
 * a name built with `localizedText()` ("Media (4)") reads its template; every other name reads its plain
 * entry, as `t(label)` would.
 */
export function nodeText(label: string): string {
  const inContext = tx('node', label);
  return inContext !== label ? inContext : describeLocalizedText(label);
}

const KIND_LABELS: Record<NodeGraphNodeKind, string> = {
  source: msg('Source'), transform: msg('Transform'), mask: msg('Mask'), color: msg('Color'), effect: msg('Effect'),
  motion: msg('Motion'), analysis: msg('Analysis'), custom: msg('Custom'), output: msg('Output'),
};
const RUNTIME_LABELS: Partial<Record<NodeGraphRuntimeKind, string>> = { builtin: msg('Built-in') };

/** A node's kind or runtime id in the interface language; English keeps the id itself ("custom", "builtin"). */
function idLabel(id: string, label: string | undefined): string {
  if (!label) return id;
  const shown = t(label);
  return shown === label ? id : shown;
}
export const nodeKindLabel = (kind: NodeGraphNodeKind): string => idLabel(kind, KIND_LABELS[kind]);
export const nodeRuntimeLabel = (runtime: NodeGraphRuntimeKind): string => idLabel(runtime, RUNTIME_LABELS[runtime]);

/** Ports of the clip graph carry their signal kind as their name ("texture"); marked here so nodeText() finds them. */
export const SIGNAL_KIND_PORT_NAMES = [msg('texture'), msg('audio')] as const;
