import type { ArtifactManifest } from '../../../../artifacts/types';

export interface FoundArtifact { manifest: ArtifactManifest; blob: Blob }
let source: ((id: string) => Promise<FoundArtifact | null>) | null = null;
/** Analyses, transcripts and other results another device of a shared project already computed. */
export function connectMissingArtifacts(next: typeof source): void { source = next; }
export const findMissingArtifact = (id: string): Promise<FoundArtifact | null> => source?.(id) ?? Promise.resolve(null);
