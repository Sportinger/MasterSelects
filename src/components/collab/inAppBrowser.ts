/** Browsers inside apps. Only chooses the words and the button; whether a project can be kept is tested. */
export function isInAppBrowser(userAgent = navigator.userAgent): boolean {
  return /Telegram|Instagram|FBAN|FBAV|FB_IAB|WhatsApp|LinkedInApp|; wv\)/i.test(userAgent) || (/iPhone|iPad|iPod/.test(userAgent) && !/Safari\//.test(userAgent));
}
/** Android hands the link to the standard browser; the part behind # stays with it. */
export const androidBrowserLink = (link: string): string => `${link.replace(/^(https?):/, 'intent:')}#Intent;scheme=${link.split(':')[0]};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
