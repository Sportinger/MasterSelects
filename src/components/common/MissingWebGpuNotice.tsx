// A browser without any WebGPU interface: the advice must be readable on the first visit, before a project is
// chosen. The project chooser (desktop) and the phone home show it in their flow; the preview shows it too. The
// words come from one place, missingWebGpu.ts.
import { useState } from 'react';
import { useEngineStore } from '../../stores/engineStore';
import { canOpenElsewhere, describeMissingWebGpu } from '../../utils/missingWebGpu';
import { t } from '../../i18n';

export const MISSING_WEBGPU_TITLE = t('This browser has no WebGPU');

/** Copies the page address to open it in another browser; shows the address to copy by hand when refused. */
export function CopyPageLinkButton({ className, linkClassName }: { className: string; linkClassName?: string }) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  const link = window.location.href;
  const copyLink = (): void => {
    void Promise.resolve(navigator.clipboard?.writeText(link).then(() => true, () => false) ?? false)
      .then((done) => setCopy(done ? 'copied' : 'failed'));
  };
  return (
    <>
      <button
        type="button"
        className={className}
        // A pointer press must not leave a focus ring; the keyboard keeps :focus-visible.
        onPointerUp={(event) => event.currentTarget.blur()}
        onClick={copyLink}
      >
        {copy === 'copied' ? t('Link copied') : t('Copy link')}
      </button>
      {copy === 'failed' && (
        <input
          className={linkClassName}
          readOnly
          value={link}
          aria-label={t('Address of this page')}
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </>
  );
}

/** The advice for a browser without WebGPU, in the flow of a window; nothing when the browser has the interface. */
export function MissingWebGpuNotice({ className, buttonClassName }: { className: string; buttonClassName: string }) {
  const missing = useEngineStore((s) => s.engineInitMissingWebGpu);
  if (!missing) return null;
  return (
    <div className={className} role="alert" data-testid="missing-webgpu-notice">
      <strong>{MISSING_WEBGPU_TITLE}</strong>
      <p>{t(describeMissingWebGpu())} {t('Projects and the timeline still work here.')}</p>
      {canOpenElsewhere() && <CopyPageLinkButton className={buttonClassName} />}
    </div>
  );
}
