import { RepositoryArchiveDialog } from './toolbar/RepositoryArchiveDialog';
import { GatherProjectDialog } from './toolbar/GatherProjectDialog';
import { BrowserProjectOpenDialog } from './toolbar/BrowserProjectOpenDialog';
import { LegacyImportTargetHost } from './toolbar/LegacyImportDialog';
import { MediaReconnectHost } from './toolbar/MediaReconnectOverlay';
import { ToolbarFolderAccess } from './toolbar/ToolbarFolderAccess';
// Toolbar component - After Effects style menu bar

import { lazy, Suspense, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import './Toolbar.css';
import { useShallow } from 'zustand/react/shallow';
import { Logger } from '../../services/logger';
import { useEngine } from '../../hooks/useEngine';
import {
  CAN_EDIT_FACTORY_DOCK_LAYOUTS,
  useDockStore,
} from '../../stores/dockStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useRenderTargetStore } from '../../stores/renderTargetStore';
import { useEngineStore } from '../../stores/engineStore';
import { SavedToast } from './SavedToast';
import { ToolbarSaveStatus } from './toolbar/ToolbarSaveStatus';
import { ToolbarCloudStatus } from './toolbar/ToolbarCloudStatus';
import { ToolbarPreviousVersion } from './toolbar/ToolbarPreviousVersion';
import { ToolbarActivity } from './toolbar/ToolbarActivity';
import { PresencePeople } from '../collab/PresencePeople';
import { DEV, useChatStore } from '../../stores/chatStore';
import { ToolbarShare } from './toolbar/ToolbarShare';
import { ToolbarWriteAccess } from './toolbar/ToolbarWriteAccess';
import { ToolbarSavePermanently } from './toolbar/ToolbarSavePermanently';
import { SavePermanentlyDialog } from './toolbar/SavePermanentlyDialog';
import { usePermanentSaveStatus } from './toolbar/usePermanentSaveStatus';
import { DevChatDialog } from './DevChatDialog';
import { LeaveNoteDialog } from './LeaveNoteDialog';
import { LegalDialog } from './LegalDialog';
import type { LegalPage } from './LegalDialog';
import {
  ProjectNameDialog,
  type ProjectNameDialogRequest,
} from './ProjectNameDialog';
import { RECENT_PROJECTS_CHANGED_EVENT, type RecentProjectEntry } from '../../services/project/recentProjects';
import { projectFileService } from '../../services/project/ProjectFileService';
import { useMediaStore } from '../../stores/mediaStore';
import {
  createNewProject,
  loadProjectToStores,
  setProjectLoadProgress,
  setupAutoSync,
} from '../../services/projectSync';
import { openOutputManager } from '../outputManager/OutputManagerBoot';
import { EditMenu, type EditHistory } from './toolbar/EditMenu';
import { FileMenu } from './toolbar/FileMenu';
import { InfoMenu } from './toolbar/InfoMenu';
import { OutputMenu } from './toolbar/OutputMenu';
import { ViewMenu } from './toolbar/ViewMenu';
import { getToolbarShortcutLabels } from './toolbar/shortcutLabels';
import type { MenuId } from './toolbar/menuTypes';
import { useToolbarProjectActions } from './toolbar/useToolbarProjectActions';
import { useToolbarProjectShortcuts } from './toolbar/useToolbarProjectShortcuts';
import { useToolbarViewActions } from './toolbar/useToolbarViewActions';
import { useDevChatNotification } from './toolbar/useDevChatNotification';
import { screenCaptureService } from '../../services/capture/ScreenCaptureService';
import { ToolbarLiveStatus } from './toolbar/ToolbarLiveStatus';
import { ToolbarAccount } from './toolbar/ToolbarAccount';
import { ToolbarProjectPath } from './toolbar/ToolbarProjectPath';
import { runToolbarProjectBootRestore } from './toolbar/toolbarProjectStartup';
import { restoreAndroidProjectAutomatically } from '../../services/project/androidProjectAutoRestore';
import { describeExpectedProjectRejection } from '../../services/project/projectBackendAvailability';
import { isOutdatedReaderError } from '../../services/project/repository/outdatedReader';
import { getAppUpdateChecker } from '../../services/appUpdate/appUpdateCheck';
import { isHistoryBatchOpen } from '../../stores/historyStore';
import { msg, t as translate } from '../../i18n';

const SettingsDialog = lazy(() => import('./SettingsDialog').then(module => ({ default: module.SettingsDialog })));

const log = Logger.create('Toolbar');

interface ToolbarProps {
  history: EditHistory;
  onProjectBootResolved?: (isProjectOpen: boolean) => void;
}

export function Toolbar({
  history,
  onProjectBootResolved,
}: ToolbarProps) {
  const { isEngineReady, createOutputWindow } = useEngine();
  const engineInitFailed = useEngineStore((s) => s.engineInitFailed);
  const engineInitError = useEngineStore((s) => s.engineInitError);
  const engineInitMissingWebGpu = useEngineStore((s) => s.engineInitMissingWebGpu);
  const targets = useRenderTargetStore((s) => s.targets);
  const outputTargets = useMemo(() => {
    const result: { id: string; name: string }[] = [];
    for (const t of targets.values()) {
      if (t.destinationType === 'window') result.push({ id: t.id, name: t.name });
    }
    return result;
  }, [targets]);

  const {
    resetLayout,
    isPanelTypeVisible,
    activatePanelType,
    hidePanelType,
    saveLayoutAsDefault,
    saveNamedLayout,
    saveCurrentNamedLayout,
    loadSavedLayout,
    savedLayouts,
    defaultSavedLayoutId,
    activeSavedLayoutId,
    overLayoutBaseId,
    setDefaultSavedLayout,
    toggleFavoriteSavedLayout,
  } = useDockStore(useShallow(s => ({
    resetLayout: s.resetLayout,
    isPanelTypeVisible: s.isPanelTypeVisible,
    activatePanelType: s.activatePanelType,
    hidePanelType: s.hidePanelType,
    saveLayoutAsDefault: s.saveLayoutAsDefault,
    saveNamedLayout: s.saveNamedLayout,
    saveCurrentNamedLayout: s.saveCurrentNamedLayout,
    loadSavedLayout: s.loadSavedLayout,
    savedLayouts: s.savedLayouts,
    defaultSavedLayoutId: s.defaultSavedLayoutId,
    activeSavedLayoutId: s.activeSavedLayoutId,
    overLayoutBaseId: s.overLayoutBaseId,
    setDefaultSavedLayout: s.setDefaultSavedLayout,
    toggleFavoriteSavedLayout: s.toggleFavoriteSavedLayout,
  })));

  const {
    isSettingsOpen, openSettings, closeSettings,
  } = useSettingsStore(useShallow(s => ({
    isSettingsOpen: s.isSettingsOpen,
    openSettings: s.openSettings,
    closeSettings: s.closeSettings,
  })));

  const [showArchiveDialog, setShowArchiveDialog] = useState(false);
  const [showGatherDialog, setShowGatherDialog] = useState(false);
  const [showBrowserProjectDialog, setShowBrowserProjectDialog] = useState(false);
  const [showSavePermanently, setShowSavePermanently] = useState(false);
  const permanentSave = usePermanentSaveStatus();
  const openBrowserProjectDialog = useCallback(() => setShowBrowserProjectDialog(true), []);
  const [openMenu, setOpenMenu] = useState<MenuId>(null);
  const [projectName, setProjectName] = useState('Untitled Project');
  const [isProjectOpen, setIsProjectOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [needsPermission, setNeedsPermission] = useState(false);
  const [pendingProjectName, setPendingProjectName] = useState<string | null>(null);
  const [showSavedToast, setShowSavedToast] = useState(false);
  const [showDevChatDialog, setShowDevChatDialog] = useState(false);
  const [showLeaveNoteDialog, setShowLeaveNoteDialog] = useState(false);
  const [showLegalDialog, setShowLegalDialog] = useState<LegalPage | null>(null);
  const [projectNameDialog, setProjectNameDialog] = useState<
    (ProjectNameDialogRequest & { restoreFocusTo: HTMLElement | null }) | null
  >(null);
  const [recentProjects, setRecentProjects] = useState<RecentProjectEntry[]>([]);
  const [capturePhase, setCapturePhase] = useState(() => screenCaptureService.getSnapshot().phase);
  const menuBarRef = useRef<HTMLDivElement>(null);
  const devTabOpen = useChatStore(state => state.thread === DEV);
  const devChat = useDevChatNotification({ paused: showDevChatDialog || devTabOpen });

  const openDevChat = useCallback(() => {
    setShowDevChatDialog(true);
  }, []);

  useEffect(() => {
    return screenCaptureService.subscribe(snapshot => setCapturePhase(snapshot.phase));
  }, []);

  useEffect(() => {
    const updateProjectState = () => {
      // Decoding the whole project for its name stalls a drag in large projects; wait until it ends.
      if (isHistoryBatchOpen()) return;
      const data = projectFileService.getProjectData();
      // The startup recovery scratch has project data too; it must not hide the pending
      // "Restore" action of the real project that is waiting for folder access.
      const pendingPermission = projectFileService.needsPermission();
      setNeedsPermission(pendingPermission);
      if (pendingPermission) setPendingProjectName(projectFileService.getPendingProjectName());
      if (data) {
        setProjectName(data.name);
        setIsProjectOpen(true);
      } else {
        setProjectName('No Project Open');
        setIsProjectOpen(false);
      }
    };

    updateProjectState();
    const interval = setInterval(updateProjectState, 2000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const refreshRecentProjects = () => {
      setRecentProjects(projectFileService.getRecentProjects());
    };

    refreshRecentProjects();
    window.addEventListener(RECENT_PROJECTS_CHANGED_EVENT, refreshRecentProjects);
    window.addEventListener('storage', refreshRecentProjects);
    return () => {
      window.removeEventListener(RECENT_PROJECTS_CHANGED_EVENT, refreshRecentProjects);
      window.removeEventListener('storage', refreshRecentProjects);
    };
  }, []);

  useEffect(() => {
    const restoreProject = async () => {
      setIsLoading(true);
      setProjectLoadProgress({
        phase: 'opening',
        percent: 3,
        message: msg('Restoring last project'),
        blocking: true,
      });
      const restoreResult = await runToolbarProjectBootRestore({
        url: window.location.href,
        restoreLastProject: async () => (
          await restoreAndroidProjectAutomatically((handle) => projectFileService.loadProject(handle))
          || projectFileService.restoreLastProject()
        ),
        loadProjectToStores,
      });
      if (restoreResult === 'evidence-isolated') {
        log.info('Skipping automatic project restore for isolated Motion Design evidence session');
        setProjectLoadProgress(null);
        setIsLoading(false);
        onProjectBootResolved?.(projectFileService.isProjectOpen());
        return;
      }
      if (restoreResult === 'selection-deferred') {
        log.info('Deferring project restore until the entry project picker resolves');
        setProjectLoadProgress(null);
        setIsLoading(false);
        setupAutoSync();
        onProjectBootResolved?.(projectFileService.isProjectOpen());
        return;
      }
      if (restoreResult === 'restored') {
        const data = projectFileService.getProjectData();
        if (data) {
          setProjectName(data.name);
          setIsProjectOpen(true);
        }
      } else if (projectFileService.needsPermission()) {
        setNeedsPermission(true);
        setPendingProjectName(projectFileService.getPendingProjectName());
        setProjectLoadProgress(null);
      } else {
        setProjectLoadProgress(null);
      }
      setIsLoading(false);
      setupAutoSync();
      onProjectBootResolved?.(projectFileService.isProjectOpen());
    };
    void restoreProject().catch((error) => {
      // A last project whose folder no longer holds a project just leads to the chooser.
      if (describeExpectedProjectRejection(error)) log.warn('Last project could not be restored', error);
      else log.error('Failed to resolve project boot state', error);
      // An older build than the project needs: the workspace bar offers the update right away.
      if (isOutdatedReaderError(error)) void getAppUpdateChecker().checkNow();
      setProjectLoadProgress(null);
      setIsLoading(false);
      setupAutoSync();
      onProjectBootResolved?.(projectFileService.isProjectOpen());
    });
  }, [onProjectBootResolved]);

  useEffect(() => {
    if (!openMenu) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuBarRef.current && !menuBarRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [openMenu]);

  const closeMenu = useCallback(() => setOpenMenu(null), []);

  const handleMenuClick = useCallback((menuId: MenuId) => {
    setOpenMenu((currentMenu) => (currentMenu === menuId ? null : menuId));
  }, []);

  const handleMenuHover = useCallback((menuId: MenuId) => {
    setOpenMenu((currentMenu) => (currentMenu !== null ? menuId : currentMenu));
  }, []);

  const resetMediaProject = useCallback((name: string) => {
    const mediaState = useMediaStore.getState();
    mediaState.newProject();
    mediaState.setProjectName(name);
  }, []);

  const openProjectNameDialog = useCallback((request: ProjectNameDialogRequest) => {
    const activeElement = document.activeElement as HTMLElement | null;
    const containingMenu = activeElement?.closest<HTMLElement>('.menu-item');
    const restoreFocusTo =
      containingMenu?.querySelector<HTMLElement>(':scope > .menu-trigger')
      ?? activeElement;
    setProjectNameDialog({ ...request, restoreFocusTo });
  }, []);

  const projectActions = useToolbarProjectActions({
    closeMenu,
    openBrowserProjectDialog,
    openProjectNameDialog,
    projectName,
    resetMediaProject,
    setIsLoading,
    setIsProjectOpen,
    setNeedsPermission,
    setPendingProjectName,
    setProjectName,
    setRecentProjects,
    setShowSavedToast,
  });

  useToolbarProjectShortcuts({
    handleNew: projectActions.handleNew,
    handleOpen: projectActions.handleOpen,
    handleSave: projectActions.handleSave,
    handleSaveAs: projectActions.handleSaveAs,
  });


  const viewActions = useToolbarViewActions({
    activeSavedLayoutId,
    activatePanelType,
    closeMenu,
    defaultSavedLayoutId,
    hidePanelType,
    isPanelTypeVisible,
    loadSavedLayout,
    overLayoutBaseId,
    resetLayout,
    saveCurrentNamedLayout,
    saveLayoutAsDefault,
    saveNamedLayout,
    savedLayouts,
    setDefaultSavedLayout,
    toggleFavoriteSavedLayout,
  });

  const shortcutLabels = useMemo(() => getToolbarShortcutLabels(), []);

  const handleNewOutput = useCallback(() => {
    const output = createOutputWindow(`Output ${Date.now()}`);
    if (output) {
      log.info('Created output window', { id: output.id });
    }
    closeMenu();
  }, [closeMenu, createOutputWindow]);

  const handleOpenOutputManager = useCallback(() => {
    openOutputManager();
    closeMenu();
  }, [closeMenu]);

  return (
    <div className="toolbar">
      {needsPermission && (
        <div className="toolbar-project">
          <button
            className="restore-permission-btn"
            onClick={projectActions.handleRestorePermission}
            disabled={isLoading}
            title={translate('Click to restore access to {name}', { name: pendingProjectName ?? '' })}
          >
            {isLoading ? translate('Restoring...') : translate('Restore "{name}"', { name: pendingProjectName ?? '' })}
          </button>
        </div>
      )}

      <div
        className="menu-bar"
        ref={menuBarRef}
        onPointerOver={event => {
          // A mouse moving to another row takes over from keyboard or touch.
          if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) return;
          const focused = document.activeElement;
          const group = focused?.closest('.menu-item-with-submenu');
          if (group && event.currentTarget.contains(group) && !group.contains(event.target)
            && focused instanceof HTMLElement) {
            focused.blur();
          }
        }}
        onPointerUp={event => {
          if (!(event.target instanceof Element)) return;
          const button = event.target.closest<HTMLButtonElement>('.menu-item-with-submenu > button');
          if (!button) return;
          if (event.pointerType === 'mouse') button.blur();
          else button.focus({ preventScroll: true });
        }}
      >
        <FileMenu
          onExportArchive={() => { closeMenu(); setShowArchiveDialog(true); }}
          onGatherFiles={() => { closeMenu(); setShowGatherDialog(true); }}
          hasUnsavedChanges={projectFileService.hasUnsavedChanges.bind(projectFileService)}
          isLoading={isLoading}
          isProjectOpen={isProjectOpen}
          onClearRecentProjects={projectActions.handleClearRecentProjects}
          onMenuClick={handleMenuClick}
          onMenuHover={handleMenuHover}
          onNew={projectActions.handleNew}
          onOpen={projectActions.handleOpen}
          onOpenRecent={projectActions.handleOpenRecent}
          onRename={projectActions.handleRename}
          onSave={projectActions.handleSave}
          onSaveAs={projectActions.handleSaveAs}
          openMenu={openMenu}
          recentProjects={recentProjects}
          shortcutLabels={shortcutLabels}
        />

        <EditMenu
          history={history}
          closeMenu={closeMenu}
          onMenuClick={handleMenuClick}
          onMenuHover={handleMenuHover}
          onOpenSettings={openSettings}
          openMenu={openMenu}
        />

        <ViewMenu
          activeSavedLayout={viewActions.activeSavedLayout}
          activeSavedLayoutId={viewActions.visibleActiveSavedLayoutId}
          activeSavedLayoutProtected={viewActions.activeSavedLayoutProtected}
          canEditFactoryDockLayouts={CAN_EDIT_FACTORY_DOCK_LAYOUTS}
          defaultSavedLayoutId={viewActions.visibleDefaultSavedLayoutId}
          isPanelTypeVisible={isPanelTypeVisible}
          onLoadDefaultLayout={viewActions.handleResetLayout}
          onLoadSavedLayout={viewActions.handleLoadSavedLayout}
          onMenuClick={handleMenuClick}
          onMenuHover={handleMenuHover}
          onSaveCurrentLayout={viewActions.handleSaveLayoutAsDefault}
          onSaveCurrentNamedLayout={viewActions.handleSaveCurrentNamedLayout}
          onSaveNamedLayout={viewActions.handleSaveNamedLayout}
          onSetDefaultSavedLayout={viewActions.handleSetDefaultSavedLayout}
          onToggleFavoriteSavedLayout={viewActions.handleToggleFavoriteSavedLayout}
          onToggleViewPanelType={viewActions.handleToggleViewPanelType}
          openMenu={openMenu}
          sortedSavedLayouts={viewActions.sortedSavedLayouts}
        />

        <OutputMenu
          isEngineReady={isEngineReady}
          onMenuClick={handleMenuClick}
          onMenuHover={handleMenuHover}
          onNewOutput={handleNewOutput}
          onOpenOutputManager={handleOpenOutputManager}
          openMenu={openMenu}
          outputTargets={outputTargets}
        />

        <InfoMenu
          closeMenu={closeMenu}
          devChatUnreadCount={devChat.unreadCount}
          onMenuClick={handleMenuClick}
          onMenuHover={handleMenuHover}
          onOpenDevChat={openDevChat}
          onOpenLeaveNote={() => setShowLeaveNoteDialog(true)}
          openMenu={openMenu}
          setShowLegalDialog={setShowLegalDialog}
        />
      </div>

      <div className="toolbar-spacer has-project-path">
        <ToolbarProjectPath isProjectOpen={isProjectOpen && !needsPermission} projectName={projectName} />
      </div>

      <div className="toolbar-section toolbar-right">
        <ToolbarSavePermanently status={permanentSave} onOpen={() => setShowSavePermanently(true)} />
        <ToolbarActivity />
        <ToolbarSaveStatus onSave={() => { void projectActions.handleSave(); }} onSaveAs={projectActions.handleSaveAs} onExportArchive={() => setShowSavePermanently(true)} />
        <ToolbarCloudStatus />
        <ToolbarPreviousVersion />
        <PresencePeople dev={devChat} />
        <ToolbarShare />
        <ToolbarWriteAccess />
        <ToolbarFolderAccess />
        {(capturePhase === 'recording' || capturePhase === 'paused' || capturePhase === 'stopping') && (
          <button
            className={`toolbar-capture-rec${capturePhase === 'recording' ? ' recording' : ''}`}
            onClick={() => activatePanelType('capture')}
            title={capturePhase === 'paused' ? translate('Screen capture paused') : translate('Screen capture recording')}
            type="button"
          >
            <span aria-hidden="true" /> {translate('REC')}
          </button>
        )}
        <ToolbarLiveStatus onOpen={() => activatePanelType('go-live')} />
        {!isEngineReady && engineInitFailed && (
          // The title carries the advice: for a browser without WebGPU, which browser or system helps.
          <span className="status error" title={engineInitError ?? translate('WebGPU initialization failed')}>
            {engineInitMissingWebGpu ? translate('✕ No WebGPU') : translate('✕ WebGPU failed')}
          </span>
        )}
        {!isEngineReady && !engineInitFailed && (
          <span className="status loading">{translate('○ Loading...')}</span>
        )}
        <ToolbarAccount />
      </div>

      {isSettingsOpen && <Suspense fallback={null}><SettingsDialog onClose={closeSettings} /></Suspense>}
      {showArchiveDialog && <RepositoryArchiveDialog projectName={isProjectOpen ? projectName : undefined} onClose={() => setShowArchiveDialog(false)} />}
      {showGatherDialog && <GatherProjectDialog projectName={isProjectOpen ? projectName : undefined} onClose={() => setShowGatherDialog(false)} />}
      {showSavePermanently && (
        <SavePermanentlyDialog
          status={permanentSave}
          projectName={projectFileService.getProjectData()?.name ?? projectName}
          onClose={() => setShowSavePermanently(false)}
          createProject={createNewProject}
          createBrowserStorageCopy={(path, name) => projectFileService.createProjectInBrowserStorage(path, name)}
          onProjectChanged={() => {
            const data = projectFileService.getProjectData();
            if (data) { setProjectName(data.name); setIsProjectOpen(true); setNeedsPermission(false); }
            setRecentProjects(projectFileService.getRecentProjects());
          }}
        />
      )}
      {showBrowserProjectDialog && (
        <BrowserProjectOpenDialog
          onClose={() => setShowBrowserProjectDialog(false)}
          onOpenStored={projectActions.handleOpenStoredProject}
          onImportArchive={projectActions.handleImportProjectArchive}
        />
      )}
      <LegacyImportTargetHost />
      <MediaReconnectHost />
      {projectNameDialog && (
        <ProjectNameDialog
          {...projectNameDialog}
          onClose={() => setProjectNameDialog(null)}
          onSubmit={(name) => projectActions.handleProjectNameSubmit(projectNameDialog.mode, name)}
        />
      )}
      <SavedToast visible={showSavedToast} onHide={() => setShowSavedToast(false)} />

      {showDevChatDialog && (
        <DevChatDialog
          onClose={() => setShowDevChatDialog(false)}
          onMessagesSeen={devChat.markMessagesSeen}
        />
      )}
      {showLeaveNoteDialog && <LeaveNoteDialog onClose={() => setShowLeaveNoteDialog(false)} />}
      {showLegalDialog && <LegalDialog initialPage={showLegalDialog} onClose={() => setShowLegalDialog(null)} />}
    </div>
  );
}
