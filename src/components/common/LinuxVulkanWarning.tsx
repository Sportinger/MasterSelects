// LinuxVulkanWarning - Warning banner for Linux users about Vulkan
// Shows after WebGPU initialization fails on desktop Linux.

import './LinuxPlatformBanner.css';
import { useEngineStore } from '../../stores/engineStore';
import { t } from '../../i18n';
import { tr } from '../../i18n/rich';

const VULKAN_FLAG_URL = 'chrome://flags/#enable-vulkan';
// The option as chrome://flags names it; that page is English only.
const VULKAN_FLAG_VALUE = 'Enabled';

export function LinuxVulkanWarning() {
  const linuxVulkanWarning = useEngineStore((s) => s.linuxVulkanWarning);
  const dismissLinuxVulkanWarning = useEngineStore((s) => s.dismissLinuxVulkanWarning);

  if (!linuxVulkanWarning) return null;

  return (
    <div className="linux-banner">
      <div className="linux-banner-content">
        <span className="linux-banner-icon">⚠️</span>
        <span className="linux-banner-text">
          <strong>{t('WebGPU unavailable on Linux:')}</strong>{' '}
          {tr('Check hardware acceleration and your graphics driver. In Chrome, try enabling Vulkan. Go to {flag} and set it to {value}, then restart Chrome.', {
            flag: <code>{VULKAN_FLAG_URL}</code>,
            value: <strong>{VULKAN_FLAG_VALUE}</strong>,
          })}
        </span>
        <button
          className="linux-banner-dismiss"
          onClick={dismissLinuxVulkanWarning}
          onPointerUp={(event) => event.currentTarget.blur()}
          aria-label={t('Dismiss Linux GPU warning')}
          title={t("Dismiss (won't show again)")}
        >
          ✕
        </button>
      </div>
    </div>
  );
}
