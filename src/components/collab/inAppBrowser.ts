/** Browsers inside apps. Only chooses the words and the button; whether a project can be kept is tested. */
export { isInAppBrowser } from '../../utils/missingWebGpu';
/** Android hands the link to the standard browser; the part behind # stays with it. */
export const androidBrowserLink = (link: string): string => `${link.replace(/^(https?):/, 'intent:')}#Intent;scheme=${link.split(':')[0]};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
