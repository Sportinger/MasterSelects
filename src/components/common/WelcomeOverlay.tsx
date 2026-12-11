// WelcomeOverlay - First-time user welcome with folder picker
// Shows on first load to ask for project storage folder
// Supports FSA (Chrome) and Native Helper (Firefox) backends

import { useState, useCallback, useEffect } from 'react';
import './WelcomeOverlay.css';
import { Logger } from '../../services/logger';

const log = Logger.create('WelcomeOverlay');
import { isFileSystemAccessSupported } from '../../services/fileSystemService';
import { projectFileService } from '../../services/project/ProjectFileService';
import { openExistingProject } from '../../services/projectSync';
import { NativeHelperClient } from '../../services/nativeHelper/NativeHelperClient';
import { loadProjectToStores } from '../../services/project/projectLoad';
import { syncStoresToProject } from '../../services/project/projectSave';
import { isProjectBackendUnavailable } from '../../services/project/projectBackendAvailability';
import { t, tx } from '../../i18n';
import { useSettingsStore } from '../../stores/settingsStore';
import { resetStoryboardProjectState } from '../../stores/storyboardStore';
import { pickNewProjectParent } from '../../services/project/core/ProjectCoreService';
import { t as translate } from '../../i18n';

type NativeStatus = 'checking' | 'available' | 'outdated' | 'unavailable';

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

interface WelcomeOverlayProps {
  onComplete: () => void;
  noFadeOnClose?: boolean; // Don't fade blur when another dialog follows
}

// Typewriter sequence with typo correction
const TYPEWRITER_SEQUENCE = [
  { action: 'type', text: t('Local'), class: 'local' },
  { action: 'pause', duration: 400 },
  { action: 'type', text: '·', class: 'dot' },
  { action: 'type', text: t('Private'), class: 'private' },
  { action: 'pause', duration: 350 },
  { action: 'type', text: '·', class: 'dot' },
  { action: 'type', text: tx('typo of Free', 'Tre'), class: 'free' },  // Typo!
  { action: 'pause', duration: 280 },
  { action: 'delete', count: tx('typo of Free', 'Tre').length },  // Delete the typo
  { action: 'pause', duration: 200 },
  { action: 'type', text: t('Free'), class: 'free' }, // Correct it
  { action: 'pause', duration: 400 },
  { action: 'hideCursor' },
];

export function WelcomeOverlay({ onComplete, noFadeOnClose = false }: WelcomeOverlayProps) {
  const [isSelecting, setIsSelecting] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Typewriter state
  const [typewriterParts, setTypewriterParts] = useState<Array<{ text: string; class: string }>>([]);
  const [cursorVisible, setCursorVisible] = useState(false);
  const [cursorBlink, setCursorBlink] = useState(true);

  // Native Helper state (for Firefox project persistence)
  const [nativeStatus, setNativeStatus] = useState<NativeStatus>('checking');
  const nativeHelperPort = useSettingsStore((state) => state.nativeHelperPort);
  const setNativeHelperConnected = useSettingsStore((state) => state.setNativeHelperConnected);

  const isSupported = isFileSystemAccessSupported();
  const hasWebGPU = typeof navigator.gpu !== 'undefined';
  const needsNativeHelper = !isSupported && hasWebGPU;

  // Check Native Helper availability (only when FSA is not supported)
  useEffect(() => {
    if (!needsNativeHelper) {
      setNativeStatus('unavailable');
      return;
    }

    let cancelled = false;

    async function checkNativeHelper() {
      try {
        NativeHelperClient.configure({ port: nativeHelperPort });

        // Try to connect if not already
        if (!NativeHelperClient.isConnected()) {
          const connected = await NativeHelperClient.connect();
          setNativeHelperConnected(connected);
        }

        if (!NativeHelperClient.isConnected()) {
          if (!cancelled) {
            setNativeStatus('unavailable');
            setNativeHelperConnected(false);
          }
          return;
        }

        // Check if fs_commands are available
        const hasFs = await NativeHelperClient.hasFsCommands();
        if (cancelled) return;

        if (!hasFs) {
          setNativeStatus('outdated');
          return;
        }

        setNativeStatus('available');

        // Activate native backend
        projectFileService.activateNativeBackend();

      } catch (e) {
        log.warn('Native helper check failed', e);
        if (!cancelled) {
          setNativeStatus('unavailable');
          setNativeHelperConnected(false);
        }
      }
    }

    checkNativeHelper();
    return () => { cancelled = true; };
  }, [needsNativeHelper, nativeHelperPort, setNativeHelperConnected]);

  // Typewriter effect
  useEffect(() => {
    let step = 0;
    let charIndex = 0;
    let deleteCount = 0;
    let cancelled = false;
    const timeouts: ReturnType<typeof setTimeout>[] = [];

    const scheduleNext = (fn: () => void, delay: number) => {
      const t = setTimeout(fn, delay);
      timeouts.push(t);
      return t;
    };

    const randomDelay = (base: number, variance: number) =>
      base + Math.random() * variance - variance / 2;

    const processStep = () => {
      if (cancelled || step >= TYPEWRITER_SEQUENCE.length) return;

      const action = TYPEWRITER_SEQUENCE[step];

      if (action.action === 'type' && action.text) {
        if (charIndex < action.text.length) {
          const char = action.text[charIndex];
          setTypewriterParts(prev => {
            const newParts = [...prev];
            const lastPart = newParts[newParts.length - 1];
            if (lastPart && lastPart.class === action.class) {
              newParts[newParts.length - 1] = { ...lastPart, text: lastPart.text + char };
            } else {
              newParts.push({ text: char, class: action.class! });
            }
            return newParts;
          });
          charIndex++;
          scheduleNext(processStep, randomDelay(75, 45));
        } else {
          step++;
          charIndex = 0;
          scheduleNext(processStep, randomDelay(30, 20));
        }
      } else if (action.action === 'pause') {
        step++;
        scheduleNext(processStep, action.duration || 300);
      } else if (action.action === 'delete') {
        const toDelete = action.count || 1;
        if (deleteCount < toDelete) {
          setTypewriterParts(prev => {
            const newParts = [...prev];
            const lastPart = newParts[newParts.length - 1];
            if (lastPart && lastPart.text.length > 0) {
              newParts[newParts.length - 1] = { ...lastPart, text: lastPart.text.slice(0, -1) };
              if (newParts[newParts.length - 1].text.length === 0) {
                newParts.pop();
              }
            }
            return newParts;
          });
          deleteCount++;
          scheduleNext(processStep, randomDelay(50, 25));
        } else {
          step++;
          deleteCount = 0;
          scheduleNext(processStep, randomDelay(30, 20));
        }
      } else if (action.action === 'hideCursor') {
        setCursorBlink(false);
        setCursorVisible(false);
      }
    };

    // Reset state for fresh start (handles Strict Mode remount)
    setTypewriterParts([]);
    setCursorVisible(false);
    setCursorBlink(true);

    // Start after overlay fade-in animation (1.0s delay + 0.4s animation + buffer)
    scheduleNext(() => {
      setCursorVisible(true);
      processStep();
    }, 1600);

    return () => {
      cancelled = true;
      timeouts.forEach(t => clearTimeout(t));
    };
  }, []);

  // Cursor blink
  useEffect(() => {
    if (!cursorBlink) return;
    const interval = setInterval(() => {
      setCursorVisible(prev => !prev);
    }, 530);
    return () => clearInterval(interval);
  }, [cursorBlink]);

  const handleSelectFolder = useCallback(async () => {
    if (isSelecting || isClosing) return;
    setIsSelecting(true);
    setError(null);

    try {
      // Let user pick where to store projects
      // WebKit has no picker; pickNewProjectParent falls back to browser
      // storage there and returns null only on cancel or genuine failure.
      // The project's own picker id lets the browser reopen this folder after it lost the stored handle.
      const picked = await pickNewProjectParent();
      const handle = picked?.root;

      if (handle) {
        setSelectedFolder(handle.name);

        // Create "Untitled" project in the selected folder
        const success = await projectFileService.createProjectInFolder(handle, 'Untitled', false, { folderPickerId: picked?.folderPickerId });

        if (success) {
          // Auto-close after project creation
          setIsClosing(true);
          setTimeout(() => {
            onComplete();
          }, noFadeOnClose ? 80 : 120);
        } else {
          setError(t('Failed to create project. Please try again.'));
        }
      }
    } catch (e) {
      if (isAbortError(e)) {
        // User cancelled - not an error
        return;
      }
      log.error('Failed to select folder', e);
      setError(t('Failed to select folder. Please try again.'));
    } finally {
      setIsSelecting(false);
    }
  }, [isSelecting, isClosing, onComplete, noFadeOnClose]);

  // Open existing project from local folder
  const handleOpenExisting = useCallback(async () => {
    if (isSelecting || isClosing) return;
    setIsSelecting(true);
    setError(null);

    try {
      // Let user pick existing project folder and load it into stores
      const success = await openExistingProject();

      if (success) {
        const projectData = projectFileService.getProjectData();
        setSelectedFolder(projectData?.name || t('Project'));

        // Auto-close after project opens
        setIsClosing(true);
        setTimeout(() => {
          onComplete();
        }, noFadeOnClose ? 80 : 120);
      } else {
        // User cancelled or the folder has no current/legacy project file.
        setError(t('No valid project found. Select a folder containing an .msproj package or legacy project.json'));
      }
    } catch (e) {
      if (isAbortError(e)) {
        // User cancelled - not an error
        return;
      }
      if (isProjectBackendUnavailable(e)) {
        log.warn('Project folder selection unavailable', { message: e.message });
        setError(t(e.message));
        return;
      }
      log.error('Failed to open project', e);
      setError(t('Failed to open project. Please try again.'));
    } finally {
      setIsSelecting(false);
    }
  }, [isSelecting, isClosing, onComplete, noFadeOnClose]);

  // Native Helper: Create new project through the ProjectFileService native backend.
  const handleNativeNewProject = useCallback(async () => {
    if (isSelecting || isClosing) return;
    setIsSelecting(true);
    setError(null);

    try {
      const success = await projectFileService.createProject('Untitled');

      if (success) {
        setSelectedFolder('Untitled');
        resetStoryboardProjectState();
        await syncStoresToProject();
        await projectFileService.saveProject();

        setIsClosing(true);
        setTimeout(() => onComplete(), noFadeOnClose ? 80 : 120);
      } else {
        setError(t('Failed to create project.'));
      }
    } catch (e) {
      log.error('Native project creation failed', e);
      setError(t('Failed to create project.'));
    } finally {
      setIsSelecting(false);
    }
  }, [isSelecting, isClosing, onComplete, noFadeOnClose]);

  // Native Helper: Open existing project through the ProjectFileService native backend.
  const handleNativeOpenProject = useCallback(async () => {
    if (isSelecting || isClosing) return;
    setIsSelecting(true);
    setError(null);

    try {
      const success = await projectFileService.openProject();

      if (success) {
        const projectData = projectFileService.getProjectData();
        setSelectedFolder(projectData?.name || t('Project'));
        await loadProjectToStores();

        setIsClosing(true);
        setTimeout(() => onComplete(), noFadeOnClose ? 80 : 120);
      } else {
        setError(t('No valid project found. Select a folder containing an .msproj package or legacy project.json'));
      }
    } catch (e) {
      if (isProjectBackendUnavailable(e)) {
        log.warn('Project folder selection unavailable', { message: e.message });
        setError(t(e.message));
        return;
      }
      log.error('Native project open failed', e);
      setError(t('Failed to open project.'));
    } finally {
      setIsSelecting(false);
    }
  }, [isSelecting, isClosing, onComplete, noFadeOnClose]);

  const handleContinue = useCallback(() => {
    if (isClosing) return;
    setIsClosing(true);
    // Wait for exit animation to complete
    setTimeout(() => {
      onComplete();
    }, noFadeOnClose ? 80 : 120);
  }, [onComplete, isClosing, noFadeOnClose]);

  // Check if there's already an open project
  useEffect(() => {
    if (projectFileService.isProjectOpen()) {
      const projectData = projectFileService.getProjectData();
      if (projectData) {
        setSelectedFolder(projectData.name);
      }
    }
  }, []);

  // Handle Enter key to continue
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !isSelecting) {
        handleContinue();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleContinue, isSelecting]);


  const backdropClass = `welcome-overlay-backdrop ${isClosing ? 'closing' : ''} ${isClosing && noFadeOnClose ? 'no-fade' : ''}`;

  return (
    <div className={backdropClass}>
      <div className="welcome-overlay">
        {/* Privacy tagline - Typewriter effect */}
        <div className="welcome-tagline">
          {typewriterParts.map((part, i) => (
            <span key={i} className={`welcome-tag-${part.class}`}>{part.text}</span>
          ))}
          <span className={`welcome-cursor ${cursorVisible ? 'visible' : ''}`}>|</span>
        </div>

        {/* Title */}
        <h1 className="welcome-title">
          <span className="welcome-title-master">{translate('Master')}</span>
          <span className="welcome-title-selects">{translate('Selects')}</span>
        </h1>

        <p className="welcome-subtitle">{translate('Video editing in your browser')}</p>

        {/* Project storage is capability-driven; no browser recommendation is shown. */}
        {(isSupported || hasWebGPU) && (
          <div className="welcome-folder-card">
            <div className="welcome-folder-card-header">
              <span className="welcome-folder-card-label">{translate('Project')}</span>
              <span className="welcome-folder-card-optional">{isSupported || nativeStatus === 'available' ? translate('required') : ''}</span>
            </div>

            {/* Mode 1: FSA supported (Chrome/Edge) — existing flow */}
            {isSupported && (
            <div className="welcome-folder-buttons">
              <button
                className={`welcome-folder-btn ${selectedFolder ? 'has-folder' : ''}`}
                onClick={handleSelectFolder}
                disabled={isSelecting}
              >
                <div className="welcome-folder-btn-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M12 5v14M5 12h14"/>
                  </svg>
                </div>
                <div className="welcome-folder-btn-text">
                  {selectedFolder ? (
                    <>
                      <span className="welcome-folder-name">{selectedFolder}</span>
                      <span className="welcome-folder-change">{translate('Project created')}</span>
                    </>
                  ) : (
                    <>
                      <span className="welcome-folder-name">{isSelecting ? translate('Creating...') : translate('New Project')}</span>
                      <span className="welcome-folder-change">{translate('Create in a new folder')}</span>
                    </>
                  )}
                </div>
                <svg className="welcome-folder-btn-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 18l6-6-6-6"/>
                </svg>
              </button>

              <button
                className="welcome-folder-btn welcome-folder-btn-secondary"
                onClick={handleOpenExisting}
                disabled={isSelecting || !!selectedFolder}
              >
                <div className="welcome-folder-btn-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                  </svg>
                </div>
                <div className="welcome-folder-btn-text">
                  <span className="welcome-folder-name">{translate('Open Existing')}</span>
                  <span className="welcome-folder-change">{translate('Resume a saved project')}</span>
                </div>
                <svg className="welcome-folder-btn-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 18l6-6-6-6"/>
                </svg>
              </button>
            </div>
            )}

            {/* Mode 2: No FSA + Native Helper available — identical to Chrome via OS folder picker */}
            {!isSupported && nativeStatus === 'available' && !selectedFolder && (
            <div className="welcome-folder-buttons">
              <button
                className="welcome-folder-btn"
                onClick={handleNativeNewProject}
                disabled={isSelecting}
              >
                <div className="welcome-folder-btn-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M12 5v14M5 12h14"/>
                  </svg>
                </div>
                <div className="welcome-folder-btn-text">
                  <span className="welcome-folder-name">{isSelecting ? translate('Creating...') : translate('New Project')}</span>
                  <span className="welcome-folder-change">{translate('Create in a new folder')}</span>
                </div>
                <svg className="welcome-folder-btn-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 18l6-6-6-6"/>
                </svg>
              </button>

              <button
                className="welcome-folder-btn welcome-folder-btn-secondary"
                onClick={handleNativeOpenProject}
                disabled={isSelecting}
              >
                <div className="welcome-folder-btn-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                  </svg>
                </div>
                <div className="welcome-folder-btn-text">
                  <span className="welcome-folder-name">{translate('Open Existing')}</span>
                  <span className="welcome-folder-change">{translate('Resume a saved project')}</span>
                </div>
                <svg className="welcome-folder-btn-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 18l6-6-6-6"/>
                </svg>
              </button>
            </div>
            )}

            {/* Mode 2b: Native project selected */}
            {!isSupported && nativeStatus === 'available' && selectedFolder && (
              <div className="welcome-folder-buttons">
                <button className="welcome-folder-btn has-folder" disabled>
                  <div className="welcome-folder-btn-icon">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                    </svg>
                  </div>
                  <div className="welcome-folder-btn-text">
                    <span className="welcome-folder-name">{selectedFolder}</span>
                    <span className="welcome-folder-change">{translate('Project ready')}</span>
                  </div>
                </button>
              </div>
            )}

            {/* Mode 3: No FSA + checking Native Helper */}
            {!isSupported && nativeStatus === 'checking' && (
              <p className="welcome-note">{translate('Connecting to Native Helper...')}</p>
            )}

            {/* Mode 4: No FSA + Native Helper outdated */}
            {!isSupported && nativeStatus === 'outdated' && (
              <p className="welcome-note">
                {translate('Native Helper is outdated. Please update it to enable project saving. You can still edit — click "Start editing" below.')}
              </p>
            )}

            {/* Mode 5: No FSA + no Native Helper */}
            {!isSupported && nativeStatus === 'unavailable' && (
              <p className="welcome-note">
                {translate('Project saving requires the Native Helper when direct folder access is unavailable. Install it for full project support. You can still edit — click "Start editing" below.')}
              </p>
            )}

            {error && <p className="welcome-error">{error}</p>}
          </div>
        )}

        {/* Enter hint */}
        <button className="welcome-enter" onClick={handleContinue}>
          <span>{translate('Start editing')}</span>
          <kbd>↵</kbd>
        </button>
      </div>
    </div>
  );
}
