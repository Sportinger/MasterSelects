import { t, tx } from '../../i18n';

/**
 * Shows a node, port, parameter or badge name that comes from node data. A name marked with
 * `msgx('node', …)` reads its `node|…` entry (3D "Light" is "Licht", the math node "Add" is "Addieren");
 * every other name reads its plain entry, as `t(label)` would.
 */
export function nodeText(label: string): string {
  const inContext = tx('node', label);
  return inContext !== label ? inContext : t(label);
}
