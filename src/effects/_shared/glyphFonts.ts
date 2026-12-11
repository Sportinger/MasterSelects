import { msg } from '../../i18n';
/** Font stacks offered by glyph atlas owners: glyph effects and the graph-local Text Atlas node. */
export const GLYPH_FONT_OPTIONS = [
  { value: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', label: msg('Monospace') },
  { value: 'Georgia, serif', label: msg('Serif') },
  { value: 'system-ui, sans-serif', label: msg('Sans Serif') },
];
