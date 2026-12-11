import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * A24: `.timeline-master-audio` carries a z-index in the timebar, so it is the stacking context of its popover and
 * the popover's own z-index only counts inside it. The box must be lifted above the ruler while the window is open.
 */
const css = readFileSync('src/components/timeline/TimelineControls.css', 'utf8');
const tsx = readFileSync('src/components/timeline/TimelineControls.tsx', 'utf8');

const zIndexOf = (selector: string): number | null => {
  const escaped = selector.replace(/[.]/g, '\\.');
  const match = new RegExp(`(?:^|\\n|,)\\s*${escaped}\\s*(?:,[^{]*)?\\{([^}]*)\\}`).exec(css);
  const z = match ? /z-index:\s*(\d+)/.exec(match[1]) : null;
  return z ? Number(z[1]) : null;
};

describe('Master window above the timeline ruler (A24)', () => {
  it('lifts the master box to the popover level while the window is open', () => {
    const popover = zIndexOf('.timeline-master-audio-popover');
    expect(popover).not.toBeNull();
    expect(zIndexOf('.timeline-timebar .timeline-master-audio')).toBeLessThan(popover!);
    expect(zIndexOf('.timeline-timebar .timeline-master-audio.is-open')).toBeGreaterThanOrEqual(popover!);
    expect(tsx).toMatch(/timeline-master-audio\$\{masterDropdownOpen \? ' is-open' : ''\}/);
  });
});
