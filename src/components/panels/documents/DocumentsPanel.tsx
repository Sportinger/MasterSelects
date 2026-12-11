import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useDocumentsStore } from '../../../stores/documentsStore';
import { endBatch, startBatch } from '../../../stores/historyStore';
import { importProjectDocument } from '../../../services/documents/importDocument';
import { paginateScreenplay, screenplayTitlePage } from '../../../services/documents/screenplayLayout';
import { exportScreenplayPdf } from '../../../services/documents/exportScreenplay';
import { exportFdx, exportFountain } from '../../../services/documents/exportExchange';
import type { DocumentBlockKind, DocumentSource, ProjectDocument } from '../../../types/documents';
import { NotebookWritingEditor } from './NotebookWritingEditor';
import './DocumentsPanel.css';
import { msg, t, tx } from '../../../i18n';

// Block kinds and fidelity are stored values; only their names on screen are translated.
const BLOCK_KIND_NAMES: Record<DocumentBlockKind, string> = {
  paragraph: msg('paragraph'), heading: msg('heading'), list: msg('list'), quote: msg('quote'), code: msg('code'),
  table: msg('table'), scene: msg('scene'), action: msg('action'), character: msg('character'),
  dialogue: msg('dialogue'), parenthetical: msg('parenthetical'), transition: msg('transition'),
  'dual-dialogue': msg('dual-dialogue'), 'page-break': msg('page-break'),
};
const FIDELITY_PREVIEWS: Record<DocumentSource['fidelity'], string> = {
  source: msg('source preview'), approximate: msg('approximate preview'), 'text-only': msg('text-only preview'),
};
const PRODUCTION_FIELD_NAMES = {
  title: { label: msg('Title'), aria: msg('Screenplay title') },
  author: { label: msg('Author'), aria: msg('Screenplay author') },
  contact: { label: msg('Contact'), aria: msg('Screenplay contact') },
  header: { label: msg('Header'), aria: msg('Screenplay header') },
  footer: { label: msg('Footer'), aria: msg('Screenplay footer') },
} as const;

function transaction(label: string, action: () => void) {
  const batch = startBatch(label);
  try { action(); } finally { if (batch.opened) endBatch(); }
}

function displayTitle(document: ProjectDocument): string {
  return document.title.trim() || document.blocks.map(block => block.text.trim())
    .find(Boolean)?.slice(0, 60) || t('Untitled note');
}

function OriginalView({ document }: { document: ProjectDocument }) {
  const source = document.source;
  if (!source && document.kind === 'screenplay') return <ProductionView document={document} />;
  if (!source) return <NotebookWritingEditor document={document} />;
  if (source.format === 'pdf' && source.originalData) {
    return <iframe className="documents-original-pdf" title={t('{fileName} original PDF', { fileName: source.fileName })}
      src={`data:application/pdf;base64,${source.originalData}`} />;
  }
  if (source.format === 'pdf') {
    return <div className="documents-original-fallback">
      <p>{t('The original PDF pages were not saved with this earlier import. Re-import the PDF to view its pages.')}</p>
      <pre className="documents-original-text">{document.blocks.map(block => block.text).join('\n')}</pre>
    </div>;
  }
  if (source.format === 'html' && source.previewHtml) {
    return <iframe className="documents-original-pdf" sandbox="" title={t('{fileName} safe HTML preview', { fileName: source.fileName })}
      srcDoc={source.previewHtml} />;
  }
  return <pre className="documents-original-text">{source.originalText
    || document.blocks.map(block => block.text).join('\n')
    || (source.report && t(source.report))
    || t('Original layout preview unavailable.')}</pre>;
}

function ProductionView({ document }: { document: ProjectDocument }) {
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const updateBlock = useDocumentsStore(state => state.updateBlock);
  const titlePage = screenplayTitlePage(document);
  const pages = titlePage ? [titlePage, ...paginateScreenplay(document)] : paginateScreenplay(document);
  const editingBlock = document.blocks.find(block => block.id === editingBlockId);
  return <div className="documents-production-stack">
    {pages.map((page, index) => <div key={`${page.label}-${index}`} className="documents-page"
      style={{ width: `${page.width}pt`, height: `${page.height}pt` }}>
      {!page.titlePage && <span className="documents-page-number">{page.label}.</span>}
      {!page.titlePage && document.screenplay?.header && <span className="documents-page-header">{document.screenplay.header}</span>}
      {page.lines.map((line, lineIndex) => page.titlePage
        ? <span key={`${line.blockId}-${lineIndex}`} className="documents-page-line"
          style={{ left: `${line.x}pt`, top: `${line.y}pt` }}>{line.text}</span>
        : <button type="button"
        key={`${line.blockId}-${lineIndex}`} className="documents-page-line"
        title={t('Edit {kind}', { kind: t(BLOCK_KIND_NAMES[line.kind]) })} onClick={() => setEditingBlockId(line.blockId)}
        style={{ left: `${line.x}pt`, top: `${line.y}pt` }}>{line.text || ' '}</button>)}
      {!page.titlePage && document.screenplay?.footer && <span className="documents-page-footer">{document.screenplay.footer}</span>}
    </div>)}
    {editingBlock && <div className="documents-production-edit">
      <label htmlFor="documents-production-input">{t('Edit {kind}', { kind: t(BLOCK_KIND_NAMES[editingBlock.kind]) })}</label>
      <textarea id="documents-production-input" value={editingBlock.text} rows={4}
        onFocus={() => startBatch('Edit screenplay text')} onBlur={() => endBatch()}
        onChange={event => updateBlock(document.id, editingBlock.id, event.currentTarget.value)} />
      <button type="button" onClick={() => setEditingBlockId(null)}>{t('Done')}</button>
    </div>}
  </div>;
}

export function DocumentsPanel() {
  const documents = useDocumentsStore(state => state.documents);
  const activeDocumentId = useDocumentsStore(state => state.activeDocumentId);
  const navigationRequest = useDocumentsStore(state => state.navigationRequest);
  const selectDocument = useDocumentsStore(state => state.selectDocument);
  const createDocument = useDocumentsStore(state => state.createDocument);
  const deleteDocument = useDocumentsStore(state => state.deleteDocument);
  const importDocument = useDocumentsStore(state => state.importDocument);
  const renameDocument = useDocumentsStore(state => state.renameDocument);
  const setDocumentKind = useDocumentsStore(state => state.setDocumentKind);
  const setPageSize = useDocumentsStore(state => state.setPageSize);
  const setScreenplayDetails = useDocumentsStore(state => state.setScreenplayDetails);
  const setActiveRevision = useDocumentsStore(state => state.setActiveRevision);
  const lockProductionPages = useDocumentsStore(state => state.lockProductionPages);
  const lockSceneNumbers = useDocumentsStore(state => state.lockSceneNumbers);
  const addRevision = useDocumentsStore(state => state.addRevision);
  const [view, setView] = useState<'masterselects' | 'original'>('masterselects');
  const [query, setQuery] = useState('');
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [focusWriting, setFocusWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [encodingFile, setEncodingFile] = useState<File | null>(null);
  const [encoding, setEncoding] = useState('windows-1252');
  const fileInput = useRef<HTMLInputElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const active = documents.find(document => document.id === activeDocumentId) ?? documents[0];
  const editScreenplayDetails = (field: 'title' | 'author' | 'contact' | 'header' | 'footer', value: string) => {
    if (!active?.screenplay) return;
    const current = active.screenplay;
    setScreenplayDetails(active.id, {
      titlePage: field === 'title' || field === 'author' || field === 'contact'
        ? { title: current.titlePage?.title ?? '', author: current.titlePage?.author ?? '',
          contact: current.titlePage?.contact ?? '', [field]: value }
        : current.titlePage,
      header: field === 'header' ? value : current.header,
      footer: field === 'footer' ? value : current.footer,
    });
  };
  const download = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const exportScript = async (format: 'pdf' | 'fountain' | 'fdx') => {
    if (!active) return;
    try {
      const blob = format === 'pdf' ? await exportScreenplayPdf(active)
        : new Blob([format === 'fountain' ? exportFountain(active) : exportFdx(active)],
          { type: format === 'fdx' ? 'application/xml' : 'text/plain' });
      download(blob, `${displayTitle(active)}.${format}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : t('Export failed.')); }
  };
  const exportText = () => {
    if (!active) return;
  // eslint-disable-next-line no-control-regex -- Filename sanitization deliberately removes ASCII control characters.
    const name = displayTitle(active).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_');
    download(new Blob([active.blocks.map(block => block.text).join('\n\n')],
      { type: 'text/plain;charset=utf-8' }), `${name}.txt`);
  };
  const onImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    await importFile(file);
    event.target.value = '';
  };
  const importFile = async (file: File, selectedEncoding?: string) => {
    setError(null);
    try {
      const parsed = await importProjectDocument(file, selectedEncoding);
      transaction('Import document', () => importDocument(file.name, parsed.kind, parsed.blocks,
        parsed.source, undefined, parsed.screenplayTitlePage));
      setEncodingFile(null);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : t('Document import failed.');
      setError(message);
      if (message.includes('encoding is unclear')) setEncodingFile(file);
    }
  };
  return <div className="documents-panel" aria-label={t('Notebook')}
    onDragOver={event => {
      if (event.dataTransfer.types.includes('Files')) event.preventDefault();
    }}
    onDrop={event => {
      if (!event.dataTransfer.files.length) return;
      event.preventDefault();
      event.stopPropagation();
      void (async () => {
        for (const file of Array.from(event.dataTransfer.files)) await importFile(file);
      })();
    }}>
    <header className="documents-toolbar">
      <strong className="notebook-heading-label">{t('Notebook')}</strong>
      <select aria-label={t('Choose note')} value={active?.id ?? ''}
        onChange={event => selectDocument(event.target.value || null)}>
        {!active && <option value="">{t('New note')}</option>}
        {documents.map(item => <option key={item.id} value={item.id}>{displayTitle(item)}</option>)}
      </select>
      <div className="documents-toolbar-actions">
        <button type="button" aria-label={t('New note')} onClick={() => transaction('Create Notebook note', () => createDocument('', 'general'))}>＋</button>
        <input aria-label={t('Find in Notebook')} type="search" placeholder={t('Search')} value={query}
          onChange={event => setQuery(event.currentTarget.value)} />
        <details ref={menu} className="notebook-menu">
          <summary aria-label={t('Notebook menu')}>⋯</summary>
          <div onClick={() => { if (menu.current) menu.current.open = false; }}>
            <button type="button" onClick={() => fileInput.current?.click()}>{t('Import')}</button>
            {active && <button type="button" onClick={() => {
              titleInput.current?.focus();
              titleInput.current?.select();
            }}>{t('Rename note')}</button>}
            {active && <button type="button" onClick={exportText}>{t('Export text')}</button>}
            {active?.kind === 'screenplay' && <>
              <button type="button" onClick={() => void exportScript('pdf')}>{t('Export PDF')}</button>
              <button type="button" onClick={() => void exportScript('fountain')}>{t('Export Fountain')}</button>
              <button type="button" onClick={() => void exportScript('fdx')}>{t('Export FDX')}</button>
            </>}
            <button type="button" onClick={() => transaction('Create screenplay', () => createDocument('', 'screenplay'))}>{t('New screenplay')}</button>
            {active && <button type="button" onClick={() => transaction('Change Notebook writing mode', () =>
              setDocumentKind(active.id, active.kind === 'screenplay' ? 'general' : 'screenplay'))}>
              {active.kind === 'screenplay' ? t('Use normal writing mode') : t('Use screenplay mode')}
            </button>}
            {active && <button type="button" onClick={() => {
              if (window.confirm(t('Delete note "{name}" from this project?', { name: displayTitle(active) })))
                transaction('Delete Notebook note', () => deleteDocument(active.id));
            }}>{t('Delete note')}</button>}
          </div>
        </details>
        <input ref={fileInput} type="file" className="documents-file-input" onChange={onImport} />
      </div>
    </header>
    {error && <p className="documents-error" role="alert">{t(error)}</p>}
    {encodingFile && <div className="documents-encoding">
      <span>{encodingFile.name}</span>
      <select aria-label={t('Text encoding')} value={encoding} onChange={event => setEncoding(event.target.value)}>
        <option value="windows-1252">{t('Western (Windows-1252)')}</option>
        <option value="iso-8859-1">{t('Latin-1')}</option>
        <option value="utf-16le">{t('UTF-16 LE')}</option>
        <option value="utf-16be">{t('UTF-16 BE')}</option>
      </select>
      <button type="button" onClick={() => void importFile(encodingFile, encoding)}>{t('Retry import')}</button>
    </div>}
    {active ? <>
      <div className="documents-subtoolbar">
        <input ref={titleInput} aria-label={t('Note title (optional)')} placeholder={t('Untitled note')} value={active.title}
          onChange={event => renameDocument(active.id, event.currentTarget.value)} />
        <button type="button" aria-pressed={outlineOpen} onClick={() => setOutlineOpen(value => !value)}>{tx('document', 'Outline')}</button>
        <button type="button" aria-pressed={focusWriting} onClick={() => setFocusWriting(value => !value)}>
          {focusWriting ? t('Exit focus') : tx('writing', 'Focus')}
        </button>
        {(active.source || active.kind === 'screenplay') && <div className="documents-view-toggle" aria-label={t('Notebook view')}>
          <button type="button" aria-pressed={view === 'masterselects'} onClick={() => setView('masterselects')}>{t('Write')}</button>
          <button type="button" aria-pressed={view === 'original'} onClick={() => setView('original')}>{active.source ? t('Original') : t('Production layout')}</button>
        </div>}
      </div>
      {!focusWriting && active.kind === 'screenplay' && <div className="documents-script-toolbar">
        <label>{t('Page size')} <select aria-label={t('Screenplay page size')} value={active.screenplay?.pageSize ?? 'letter'}
          onChange={event => transaction('Change screenplay page size', () => setPageSize(active.id, event.target.value as 'letter' | 'a4'))}>
          <option value="letter">{t('Letter')}</option><option value="a4">A4</option>
        </select></label>
        <button type="button" onClick={() => transaction('Lock screenplay pages', () => lockProductionPages(active.id))}>{t('Lock pages')}</button>
        <button type="button" onClick={() => transaction('Lock screenplay scenes', () => lockSceneNumbers(active.id))}>{t('Lock scenes')}</button>
        <button type="button" onClick={() => {
          const name = window.prompt(t('Revision name'));
          if (name?.trim()) transaction('Add screenplay revision', () => addRevision(active.id, name.trim(), '#3366cc'));
        }}>{t('Revision')}</button>
        <label>{t('Active revision')} <select aria-label={t('Active screenplay revision')}
          value={active.screenplay?.activeRevisionId ?? ''}
          onChange={event => transaction('Change active screenplay revision', () =>
            setActiveRevision(active.id, event.target.value || null))}>
          <option value="">{t('None')}</option>
          {active.screenplay?.revisions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <button type="button" onClick={() => void exportScript('pdf')}>{t('PDF')}</button>
        <button type="button" onClick={() => void exportScript('fountain')}>{t('Fountain')}</button>
        <button type="button" onClick={() => void exportScript('fdx')}>{t('FDX')}</button>
      </div>}
      {!focusWriting && active.kind === 'screenplay' && <details className="documents-production-details">
        <summary>{t('Production details')}</summary>
        <div>
          {(['title', 'author', 'contact', 'header', 'footer'] as const).map(field =>
            <label key={field}>{t(PRODUCTION_FIELD_NAMES[field].label)}
              <input aria-label={t(PRODUCTION_FIELD_NAMES[field].aria)} value={field === 'header' || field === 'footer'
                ? active.screenplay?.[field] ?? '' : active.screenplay?.titlePage?.[field] ?? ''}
                onFocus={() => startBatch('Edit screenplay production details')}
                onBlur={() => endBatch()}
                onChange={event => editScreenplayDetails(field, event.currentTarget.value)} />
            </label>)}
        </div>
      </details>}
      {!focusWriting && <details className="notebook-source-details"><summary>{t('Source and save details')}</summary><div className="documents-meta">
        <span>{active.source ? t('{fileName} · imported {date}', { fileName: active.source.fileName,
          date: new Date(active.source.importedAt).toLocaleDateString() }) : t('Created in MasterSelects')}</span>
        <span>{t('Revision {number}', { number: active.revision })}</span>
        {active.source && <span>{active.revision > 1
          ? t('{preview} · project copy changed', { preview: t(FIDELITY_PREVIEWS[active.source.fidelity]) })
          : t(FIDELITY_PREVIEWS[active.source.fidelity])}</span>}
        {active.source?.format === 'pdf' && <span>{active.source.originalData ? t('PDF pages preserved') : t('Extracted text only')}</span>}
      </div></details>}
      {!focusWriting && active.source?.report && <p className="documents-report">{t(active.source.report)}</p>}
      <div className="documents-body">
        {!focusWriting && outlineOpen && <nav className="documents-outline" aria-label={t('Notebook outline')}>
          {active.blocks.filter(block => ['heading', 'scene'].includes(block.kind))
            .map(block => <button key={block.id} type="button"
              onClick={() => useDocumentsStore.getState().showAnchor(active.id, block.id)}>
              {block.text || t('Untitled')}</button>)}
          {active.scenes?.map(scene => <button key={scene.id} type="button"
            onClick={() => useDocumentsStore.getState().showAnchor(active.id, scene.anchor.blockId)}>
            {t('Scene · {name}', { name: scene.name || scene.anchor.quote.slice(0, 32) || t('Untitled') })}</button>)}
        </nav>}
        <main className="documents-content">
          {view === 'original' ? <OriginalView document={active} />
            : <NotebookWritingEditor document={active} query={query} navigationRequest={navigationRequest}
              focusWriting={focusWriting} />}
        </main>
      </div>
    </> : <main className="documents-content"><NotebookWritingEditor document={null} query={query} /></main>}
  </div>;
}
