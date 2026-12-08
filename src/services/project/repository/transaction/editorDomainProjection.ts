import type { EntityDTO, JsonValue } from '../contracts';
import type { ProjectFile } from '../../types/project.types';
import type { DocumentsProjectState } from '../../../../types/documents';
import { createEmptySeedancePreproductionState } from '../../../seedancePreproduction/contracts';
import { sanitizeStoreData } from '../../../../stores/exportDefinitions';
import { sanitizeMIDIParameterBindings } from '../../../../types/midi';
import { object } from './domainAdapters/aggregatePlan';
import { getRepositoryStore } from './storeMutationBoundary';

export function decodeEntities(entities: ReadonlyMap<string, EntityDTO>): Map<string, EntityDTO> {
  const clean = new Map<string, EntityDTO>();
  for (const [key, entity] of entities) {
    if (!entity.value || typeof entity.value !== 'object' || Array.isArray(entity.value)) { clean.set(key, entity); continue; }
    const { $sourceIdentity: _identity, $resultBindings: _results, ...value } = entity.value;
    clean.set(key, { ...entity, value });
  }
  return clean;
}
export function workspaceForDecode(value: JsonValue): JsonValue {
  const incoming = object(value), workspace = { ...structuredClone(incoming), ...object(incoming['project-codec']) }, fields = object(workspace.fields), resolvers = object(workspace.resolvers), nested = object(workspace.nested), cache = object(workspace.cache);
  for (const [key, item] of Object.entries(workspace)) {
    const codec = /^codec\/(fields|resolvers|nested|cache)\/(.+)$/u.exec(key);
    if (codec) ({ fields, resolvers, nested, cache }[codec[1] as 'fields'])[codec[2]] = item;
  }
  workspace.fields = fields; workspace.resolvers = resolvers; workspace.nested = nested; workspace.cache = cache;
  return workspace as JsonValue;
}
function emptyStoryboard() { return { schemaVersion: 1, plans: {}, scenes: {}, generationBriefs: {}, candidates: {}, evidenceRefs: {}, coverageBySceneId: {}, variantSets: {}, variantOptions: {}, decisions: {}, templates: {} }; }

/** Shows every project domain outside media, compositions and the assistant board. Runs inside a hydration scope. */
export function installProjectDomains(project: ProjectFile, documents: DocumentsProjectState | undefined, initialOpen: boolean): void {
  const tracking = getRepositoryStore('tracking');
  if (tracking) { const current = object(tracking.getState()); const ids = new Set((project.trackingAssets ?? []).map(asset => asset.id)); tracking.setState({ assets: project.trackingAssets ?? [], selectedAssetId: ids.has(String(current.selectedAssetId)) ? current.selectedAssetId : null }); }
  getRepositoryStore('documents')?.setState({ documents: documents?.documents ?? [],
    activeDocumentId: (documents?.documents.some(doc => doc.id === object(getRepositoryStore('documents')?.getState()).activeDocumentId)) ? object(getRepositoryStore('documents')?.getState()).activeDocumentId : null });
  getRepositoryStore('storyboard')?.setState(project.storyboard ?? emptyStoryboard());
  const currentSeedance = object(getRepositoryStore('seedance')?.getState());
  // External jobs remain current; semantic plans come from the selected revision.
  if (!project.seedancePreproduction) getRepositoryStore('seedance')?.setState(createEmptySeedancePreproductionState());
  else getRepositoryStore('seedance')?.setState({ ...project.seedancePreproduction,
    runs: Object.fromEntries(Object.entries(project.seedancePreproduction.runs).map(([id, run]) => {
      const prior = initialOpen ? {} : object(object(currentSeedance.runs)[id]);
      return [id, { ...run, ...Object.fromEntries(['phase', 'error', 'orchestration', 'orchestrationCursor', 'orchestrationEvents', 'researchDiagnostics', 'updatedAt'].filter(field => field in prior).map(field => [field, prior[field]])) }];
    })) });
  const midi = project.uiState?.midi;
  getRepositoryStore('midi')?.setState({ transportBindings: midi?.transportBindings ?? { playPause: null, stop: null }, slotBindings: midi?.slotBindings ?? {}, parameterBindings: sanitizeMIDIParameterBindings(midi?.parameterBindings) });
  const value = sanitizeStoreData(project.uiState?.exportState); getRepositoryStore('export')?.setState({ settings: value.settings, presets: value.presets, batch: { ...value.batch, selectedJobId: object(object(getRepositoryStore('export')?.getState()).batch).selectedJobId ?? null } });
}
