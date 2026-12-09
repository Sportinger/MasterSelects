// Every inspector "Add keyframe" switch shows the same diamond, drawn by KeyframeDiamondIcon
// (not by CSS on two containers), and fills it while the property records.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { KeyframeToggle } from '../../src/components/panels/properties/shared';
import { useTimelineStore } from '../../src/stores/timeline';
import { createMockClip, createMockTrack } from '../helpers/mockData';

const initial = useTimelineStore.getState();
afterEach(() => { cleanup(); useTimelineStore.setState(initial); });

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    return statSync(full).isDirectory() ? sourceFiles(full) : full.endsWith('.tsx') ? [full] : [];
  });
}

describe('keyframe diamond', () => {
  it('KeyframeToggle shows the diamond and switches to its recording state when clicked', () => {
    const track = createMockTrack({ id: 'track-1' });
    const clip = createMockClip({ id: 'clip-1', trackId: track.id });
    useTimelineStore.setState({ tracks: [track], clips: [clip] });
    render(<KeyframeToggle clipId="clip-1" property="opacity" value={1} />);

    const button = screen.getByTitle('Add keyframe');
    expect(button.querySelector('svg.keyframe-diamond-icon path')).not.toBeNull();
    expect(button.querySelector('circle')).toBeNull();

    fireEvent.click(button);

    const active = screen.getByTitle('Add keyframe (right-click to disable)');
    expect(active).toHaveClass('keyframe-toggle', 'recording');
    expect(active.querySelector('svg.keyframe-diamond-icon')).not.toBeNull();
  });

  it('no keyframe switch draws its own stopwatch or diamond any more', () => {
    const offenders = sourceFiles(path.join(process.cwd(), 'src/components'))
      .filter((file) => {
        const source = readFileSync(file, 'utf8');
        return source.includes('keyframe-toggle') && (
          source.includes('StopwatchIcon')
          || source.includes('<circle cx="12" cy="13" r="7"')
          || source.includes('M8 2 14 8 8 14 2 8Z')
          || />◇<\/(button|ResolveInspectorIconButton)>/.test(source)
        );
      })
      .map((file) => path.relative(process.cwd(), file));
    expect(offenders).toEqual([]);
  });
});
