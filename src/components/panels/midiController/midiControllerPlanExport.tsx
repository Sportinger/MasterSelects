// The assignment plan ("Belegungsplan"): the controller picture with every label and a legend of
// all assignments, as a PNG to save or a page to print and keep next to the device.

import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { MIDIControllerProfile } from '../../../services/midi/controller/midiControllerProfiles';
import { formatMIDIControlMessage } from '../../../services/midi/controller/midiControllerProfiles';
import type { MIDIControlTargetLabel } from '../../../services/midi/controller/midiControllerLabels';
import type { MIDIMappingSummaryEntry } from '../../../services/midi/midiMappingSummary';
import { MIDIControllerSurface, type MIDIControlDisplay } from './MIDIControllerSurface';
import { t } from '../../../i18n';

const PLAN_WIDTH = 2490;
const MARGIN = 70;
const FONT = "Inter, 'Segoe UI', Arial, sans-serif";

export interface MIDIControllerPlanInput {
  profile: MIDIControllerProfile;
  displays: ReadonlyMap<string, MIDIControlDisplay>;
  unmatched: ReadonlyArray<{ entry: MIDIMappingSummaryEntry; label: MIDIControlTargetLabel }>;
  backgroundUrl: string | null;
  deviceName: string | null;
}

interface LegendRow {
  code: string;
  name: string;
  message: string;
  targets: string[];
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Image could not be loaded'));
    image.src = url;
  });
}

/** The plan picture as SVG markup (labels at plan size, no live state, no photo inside). */
export function renderMIDIControllerPlanSvg(input: MIDIControllerPlanInput): string {
  const host = document.createElement('div');
  const root = createRoot(host);
  flushSync(() => {
    root.render(
      <MIDIControllerSurface
        profile={input.profile}
        displays={input.displays}
        variant="plan"
        photoBehind={Boolean(input.backgroundUrl)}
      />,
    );
  });
  const markup = host.innerHTML;
  root.unmount();
  return markup;
}

export function collectMIDIControllerPlanRows(input: MIDIControllerPlanInput): LegendRow[] {
  const rows: LegendRow[] = [];
  for (const control of input.profile.controls) {
    const display = input.displays.get(control.id);
    if (!display || display.targets.length === 0) continue;
    rows.push({
      code: control.code,
      name: control.name,
      message: formatMIDIControlMessage(control.message),
      targets: display.targets.map((target) => `${target.layer ? `${target.layer}: ` : ''}${target.label.full}${target.scopeLabel ? ` (${target.scopeLabel})` : ''}`),
    });
  }
  for (const { entry, label } of input.unmatched) {
    rows.push({ code: '—', name: t('Not on this controller'), message: entry.bindingLabel, targets: [label.full] });
  }
  return rows;
}

function fitText(context: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (context.measureText(text).width <= maxWidth) return text;
  let end = text.length;
  while (end > 1 && context.measureText(`${text.slice(0, end)}…`).width > maxWidth) end -= 1;
  return `${text.slice(0, end)}…`;
}

export async function renderMIDIControllerPlanCanvas(input: MIDIControllerPlanInput): Promise<HTMLCanvasElement> {
  const showPicture = input.profile.layout === 'device';
  const pictureWidth = PLAN_WIDTH - MARGIN * 2;
  const pictureHeight = showPicture ? pictureWidth / input.profile.aspect : 0;
  const rows = collectMIDIControllerPlanRows(input);
  const columns = 2;
  const columnWidth = (PLAN_WIDTH - MARGIN * 2 - 60) / columns;
  const lineHeight = 40;
  const rowHeights = rows.map((row) => 52 + row.targets.length * lineHeight);
  const perColumn = Math.ceil(rows.length / columns);
  const columnHeights = Array.from({ length: columns }, (_, column) =>
    rowHeights.slice(column * perColumn, (column + 1) * perColumn).reduce((sum, height) => sum + height, 0));
  const legendHeight = Math.max(80, ...columnHeights);
  const headerHeight = 130;
  const canvas = document.createElement('canvas');
  canvas.width = PLAN_WIDTH;
  canvas.height = Math.ceil(MARGIN + headerHeight + pictureHeight + (showPicture ? 70 : 0) + legendHeight + MARGIN);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is not available');

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#111318';
  context.font = `700 54px ${FONT}`;
  context.textBaseline = 'alphabetic';
  context.fillText(t('{name} · MIDI assignments', { name: input.profile.name }), MARGIN, MARGIN + 54);
  context.font = `400 30px ${FONT}`;
  context.fillStyle = '#5b6170';
  const subtitle = [input.deviceName, new Date().toLocaleDateString(), t('{count} assigned', { count: rows.length })].filter(Boolean).join(' · ');
  context.fillText(subtitle, MARGIN, MARGIN + 100);

  let y = MARGIN + headerHeight;
  if (showPicture) {
    if (input.backgroundUrl) {
      context.drawImage(await loadImage(input.backgroundUrl), MARGIN, y, pictureWidth, pictureHeight);
    }
    const svgUrl = URL.createObjectURL(new Blob([renderMIDIControllerPlanSvg(input)], { type: 'image/svg+xml' }));
    try {
      context.drawImage(await loadImage(svgUrl), MARGIN, y, pictureWidth, pictureHeight);
    } finally {
      URL.revokeObjectURL(svgUrl);
    }
    y += pictureHeight + 70;
  }

  if (rows.length === 0) {
    context.font = `400 32px ${FONT}`;
    context.fillStyle = '#5b6170';
    context.fillText(t('Nothing is assigned yet.'), MARGIN, y + 40);
    return canvas;
  }

  rows.forEach((row, index) => {
    const column = Math.floor(index / perColumn);
    const x = MARGIN + column * (columnWidth + 60);
    const rowTop = y + rowHeights.slice(column * perColumn, index).reduce((sum, height) => sum + height, 0);
    context.fillStyle = '#111318';
    context.font = `700 32px ${FONT}`;
    context.fillText(row.code, x, rowTop + 34);
    context.font = `400 26px ${FONT}`;
    context.fillStyle = '#5b6170';
    context.fillText(fitText(context, `${row.name} · ${row.message}`, columnWidth - 140), x + 130, rowTop + 34);
    context.fillStyle = '#1b2a4a';
    context.font = `500 28px ${FONT}`;
    row.targets.forEach((target, targetIndex) => {
      context.fillText(fitText(context, target, columnWidth - 140), x + 130, rowTop + 34 + lineHeight * (targetIndex + 1));
    });
    context.strokeStyle = '#e3e6ec';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x, rowTop + rowHeights[index] - 8);
    context.lineTo(x + columnWidth, rowTop + rowHeights[index] - 8);
    context.stroke();
  });
  return canvas;
}

export async function downloadMIDIControllerPlan(input: MIDIControllerPlanInput): Promise<void> {
  const canvas = await renderMIDIControllerPlanCanvas(input);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The plan could not be encoded');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `midi-assignments-${input.profile.id}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Print the plan through a hidden frame (the browser's print dialog can also save it as PDF). */
export async function printMIDIControllerPlan(input: MIDIControllerPlanInput): Promise<void> {
  const canvas = await renderMIDIControllerPlanCanvas(input);
  const dataUrl = canvas.toDataURL('image/png');
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  frame.srcdoc = `<!doctype html><html><head><title>${t('MIDI assignments')}</title><style>@page{margin:10mm}html,body{margin:0}img{display:block;width:100%;height:auto}</style></head><body><img alt="" src="${dataUrl}"></body></html>`;
  await new Promise<void>((resolve) => {
    frame.onload = () => resolve();
    document.body.appendChild(frame);
  });
  const view = frame.contentWindow;
  const image = frame.contentDocument?.querySelector('img');
  if (image && !image.complete) await new Promise((resolve) => { image.onload = resolve; image.onerror = resolve; });
  const cleanup = () => setTimeout(() => frame.remove(), 500);
  view?.addEventListener('afterprint', cleanup, { once: true });
  view?.focus();
  view?.print();
  setTimeout(() => frame.remove(), 60_000);
}
