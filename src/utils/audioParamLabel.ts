// Turns an audio effect parameter key such as `thresholdDb` into the inspector
// label "Threshold dB". Words are split first and units mapped afterwards, so a
// unit is never split again ("d B") by the camel-case step.
const UNIT_WORDS: Record<string, string> = {
  Db: 'dB',
  Hz: 'Hz',
  Khz: 'kHz',
  Ms: 'ms',
  Lufs: 'LUFS',
  Rms: 'RMS',
  Dbtp: 'dBTP',
};

export function formatAudioParamLabel(paramName: string): string {
  const words = paramName
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(' ')
    .filter(Boolean)
    .map(word => UNIT_WORDS[word] ?? word);
  if (words.length === 0) return paramName;
  const [first, ...rest] = words;
  const head = UNIT_WORDS[first] !== undefined || Object.values(UNIT_WORDS).includes(first)
    ? first
    : first.charAt(0).toUpperCase() + first.slice(1);
  return [head, ...rest].join(' ');
}
