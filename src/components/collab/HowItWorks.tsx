// Until the illustrated guide (docs/Features/guides/working-together.md, task/collab-docs) is published, this points to the existing page.
const GUIDE_URL = 'https://www.masterselects.com/docs/features/collaboration-protocol/';

/** Opens the guide to working together in a new tab. */
export function HowItWorks() {
  return <a className="collab-guide" href={GUIDE_URL} target="_blank" rel="noopener" onClick={event => { if (event.detail > 0) event.currentTarget.blur(); }}>How it works</a>;
}
