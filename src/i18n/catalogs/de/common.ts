import type { Catalog } from '../../catalog';

/** Toolbar, menus, dialogs, settings and account. Which file a text stands in and the order come from `node scripts/i18n.mjs arrange`; edit the translations. */
export const common: Catalog = {
  '{plan} plan activated': 'Plan {plan} aktiviert',
  'A change saves the project and reloads the editor. Texts without a translation stay English.':
    'Ein Wechsel speichert das Projekt und lädt den Editor neu. Texte ohne Übersetzung bleiben englisch.',
  'An export is running. Change the language when it has finished.':
    'Ein Export läuft. Wechsle die Sprache, wenn er fertig ist.',
  'Automatic (language of the browser)': 'Automatisch (Sprache des Browsers)',
  'Automatically use Mobile layout when space is limited': 'Bei wenig Platz automatisch das Mobil-Layout verwenden',
  'Available credits': 'Verfügbare Credits',
  'Billing success': 'Zahlung erfolgreich',
  'Close billing success message': 'Zahlungsbestätigung schließen',
  'Controls whether Ctrl/Alt+scroll zooms toward the cursor or the playhead.':
    'Legt fest, ob Strg/Alt+Scrollen auf den Mauszeiger oder auf den Abspielkopf zoomt.',
  'Copy media to project folder': 'Medien in den Projektordner kopieren',
  'Deselect selected clips on repeat click': 'Ausgewählte Clips bei erneutem Klick abwählen',
  'Full (100%)': 'Voll (100 %)',
  'General': 'Allgemein',
  'GPU Power Preference': 'Bevorzugte Grafikkarte',
  'Half (50%)': 'Halb (50 %)',
  'High Performance (Discrete GPU)': 'Hohe Leistung (eigene Grafikkarte)',
  'Input Display': 'Eingabeanzeige',
  'Language of the interface': 'Sprache der Oberfläche',
  'Low Power (Integrated GPU)': 'Stromsparend (eingebaute Grafik)',
  'Lower resolution improves playback performance.': 'Eine niedrigere Auflösung macht die Wiedergabe flüssiger.',
  'Mouse Pointer': 'Mauszeiger',
  'Native Helper': 'Native Helper',
  'Off by default: clicking a selected clip keeps it selected. Enable to deselect it instead.':
    'Standardmäßig aus: Ein Klick auf einen ausgewählten Clip lässt ihn ausgewählt. Eingeschaltet wählt der Klick ihn ab.',
  'Payment confirmed': 'Zahlung bestätigt',
  'Performance': 'Leistung',
  'Preferences': 'Einstellungen',
  'Preview Resolution': 'Auflösung der Vorschau',
  'Project changes save continuously. Ctrl+S waits for all accepted changes and workspace data to finish saving. Named versions are managed in History.':
    'Änderungen am Projekt werden laufend gespeichert. Strg+S wartet, bis alle Änderungen und die Daten des Arbeitsbereichs gespeichert sind. Benannte Versionen verwaltest du im Verlauf.',
  'Project storage': 'Projektspeicher',
  'Quarter (25%)': 'Viertel (25 %)',
  'Recent key presses, clicks, drags, and wheel gestures appear near the bottom-left of the app.':
    'Die letzten Tastendrücke, Klicks, Ziehbewegungen und Scrollgesten erscheinen unten links im Editor.',
  'Requires page reload to take effect.': 'Wirkt erst nach dem Neuladen der Seite.',
  'Saving the project, then reloading…': 'Projekt wird gespeichert, danach lädt der Editor neu …',
  'Shortcuts': 'Tastenkürzel',
  'Show shortcuts and mouse clicks': 'Tastenkürzel und Mausklicks anzeigen',
  'Switches to H/V Mobile below 900 px. Detected mobile devices always use Mobile; your previous desktop layout returns when the mobile condition ends.':
    'Wechselt unter 900 px zu H/V Mobil. Erkannte Mobilgeräte verwenden immer Mobil; dein vorheriges Desktop-Layout kehrt zurück, sobald wieder genug Platz ist.',
  'Thank you!': 'Danke schön!',
  'The browser does not let this page store settings, so the language cannot be changed.':
    'Der Browser lässt diese Seite keine Einstellungen speichern, deshalb kann die Sprache nicht gewechselt werden.',
  'The texts of the chosen language could not be loaded, so English is shown: {reason}':
    'Die Texte der gewählten Sprache konnten nicht geladen werden, deshalb wird Englisch gezeigt: {reason}',
  'Transparency grid is per-tab. Toggle it using the checkerboard button in each preview panel.':
    'Das Transparenzraster gilt je Tab. Schalte es mit dem Schachbrett-Knopf im jeweiligen Vorschaufenster um.',
  "When importing clips, copy them to the project's Raw folder for easier relinking.":
    'Kopiert Clips beim Import in den Ordner „Raw“ des Projekts, damit sie sich später leichter wiederfinden lassen.',
  'Your AI credits are ready. Thanks for supporting MasterSelects.':
    'Deine KI-Credits sind bereit. Danke, dass du MasterSelects unterstützt.',
  'Zoom Anchor': 'Zoom-Anker',
};
