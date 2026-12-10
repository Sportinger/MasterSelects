import { useState } from 'react';
import { useEngineStore } from '../../stores/engineStore';
import { canOpenElsewhere } from '../../utils/missingWebGpu';

interface PreviewEngineFailureNoticeProps {
  error: string | null;
}

type ReloadState = { busy: boolean; message: string | null };
type CopyState = 'idle' | 'copied' | 'failed';

/**
 * Reloads like the Update button: a running save, media copies and an export finish first, and the page
 * reloads only after the project was written. Loaded on click, so the preview does not pull in project code.
 */
async function reloadAfterSaving(progress: (message: string) => void): Promise<string | null> {
  const { reloadForAppUpdate } = await import('../../services/appUpdate/reloadForAppUpdate');
  // The GPU is gone, so an export cannot continue anyway; waiting keeps whatever it already wrote.
  const outcome = await reloadForAppUpdate({ waitForExport: true, onProgress: progress });
  if (outcome.status === 'save-failed') return outcome.message;
  if (outcome.status === 'cancelled') return 'Reloading was cancelled.';
  return null;
}

export function PreviewEngineFailureNotice({ error }: PreviewEngineFailureNoticeProps) {
  // Setup help is wrong when the GPU already worked in this session (recovery failure).
  const setupAdvice = useEngineStore((s) => s.engineInitSetupAdvice);
  // No WebGPU interface at all: another browser or a newer system helps; reloading or a driver does not.
  const missing = useEngineStore((s) => s.engineInitMissingWebGpu);
  const [reload, setReload] = useState<ReloadState>({ busy: false, message: null });
  const [copy, setCopy] = useState<CopyState>('idle');
  const copyLink = (): void => {
    const link = window.location.href;
    void Promise.resolve(navigator.clipboard?.writeText(link).then(() => true, () => false) ?? false)
      .then((done) => setCopy(done ? 'copied' : 'failed'));
  };
  const start = (): void => {
    setReload({ busy: true, message: 'Saving the project…' });
    const progress = (message: string): void =>
      setReload({ busy: true, message: message.startsWith('Loading') ? 'Reloading…' : message });
    void reloadAfterSaving(progress).then(
      (problem) => {
        if (problem) setReload({ busy: false, message: problem });
      },
      (failure: unknown) =>
        setReload({ busy: false, message: `The editor could not reload: ${failure instanceof Error ? failure.message : String(failure)}` }),
    );
  };
  return (
    <div className="preview-webgpu-failure" role="alert" aria-live="assertive">
      <span className="preview-webgpu-failure-icon" aria-hidden="true">!</span>
      <h2 className="preview-webgpu-failure-title">{missing ? 'This browser has no WebGPU' : 'WebGPU is not working'}</h2>
      <p className="preview-webgpu-failure-message">
        {error || 'The preview renderer could not be initialized.'}
      </p>
      {setupAdvice && !missing && (
        <p className="preview-webgpu-failure-help">
          Check hardware acceleration and your graphics driver. On Linux, Vulkan support may need to be enabled.
        </p>
      )}
      {missing ? (
        canOpenElsewhere() && (
          <>
            <button
              type="button"
              className="preview-webgpu-failure-reload"
              // A pointer press must not leave a focus ring; the keyboard keeps :focus-visible.
              onPointerUp={(event) => event.currentTarget.blur()}
              onClick={copyLink}
            >
              {copy === 'copied' ? 'Link copied' : 'Copy link'}
            </button>
            {copy === 'failed' && (
              <input
                className="preview-webgpu-failure-link"
                readOnly
                value={window.location.href}
                aria-label="Address of this page"
                onFocus={(event) => event.currentTarget.select()}
              />
            )}
          </>
        )
      ) : (
        <button
          type="button"
          className="preview-webgpu-failure-reload"
          disabled={reload.busy}
          // A pointer press must not leave a focus ring; the keyboard keeps :focus-visible.
          onPointerUp={(event) => event.currentTarget.blur()}
          onClick={start}
        >
          {reload.busy ? 'Saving…' : 'Reload editor'}
        </button>
      )}
      {reload.message && (
        <p className="preview-webgpu-failure-help" role="status">
          {reload.message}
        </p>
      )}
    </div>
  );
}
