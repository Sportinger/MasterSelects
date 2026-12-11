// Selectors and copy of the phone home that tests share.
export const PHONE_HOME_TEST_IDS = {
  templates: 'phone-home-templates',
  settings: 'phone-home-settings',
  signIn: 'phone-home-sign-in',
  welcome: 'phone-home-welcome',
  welcomeStart: 'phone-home-welcome-start',
  welcomeSkip: 'phone-home-welcome-skip',
  /** Shown when the last folder project waits for folder access; data-project-name. */
  resumeCard: 'phone-home-resume-card',
  resume: 'phone-home-resume',
  openFolder: 'phone-home-open-folder',
} as const;

/** Remembers on this device that the first-run welcome was started or skipped. */
export const PHONE_WELCOME_STORAGE_KEY = 'ms.phoneEditor.welcomeSeen';
