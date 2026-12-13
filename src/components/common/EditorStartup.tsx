import { Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { AppLoadingScreen } from './AppLoadingScreen';

// The browser exposes finished module requests, not the size of the remaining
// import graph. Vite serves individual sources in development, chunks in builds.
// Reserve the final part for JS evaluation and the first React commit.
const expectedModules = import.meta.env.DEV ? 4000 : 64;

function PendingEditor({ onShow }: { onShow: (shown: boolean) => void }) {
  useLayoutEffect(() => onShow(true), [onShow]);
  const [percent, setPercent] = useState(0);
  useEffect(() => {
    if (typeof PerformanceObserver === 'undefined') return;
    let count = 0;
    let frame = 0;
    const observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        const { initiatorType, name } = entry as PerformanceResourceTiming;
        if ((initiatorType === 'script' || initiatorType === 'link')
          && name.startsWith(location.origin + '/') && /\/(src|assets)\//.test(name)) count++;
      }
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          setPercent(Math.min(95, Math.floor(95 * count / expectedModules)));
        });
      }
    });
    observer.observe({ type: 'resource', buffered: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  return <AppLoadingScreen percent={percent} />;
}

function Mounted({ ready }: { ready: () => void }) {
  useLayoutEffect(ready, [ready]);
  return null;
}

export function EditorStartup({ children }: { children: ReactNode }) {
  const [complete, setComplete] = useState(false);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!complete) return;
    const timer = window.setTimeout(() => setShown(false), 420);
    return () => window.clearTimeout(timer);
  }, [complete]);
  return (
    <>
      <Suspense fallback={complete ? <AppLoadingScreen /> : <PendingEditor onShow={setShown} />}>
        {children}
        {!complete && <Mounted ready={() => setComplete(true)} />}
      </Suspense>
      {complete && shown && <AppLoadingScreen percent={100} overlay />}
    </>
  );
}
