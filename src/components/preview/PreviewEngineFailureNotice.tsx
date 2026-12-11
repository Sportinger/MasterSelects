import { useState } from 'react';
import { useEngineStore } from '../../stores/engineStore';
import { canOpenElsewhere } from '../../utils/missingWebGpu';
import { CopyPageLinkButton, MISSING_WEBGPU_TITLE } from '../common/MissingWebGpuNotice';
import { t } from '../../i18n';

interface PreviewEngineFailureNoticeProps {
  error: string | null;
}

type ReloadState = { busy: boolean; message: string | null };

/**
 * Reloads like the Update button: a running save, media copies and an export finish first, and the page
 * reloads only after the project was written. Loaded on click, so the preview does not pull in project code.
 */
async function reloadAfterSaving(progress: (message: string) => void): Promise<string | null> {
  const { reloadForAppUpdate } = await import('../../services/appUpdate/reloadForAppUpdate');
  // The GPU is gone, so an export cannot continue anyway; waiting keeps whatever it already wrote.
  const outcome = await reloadForAppUpdate({ waitForExport: true, onProgress: progress });
  if (outcome.status === 'save-failed') return outcome.message;
  if (outcome.status === 'cancelled') return t('Reloading was cancelled.');
  return null;
}

export function PreviewEngineFailureNotice({ error }: PreviewEngineFailureNoticeProps) {
  // Setup help is wrong when the GPU already worked in this session (recovery failure).
  const setupAdvice = useEngineStore((s) => s.engineInitSetupAdvice);
  // No WebGPU interface at all: another browser or a newer system helps; reloading or a driver does not.
  const missing = useEngineStore((s) => s.engineInitMissingWebGpu);
  const [reload, setReload] = useState<ReloadState>({ busy: false, message: null });
  const start = (): void => {
    setReload({ busy: true, message: t('Saving the project…') });
    const progress = (message: string): void =>
      setReload({ busy: true, message: message.startsWith('Loading') ? t('Reloading…') : message });
    void reloadAfterSaving(progress).then(
      (problem) => {
        if (problem) setReload({ busy: false, message: problem });
      },
      (failure: unknown) =>
        setReload({ busy: false, message: t('The editor could not reload: {reason}', { reason: failure instanceof Error ? failure.message : String(failure) }) }),
    );
  };
  return (
    <div className="preview-webgpu-failure" role="alert" aria-live="assertive">
      <span className="preview-webgpu-failure-icon" aria-hidden="true">!</span>
      <h2 className="preview-webgpu-failure-title">{missing ? MISSING_WEBGPU_TITLE : t('WebGPU is not working')}</h2>
      <p className="preview-webgpu-failure-message">
        {error || t('The preview renderer could not be initialized.')}
      </p>
      {setupAdvice && !missing && (
        <p className="preview-webgpu-failure-help">
          {t('Check hardware acceleration and your graphics driver. On Linux, Vulkan support may need to be enabled.')}
        </p>
      )}
      {missing ? (
        canOpenElsewhere() && <CopyPageLinkButton className="preview-webgpu-failure-reload" linkClassName="preview-webgpu-failure-link" />
      ) : (
        <button
          type="button"
          className="preview-webgpu-failure-reload"
          disabled={reload.busy}
          // A pointer press must not leave a focus ring; the keyboard keeps :focus-visible.
          onPointerUp={(event) => event.currentTarget.blur()}
          onClick={start}
        >
          {reload.busy ? t('Saving…') : t('Reload editor')}
        </button>
      )}
      {reload.message && (
        <p className="preview-webgpu-failure-help" role="status">
          {t(reload.message)}
        </p>
      )}
    </div>
  );
}
