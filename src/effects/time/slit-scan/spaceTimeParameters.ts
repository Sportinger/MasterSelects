import type { EffectParam } from '../../types';
import { msg } from '../../../i18n';
const number = (label: string, value: number, min: number, max: number, step: number): EffectParam =>
  ({ type: 'number', label, default: value, min, max, step, group: msg('Space-time slice'), animatable: true });
export const spaceTimeParams: Record<string, EffectParam> = {
  spaceTimeData: { type: 'text', label: msg('Observations'), default: '', hidden: true },
  spaceTimeDepthId: { type: 'text', label: msg('Depth video'), default: '', hidden: true },
  spaceTimeAxis: { type: 'select', label: msg('Space axis'), default: 'x', group: msg('Space-time slice'), options: [
    { value: 'x', label: msg('X') }, { value: 'y', label: msg('Y') }, { value: 'z', label: msg('Depth Z') },
  ] },
  spaceTimeAngle: number(msg('Tilt (°)'), 0, 0, 90, .1),
  spaceTimeScale: number(msg('Length / second'), .25, .01, 5, .01),
  spaceTimeSlice: number(msg('Slice position'), 0, -10, 10, .01),
  spaceTimeThickness: number(msg('Slice thickness'), .06, .001, 2, .001),
  spaceTimeDepth: number(msg('Relative depth'), .5, 0, 2, .01),
  spaceTimePointSize: number(msg('Point size'), .025, .001, .1, .001),
};
