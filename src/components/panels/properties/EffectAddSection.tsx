import type { ReactNode, Ref } from 'react';
import './EffectCatalogPicker.css';
import './EffectCard.css';
import { t } from '../../../i18n';

export function EffectAddSection({ children, detailsRef, title = t('+ Add Effect') }: {
  children: ReactNode;
  detailsRef?: Ref<HTMLDetailsElement>;
  title?: string;
}) {
  return <details className="effect-catalog-picker audio-effect-catalog" ref={detailsRef} onToggle={event => {
    if (event.currentTarget.open) event.currentTarget.querySelector<HTMLInputElement>('input.effect-catalog-search')?.focus();
  }}>
    <summary>{title}</summary>
    <div className="effect-catalog-picker-body">{children}</div>
  </details>;
}
