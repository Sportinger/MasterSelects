import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  IconArrowRight,
  IconFileImport,
  IconFolderOpen,
  IconPlayerPlay,
  IconPlus,
} from '@tabler/icons-react';
import { RECENT_PROJECTS_CHANGED_EVENT, type RecentProjectEntry } from '../../services/project/recentProjects';
import { projectFileService } from '../../services/project/ProjectFileService';
import {
  createBlankProject,
  loadProjectToStores,
  openExistingProject,
  openProjectArchive,
  openStoredProject,
} from '../../services/projectSync';
import { getProjectWriteSupportError, resolveProjectRootMode } from '../../services/project/core/projectRootAccess';
import { isBrowserStorageFallbackActive } from '../../services/project/core/browserStorageRoot';
import { TemporaryStorageNotice } from './TemporaryStorageNotice';
import { MissingWebGpuNotice } from './MissingWebGpuNotice';
import { orderRecentProjectsForChoice, recentProjectLocation, type RecentProjectLocation } from '../../services/project/recentProjectLocation';
import { describeBrowserStorageFailure } from '../../services/project/core/browserStorageFailure';
import { describeExpectedProjectRejection, isExpectedArchiveImportRejection } from '../../services/project/projectBackendAvailability';
import { resumePendingProject } from '../../services/project/pendingProjectResume';
import { validateProjectName } from './projectNameValidation';
import { InstallAppHint } from './InstallAppHint';
import { Logger } from '../../services/logger';
import './EditorProjectSelectionOverlay.css';
import { t, getLanguage } from '../../i18n';

const log = Logger.create('ProjectSelection');

/** A failed project action must say why, and must reach the error log; a bare
 * "could not be opened" left both the person and production diagnostics blind. */
function reportProjectActionError(action: string, error: unknown, fallback: string): string {
  // Private Browsing, in-app browsers or low space: explain it instead of reporting a code error.
  const storageFailure = describeBrowserStorageFailure(error);
  if (storageFailure) {
    log.warn(`Project ${action} blocked: browser storage is unavailable`, error);
    return `${fallback} ${t(storageFailure)}`;
  }
  const expected = describeExpectedProjectRejection(error);
  if (expected) {
    log.warn(`Project ${action} refused`, error);
    return `${fallback} ${t(expected)}`;
  }
  log.error(`Project ${action} failed`, error);
  const reason = error instanceof Error ? error.message.trim() : '';
  return reason && reason !== fallback ? `${fallback} ${reason}` : fallback;
}

const OVERLAY_EXIT_DURATION_MS = 200;

const LOCATION_LABELS: Record<RecentProjectLocation, string> = {
  Folder: t('Folder'),
  Native: t('Native'),
  'Browser local': t('Browser local'),
  Temporary: t('Temporary'),
};

function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError';
}

interface EditorProjectSelectionOverlayProps {
  onProjectSelected: () => void;
}

function formatRecentDate(timestamp: number): string {
  if (!Number.isFinite(timestamp)) return t('Recently opened');
  return new Intl.DateTimeFormat(getLanguage(), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(timestamp));
}

export function EditorProjectSelectionOverlay({
  onProjectSelected,
}: EditorProjectSelectionOverlayProps) {
  const [recentProjects, setRecentProjects] = useState<RecentProjectEntry[]>(() => (
    projectFileService.getRecentProjects()
  ));
  const [isNamingProject, setIsNamingProject] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A recent folder project whose saved access was lost: its folder picker is open now.
  const [recoveringProject, setRecoveringProject] = useState<string | null>(null);
  const [isClosing, setIsClosing] = useState(false);
  // WebKit has no folder picker, so "open existing" becomes a list of the
  // projects already stored on this device. null means the list is not shown.
  const [storageMode] = useState(resolveProjectRootMode);
  // Read on every render: the tab picks its browser store (OPFS or the temporary fallback) during startup.
  const fallbackActive = isBrowserStorageFallbackActive();
  const [storedProjects, setStoredProjects] = useState<string[] | null>(null);
  // The last project only needs its folder access again (browser restart): one click resumes it.
  const [pendingProjectName, setPendingProjectName] = useState(() => (
    projectFileService.needsPermission() ? projectFileService.getPendingProjectName() : null
  ));
  const completionTimerRef = useRef<number | null>(null);
  const archiveInputRef = useRef<HTMLInputElement>(null);
  const archiveImportAbort = useRef<AbortController | null>(null);
  const [cancellingArchive, setCancellingArchive] = useState(false);

  useEffect(() => {
    const refresh = () => setRecentProjects(projectFileService.getRecentProjects());
    window.addEventListener(RECENT_PROJECTS_CHANGED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(RECENT_PROJECTS_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  useEffect(() => () => {
    if (completionTimerRef.current !== null) {
      window.clearTimeout(completionTimerRef.current);
    }
    // Leaving the selection cancels a running archive import; it removes its partial copy.
    archiveImportAbort.current?.abort();
  }, []);

  const completeSelection = useCallback(() => {
    setIsClosing(true);
    completionTimerRef.current = window.setTimeout(() => {
      onProjectSelected();
    }, OVERLAY_EXIT_DURATION_MS);
  }, [onProjectSelected]);

  const confirmProjectSwitch = useCallback(() => (
    !projectFileService.hasUnsavedChanges()
    || window.confirm(t('You have unsaved changes. Switch projects?'))
  ), []);

  const handleCreateProject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = projectName.trim();
    const validationError = validateProjectName(name);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!confirmProjectSwitch()) return;

    setBusyAction('new');
    setError(null);
    try {
      const result = await createBlankProject(name);
      if (result === 'not-created') {
        // Only the picker backend can be cancelled; elsewhere this is a failure,
        // and telling the user to pick a folder would send them nowhere.
        setError(storageMode === 'fsa'
          ? t('No project folder was selected.')
          : getProjectWriteSupportError() ?? t('The project could not be created in this browser’s storage.'));
        return;
      }
      if (result === 'save-failed') {
        setError(t('The project folder was created, but the .msproj package could not be saved.'));
        return;
      }
      completeSelection();
    } catch (error) {
      setError(reportProjectActionError('creation', error, t('The project could not be created.')));
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenExisting = async () => {
    if (busyAction || !confirmProjectSwitch()) return;
    setBusyAction('existing');
    setError(null);
    try {
      if (storageMode !== 'fsa') {
        const names = await projectFileService.listStoredProjects();
        setStoredProjects(names);
        if (names.length === 0) {
          setError(t('No projects are stored on this device yet.'));
        }
        return;
      }
      if (await openExistingProject()) {
        completeSelection();
      }
    } catch (error) {
      setError(reportProjectActionError('open', error, t('The project could not be opened.')));
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenStored = async (name: string) => {
    if (busyAction || !confirmProjectSwitch()) return;
    setBusyAction(name);
    setError(null);
    try {
      if (await openStoredProject(name)) {
        completeSelection();
        return;
      }
      setError(t('"{name}" could not be opened.', { name }));
    } catch (error) {
      setError(reportProjectActionError('open', error, t('The project could not be opened.')));
    } finally {
      setBusyAction(null);
    }
  };

  // An exported .msproj is copied into browser storage and opened from there.
  const handleImportArchive = async (file: File) => {
    if (busyAction || !confirmProjectSwitch()) return;
    setBusyAction('archive');
    setError(null);
    const controller = new AbortController();
    archiveImportAbort.current = controller;
    try {
      if (await openProjectArchive(file, controller.signal)) {
        completeSelection();
        return;
      }
      setError(t('The project archive could not be opened.'));
    } catch (error) {
      if (controller.signal.aborted) {
        log.info('Project archive import cancelled');
        return;
      }
      if (isExpectedArchiveImportRejection(error)) {
        log.warn('Project archive import rejected', error);
        setError(t('The project archive could not be imported. {reason}', { reason: (error as Error).message }));
        return;
      }
      setError(reportProjectActionError('archive import', error, t('The project archive could not be imported.')));
    } finally {
      if (archiveImportAbort.current === controller) archiveImportAbort.current = null;
      setCancellingArchive(false);
      setBusyAction(null);
    }
  };

  const importArchiveBox = (
    <button
      className="editor-project-box is-existing"
      data-testid="editor-project-import-archive"
      disabled={busyAction !== null}
      type="button"
      onPointerUp={(event) => event.currentTarget.blur()}
      onClick={() => archiveInputRef.current?.click()}
    >
      <span className="editor-project-box-icon">
        <IconFileImport aria-hidden="true" />
      </span>
      <span className="editor-project-box-copy">
        <strong>{busyAction === 'archive' ? t('Importing…') : t('Import .msproj')}</strong>
        <small>{t('Exported project archive')}</small>
      </span>
      <IconArrowRight aria-hidden="true" />
    </button>
  );

  const handleResumePending = async () => {
    if (busyAction) return;
    setBusyAction('resume');
    setError(null);
    try {
      if (await resumePendingProject()) {
        setPendingProjectName(null);
        completeSelection();
        return;
      }
      setError(t('Folder access was not allowed. Click Resume again and allow access in the browser prompt.'));
    } catch (error) {
      setError(reportProjectActionError('resume', error, t('The project could not be resumed.')));
    } finally {
      setPendingProjectName(projectFileService.needsPermission() ? projectFileService.getPendingProjectName() : null);
      setBusyAction(null);
    }
  };

  const handleOpenRecent = async (project: RecentProjectEntry) => {
    if (busyAction || !confirmProjectSwitch()) return;
    setBusyAction(project.id);
    setError(null);
    try {
      const opened = await projectFileService.openRecentProject(project.id, { onFolderRecovery: setRecoveringProject });
      if (!opened) {
        setError(t('That project may have moved or needs permission again.'));
        return;
      }
      await loadProjectToStores();
      completeSelection();
    } catch (error) {
      // A cancelled folder picker is no failure; the entry stays for the next click.
      if (isAbortError(error)) return;
      // Recent-project errors are already written for people; show them as they are.
      reportProjectActionError('recent open', error, t('The project could not be opened.'));
      setError(error instanceof Error ? t(error.message) : t('The project could not be opened.'));
    } finally {
      setRecentProjects(projectFileService.getRecentProjects());
      setRecoveringProject(null);
      setBusyAction(null);
    }
  };

  return (
    <div className={`editor-project-backdrop ${isClosing ? 'is-closing' : ''}`}>
      <section
        aria-labelledby="editor-project-heading"
        aria-modal="true"
        className="editor-project-dialog"
        role="dialog"
      >
        <div className="editor-project-body">
          <div className="editor-project-intro">
            <h1 id="editor-project-heading">{t('Choose project')}</h1>
          </div>
          <TemporaryStorageNotice className="editor-project-error editor-project-storage-notice" />
          <MissingWebGpuNotice className="editor-project-error editor-project-storage-notice" buttonClassName="editor-project-webgpu-copy" />

          {isNamingProject ? (
            <form className="editor-project-name-form" onSubmit={handleCreateProject}>
              <div className="editor-project-name-heading">
                <div>
                  <strong>{t('New project')}</strong>
                </div>
              </div>
              <label htmlFor="editor-project-name">{t('Project name')}</label>
              <div className="editor-project-name-row">
                <input
                  autoFocus
                  disabled={busyAction !== null}
                  id="editor-project-name"
                  maxLength={120}
                  onChange={(event) => {
                    setProjectName(event.target.value);
                    setError(null);
                  }}
                  placeholder={t('Untitled edit')}
                  value={projectName}
                />
                <button
                  className="editor-project-submit"
                  disabled={!projectName.trim() || busyAction !== null}
                  type="submit"
                >
                  {busyAction === 'new' ? t('Creating…') : t('Continue')}
                  <IconArrowRight aria-hidden="true" />
                </button>
              </div>
              <button
                className="editor-project-cancel"
                disabled={busyAction !== null}
                type="button"
                onPointerUp={(event) => event.currentTarget.blur()}
                onClick={() => {
                  setIsNamingProject(false);
                  setProjectName('');
                  setError(null);
                }}
              >
                {t('Cancel')}
              </button>
            </form>
          ) : storedProjects !== null ? (
            <div className="editor-project-grid">
              {storedProjects.map((name, index) => (
                <button
                  className="editor-project-box"
                  disabled={busyAction !== null}
                  key={name}
                  title={name}
                  type="button"
                  onClick={() => void handleOpenStored(name)}
                >
                  <span className="editor-project-box-index">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="editor-project-box-copy">
                    <strong>{name}</strong>
                    <small>{busyAction === name ? t('Opening…') : t('Stored on this device')}</small>
                  </span>
                  <IconArrowRight aria-hidden="true" />
                </button>
              ))}
              {storedProjects.length === 0 && (
                <div className="editor-project-empty">{t('No stored projects')}</div>
              )}
              {importArchiveBox}
              <button
                className="editor-project-cancel"
                disabled={(busyAction !== null && busyAction !== 'archive') || cancellingArchive}
                type="button"
                onPointerUp={(event) => event.currentTarget.blur()}
                onClick={() => {
                  if (busyAction === 'archive') {
                    setCancellingArchive(true);
                    archiveImportAbort.current?.abort();
                    return;
                  }
                  setStoredProjects(null);
                  setError(null);
                }}
              >
                {busyAction === 'archive' ? (cancellingArchive ? t('Cancelling import…') : t('Cancel import')) : t('Back')}
              </button>
            </div>
          ) : (
            <div className="editor-project-grid">
              {pendingProjectName !== null && (
                <button
                  className="editor-project-box is-resume"
                  disabled={busyAction !== null}
                  title={t('Allow folder access to “{name}” again', { name: pendingProjectName })}
                  type="button"
                  onPointerUp={(event) => event.currentTarget.blur()}
                  onClick={() => void handleResumePending()}
                >
                  <span className="editor-project-box-icon">
                    <IconPlayerPlay aria-hidden="true" />
                  </span>
                  <span className="editor-project-box-copy">
                    <strong>{busyAction === 'resume' ? t('Resuming…') : t('Resume “{name}”', { name: pendingProjectName })}</strong>
                    <small>{t('Allow folder access again; nothing needs relinking')}</small>
                  </span>
                  <IconArrowRight aria-hidden="true" />
                </button>
              )}
              <button
                className="editor-project-box is-new"
                disabled={busyAction !== null}
                type="button"
                onClick={() => setIsNamingProject(true)}
              >
                <span className="editor-project-box-icon">
                  <IconPlus aria-hidden="true" />
                </span>
                <span className="editor-project-box-copy">
                  <strong>{t('New project')}</strong>
                  <small>{t('Empty timeline')}</small>
                </span>
                <IconArrowRight aria-hidden="true" />
              </button>
              <button
                className="editor-project-box is-existing"
                disabled={busyAction !== null}
                type="button"
                onClick={() => void handleOpenExisting()}
              >
                <span className="editor-project-box-icon">
                  <IconFolderOpen aria-hidden="true" />
                </span>
                <span className="editor-project-box-copy">
                  <strong>{busyAction === 'existing' ? t('Opening…') : t('Open existing')}</strong>
                  <small>{storageMode === 'fsa' ? t('Project folder') : t('Stored on this device')}</small>
                </span>
                <IconArrowRight aria-hidden="true" />
              </button>
              {/* Offered here on every device: with folder access "Open existing" picks a folder and never shows it. */}
              {importArchiveBox}
              {orderRecentProjectsForChoice(recentProjects, fallbackActive).map((project, index) => {
                // The same name can exist as a folder project and as a kept temporary copy.
                const location = recentProjectLocation(project, fallbackActive);
                return (
                  <button
                    className="editor-project-box"
                    data-location={location}
                    disabled={busyAction !== null}
                    key={project.id}
                    title={`${project.path || project.name} (${location})`}
                    type="button"
                    onClick={() => void handleOpenRecent(project)}
                  >
                    <span className="editor-project-box-index">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="editor-project-box-copy">
                      <strong>{project.name}</strong>
                      <small>{busyAction === project.id ? (recoveringProject ? t('Confirm its folder…') : t('Opening…')) : `${LOCATION_LABELS[location]} · ${formatRecentDate(project.lastOpenedAt)}`}</small>
                    </span>
                    <IconArrowRight aria-hidden="true" />
                  </button>
                );
              })}
              {recentProjects.length === 0 && (
                <div className="editor-project-empty">{t('No recent projects')}</div>
              )}
            </div>
          )}

          {recoveringProject && (
            <p className="editor-project-recovery" role="status">
              {t('Confirm the folder of “{name}” in the folder dialog: it was moved, or the browser lost its saved access.', { name: recoveringProject })}
            </p>
          )}
          {storedProjects === null && busyAction === 'archive' && (
            <button
              className="editor-project-cancel"
              disabled={cancellingArchive}
              type="button"
              onPointerUp={(event) => event.currentTarget.blur()}
              onClick={() => {
                setCancellingArchive(true);
                archiveImportAbort.current?.abort();
              }}
            >
              {cancellingArchive ? t('Cancelling import…') : t('Cancel import')}
            </button>
          )}
                    {error && <p className="editor-project-error" role="alert">{error}</p>}
          <input
            accept=".msproj"
            aria-hidden="true"
            hidden
            ref={archiveInputRef}
            tabIndex={-1}
            type="file"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void handleImportArchive(file);
            }}
          />
          {pendingProjectName !== null && <InstallAppHint className="editor-project-install-hint" />}
        </div>
      </section>
    </div>
  );
}
