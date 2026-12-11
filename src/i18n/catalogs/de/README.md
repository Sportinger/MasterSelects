# Deutsch: Stil und feste Begriffe

Für alle, die deutsche Texte der Oberfläche schreiben oder ändern. Die Regeln des Sprachsystems stehen in
`docs/Features/Languages.md`.

## Stil

- **Du**, nie „Sie“. Keine Ausrufezeichen, außer das Englische hat eines.
- **Kurz wie das Englische.** Die Oberfläche ist für die englische Länge gebaut; ein Text, der deutlich länger wird,
  wird abgeschnitten oder schiebt seine Nachbarn weg. Knöpfe, Menüpunkte, Tabs und Beschriftungen sind ein bis drei
  Wörter. Lieber das kürzere übliche Wort als eine genaue Umschreibung, Füllwörter weglassen, im Notfall eine
  eindeutige Abkürzung. `node scripts/i18n.mjs long de [ordner]` listet die Texte über der Grenze (bis 24 Zeichen
  englisch: 1,35-fach plus 3 Zeichen; darüber: 1,3-fach). Tooltips und Hinweissätze dürfen länger sein.
- **Knöpfe und Menüpunkte im Infinitiv:** „Speichern“, „Clip teilen“, „Als MP4 exportieren“. Überschriften und
  Namen als Hauptwort: „Einstellungen“, „Vorschau“.
- **Alltagssprache für Videoleute**, keine Behördensprache und kein Entwicklerdeutsch. Sätze im Präsens.
- **Zeichen:** „…“ als ein Zeichen, Anführungszeichen „so“, Gedankenstrich – mit Leerzeichen, geschütztes Leerzeichen
  ist nicht nötig. Zahl und Einheit mit Leerzeichen („50 %“, „12 px“, „3 s“). Tasten heißen wie auf der deutschen
  Tastatur: Strg, Umschalt, Alt, Entf, Eingabe, Leertaste, Esc, Tab.
- **Platzhalter** `{name}` unverändert übernehmen, an die Stelle, wo sie im deutschen Satz hingehören.
- **Mehrzahl:** ein Eintrag mit `{ one: '…', other: '…' }`.
- **Nicht übersetzen:** MasterSelects, FlashBoard, Native Helper, Namen von Formaten, Codecs und Standards (MP4, HAP,
  ProRes, MIDI, OSC, WebGPU), Namen anderer Programme, Dateiendungen, Tastennamen wie Alt und Esc, Einheiten.
  Ein solcher Text bekommt trotzdem einen Eintrag mit demselben Wort, damit er als erledigt gilt.
- **Effekt- und Übergangsnamen** werden übersetzt, wenn es ein übliches deutsches Wort gibt („Gaussian Blur“ →
  „Gaußscher Weichzeichner“, „Dip to Black“ → „Abblenden auf Schwarz“); Eigennamen bleiben („Slit Scan“, „Datamosh“).
- Im Zweifel so, wie DaVinci Resolve und Premiere Pro es auf Deutsch nennen.

## Feste Begriffe

Ein Begriff heißt überall gleich. Neue Festlegungen kommen in diese Tabelle.

| English | Deutsch |
|---|---|
| Clip | Clip |
| Track | Spur |
| Timeline | Timeline |
| Playhead | Abspielkopf |
| Composition | Komposition |
| Nested composition | Verschachtelte Komposition |
| Layer | Ebene |
| Keyframe | Keyframe |
| Effect | Effekt |
| Transition | Übergang |
| Mask | Maske |
| Feather | Weiche Kante |
| Preview | Vorschau |
| Export (noun / verb) | Export / Exportieren |
| Render | Rendern |
| Media | Medien |
| Project | Projekt |
| Folder | Ordner |
| File | Datei |
| Settings, Preferences | Einstellungen |
| Properties | Eigenschaften |
| Transform | Transformation |
| Position / Scale / Rotation | Position / Skalierung / Drehung |
| Anchor point | Ankerpunkt |
| Opacity | Deckkraft |
| Blend mode | Mischmodus |
| Speed | Geschwindigkeit |
| Trim | Trimmen |
| Split | Teilen |
| Cut / Copy / Paste / Duplicate | Ausschneiden / Kopieren / Einfügen / Duplizieren |
| Delete / Remove | Löschen / Entfernen |
| Ripple delete | Löschen und Lücke schließen |
| Snap, Snapping | Einrasten |
| Marker | Marker |
| In point / Out point | In-Punkt / Out-Punkt |
| Loop | Schleife |
| Mute / Solo | Stumm / Solo |
| Volume | Lautstärke |
| Waveform | Wellenform |
| Frame | Frame |
| Frame rate | Bildrate |
| Resolution | Auflösung |
| Aspect ratio | Seitenverhältnis |
| Node | Node |
| Node graph | Node-Graph |
| Preset | Preset |
| Undo / Redo | Rückgängig / Wiederholen |
| Save / Open / Close | Speichern / Öffnen / Schließen |
| Rename | Umbenennen |
| Apply / Reset | Anwenden / Zurücksetzen |
| Cancel / OK / Done | Abbrechen / OK / Fertig |
| On / Off | An / Aus |
| Enable / Disable | Einschalten / Ausschalten |
| Show / Hide | Einblenden / Ausblenden |
| Add | Hinzufügen |
| Select / Selection | Auswählen / Auswahl |
| Sign in / Sign out | Anmelden / Abmelden |
| Account | Konto |
| Credits | Credits |
| Plan | Plan |
| Share | Teilen |
| Upload / Download | Hochladen / Herunterladen |
| Assistant | Assistent |
| Prompt | Prompt |
| Transcript / Transcription | Transkript / Transkription |
| Captions | Untertitel |
| Font | Schrift |
| Stroke / Fill / Shadow | Kontur / Füllung / Schatten |
| Color | Farbe |
| Camera | Kamera |
| Gaussian splat | Gaussian Splat |
| Shortcut | Tastenkürzel |
| Panel | Panel |
| Tab | Tab |
| Layout | Layout |
| Tool | Werkzeug |
| Audio | Audio |
| Video | Video |
| Image | Bild |
| Text | Text |
| Solid | Farbfläche |
| Adjustment layer | Einstellungsebene |
| Background | Hintergrund |
| Proxy | Proxy |
| Cache | Cache |
| Stage / Output | Bühne / Ausgabe |
| Live | Live |
