import { t } from '../../../i18n';
/** The bypass switch of an effect card header (check circle on, dashed circle bypassed). */
export function EffectBypassButton({ enabled, label, disabled, onToggle }: {
  enabled: boolean; label: string; disabled?: boolean; onToggle: (next: boolean) => void;
}) {
  return (
    <button type="button" className={`effect-bypass-btn ${!enabled ? 'bypassed' : ''}`} disabled={disabled}
      aria-label={enabled ? t('Bypass {name}', { name: label }) : t('Enable {name}', { name: label })} aria-pressed={enabled}
      title={enabled ? t('Bypass {name}', { name: label }) : t('Enable {name}', { name: label })}
      onClick={event => { event.stopPropagation(); onToggle(!enabled); }}>
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        {enabled ? <><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></>
          : <circle cx="12" cy="12" r="10" strokeDasharray="4 4" />}
      </svg>
    </button>
  );
}
