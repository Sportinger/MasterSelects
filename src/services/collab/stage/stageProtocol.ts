import type { WebCodecsExportRunnerResult } from '../../../components/export/runners/webCodecsExportRunner';
import type { ExportProgress } from '../../../engine/export';
import type { ExportSettings } from './sharedExport';
import type { PictureSource } from '../pictureLinks';

/** Where a remote editor is, sent to the computer that renders for them. */
export interface StagePlace { composition: string | null; time: number; playing: boolean; /** Goes up when the person moves the playhead. */ seek: number; speed: number; loop: boolean; inPoint: number | null; outPoint: number | null }
export interface StageStill { composition: string; frame: number; width: number; height: number; type: string; size: number }
/** The bytes of a still follow in parts. */
export type StageMessage = { moving: true } | { ended: true } | { hidden: boolean } | { still: StageStill };
/** What the hidden page offers to the editor around it. */
export interface StagePage extends Pick<PictureSource, 'open' | 'shape'> { connect(channel: RTCDataChannel): void; export(composition: string, settings: ExportSettings, progress: (progress: ExportProgress) => void): Promise<WebCodecsExportRunnerResult> }
declare global { interface Window { masterSelectsStage?: StagePage } }

export const STAGE_PATH = '/editor/stage';
/** This page renders for someone else: it takes no part as a person and saves nothing. */
export const isStagePage = (): boolean => typeof location !== 'undefined' && location.pathname === STAGE_PATH;
const LONG_SIDE = 960;
/** Size of the moving picture for a composition. */
export function streamSize({ width, height }: { width: number; height: number }): { width: number; height: number } {
  const scale = Math.min(1, LONG_SIDE / Math.max(width, height));
  return { width: Math.max(2, Math.round(width * scale / 2) * 2), height: Math.max(2, Math.round(height * scale / 2) * 2) };
}
export const frameAt = (time: number, rate: number): number => Math.max(0, Math.floor(time * rate + 1e-3));
