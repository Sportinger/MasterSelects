import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { usePresenceStore } from '../../stores/presenceStore';

const show = () => import('../../services/collab/showOutput');
const clock = (seconds: number): string => new Date(Math.max(0, seconds) * 1000).toISOString().slice(11, 19);

/** For operators: starts and stops the output computers. The own playhead stays private until then. */
export function ShowControls() {
  const people = usePresenceStore(state => state.people),
    outputs = people.filter(person => person.state.output);
  const first = outputs[0];
  if (!first) return null;
  const cue = (action: 'go' | 'show' | 'pause') => {
    void Promise.all([show(), import('../../services/collab/presence')]).then(([{ giveCue }, { sendPresenceNow }]) => {
      giveCue(action);
      sendPresenceNow();
    });
  };
  const incomplete = outputs.reduce((sum, person) => sum + person.state.output!.incomplete, 0);
  return (
    <div className="show-controls" role="group" aria-label="Show output">
      <span title={outputs.map(person => person.name).join(', ')}>
        Output {clock(first.state.playhead)}
        {first.state.playing ? '' : ' paused'}
      </span>
      {incomplete > 0 && (
        <span
          className="show-warning"
          title="The output computer plays small previews of these files, or nothing. Link the originals there before the show."
        >
          {incomplete} without original
        </span>
      )}
      <button type="button" onClick={() => cue('go')} title="Play the output from your playhead">
        Go
      </button>
      <button type="button" onClick={() => cue('show')} title="Show the frame at your playhead on the output">
        Show frame
      </button>
      <button type="button" onClick={() => cue('pause')} title="Pause the output">
        Pause
      </button>
    </div>
  );
}

/** Covers the editor of an output computer, so that nobody changes the show by accident. */
export function ShowOutputCover() {
  const output = usePresenceStore(state => state.output),
    stop = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!output) return;
    const keep = (event: KeyboardEvent) => {
      if (
        !(event.target instanceof Element && event.target.closest('.show-cover')) ||
        (event.key !== 'Tab' && event.key !== 'Enter')
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    stop.current?.focus();
    window.addEventListener('keydown', keep, true);
    return () => window.removeEventListener('keydown', keep, true);
  }, [output]);
  if (!output) return null;
  return createPortal(
    <div className="show-cover" role="dialog" aria-label="Show output">
      <strong>This computer shows the output</strong>
      <span>The others start and stop it. Their edits appear here at once.</span>
      <button
        ref={stop}
        type="button"
        onClick={() => {
          void show().then(({ setShowOutput }) => setShowOutput(false));
        }}
      >
        Stop showing
      </button>
    </div>,
    document.body,
  );
}
