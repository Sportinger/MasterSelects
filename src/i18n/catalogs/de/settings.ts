import type { Catalog } from '../../catalog';

/** The Preferences dialog. */
export const settings: Catalog = {
  'Preferences': 'Einstellungen',
  'General': 'Allgemein',
  'Import': 'Import',
  'MIDI': 'MIDI',
  'Shortcuts': 'Tastenkürzel',
  'Appearance': 'Darstellung',
  'Audio': 'Audio',
  'Transcription': 'Transkription',
  'Native Helper': 'Native Helper',
  'Integrations': 'Integrationen',

  'Language': 'Sprache',
  'Language of the interface': 'Sprache der Oberfläche',
  'Automatic (language of the browser)': 'Automatisch (Sprache des Browsers)',
  'A change saves the project and reloads the editor. Texts without a translation stay English.':
    'Ein Wechsel speichert das Projekt und lädt den Editor neu. Texte ohne Übersetzung bleiben englisch.',
  'Saving the project, then reloading…': 'Projekt wird gespeichert, danach lädt der Editor neu …',
  'An export is running. Change the language when it has finished.':
    'Ein Export läuft. Wechsle die Sprache, wenn er fertig ist.',
  'The browser does not let this page store settings, so the language cannot be changed.':
    'Der Browser lässt diese Seite keine Einstellungen speichern, deshalb kann die Sprache nicht gewechselt werden.',
  'The texts of the chosen language could not be loaded, so English is shown: {reason}':
    'Die Texte der gewählten Sprache konnten nicht geladen werden, deshalb wird Englisch gezeigt: {reason}',

  'Copy media to project folder': 'Medien in den Projektordner kopieren',
  "When importing clips, copy them to the project's Raw folder for easier relinking.":
    'Kopiert Clips beim Import in den Ordner „Raw“ des Projekts, damit sie sich später leichter wiederfinden lassen.',
  'Project storage': 'Projektspeicher',
  'Project changes save continuously. Ctrl+S waits for all accepted changes and workspace data to finish saving. Named versions are managed in History.':
    'Änderungen am Projekt werden laufend gespeichert. Strg+S wartet, bis alle Änderungen und die Daten des Arbeitsbereichs gespeichert sind. Benannte Versionen verwaltest du im Verlauf.',
  'Timeline': 'Timeline',
  'Zoom Anchor': 'Zoom-Anker',
  'Mouse Pointer': 'Mauszeiger',
  'Playhead': 'Abspielkopf',
  'Controls whether Ctrl/Alt+scroll zooms toward the cursor or the playhead.':
    'Legt fest, ob Strg/Alt+Scrollen auf den Mauszeiger oder auf den Abspielkopf zoomt.',
  'Deselect selected clips on repeat click': 'Ausgewählte Clips bei erneutem Klick abwählen',
  'Off by default: clicking a selected clip keeps it selected. Enable to deselect it instead.':
    'Standardmäßig aus: Ein Klick auf einen ausgewählten Clip lässt ihn ausgewählt. Eingeschaltet wählt der Klick ihn ab.',
  'Layout': 'Layout',
  'Automatically use Mobile layout when space is limited': 'Bei wenig Platz automatisch das Mobil-Layout verwenden',
  'Switches to H/V Mobile below 900 px. Detected mobile devices always use Mobile; your previous desktop layout returns when the mobile condition ends.':
    'Wechselt unter 900 px zu H/V Mobil. Erkannte Mobilgeräte verwenden immer Mobil; dein vorheriges Desktop-Layout kehrt zurück, sobald wieder genug Platz ist.',
  'Input Display': 'Eingabeanzeige',
  'Show shortcuts and mouse clicks': 'Tastenkürzel und Mausklicks anzeigen',
  'Recent key presses, clicks, drags, and wheel gestures appear near the bottom-left of the app.':
    'Die letzten Tastendrücke, Klicks, Ziehbewegungen und Scrollgesten erscheinen unten links im Editor.',
  'Size': 'Größe',
  'Preview': 'Vorschau',
  'Preview Resolution': 'Auflösung der Vorschau',
  'Full (100%)': 'Voll (100 %)',
  'Half (50%)': 'Halb (50 %)',
  'Quarter (25%)': 'Viertel (25 %)',
  'Lower resolution improves playback performance.': 'Eine niedrigere Auflösung macht die Wiedergabe flüssiger.',
  'Transparency grid is per-tab. Toggle it using the checkerboard button in each preview panel.':
    'Das Transparenzraster gilt je Tab. Schalte es mit dem Schachbrett-Knopf im jeweiligen Vorschaufenster um.',
  'Performance': 'Leistung',
  'GPU Power Preference': 'Bevorzugte Grafikkarte',
  'High Performance (Discrete GPU)': 'Hohe Leistung (eigene Grafikkarte)',
  'Low Power (Integrated GPU)': 'Stromsparend (eingebaute Grafik)',
  'Requires page reload to take effect.': 'Wirkt erst nach dem Neuladen der Seite.',
};
