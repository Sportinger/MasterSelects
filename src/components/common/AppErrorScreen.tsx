import { Component, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { recoverFromChunkRenderError } from '../../runtime/chunkLoadRecovery';
import { APP_BUILD_ID } from '../../services/appBuild';
import { claimRootScreenError, reportRootScreenError } from '../../services/diagnostics/diagnosticReporter';
import { Logger } from '../../services/logger';
import { APP_VERSION } from '../../version';
import './AppErrorScreen.css';
import { t } from '../../i18n';

const log = Logger.create('AppErrorScreen');

const MAX_DETAIL_LINES = 40;

interface AppErrorBoundaryProps {
  children: ReactNode;
  /** Runs once when the screen appears, e.g. to stop playback that would keep sounding behind it. */
  onFailure?: () => void;
  /** Reload action; defaults to reloading the page. */
  onReload?: () => void;
  /** Opens the project one version earlier, for a saved state that crashes every time it opens. */
  previousVersion?: PreviousVersionAction;
}

/** What "Open previous version" did: `reloading` when the page reloads into the older version. */
export type PreviousVersionOutcome = 'reloading' | 'no-older-version' | 'no-project';
export interface PreviousVersionAction {
  /** Whether a project is open whose earlier version could be opened. */
  available(): Promise<boolean>;
  open(): Promise<PreviousVersionOutcome>;
}

interface AppErrorBoundaryState {
  error: unknown;
  componentStack: string | null;
}

function describeError(error: unknown): { name: string; message: string; stack: string } {
  if (error instanceof Error) {
    return { name: error.name, message: error.message || error.name, stack: error.stack ?? '' };
  }
  return { name: 'Error', message: typeof error === 'string' ? error : String(error), stack: '' };
}

function firstLines(text: string, count: number): string {
  return text.split('\n').slice(0, count).join('\n').trim();
}

/** Plain-text details for a bug report: error, stacks and build, but never the page query or project data. */
export function formatAppErrorDetails(error: unknown, componentStack: string | null): string {
  const described = describeError(error);
  return [
    `${described.name}: ${described.message}`,
    `MasterSelects ${APP_VERSION} (build ${APP_BUILD_ID})`,
    `Page: ${window.location.pathname}`,
    described.stack ? `\nStack:\n${firstLines(described.stack, MAX_DETAIL_LINES)}` : '',
    componentStack ? `\nComponents:\n${firstLines(componentStack, MAX_DETAIL_LINES)}` : '',
  ].filter(Boolean).join('\n');
}

/**
 * Catches a render error anywhere in the app and shows a plain error screen instead of an empty
 * page. It does not save: a crashed render can leave half-updated state, so the last saved project
 * stays as it is and Reload opens it again.
 */
export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { error: null, componentStack: null };
  private failed = false;

  static getDerivedStateFromError(error: unknown): Partial<AppErrorBoundaryState> {
    claimRootScreenError(error);
    return { error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    this.setState({ componentStack: info.componentStack ?? null });
    if (this.failed) return;
    this.failed = true;
    reportRootScreenError(error, info);
    log.warn('A render error stopped the app; showing the error screen', {
      message: describeError(error).message,
    });
    // A chunk from an older deploy is fixed by one reload; the helper decides and reloads itself.
    recoverFromChunkRenderError(error);
    try {
      this.props.onFailure?.();
    } catch (failureError) {
      log.warn('Could not stop the app after the render error', failureError);
    }
  }

  render(): ReactNode {
    if (this.state.error === null) return this.props.children;
    return (
      <AppErrorScreen
        error={this.state.error}
        componentStack={this.state.componentStack}
        onReload={this.props.onReload ?? (() => window.location.reload())}
        previousVersion={this.props.previousVersion}
      />
    );
  }
}

interface AppErrorScreenProps {
  error: unknown;
  componentStack: string | null;
  onReload: () => void;
  previousVersion?: PreviousVersionAction;
}

const PREVIOUS_VERSION_NOTES: Record<Exclude<PreviousVersionOutcome, 'reloading'>, string> = {
  'no-older-version': t('This project has no older version to open.'),
  'no-project': t('No project is open.'),
};

type CopyState = 'idle' | 'copied' | 'failed';

export function AppErrorScreen({ error, componentStack, onReload, previousVersion }: AppErrorScreenProps) {
  const reloadRef = useRef<HTMLButtonElement>(null);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const [canOpenPrevious, setCanOpenPrevious] = useState(false);
  const [previousNote, setPreviousNote] = useState('');
  const { message } = describeError(error);

  useEffect(() => {
    reloadRef.current?.focus();
  }, []);

  useEffect(() => {
    let current = true;
    previousVersion?.available().then(
      available => current && setCanOpenPrevious(available),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [previousVersion]);

  const openPrevious = () => {
    if (!previousVersion) return;
    setPreviousNote('');
    previousVersion.open().then(
      outcome => {
        if (outcome !== 'reloading') setPreviousNote(PREVIOUS_VERSION_NOTES[outcome]);
      },
      () => setPreviousNote(t('The older version could not be opened. Copy details and send them to us.')),
    );
  };

  const copyDetails = () => {
    const details = formatAppErrorDetails(error, componentStack);
    const clipboard = navigator.clipboard;
    if (!clipboard?.writeText) {
      setCopyState('failed');
      return;
    }
    clipboard.writeText(details).then(
      () => setCopyState('copied'),
      () => setCopyState('failed'),
    );
  };

  return (
    <div className="app-error-screen" role="alert" aria-labelledby="app-error-screen-title">
      <div className="app-error-panel">
        <h1 id="app-error-screen-title" className="app-error-title">{t('Something went wrong')}</h1>
        <p className="app-error-message" title={message}>{message}</p>
        <p className="app-error-note">{t('Reload opens your project again from its last save.')}</p>
        {canOpenPrevious && (
          <p className="app-error-note">
            {t('If it fails again, Open previous version opens the project as it was one step earlier. Nothing is deleted.')}
          </p>
        )}
        <div className="app-error-actions">
          <button ref={reloadRef} type="button" className="app-error-button is-primary" onClick={onReload}>
            {t('Reload')}
          </button>
          {canOpenPrevious && (
            <button type="button" className="app-error-button" onClick={openPrevious}>
              {t('Open previous version')}
            </button>
          )}
          <button type="button" className="app-error-button" onClick={copyDetails}>
            {t('Copy details')}
          </button>
          <span className="app-error-copy-state" aria-live="polite">
            {previousNote || (copyState === 'copied' ? t('Copied') : copyState === 'failed' ? t('Copy failed') : '')}
          </span>
        </div>
      </div>
    </div>
  );
}
