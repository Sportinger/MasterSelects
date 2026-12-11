// The colour parameters in types/colorCorrection.ts keep English labels and sections: the assistant's
// node catalog and the render workers read them. The colour panels show them in the interface language
// through colorParamText(); the msg() list below marks them for the language tools.
import { msg, t } from '../../../i18n';

const COLOR_PARAM_TEXTS = new Set<string>([
  msg('Balance'), msg('Tone'), msg('Levels'), msg('Creative'), msg('Wheels'), msg('Window'),
  msg('Temp'), msg('Tint'), msg('Exposure'), msg('Contrast'), msg('Pivot'), msg('Shadows'), msg('Highlights'),
  msg('Black'), msg('White'), msg('Lift'), msg('Gamma'), msg('Gain'), msg('Offset'),
  msg('Saturation'), msg('Vibrance'), msg('Hue'),
  msg('Lift R'), msg('Lift G'), msg('Lift B'), msg('Lift Y'),
  msg('Gamma R'), msg('Gamma G'), msg('Gamma B'), msg('Gamma Y'),
  msg('Gain R'), msg('Gain G'), msg('Gain B'), msg('Gain Y'),
  msg('Offset R'), msg('Offset G'), msg('Offset B'), msg('Offset Y'),
  msg('Shape (0 off, 1 ellipse, 2 box)'), msg('Center X'), msg('Center Y'), msg('Width'), msg('Height'),
  msg('Softness'), msg('Outside (0 in, 1 out)'),
]);

/** The label or section of a colour parameter in the interface language; an unknown text stays as it is. */
export function colorParamText(text: string): string {
  return COLOR_PARAM_TEXTS.has(text) ? t(text) : text;
}
