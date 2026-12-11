import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * U8: an ancestor that holds an opacity animation (fill-mode both/forwards) becomes a Backdrop Root, so a glass
 * child's backdrop-filter has nothing behind it and the dialog draws sharp. The entry fade may only fill backwards.
 */
const cases = [
  { file: 'src/components/common/EditorProjectSelectionOverlay.css', backdrop: '.editor-project-backdrop', glass: '.editor-project-dialog' },
  { file: 'src/components/common/tutorial/TutorialSetupOverlay.css', backdrop: '.tutorial-setup-backdrop', glass: '.tutorial-setup-card' },
];

function ruleBody(css: string, selector: string): string {
  const match = new RegExp(`(^|\\n)\\s*${selector.replace(/[.]/g, '\\.')}\\s*\\{([^}]*)\\}`).exec(css);
  if (!match) throw new Error(`${selector} not found`);
  return match[2];
}

describe('glass dialogs keep their blur (U8)', () => {
  it.each(cases)('$backdrop does not hold its opacity animation over $glass', ({ file, backdrop, glass }) => {
    const css = readFileSync(file, 'utf8');
    expect(ruleBody(css, glass)).toMatch(/backdrop-filter:\s*blur/);
    const animation = /animation:\s*([^;]+);/.exec(ruleBody(css, backdrop))?.[1] ?? '';
    expect(animation).not.toBe('');
    expect(animation).not.toMatch(/\b(both|forwards)\b/);
  });
});
