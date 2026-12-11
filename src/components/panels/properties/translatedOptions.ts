// Choices of an effect parameter come from its definition in English (they are also data for tools and
// presets). The inspector shows their labels in the interface language.
import { t } from '../../../i18n';

export function translatedOptions<T extends { label: string }>(options: readonly T[] | undefined): T[] {
  return (options ?? []).map(option => ({ ...option, label: t(option.label) }));
}
