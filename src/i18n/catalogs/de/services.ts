import type { Catalog } from '../../catalog';

/** Messages and names from the services. Which file a text stands in and the order come from `node scripts/i18n.mjs arrange`; edit the translations. */
export const servicesTexts: Catalog = {
  '“{expected}” expects {expectedSeconds} seconds, but “{file}” contains {seconds} seconds. Choose the original media file.':
    '„{expected}“ erwartet {expectedSeconds} Sekunden, aber „{file}“ enthält {seconds} Sekunden. Wähle die Original-Mediendatei.',
  '“{file}” does not match the saved fingerprint for “{expected}”. Relink the original media.':
    '„{file}“ passt nicht zum gespeicherten Fingerabdruck von „{expected}“. Verknüpfe die Originalmedien neu.',
  '“{file}” has a different file size from “{expected}”. Relink the original media.':
    '„{file}“ hat eine andere Dateigröße als „{expected}“. Verknüpfe die Originalmedien neu.',
  '“{file}” is empty. Choose the original media file.': '„{file}“ ist leer. Wähle die Original-Mediendatei.',
  '“{label}” was not applied': '„{label}“ wurde nicht übernommen',
  '"{name}" is decoded in software for proxies and scene-cut scans, which takes longer and uses more CPU. Enable VA-API video decoding in Chrome if your GPU supports this codec, or use Chrome on Windows or macOS.':
    '„{name}“ wird für Proxys und Szenenschnitt-Suche in Software decodiert; das dauert länger und braucht mehr CPU. Schalte in Chrome die VA-API-Videodecodierung ein, wenn deine GPU diesen Codec kann, oder nutze Chrome unter Windows oder macOS.',
  '"{name}" is decoded in software instead, so playback and export are slower. For smooth editing, convert it to H.264, or use Chrome on Windows or macOS.':
    '„{name}“ wird stattdessen in Software decodiert, daher sind Wiedergabe und Export langsamer. Für flüssiges Schneiden wandle es in H.264 um oder nutze Chrome unter Windows oder macOS.',
  '"{name}" is decoded in software on {threads} CPU threads instead, which needs more CPU than hardware decoding. If playback stutters, convert it to H.264, or use Chrome on Windows or macOS.':
    '„{name}“ wird stattdessen in Software auf {threads} CPU-Threads decodiert, das braucht mehr CPU als Hardware-Decodierung. Ruckelt die Wiedergabe, wandle es in H.264 um oder nutze Chrome unter Windows oder macOS.',
  '“{name}” is incomplete and paused: {reason}': '„{name}“ ist unvollständig und pausiert: {reason}',
  '"{picked}" is not the folder of "{name}". Click "{name}" again and choose its project folder.':
    '„{picked}“ ist nicht der Ordner von „{name}“. Klicke noch einmal auf „{name}“ und wähle seinen Projektordner.',
  '{action} misses {target} by {pixels} px.': '{action} verfehlt {target} um {pixels} px.',
  '{control} {from} → {to} ({look} range).': '{control} {from} → {to} (Bereich von {look}).',
  '{control} keyframes brought into {min}–{max}.': 'Keyframes von {control} auf {min}–{max} gebracht.',
  '{controls} keep their keyframes for a switch back; {look} has no {controls}.':
    '{controls} behalten ihre Keyframes für den Rückwechsel; {look} hat kein {controls}.',
  '{controls} keeps its keyframes for a switch back; {look} has no {controls}.':
    '{controls} behält die Keyframes für den Rückwechsel; {look} hat kein {controls}.',
  '{controls} stay driven by their nodes.': '{controls} werden weiter von ihren Nodes gesteuert.',
  '{controls} stays driven by its node.': '{controls} wird weiter von seinem Node gesteuert.',
  '{count} clip moves.': { one: '{count} Clip-Verschiebung.', other: '{count} Clip-Verschiebungen.' },
  '{count} enabled send on track "{track}" will be rendered into the master mix as send return audio.':
    '{count} aktiver Send auf Spur „{track}“ wird als Send-Return in den Master-Mix gerendert.',
  '{count} enabled sends on track "{track}" will be rendered into the master mix as send return audio.':
    '{count} aktive Sends auf Spur „{track}“ werden als Send-Return in den Master-Mix gerendert.',
  '{count} files · {size} left': { one: '{count} Datei · {size} übrig', other: '{count} Dateien · {size} übrig' },
  '{count} frames tracked · Coverage stopped: {reasons}':
    { one: '{count} Frame getrackt · Abdeckung gestoppt: {reasons}', other: '{count} Frames getrackt · Abdeckung gestoppt: {reasons}' },
  '{count} frames tracked · Stabilization and protection ready':
    { one: '{count} Frame getrackt · Stabilisierung und Schutz bereit', other: '{count} Frames getrackt · Stabilisierung und Schutz bereit' },
  '{count} guided substeps': { one: '{count} geführter Teilschritt', other: '{count} geführte Teilschritte' },
  '{count} media wait to open.':
    { one: '{count} Medium wartet aufs Öffnen.', other: '{count} Medien warten aufs Öffnen.' },
  '{count} project files converted': '{count} Projektdateien umgewandelt',
  '{count} registered views · binary COLMAP model': '{count} registrierte Ansichten · binäres COLMAP-Modell',
  '{count} registered views · text COLMAP model': '{count} registrierte Ansichten · COLMAP-Textmodell',
  '{count} resolved clip moves.':
    { one: '{count} aufgelöste Verschiebung.', other: '{count} aufgelöste Verschiebungen.' },
  '{count} saved items recovered': '{count} Einträge wiederhergestellt',
  '{detected}/{total} frames with face · 478 points': '{detected}/{total} Frames mit Gesicht · 478 Punkte',
  '{first} and {second} overlap by {seconds} s.': '{first} und {second} überlappen um {seconds} s.',
  '{hours} h ago': 'vor {hours} Std.',
  '{items} and {last}': '{items} und {last}',
  '{joint} turns {degrees}° in one frame.': '{joint} dreht sich in einem Frame um {degrees}°.',
  '{label} is not possible': '{label} ist nicht möglich',
  '{label} kept newer changes of others': '{label} hat neuere Änderungen anderer behalten',
  '{look} {control}': '{look} {control}',
  '{look} has no {from}: {to} start at their defaults (Undo brings back {from} and their keyframes).':
    '{look} hat kein {from}: {to} starten beim Standardwert (Rückgängig holt {from} und die Keyframes zurück).',
  '{look} has no {from}: {to} start at their defaults (Undo brings back {from}).':
    '{look} hat kein {from}: {to} starten beim Standardwert (Rückgängig holt {from} zurück).',
  '{look} has no {from}: {to} starts at its default (Undo brings back {from} and its keyframes).':
    '{look} hat kein {from}: {to} startet beim Standardwert (Rückgängig holt {from} und die Keyframes zurück).',
  '{look} has no {from}: {to} starts at its default (Undo brings back {from}).':
    '{look} hat kein {from}: {to} startet beim Standardwert (Rückgängig holt {from} zurück).',
  '{marker} at {time}': '{marker} bei {time}',
  '{minutes} min ago': 'vor {minutes} Min.',
  '{name} (not analyzed)': '{name} (nicht analysiert)',
  '{name} (processed)': '{name} (bearbeitet)',
  '{name} (source)': '{name} (Quelle)',
  '{name} changed a value you had just set': '{name} hat deinen neuen Wert geändert',
  '{name} is much like {other}: they may not be told apart.':
    '{name} ähnelt {other} stark: Sie sind eventuell nicht unterscheidbar.',
  '{name} needs {size} MB, and the browser has only {free} MB left. Free some space on this device, or relink the file here.':
    '{name} braucht {size} MB, und der Browser hat nur noch {free} MB frei. Mach auf diesem Gerät Platz oder verknüpfe die Datei hier neu.',
  '{name} works now but is gone after a reload: the browser storage is full.':
    '{name} funktioniert jetzt, ist nach dem Neuladen aber weg: Der Browser-Speicher ist voll.',
  '{name}: playing': '{name}: spielt',
  '{name}: position': '{name}: Position',
  '{name}: sequences stay on the devices': '{name}: Sequenzen bleiben auf den Geräten',
  '{name}’s assistant': 'Assistent von {name}',
  '{name}’s assistant changed a value you had just set': 'Der Assistent von {name} hat deinen neuen Wert geändert',
  '{name}’s computer': 'Computer von {name}',
  '{preset} is not a preset of {effect}.': '{preset} ist kein Preset von {effect}.',
  '{problem} {count} more files have a problem.':
    { one: '{problem} {count} weitere Datei hat ein Problem.', other: '{problem} {count} weitere Dateien haben ein Problem.' },
  '{reason}The project stays at its newest version.': '{reason}Das Projekt bleibt auf seiner neuesten Version.',
  '{style} is not a style of {effect}.': '{style} ist kein Stil von {effect}.',
  '{target}s target / {actual}s actual': 'Soll {target} s / Ist {actual} s',
  '{up} of {count} originals in the cloud':
    { one: '{up} von {count} Original in der Cloud', other: '{up} von {count} Originalen in der Cloud' },
  '⚠ Node stream: {count} steps failed.':
    { one: '⚠ Node-Stream: {count} Schritt fehlgeschlagen.', other: '⚠ Node-Stream: {count} Schritte fehlgeschlagen.' },
  '⚠ Scene stream: {count} steps failed. The agent did not get to check the errors; please check the scene and run it again.':
    { one: '⚠ Szene-Stream: {count} Schritt fehlgeschlagen. Der Agent hat die Fehler nicht mehr geprüft; bitte die Szene kontrollieren und neu ausführen.', other: '⚠ Szene-Stream: {count} Schritte fehlgeschlagen. Der Agent hat die Fehler nicht mehr geprüft; bitte die Szene kontrollieren und neu ausführen.' },
  '1080p, audio or multi-shot': '1080p, Audio oder Multi-Shot',
  '1080p, no audio': '1080p, ohne Audio',
  '1K chars': '1.000 Zeichen',
  '1K image': '1K-Bild',
  '2K image': '2K-Bild',
  '3D cable geometry is too large; shorten the clip or use fewer segments.':
    'Die 3D-Kabelgeometrie ist zu groß; kürze den Clip oder nutze weniger Segmente.',
  '3D edit view': '3D-Ansicht',
  '3D layers': '3D-Ebenen',
  '3D Objects': '3D-Objekte',
  '4K image': '4K-Bild',
  '720p, audio or multi-shot': '720p, Audio oder Multi-Shot',
  '720p, no audio': '720p, ohne Audio',
  '720p, sound included': '720p, Ton inklusive',
  '8-second video, 720p': '8-Sekunden-Video, 720p',
  'a different project is open': 'ein anderes Projekt ist geöffnet',
  'a different project location is open': 'ein anderer Projektort ist geöffnet',
  'A live stream session is already active.': 'Es läuft bereits ein Livestream.',
  'A member or linked clip is already governed by another rule.':
    'Ein Mitglied oder verknüpfter Clip gehört schon zu einer anderen Regel.',
  'A preview of {name} could not be made at {time}. The other files continue.':
    'Eine Vorschau von {name} ließ sich bei {time} nicht erstellen. Die anderen Dateien laufen weiter.',
  'A requested source frame could not be decoded.': 'Ein angeforderter Quell-Frame ließ sich nicht dekodieren.',
  'A source frame could not be decoded; the previous track is kept.':
    'Ein Quell-Frame ließ sich nicht dekodieren; das bisherige Tracking bleibt.',
  'A source track for this range no longer exists.': 'Eine Quellspur dieses Bereichs gibt es nicht mehr.',
  'AAC audio is not available in this browser on Linux.':
    'AAC-Audio ist in diesem Browser unter Linux nicht verfügbar.',
  'Access was not allowed. Click again and choose "Allow".':
    'Zugriff wurde nicht erlaubt. Klicke erneut und wähle „Erlauben“.',
  'Action safe': 'Action-Safe',
  'Active content and external resources are removed from the original preview.':
    'Aktive Inhalte und externe Ressourcen sind aus der Originalvorschau entfernt.',
  'Add a foreground point on this frame before tracking.':
    'Setze vor dem Tracking einen Vordergrundpunkt auf diesem Frame.',
  'Add a YouTube API key in Settings > Integrations for in-panel results.':
    'Trag unter Einstellungen > Integrationen einen YouTube-API-Schlüssel ein, um Ergebnisse im Panel zu sehen.',
  'Add chord note': 'Akkordnote setzen',
  'Add measure': 'Takt hinzufügen',
  'Add note': 'Note setzen',
  'Add tie': 'Bogen setzen',
  'Added clip segment': 'Clip-Abschnitt hinzugefügt',
  'Adding depth video to Media': 'Tiefenvideo kommt in die Medien',
  'Adding stem WAV files to the media library.': 'Stem-WAV-Dateien werden zu den Medien hinzugefügt.',
  'Adjust clip in/out points.': 'In-/Out-Punkte des Clips anpassen.',
  'Adjust the outline so its edges do not cross.': 'Passe den Umriss an, sodass sich seine Kanten nicht kreuzen.',
  'Agent request': 'Agent-Anfrage',
  'AI analyzing video (this may take 1-2 minutes)...': 'KI analysiert das Video (kann 1–2 Minuten dauern) …',
  'AI: addMask': 'KI: addMask',
  'Allow access to “{folder}”, so the editor can check that the project is no longer there. Then try again.':
    'Erlaube den Zugriff auf „{folder}“, damit der Editor prüfen kann, dass das Projekt dort fehlt. Versuch es dann erneut.',
  'Allow access to its old folder, so the editor can check that the project is no longer there. Then try again.':
    'Erlaube den Zugriff auf seinen alten Ordner, damit der Editor prüfen kann, dass das Projekt dort fehlt. Versuch es dann erneut.',
  'Allow folder access asks once per folder.': '„Ordnerzugriff erlauben“ fragt einmal je Ordner.',
  'Allowing project folder access': 'Erlaube Projektordner-Zugriff',
  'Already in its place.': 'Liegt schon an seinem Platz.',
  'Already in the project folder.': 'Liegt schon im Projektordner.',
  'Also draw the axis that stands upright on the grid': 'Auch die Achse zeichnen, die senkrecht auf dem Raster steht',
  'An analysis of {size} MB is too large for the cloud': 'Eine Analyse mit {size} MB ist zu groß für die Cloud',
  'An earlier import of this archive into this folder did not finish. Import the .msproj archive again into a new project.':
    'Ein früherer Import dieses Archivs in diesen Ordner wurde nicht abgeschlossen. Importiere das .msproj-Archiv noch einmal in ein neues Projekt.',
  'An edge of the range could not be set.': 'Eine Grenze des Bereichs konnte nicht gesetzt werden.',
  'An export is running. Let it finish or cancel it, then switch editors.':
    'Ein Export läuft. Lass ihn fertig werden oder brich ihn ab und wechsle dann den Editor.',
  'An internal workflow field was invalid. Your selected story and all project media were preserved, so you can safely return to the review.':
    'Ein internes Feld war ungültig. Deine gewählte Geschichte und alle Projektmedien sind erhalten, du kannst gefahrlos zur Prüfung zurück.',
  'An interrupted write had damaged project.msrepo.json. Your edits are complete.':
    'Ein abgebrochenes Schreiben hatte project.msrepo.json beschädigt. Deine Änderungen sind vollständig.',
  'An undo in a shared project on version 3.6.9 could leave this entry behind. Nothing else was changed.':
    'Ein Rückgängig in einem geteilten Projekt unter Version 3.6.9 konnte diesen Eintrag zurücklassen. Sonst wurde nichts geändert.',
  'Analysis worker failed.': 'Analyse-Worker ausgefallen.',
  'Analyzing frequency bands': 'Frequenzbänder werden analysiert',
  'Analyzing phase correlation': 'Phasenkorrelation wird analysiert',
  'Analyzing spectral flux': 'Spektraler Fluss wird analysiert',
  'Analyzing spectrogram tile': 'Spektrogramm wird analysiert',
  'Analyzing waveform buckets': 'Wellenform wird analysiert',
  'Angle Sampling': 'Winkelabtastung',
  'Animated 3D transforms are not supported by face cables.':
    'Animierte 3D-Transformationen gehen mit Gesichtskabeln nicht.',
  'Animated 3D transforms are not supported.': 'Animierte 3D-Transformationen werden nicht unterstützt.',
  'Animatic exports run on this device only. Choose "This device" under Render on.':
    'Animatic-Exporte laufen nur auf diesem Gerät. Wähle „Dieses Gerät“ unter „Rendern auf“.',
  'Another device changed the passphrase meanwhile. Open the list again.':
    'Ein anderes Gerät hat das Schlüsselwort inzwischen geändert. Öffne die Liste neu.',
  'Another device or the cloud': 'Ein anderes Gerät oder die Cloud',
  'Another file appeared at the target meanwhile; nothing was copied.':
    'Am Ziel ist inzwischen eine andere Datei aufgetaucht; nichts wurde kopiert.',
  'Another file or folder dialog is still open. Close it, then click again.':
    'Es ist noch ein anderer Datei- oder Ordnerdialog offen. Schließe ihn und klicke dann erneut.',
  'Another precise face track is running.': 'Es läuft bereits ein präzises Gesichtstracking.',
  'Another project was opened meanwhile.': 'Inzwischen wurde ein anderes Projekt geöffnet.',
  'Another segmentation operation is still running.': 'Eine andere Segmentierung läuft noch.',
  'Another tab asked to take over editing, but this tab could not hand over: {reason}':
    'Ein anderer Tab wollte die Bearbeitung übernehmen, aber dieser Tab konnte sie nicht abgeben: {reason}',
  'Another tab is editing this project in the folder it was last edited in. Continue there, or use Save As to turn this folder into its own project.':
    'Ein anderer Tab bearbeitet dieses Projekt in dem Ordner, in dem es zuletzt bearbeitet wurde. Mach dort weiter oder mach diesen Ordner mit „Speichern unter“ zu einem eigenen Projekt.',
  'Another tab of this browser loads this 3D sequence. Reload this tab when it is there.':
    'Ein anderer Tab dieses Browsers lädt diese 3D-Sequenz. Lade diesen Tab neu, wenn sie da ist.',
  'Another tab started editing this project. Close the other tabs, then move it.':
    'Ein anderer Tab bearbeitet jetzt dieses Projekt. Schließe die anderen Tabs und verschiebe es dann.',
  'Another tab with a different editor version edits this project now. This tab is read-only; its last changes could not be saved.':
    'Ein Tab mit anderer Editor-Version bearbeitet jetzt dieses Projekt. Dieser Tab ist schreibgeschützt; seine letzten Änderungen ließen sich nicht speichern.',
  'Append Source at End': 'Quelle ans Ende',
  'Apply {transition} for {time}.': '{transition} für {time} anwenden.',
  'Apply camera-solve stabilization': 'Stabilisierung per Kamera-Solve anwenden',
  'Apply timeline edit.': 'Timeline-Bearbeitung anwenden.',
  'Apply Transition': 'Übergang anwenden',
  'Apply tuplet': 'Tole anwenden',
  'Applying K-weighting': 'K-Gewichtung wird angewendet',
  'Applying speaker separation...': 'Sprecher werden getrennt …',
  'Applying the requested edit.': 'Bearbeitung wird angewendet.',
  'Arm at least one audio track before recording.': 'Mach vor der Aufnahme eine Audiospur scharf.',
  'Asking the other computer': 'Frage den anderen Computer',
  'Attack strength': 'Anschlagstärke',
  'Audio edit preview failed': 'Vorschau fehlgeschlagen',
  'Audio input capture is not available in this browser.': 'Dieser Browser kann keinen Audioeingang aufnehmen.',
  'Audio mixing is not available in this browser.': 'Audiomischung ist in diesem Browser nicht verfügbar.',
  'Audio recording could not start.': 'Die Audioaufnahme konnte nicht starten.',
  'Audio recording failed.': 'Audioaufnahme fehlgeschlagen.',
  'Audio recording is already active.': 'Die Audioaufnahme läuft bereits.',
  'Audio repair preview failed': 'Reparaturvorschau fehlgeschlagen',
  'Audio too large, splitting...': 'Audio zu groß, wird geteilt …',
  'Auto background': 'Auto-Hintergrund',
  'Auto does not support this request yet.': 'Auto unterstützt diese Anfrage noch nicht.',
  'Auto is the only supported general editing profile.':
    'Auto ist das einzige unterstützte allgemeine Bearbeitungsprofil.',
  'Auto Orient': 'Auto-Ausrichtung',
  'Automatic cut de-click': 'Auto-Entklicken am Schnitt',
  'Background task': 'Hintergrundaufgabe',
  'Badges of 3D effectors': 'Marken der 3D-Effektoren',
  'Badges of 3D models': 'Marken der 3D-Modelle',
  'Badges of Gaussian splats': 'Marken der Gaussian Splats',
  'Badges of lights': 'Marken der Lichter',
  'Badges of null objects in 3D space': 'Marken der Null-Objekte im 3D-Raum',
  'Badges of pictures, video, text and other layers in 3D space':
    'Marken von Bildern, Videos, Text und anderen Ebenen im 3D-Raum',
  'Bake cables from an unparented frontal video without crop or 3D tilt. Camera and light clips remain freely editable.':
    'Backe Kabel aus einem frontalen Video ohne Parent, Zuschnitt oder 3D-Neigung. Kamera- und Licht-Clips bleiben frei bearbeitbar.',
  'Bake depth': 'Tiefe backen',
  'Bake face cables': 'Gesichtskabel backen',
  'Bake to update the 3D scene and depth. Camera and light changes are live.':
    'Backe, um 3D-Szene und Tiefe zu aktualisieren. Kamera- und Lichtänderungen wirken sofort.',
  'Baked curves edited': 'Gebackene Kurven bearbeitet',
  'Baked keys removed': 'Gebackene Keys entfernt',
  'Baking depth: {frame} / {count} frames': 'Tiefe wird gebacken: {frame} / {count} Frames',
  'Balanced - 48': 'Ausgewogen – 48',
  'Balanced - 720 / 1600 px': 'Ausgewogen – 720 / 1600 px',
  'Bank Left': 'Bank links',
  'Bank Right': 'Bank rechts',
  'Bar phase': 'Taktphase',
  'Bass and melody worker failed.': 'Bass-/Melodie-Worker ausgefallen.',
  'Bass note': 'Bassnote',
  'Bass strength': 'Bassstärke',
  'Beat phase': 'Beat-Phase',
  'Beat source changed or is missing. Refresh source before applying changes.':
    'Beat-Quelle geändert oder fehlt. Aktualisiere die Quelle, bevor du Änderungen anwendest.',
  'Beat source changed while loading. Try again.':
    'Beat-Quelle hat sich beim Laden geändert. Versuch es noch einmal.',
  'Beat worker failed.': 'Beat-Worker ausgefallen.',
  'Beat/onset analysis complete': 'Beat-/Onset-Analyse fertig',
  'Begin Fade': 'Blende beginnen',
  'Begin Keyframe Edit': 'Keyframes bearbeiten',
  'Begin keyframe edit for {count} keyframes.':
    { one: 'Bearbeitung von {count} Keyframe beginnen.', other: 'Bearbeitung von {count} Keyframes beginnen.' },
  'Begin left fade from {time}.': 'Linke Blende ab {time} beginnen.',
  'Begin right fade from {time}.': 'Rechte Blende ab {time} beginnen.',
  'Best Quality transcription complete.': 'Transkription in bester Qualität fertig.',
  'Best Quality transcription stopped.': 'Transkription in bester Qualität gestoppt.',
  'Best Quality: Deepgram + OpenAI': 'Beste Qualität: Deepgram + OpenAI',
  'Best Quality: Deepgram Text + OpenAI Speakers': 'Beste Qualität: Deepgram-Text + OpenAI-Sprecher',
  'Blade All Tracks Tool': 'Klinge alle Spuren',
  'Blade Tool': 'Klinge',
  'blade|Cut': 'Schnitt',
  'Body and badge of the scene camera': 'Körper und Marke der Szenenkamera',
  'Browser recovery is unavailable. Update your browser before creating or editing projects.':
    'Die Wiederherstellung im Browser fehlt. Aktualisiere deinen Browser, bevor du Projekte anlegst oder bearbeitest.',
  'Browser storage estimate failed. Long recording recovery may be less durable.':
    'Schätzung des Browserspeichers fehlgeschlagen. Die Wiederherstellung langer Aufnahmen ist womöglich weniger sicher.',
  'Browser storage estimate failed. Recording recovery remains enabled, but long takes may have less durable recovery.':
    'Der Browser-Speicher ließ sich nicht abschätzen. Die Aufnahmesicherung bleibt an, lange Takes sind aber eventuell weniger sicher wiederherstellbar.',
  'Browser storage estimate is unavailable. Long recording recovery may be less durable.':
    'Keine Schätzung des Browserspeichers verfügbar. Die Wiederherstellung langer Aufnahmen ist womöglich weniger sicher.',
  'Browser storage estimate is unavailable. Recording recovery remains enabled, but long takes may have less durable recovery.':
    'Der Browser-Speicher lässt sich nicht abschätzen. Die Aufnahmesicherung bleibt an, lange Takes sind aber eventuell weniger sicher wiederherstellbar.',
  "Browser storage is almost full: about {size} left. Saving fails once it is used up. Free space on this computer's disk or delete projects you no longer need from this browser, or use Save As to put this project into a folder.":
    'Der Browserspeicher ist fast voll: etwa {size} frei. Ist er aufgebraucht, schlägt das Speichern fehl. Schaffe Platz auf der Festplatte, lösche nicht mehr benötigte Projekte aus diesem Browser oder lege das Projekt mit „Speichern unter“ in einen Ordner.',
  'browser storage is full': 'der Browserspeicher ist voll',
  "Browser storage is full, so your latest changes are not saved. They are still in this tab. Free space on this computer's disk or delete projects you no longer need from this browser, then click to save again. Save As puts the project into a folder instead.":
    'Der Browserspeicher ist voll, deine letzten Änderungen sind nicht gespeichert. Sie sind noch in diesem Tab. Schaffe Platz auf der Festplatte oder lösche nicht mehr benötigte Projekte aus diesem Browser und klicke dann, um erneut zu speichern. „Speichern unter“ legt das Projekt stattdessen in einen Ordner.',
  'Browser storage is nearly full ({available} available). Long recording recovery may stop early.':
    'Der Browser-Speicher ist fast voll ({available} frei). Die Sicherung langer Aufnahmen kann früher enden.',
  'Browser storage may be too low for a long recording.':
    'Der Browserspeicher reicht womöglich nicht für eine lange Aufnahme.',
  'Browser storage quota is unavailable. Long recording recovery may be less durable.':
    'Kein Speicherkontingent des Browsers verfügbar. Die Wiederherstellung langer Aufnahmen ist womöglich weniger sicher.',
  'Browser storage quota is unavailable. Recording recovery remains enabled, but long takes may have less durable recovery.':
    'Das Speicherkontingent des Browsers ist unbekannt. Die Aufnahmesicherung bleibt an, lange Takes sind aber eventuell weniger sicher wiederherstellbar.',
  'Brush training was cancelled.': 'Brush-Training wurde abgebrochen.',
  'Brush training worker failed.': 'Brush-Trainings-Worker fehlgeschlagen.',
  'Building timeline and preview': 'Baue Timeline und Vorschau auf',
  'Cable connections cannot form a cycle.': 'Kabelverbindungen dürfen keinen Kreis bilden.',
  'Cable IDs must be unique.': 'Kabel-IDs müssen eindeutig sein.',
  'Cable rendering': 'Kabel-Rendering',
  'Cache unavailable; model kept for this session': 'Kein Cache; Modell bleibt für diese Sitzung',
  'Cached stem model could not be read. Loading directly in the worker.':
    'Stem-Modell im Cache unlesbar. Es wird direkt im Worker geladen.',
  'Camera capture is unavailable in this browser.': 'Kameraaufnahme ist in diesem Browser nicht verfügbar.',
  'Camera frustum': 'Sichtkegel',
  'Camera Height': 'Kamerahöhe',
  'Camera navigation': 'Kameranavigation',
  'Camera solve is memory-only: {error}': 'Kamera-Solve nur im Speicher: {error}',
  'Camera Width': 'Kamerabreite',
  'Cancel Fade': 'Blende abbrechen',
  'Cancel Keyframe Edit': 'Keyframe-Bearb. abbrechen',
  'Cancel keyframe edit and discard {count} keyframes.':
    { one: 'Keyframe-Bearbeitung abbrechen und {count} Keyframe verwerfen.', other: 'Keyframe-Bearbeitung abbrechen und {count} Keyframes verwerfen.' },
  'Cancel left fade edit.': 'Linke Blende abbrechen.',
  'Cancel right fade edit.': 'Rechte Blende abbrechen.',
  'Cancellation requested. Provider processing and billing may continue.':
    'Abbruch angefordert. Der Anbieter kann weiterrechnen und weiter abrechnen.',
  'Cancelled; previous result kept.': 'Abgebrochen; vorheriges Ergebnis bleibt.',
  'Canvas': 'Bild',
  'Canvas frame extraction is unavailable.': 'Frame-Entnahme per Canvas ist nicht verfügbar.',
  'Capturing the current preview frame.': 'Aktueller Vorschau-Frame wird aufgenommen.',
  'Casts Shadows': 'Wirft Schatten',
  'Catch up with the shared project': 'Geteiltes Projekt nachholen',
  'Center cross': 'Mittelkreuz',
  'Center point': 'Mittelpunkt',
  'Change effect style': 'Effektstil ändern',
  'Check mono compatibility': 'Monokompatibilität prüfen',
  'Checkerboard in this mode, while the transparency grid is on for this preview':
    'Schachbrett in diesem Modus, solange das Transparenzraster dieser Vorschau an ist',
  'Checking cached depth model': 'Tiefenmodell im Cache prüfen',
  'Checking GPU…': 'GPU wird geprüft …',
  'Checking missing media': 'Prüfe fehlende Medien',
  'Checking the project folder': 'Prüfe den Projektordner',
  'Checking WebGPU training support.': 'WebGPU-Trainingsunterstützung wird geprüft.',
  'Chin': 'Kinn',
  'Choose 1–{max} cables.': 'Wähle 1–{max} Kabel.',
  'Choose a baked depth video belonging to this source.': 'Wähle ein gebackenes Tiefenvideo dieser Quelle.',
  'Choose a browser-decodable video file.': 'Wähle eine Videodatei, die der Browser dekodieren kann.',
  'Choose a capture source before recording.': 'Wähle vor der Aufnahme eine Quelle.',
  'Choose a COLMAP dataset ZIP.': 'Wähle eine COLMAP-Datensatz-ZIP.',
  'Choose a depth range of up to 120 seconds and 10, 15 or 30 fps.':
    'Wähle einen Tiefenbereich bis 120 Sekunden und 10, 15 oder 30 fps.',
  'Choose a GPT Image 2.5 Edit model and use at most 16 reference images.':
    'Wähle ein GPT-Image-2.5-Edit-Modell und höchstens 16 Referenzbilder.',
  'Choose a JPEG, PNG, WebP or AVIF image.': 'Wähle ein JPEG-, PNG-, WebP- oder AVIF-Bild.',
  'Choose a MasterSelects project archive (.msproj file).': 'Wähle ein MasterSelects-Projektarchiv (.msproj-Datei).',
  'Choose a MasterSelects terrain bundle (.msterrain.json).':
    'Wähle ein MasterSelects-Geländepaket (.msterrain.json).',
  'Choose a nonempty selection of distinct clips.': 'Wähle eine nicht leere Auswahl verschiedener Clips.',
  'Choose a position outside the marked range.': 'Wähle eine Position außerhalb des markierten Bereichs.',
  'Choose a positive frame resolution.': 'Wähle eine positive Frame-Auflösung.',
  'Choose an audio source.': 'Wähle eine Audioquelle.',
  'Choose an ElevenLabs voice before generating speech.': 'Wähle eine ElevenLabs-Stimme, bevor du Sprache erzeugst.',
  'Choose an empty folder for the converted project': 'Wähle einen leeren Ordner für das umgewandelte Projekt',
  'Choose four non-crossing surface corners before solving.':
    'Wähle vor dem Lösen vier Flächenecken, die sich nicht kreuzen.',
  'Choose H.264, VP9 or AV1 instead (the FFmpeg export has no H.265 either), or use Chrome on Windows or macOS.':
    'Wähle stattdessen H.264, VP9 oder AV1 (der FFmpeg-Export hat auch kein H.265) oder nutze Chrome unter Windows oder macOS.',
  'Choose media source': 'Medienquelle wählen',
  'Choose stabilization Off before tracking a new source selection.':
    'Stell die Stabilisierung auf Aus, bevor du eine neue Quellauswahl trackst.',
  'Choose the folder above the project folder, not the project folder itself.':
    'Wähle den Ordner über dem Projektordner, nicht den Projektordner selbst.',
  'Choose tracking for this source video.': 'Wähle ein Tracking für dieses Quellvideo.',
  'Choose two different anchors.': 'Wähle zwei verschiedene Anker.',
  'Choose up to eight source seconds covered by the depth video.':
    'Wähle bis zu acht Quellsekunden, die das Tiefenvideo abdeckt.',
  'Choose where to save your project': 'Wähle, wo dein Projekt gespeichert wird',
  'Choosing the folder of "{name}" was cancelled.': 'Die Auswahl des Ordners von „{name}“ wurde abgebrochen.',
  'Chroma {name}': 'Chroma {name}',
  'Chunk {chunk}/{total} · Deepgram and OpenAI running in parallel...':
    'Teil {chunk}/{total} · Deepgram und OpenAI laufen parallel …',
  'Claude needs folder access once': 'Claude braucht einmalig Ordnerzugriff',
  'Clear In/Out': 'In/Out löschen',
  'Clear notes': 'Noten leeren',
  'Clear Transition Preview': 'Übergangsvorschau löschen',
  'Clear transition preview after {reason}.': 'Übergangsvorschau nach {reason} löschen.',
  'Clearing the data of this website removes it. The project stays with the others.':
    'Wenn du die Daten dieser Website löschst, ist sie weg. Das Projekt bleibt bei den anderen.',
  'Click {target}': '{target} anklicken',
  'Click clip': 'Clip anklicken',
  'Click inside the object first, then Ctrl-click areas to exclude.':
    'Klicke zuerst ins Objekt, dann mit Strg-Klick auf auszuschließende Bereiche.',
  'Click the button and choose {folder}. Then the bridge can create projects and import media there.':
    'Klicke auf den Button und wähle {folder}. Danach kann die Bridge dort Projekte anlegen und Medien importieren.',
  'Clip "{name}" has no readable audio source': 'Clip „{name}“ hat keine lesbare Audioquelle',
  'Clip {clipId}': 'Clip {clipId}',
  'Clip analysis': 'Clip-Analyse',
  'Clip audio range ready': 'Audiobereich des Clips bereit',
  'Clip audio render complete': 'Clip-Audio gerendert',
  'Clip has no source audio available for stem separation.': 'Der Clip hat kein Quellaudio für die Stem-Trennung.',
  'Clip move failed.': 'Clip nicht verschoben.',
  'Clip name beside every 3D object': 'Clipname neben jedem 3D-Objekt',
  'Clip stem mix ready': 'Stem-Mix des Clips bereit',
  'Close all gaps on {count} tracks.':
    { one: 'Alle Lücken auf {count} Spur schließen.', other: 'Alle Lücken auf {count} Spuren schließen.' },
  'Close all timeline gaps.': 'Alle Timeline-Lücken schließen.',
  'Close gaps from {time} on {count} tracks.':
    { one: 'Lücken ab {time} auf {count} Spur schließen.', other: 'Lücken ab {time} auf {count} Spuren schließen.' },
  'Close Mask Path': 'Maskenpfad schließen',
  'Close timeline gaps from {time}.': 'Timeline-Lücken ab {time} schließen.',
  'Cloud prompt refinement returned an empty response.': 'Die Prompt-Verbesserung in der Cloud kam leer zurück.',
  'Cloud relay stream connection closed.': 'Stream-Verbindung zum Cloud-Relay geschlossen.',
  'Cloud relay stream connection is not open.': 'Stream-Verbindung zum Cloud-Relay ist nicht offen.',
  'Cloud relay unreachable.': 'Cloud-Relay nicht erreichbar.',
  'Cloud upload failed': 'Cloud-Upload fehlgeschlagen',
  'Cloud upload paused': 'Cloud-Upload pausiert',
  'Cloud upload refused': 'Cloud-Upload abgelehnt',
  'Codex Direct disconnected before completion.': 'Codex Direct wurde vor dem Ende getrennt.',
  'Codex Direct failed.': 'Codex Direct fehlgeschlagen.',
  'Codex Direct is unavailable. Start MasterSelects with npm run dev:full.':
    'Codex Direct ist nicht verfügbar. Starte MasterSelects mit npm run dev:full.',
  'Codex Direct returned no final message.': 'Codex Direct lieferte keine Schlussantwort.',
  'Codex disconnected during the node stream. Completed steps remain undoable.':
    'Codex wurde während des Node-Streams getrennt. Erledigte Schritte lassen sich weiter rückgängig machen.',
  'Collapse completed node graph': 'Fertigen Node-Graph einklappen',
  'Collecting observed surfaces · {index}/{count}': 'Beobachtete Flächen werden gesammelt · {index}/{count}',
  'Collecting was cancelled. Nothing is lost; run it again to continue.':
    'Sammeln abgebrochen. Nichts geht verloren; starte es erneut, um fortzufahren.',
  'COLMAP point count is invalid or too large for the browser.':
    'Die COLMAP-Punktzahl ist ungültig oder zu groß für den Browser.',
  'COLMAP points3D.bin contains an invalid observation track.':
    'COLMAP points3D.bin enthält einen ungültigen Beobachtungs-Track.',
  'COLMAP points3D.bin ended unexpectedly.': 'COLMAP points3D.bin endet unerwartet.',
  'COLMAP points3D.bin is truncated.': 'COLMAP points3D.bin ist abgeschnitten.',
  'Color windows': 'Farbfenster',
  'Colored roto mask and its points; clicks still select':
    'Farbige Roto-Maske und ihre Punkte; Klicks wählen weiter aus',
  'Colored SAM 2 mask and its points; clicks still select':
    'Farbige SAM-2-Maske und ihre Punkte; Klicks wählen weiter aus',
  'Commit {count} keyframe operations.':
    { one: '{count} Keyframe-Vorgang übernehmen.', other: '{count} Keyframe-Vorgänge übernehmen.' },
  'Commit Fade': 'Blende übernehmen',
  'Commit Keyframes': 'Keyframes übernehmen',
  'Commons import authorization could not be refreshed.':
    'Die Freigabe für den Commons-Import konnte nicht erneuert werden.',
  'Commons search failed ({status}).': 'Commons-Suche fehlgeschlagen ({status}).',
  'Composition feedback is unavailable in this browser.':
    'Kompositions-Feedback ist in diesem Browser nicht verfügbar.',
  'Composition feedback needs a 2D canvas fallback on this platform.':
    'Kompositions-Feedback braucht auf dieser Plattform eine 2D-Canvas-Ausweichlösung.',
  'Composition name, size, frame rate and timecode': 'Name, Größe, Bildrate und Timecode der Komposition',
  'Composition tempo map': 'Tempo-Map der Komposition',
  'Computing loudness curve': 'Lautheitskurve wird berechnet',
  'Confirm {clipId} selected': 'Auswahl von {clipId} prüfen',
  'Confirm {target}': '{target} prüfen',
  'Confirm {tool}': '{tool} prüfen',
  'Confirm batch': 'Stapel bestätigen',
  'Confirm effect change': 'Effektänderung prüfen',
  'Confirm keyframe': 'Keyframe prüfen',
  'Confirm mask change': 'Maskenänderung prüfen',
  'Confirm mask path keyframe': 'Maskenpfad-Keyframe prüfen',
  'Confirm media import': 'Medienimport prüfen',
  'Confirm playhead position': 'Abspielkopf prüfen',
  'Confirm timeline replay': 'Timeline-Wiedergabe prüfen',
  'Connect to clip position': 'Mit Clip-Position verbinden',
  'Connect to clip position and rotation': 'Mit Clip-Position und -Drehung verbinden',
  'Connect to limb joints': 'Mit Gliedmaßengelenken verbinden',
  'Connect to stick figure joints': 'Mit Strichfigur-Gelenken verbinden',
  'content differs': 'der Inhalt weicht ab',
  'Continue here': 'Hier weitermachen',
  'Convert Roto to clip mask': 'Roto in Clip-Maske umwandeln',
  'Converting old project files': 'Wandle alte Projektdateien um',
  'Copied; the original stays.': 'Kopiert; das Original bleibt.',
  'Copy local grade to remote': 'Grading lokal → remote',
  'Copy remote grade to local': 'Grading remote → lokal',
  'Could not create a scan thumbnail.': 'Scan-Vorschaubild konnte nicht erstellt werden.',
  'Could not create GPU transfer canvas.': 'GPU-Transfer-Canvas konnte nicht erstellt werden.',
  'Could not create object analysis canvas.': 'Canvas für die Objektanalyse konnte nicht erstellt werden.',
  'Could not create tracking canvas.': 'Tracking-Canvas konnte nicht erstellt werden.',
  'Could not download generated media from the provider. The media URL was unreachable or blocked; try again.':
    'Die erzeugten Medien ließen sich nicht vom Anbieter herunterladen. Die Medien-URL war nicht erreichbar oder blockiert; versuch es noch einmal.',
  'Could not encode a scan thumbnail.': 'Scan-Vorschaubild konnte nicht kodiert werden.',
  'Could not prepare {label} ({name}) for prompt refinement.':
    '{label} ({name}) ließ sich nicht für die Prompt-Verbesserung vorbereiten.',
  'Could not prepare audible audio for "{name}"': 'Hörbares Audio für „{name}“ konnte nicht vorbereitet werden',
  'Could not publish the training checkpoint.': 'Trainings-Checkpoint konnte nicht veröffentlicht werden.',
  'Could not read {name}.': '{name} konnte nicht gelesen werden.',
  'Could not read the dataset ZIP.': 'Datensatz-ZIP nicht lesbar.',
  'Could not remove an unused scan photo.': 'Ein unbenutztes Scan-Foto konnte nicht entfernt werden.',
  'Could not restore training: {error}': 'Training nicht wiederhergestellt: {error}',
  'Could not save scan photo: {name}': 'Scan-Foto nicht gespeichert: {name}',
  'Could not save the camera-solve dataset.': 'Kamera-Solve-Datensatz konnte nicht gespeichert werden.',
  'Could not save the camera-solve manifest.': 'Kamera-Solve-Manifest konnte nicht gespeichert werden.',
  'Could not save the scan source list. Retry saving before reloading.':
    'Die Liste der Scan-Quellen konnte nicht gespeichert werden. Speichere erneut, bevor du neu lädst.',
  'Could not save the trained splats.': 'Trainierte Splats nicht gespeichert.',
  'Could not save the training dataset.': 'Trainingsdatensatz nicht gespeichert.',
  'Could not verify the duration of “{file}” for “{expected}”. Choose the original media file.':
    'Die Dauer von „{file}“ für „{expected}“ ließ sich nicht prüfen. Wähle die Original-Mediendatei.',
  'Count X': 'Anzahl X',
  'Count Y': 'Anzahl Y',
  'Create 3D Scene cannot map a camera through a source clip that changes playback direction.':
    '„3D-Szene erstellen“ kann keine Kamera durch einen Quellclip führen, der die Abspielrichtung wechselt.',
  'Create 3D Scene requires a tracking asset and its source media.':
    '„3D-Szene erstellen“ braucht ein Tracking-Asset und seine Quellmedien.',
  'Create editable terrain HUD': 'Bearbeitbares Gelände-HUD erstellen',
  'Create Slit Scan protection': 'Slit-Scan-Schutz erstellen',
  'Create solved camera track': 'Spur mit gelöster Kamera erstellen',
  'Create subcomposition': 'Unterkomposition erstellen',
  'Create the editable sequence before reversing the source clip.':
    'Erstelle die bearbeitbare Sequenz, bevor du den Quellclip umkehrst.',
  'Create tracked object mask': 'Objektmaske aus Tracking',
  'Create tuplet': 'Tole erstellen',
  'Create variant': 'Variante erstellen',
  'Created project': 'Projekt erstellt',
  'Creator': 'Creator',
  'Cross in the center of the selected layer': 'Kreuz in der Mitte der ausgewählten Ebene',
  'Cross in the middle of the picture': 'Kreuz in der Bildmitte',
  'Curve handles of the motion path': 'Kurvengriffe des Bewegungspfads',
  'Cut {count} times.': { one: '{count}-mal schneiden.', other: '{count}-mal schneiden.' },
  'Cut {time}': 'Schnitt {time}',
  'Cut / Razor Tool': 'Schneiden / Rasierklinge',
  'Cut at {time}': 'Schnitt bei {time}',
  'Cut at {time}.': 'Schnitt bei {time}.',
  'Cycle Navigation Tools': 'Navigationswerkzeuge wechseln',
  'Cycle Placement Tools': 'Platzierungswerkzeuge wechseln',
  'Cycle Selection Tools': 'Auswahlwerkzeuge wechseln',
  'Cycle Trim Tools': 'Trimmwerkzeuge wechseln',
  'damped': 'gedämpft',
  'Dashed frames around the layers that are not selected': 'Gestrichelte Rahmen um die nicht ausgewählten Ebenen',
  'Data levels: full': 'Datenpegel: voll',
  'Data levels: video': 'Datenpegel: Video',
  'De-click transients': 'Transienten entklicken',
  'Decision allows only one option.': 'Die Entscheidung erlaubt nur eine Option.',
  'Decision base fingerprint is stale.': 'Der Stand der Entscheidung ist veraltet.',
  'Decision does not allow a freeform answer.': 'Die Entscheidung erlaubt keine freie Antwort.',
  'Decision ID does not match.': 'Die ID der Entscheidung passt nicht.',
  'Decoded audio with the bounded browser AudioContext fallback.':
    'Audio mit der begrenzten AudioContext-Ausweichlösung des Browsers dekodiert.',
  'Decoding with browser AudioContext': 'Dekodieren mit dem AudioContext des Browsers',
  'default text-to-speech model': 'Standardmodell für Sprachausgabe',
  'Delete {count} clips.': { one: '{count} Clip löschen.', other: '{count} Clips löschen.' },
  'Delete {count} keyframes.': { one: '{count} Keyframe löschen.', other: '{count} Keyframes löschen.' },
  'Delete comment': 'Kommentar löschen',
  'Delete rest': 'Pause löschen',
  'Delete tracking result': 'Tracking-Ergebnis löschen',
  'Delete tuplet': 'Tole löschen',
  'Deleted part {number}': 'Gelöschter Teil {number}',
  'Depth bake was not imported as video.': 'Die gebackene Tiefe wurde nicht als Video importiert.',
  'Depth coverage starts after the decoded source frame.': 'Die Tiefe beginnt erst nach dem decodierten Quellframe.',
  'Depth model is already loading.': 'Das Tiefenmodell lädt bereits.',
  'Depth range extends beyond the source video.': 'Der Tiefenbereich reicht über das Quellvideo hinaus.',
  'Depth runtime is busy or unavailable.': 'Die Tiefenberechnung ist belegt oder nicht verfügbar.',
  'Depth source fingerprint is unavailable. Relink the source file before baking.':
    'Kein Fingerabdruck der Tiefenquelle. Verknüpfe die Quelldatei vor dem Backen neu.',
  'Depth video encoder produced no data.': 'Der Tiefenvideo-Encoder hat keine Daten geliefert.',
  'Depth worker failed.': 'Tiefe nicht berechnet.',
  'Depth worker timed out. Retry at Fast quality.':
    'Zeitüberschreitung bei der Tiefenberechnung. Versuch es mit Qualität Schnell.',
  'Derived processed waveform from source pyramid': 'Bearbeitete Wellenform aus der Quellpyramide abgeleitet',
  'Derived processed waveform ready': 'Abgeleitete bearbeitete Wellenform bereit',
  'Describe the music before generating with Suno.': 'Beschreibe die Musik, bevor du mit Suno erzeugst.',
  'Describe the sound before generating with Suno Sounds.':
    'Beschreibe den Sound, bevor du mit Suno Sounds erzeugst.',
  'Detailed - 72': 'Detailliert – 72',
  'Display capture is unavailable in this browser.': 'Bildschirmaufnahme ist in diesem Browser nicht verfügbar.',
  'Distribute clips on beats': 'Clips auf Beats verteilen',
  'Document read failed.': 'Dokument nicht lesbar.',
  'Documents over 40 MB require a smaller source file.': 'Dokumente über 40 MB brauchen eine kleinere Quelldatei.',
  'Dot at the exact origin of every 3D object, also where badges move apart':
    'Punkt am genauen Ursprung jedes 3D-Objekts, auch wo Marken auseinanderrücken',
  'Download "{title}" and place it on the timeline.': '„{title}“ herunterladen und in die Timeline legen.',
  'Download and place the video on the timeline.': 'Video herunterladen und in die Timeline legen.',
  'Download started': 'Download gestartet',
  'Download video': 'Video herunterladen',
  'Downloading MuScriptor {variant} model...': 'MuScriptor-Modell {variant} wird heruntergeladen …',
  'Downloading... {speed}': 'Wird heruntergeladen … {speed}',
  'Downloading... {speed}, ETA: {eta}': 'Wird heruntergeladen … {speed}, noch {eta}',
  'Draft frame preview - approximate pose. Bake for full motion and export.':
    'Entwurfsvorschau – ungefähre Pose. Backe für volle Bewegung und Export.',
  'Drag download to timeline': 'Download in Timeline ziehen',
  'Drag import to timeline': 'Import in Timeline ziehen',
  'Drag media to timeline': 'Medien in Timeline ziehen',
  'Drag to {time}': 'Auf {time} ziehen',
  'Draw and select an object mask first.': 'Zeichne und wähle zuerst eine Objektmaske.',
  'Draw mask path': 'Maskenpfad zeichnen',
  'Drop at {time}': 'Bei {time} ablegen',
  'Duration differs from target': 'Dauer weicht ab',
  'Each press switches between Min and Max; the button light shows the state':
    'Jeder Druck schaltet zwischen Min und Max um; das Tastenlicht zeigt den Zustand',
  'Edit annotations': 'Anmerkungen bearbeiten',
  'Edit effect': 'Effekt bearbeiten',
  'Edit Mask Path': 'Maskenpfad bearbeiten',
  'Edit mode': 'Bearbeiten',
  'Editing could not be taken over: another tab still writes this project, or folder access was not granted. Try again, or close the other tabs of this project.':
    'Die Bearbeitung ließ sich nicht übernehmen: Ein anderer Tab schreibt dieses Projekt noch, oder der Ordnerzugriff wurde nicht erlaubt. Versuch es noch einmal oder schließe die anderen Tabs dieses Projekts.',
  'Editing is unavailable during export.': 'Während des Exports kannst du nicht bearbeiten.',
  'Editing masks on {clipId}.': 'Masken auf {clipId} bearbeiten.',
  'Editing masks.': 'Masken bearbeiten.',
  'Editing moved to another tab. This tab saved its changes and is now read-only.':
    'Die Bearbeitung läuft jetzt in einem anderen Tab. Dieser Tab hat gespeichert und ist schreibgeschützt.',
  'Editor GPU is still starting': 'Editor-GPU startet noch',
  'Editor operation': 'Editor-Vorgang',
  'Edits of a closed tab': 'Aus geschlossenem Tab',
  'Effectors': 'Effektoren',
  'Efficient - 512 / 960 px': 'Sparsam – 512 / 960 px',
  'Ellipse Mask Tool': 'Ellipsenmaske',
  'Emission Color': 'Emissionsfarbe',
  'end edge': 'Endkante',
  'Enter note': 'Note eingeben',
  'Enter only one word per timing slot.': 'Bitte nur ein Wort pro Timing-Slot eingeben.',
  'Enter text to generate speech.': 'Gib Text ein, um Sprache zu erzeugen.',
  'Estimating scene depth: {frame} / {frames}': 'Szenentiefe wird geschätzt: {frame} / {frames}',
  'exact cumulative Kie.ai usage': 'genaue Kie.ai-Nutzung insgesamt',
  'Exclusive End': 'Ende ausgenommen',
  'Execute {tool}': '{tool} ausführen',
  'Execute batch': 'Stapel ausführen',
  'Executed and verified by tools: {tools}.': 'Tool-verifiziert ausgeführt: {tools}.',
  'Executing {tool}': '{tool} wird ausgeführt',
  'expected {expected} bytes, found {found}': '{expected} Bytes erwartet, {found} gefunden',
  'Export with original media': 'Mit Originalmedien exportieren',
  'Extracted text exceeds 8 million characters; the document was not imported.':
    'Der Text hat mehr als 8 Millionen Zeichen; das Dokument wurde nicht importiert.',
  'Extracting clip audio range': 'Clip-Audiobereich wird gelesen',
  'Face analysis cancelled.': 'Gesichtsanalyse abgebrochen.',
  'Face analysis was interrupted by a page reload.':
    'Die Gesichtsanalyse wurde durch Neuladen der Seite unterbrochen.',
  'Face analysis was interrupted by a page reload. Reanalyze to finish it.':
    'Die Gesichtsanalyse wurde durch Neuladen der Seite unterbrochen. Analysiere erneut, um sie abzuschließen.',
  'Face stabilization currently supports unparented 2D clips without source crop or X/Y rotation.':
    'Gesichtsstabilisierung geht derzeit nur mit 2D-Clips ohne Parent, Quellzuschnitt oder X/Y-Drehung.',
  'Face tracking failed.': 'Gesichtstracking fehlgeschlagen.',
  'Faders': 'Fader',
  'Failed to import generated media.': 'Erzeugte Medien nicht importierbar.',
  'Failed to import media file into Media Pool': 'Mediendatei nicht in die Medien importiert',
  'Failed to read media': 'Medien ließen sich nicht lesen',
  'Failed to read media as data URL': 'Medien nicht als Data-URL lesbar',
  'Failed to start server': 'Server konnte nicht starten',
  'Fast - 24': 'Schnell – 24',
  'File handle not available. The file was imported using the legacy method.':
    'Kein Dateizugriff verfügbar. Die Datei wurde mit der alten Methode importiert.',
  'File: {name}': 'Datei: {name}',
  'Final Draft paragraphs were imported; production metadata may require review.':
    'Final-Draft-Absätze wurden importiert; Produktionsdaten solltest du prüfen.',
  'Finalizing decoded audio': 'Dekodiertes Audio wird abgeschlossen',
  'Finish the running edit or export first.': 'Beende zuerst die laufende Änderung oder den Export.',
  'Finishing media copies into the project…': 'Medienkopien ins Projekt werden abgeschlossen …',
  'Finishing the copy into the current project': 'Schließe Kopie ins aktuelle Projekt ab',
  'Fit Source to Fill': 'Quelle einpassen',
  'Flip stem direction': 'Halsrichtung umkehren',
  'Flock guides': 'Schwarmführung',
  'focused slot only': 'nur fokussierter Slot',
  'Folder access could not be restored. Your changes are still in this tab.':
    'Der Ordnerzugriff ließ sich nicht wiederherstellen. Deine Änderungen sind noch in diesem Tab.',
  'Folder access is still paused. Allow access in the browser prompt.':
    'Der Ordnerzugriff ist noch pausiert. Erlaube den Zugriff in der Abfrage des Browsers.',
  'Folder access is unavailable in this browser. Use desktop Chrome or Edge.':
    'Ordnerzugriff ist in diesem Browser nicht möglich. Nutze Chrome oder Edge am Desktop.',
  'Folder access missing': 'Ordnerzugriff fehlt',
  'Folder access was not granted for "{name}". Retry or use Open existing to reconnect it.':
    'Ordnerzugriff für „{name}“ nicht erlaubt. Versuch es erneut oder verbinde ihn über „Vorhandenes öffnen“ neu.',
  'Folder access was not granted, so this tab cannot write the project.':
    'Ordnerzugriff nicht erlaubt, daher kann dieser Tab das Projekt nicht schreiben.',
  'Folder access was paused by the browser': 'Der Browser hat den Ordnerzugriff pausiert',
  'Folder access was paused by the browser.': 'Der Browser hat den Ordnerzugriff pausiert.',
  'Folder access was paused by the browser. Click Re-allow in the toolbar, then export again.':
    'Ordnerzugriff vom Browser pausiert. Klicke in der Werkzeugleiste auf „Wieder erlauben“ und exportiere erneut.',
  'Font Size': 'Schriftgröße',
  'Foot L': 'Fuß L',
  'Foot R': 'Fuß R',
  'Footsteps need unique identifiers and names.': 'Fußspuren brauchen eindeutige Kennungen und Namen.',
  'Forearm': 'Unterarm',
  'Forehead center': 'Stirnmitte',
  'format constraint': 'Formatvorgabe',
  'Frame around the selected layer': 'Rahmen um die ausgewählte Ebene',
  'Frame at 90 % of the picture: keep text inside': 'Rahmen bei 90 % des Bildes: Text bleibt darin',
  'Frame at 93 % of the picture: keep important action inside':
    'Rahmen bei 93 % des Bildes: wichtige Handlung bleibt darin',
  'Frame Backward': 'Frame zurück',
  'Frame encoding failed.': 'Frame-Kodierung fehlgeschlagen.',
  'Frame Forward': 'Frame vor',
  'Frame of the path tracer region; always visible while you draw it':
    'Rahmen des Path-Tracing-Bereichs; immer sichtbar, während du ihn zeichnest',
  'Frames of detected faces and the precise face net': 'Rahmen erkannter Gesichter und das genaue Gesichtsnetz',
  'Frequency/phase analysis complete': 'Frequenz-/Phasenanalyse fertig',
  'From {from}': 'Von {from}',
  'Full source / 960 px solve': 'Volle Quelle / 960-px-Solve',
  'Generated candidate is missing.': 'Der generierte Kandidat fehlt.',
  'Generating processed waveform pyramid': 'Bearbeitete Wellenformpyramide wird erzeugt',
  'Generation canceled.': 'Generierung abgebrochen.',
  'Generation failed': 'Erzeugung fehlgeschlagen',
  'Generation finished without importable media.': 'Die Erzeugung endete ohne importierbare Medien.',
  'Generic controller': 'Allgemeiner Controller',
  'Gizmo': 'Gizmo',
  'Global Transport': 'Globaler Transport',
  'Glue Tool': 'Zusammenfügen',
  'GPU splat training is available; use the Mobile preset to limit heat and memory.':
    'GPU-Splat-Training ist verfügbar; nutze das Mobil-Preset, um Wärme und Speicher zu begrenzen.',
  'GPU splat training is available.': 'GPU-Splat-Training ist verfügbar.',
  'Grade clips separately': 'Clips einzeln graden',
  'Grade whole camera': 'Ganze Kamera graden',
  'Grant folder: {folder}': 'Ordner freigeben: {folder}',
  'Ground axes must be orthonormal.': 'Die Bodenachsen müssen orthonormal sein.',
  'Ground Y': 'Boden Y',
  'Guide image canvas unavailable.': 'Canvas für das Hilfsbild nicht verfügbar.',
  'Guide photo encoding failed.': 'Hilfsfoto nicht kodiert.',
  'Guide photo renderer unavailable.': 'Renderer für das Hilfsfoto nicht verfügbar.',
  'H.265 (HEVC) decoding is not available in this browser on Linux.':
    'H.265-(HEVC-)Decodierung ist in diesem Browser unter Linux nicht verfügbar.',
  'H.265 (HEVC) encoding is not available in this browser on Linux.':
    'H.265-(HEVC-)Encodierung ist in diesem Browser unter Linux nicht verfügbar.',
  'Hand / Pan Tool': 'Hand / Verschieben',
  'Hand L': 'Hand L',
  'Hand R': 'Hand R',
  'Handle of the selected Motion Null': 'Griff des ausgewählten Motion Null',
  'Handles that steer the selected flock': 'Griffe, die den ausgewählten Schwarm lenken',
  'HD 1920×1080': 'HD 1920×1080',
  'Head Radius': 'Kopfradius',
  'Head Tilt': 'Kopfneigung',
  'Hears guitar': 'Hört Gitarre',
  'Hears piano': 'Hört Klavier',
  'Hears strings': 'Hört Streicher',
  'Hears synthesizer': 'Hört Synthesizer',
  'Hears voice': 'Hört Stimme',
  'Hears winds': 'Hört Bläser',
  'Held clip audio is silent': 'Gehaltenes Clip-Audio ist stumm',
  'Hi-hat': 'Hi-Hat',
  'High - 960 / 1920 px': 'Hoch – 960 / 1920 px',
  'Highest note': 'Höchste Note',
  'Highlight {target}': '{target} hervorheben',
  'Highlight drop position': 'Ablageposition zeigen',
  'Highlight media item': 'Medium hervorheben',
  'Highlight pending clip': 'Wartenden Clip zeigen',
  'Highlight placement': 'Platzierung zeigen',
  'history|Edit': 'Änderung',
  'Hold SOLO and press a MUTE button to send its Solo note.':
    'Halte SOLO und drücke eine MUTE-Taste, um deren Solo-Note zu senden.',
  'Hold SOLO and press this button to send its Solo note.':
    'Halte SOLO und drücke diese Taste, um ihre Solo-Note zu senden.',
  'Hosted Agent Chat': 'Gehosteter Agent-Chat',
  'Hosted speech cannot be resumed after reload because /api/ai/audio does not expose a durable speech job/status contract. The request was not sent to a direct provider.':
    'Gehostete Sprache lässt sich nach dem Neuladen nicht fortsetzen, weil /api/ai/audio keinen dauerhaften Job-/Status-Vertrag für Sprache bietet. Die Anfrage ging an keinen direkten Anbieter.',
  'Hosted transcription needs MasterSelects credits. Get credits, or choose Local Whisper to transcribe on this device for free.':
    'Gehostete Transkription braucht MasterSelects-Credits. Hol dir Credits oder wähle Local Whisper, um kostenlos auf diesem Gerät zu transkribieren.',
  'Image generation can only use image references or video preview frames':
    'Bilderzeugung kann nur Bildreferenzen oder Vorschau-Frames von Videos nutzen',
  'Image generation failed': 'Bilderzeugung fehlgeschlagen',
  'Image generation settings are unavailable.': 'Einstellungen der Bildgenerierung fehlen.',
  'Image generation timed out.': 'Bildgenerierung: Zeit abgelaufen.',
  'Imgflip community': 'Imgflip-Community',
  'Imgflip does not verify that every uploaded template is authorized for reuse.':
    'Imgflip prüft nicht, ob jede hochgeladene Vorlage weiterverwendet werden darf.',
  'Imgflip search failed ({status}).': 'Imgflip-Suche fehlgeschlagen ({status}).',
  'Imgflip search failed.': 'Imgflip-Suche fehlgeschlagen.',
  'Import {count} files.': { one: '{count} Datei importieren.', other: '{count} Dateien importieren.' },
  'Import files into the media panel.': 'Dateien in das Medien-Panel importieren.',
  'Import local files': 'Lokale Dateien importieren',
  'Imported project': 'Importiertes Projekt',
  'Imported to timeline': 'In Timeline importiert',
  'Importing legacy project': 'Importiere altes Projekt',
  'In another tab': 'In anderem Tab',
  'In the cloud, {count} with a problem':
    { one: 'In der Cloud, {count} mit Problem', other: 'In der Cloud, {count} mit Problem' },
  'Inclusive End': 'Ende inklusive',
  'Info text': 'Infotext',
  'Initializing setup...': 'Einrichtung wird vorbereitet …',
  'Insert Source': 'Quelle einfügen',
  'Instance Limit': 'Instanzlimit',
  'Invalid audio effect "{effect}" will be skipped during export.':
    'Ungültiger Audioeffekt „{effect}“ wird beim Export übersprungen.',
  'Invalid beat indices, snapshot, members, or correction.':
    'Ungültige Beat-Indizes, Momentaufnahme, Mitglieder oder Korrektur.',
  'Invalid cable settings.': 'Ungültige Kabeleinstellungen.',
  'Invalid camera rotation.': 'Ungültige Kameradrehung.',
  'Invalid camera sequence.': 'Ungültige Kamerasequenz.',
  'Invalid clip timing.': 'Ungültiges Clip-Timing.',
  'Invalid footstep contour.': 'Ungültiger Fußspur-Umriss.',
  'Invalid footstep placement or contact order.': 'Ungültige Fußspur-Position oder Kontaktreihenfolge.',
  'Invalid footstep sequence (maximum 500).': 'Ungültige Fußspur-Sequenz (höchstens 500).',
  'Invalid footstep side.': 'Ungültige Fußspur-Seite.',
  'Invalid foreground occlusion quads.': 'Ungültige Vordergrund-Verdeckungsvierecke.',
  'Invalid ground coordinate frame.': 'Ungültiges Boden-Koordinatensystem.',
  'Invalid ground dimensions.': 'Ungültige Bodenmaße.',
  'Invalid lens calibration.': 'Ungültige Objektivkalibrierung.',
  'Invalid mask frame.': 'Ungültiger Masken-Frame.',
  'Invalid mesh triangles (maximum 2 million).': 'Ungültige Mesh-Dreiecke (höchstens 2 Millionen).',
  'Invalid mesh vertices (maximum 1 million).': 'Ungültige Mesh-Punkte (höchstens 1 Million).',
  'Invalid or overlapping camera timestamps.': 'Ungültige oder überlappende Kamera-Zeitstempel.',
  'Invalid protection mask geometry or feather.': 'Ungültige Geometrie oder weiche Kante der Schutzmaske.',
  'Invalid reconstruction object.': 'Ungültiges Rekonstruktionsobjekt.',
  'Invalid request': 'Ungültige Anfrage',
  'Invalid saved camera solve.': 'Ungültiger gespeicherter Kamera-Solve.',
  'Invalid saved camera-solve archive path.': 'Ungültiger Archivpfad des gespeicherten Kamera-Solves.',
  'Invalid saved scan photo metadata.': 'Ungültige Scan-Foto-Metadaten.',
  'Invalid saved scan source list.': 'Ungültige Scan-Quellenliste.',
  'Invalid scene depth grid.': 'Ungültiges Szenentiefen-Raster.',
  'Invalid selection mask.': 'Ungültige Auswahlmaske.',
  'Invalid solved camera intrinsics.': 'Ungültige innere Parameter der gelösten Kamera.',
  'Invalid solved camera rotation.': 'Ungültige Drehung der gelösten Kamera.',
  'Invalid source frame resolution.': 'Ungültige Auflösung des Quell-Frames.',
  'Invalid surface': 'Ungültige Fläche',
  'Invalid text preset.': 'Ungültiges Text-Preset.',
  'Invert Active Mask': 'Aktive Maske umkehren',
  'inverted': 'invertiert',
  'It can be gone when you close this window. What the others received stays with them.':
    'Sie kann weg sein, wenn du dieses Fenster schließt. Was die anderen bekommen haben, bleibt bei ihnen.',
  'It has {size} MB. Your networks allow no direct connection right now, and without one only files up to {limit} MB travel. Put both devices into the same Wi-Fi, or relink the file here.':
    'Sie hat {size} MB. Eure Netzwerke erlauben gerade keine direkte Verbindung, und ohne eine kommen nur Dateien bis {limit} MB an. Bring beide Geräte ins selbe WLAN oder verknüpfe die Datei hier neu.',
  'It is not reachable directly, lacks the media, nobody allowed it there, or it already renders for two others. The preview runs on this device again.':
    'Er ist nicht direkt erreichbar, hat die Medien nicht, niemand hat es dort erlaubt, oder er rendert schon für zwei andere. Die Vorschau läuft wieder auf diesem Gerät.',
  'It stays shared between the devices as before. Nothing was uploaded.':
    'Es bleibt wie bisher zwischen den Geräten geteilt. Es wurde nichts hochgeladen.',
  'It was not allowed on that computer, or nobody answered there.':
    'Auf dem Computer wurde es nicht erlaubt, oder dort hat niemand geantwortet.',
  'It was sent as one edit. Undo takes it back.': 'Als eine Änderung gesendet. Rückgängig nimmt sie zurück.',
  'It was shared before sharing was encrypted. To work together again, share a duplicate of it.':
    'Es wurde geteilt, bevor das Teilen verschlüsselt war. Um wieder zusammenzuarbeiten, teile ein Duplikat davon.',
  'Its content check has not finished yet. Wait a moment and scan again.':
    'Die Inhaltsprüfung ist noch nicht fertig. Warte einen Moment und such noch einmal.',
  'its history could not be read: {reason}': 'ihr Verlauf ließ sich nicht lesen: {reason}',
  'Its media folder is not connected in this browser, so it cannot be removed there.':
    'Sein Medienordner ist in diesem Browser nicht verbunden, deshalb lässt es sich dort nicht entfernen.',
  'Jump + stop': 'Springen + Stopp',
  'Jump to': 'Springen zu',
  'just now': 'gerade eben',
  'Keep background changes': 'Änderungen im Hintergrund behalten',
  'Keeping originals in the cloud is not available.': 'Originale in der Cloud zu behalten ist nicht verfügbar.',
  'Keeping projects in the cloud is not available.': 'Projekte in der Cloud zu behalten ist nicht verfügbar.',
  'Key hints': 'Tastenhinweise',
  'keyboard|Type': 'Tippen',
  'Kie credit': 'Kie-Credit',
  'Knobs row {number}': 'Reglerreihe {number}',
  'Large histories take longer the first time after a restart.':
    'Lange Verläufe dauern beim ersten Mal nach einem Neustart länger.',
  'Layer names': 'Ebenennamen',
  'Left brow': 'Linke Braue',
  'Left cheek': 'Linke Wange',
  'Left ear area (approx.)': 'Linkes Ohr (ca.)',
  'Left eye center': 'Linke Augenmitte',
  'Left iris / pupil center': 'Linke Iris / Pupille',
  'Left mouth corner': 'Linker Mundwinkel',
  'Letter Spacing': 'Zeichenabstand',
  'Level (loudness)': 'Pegel (Lautheit)',
  'Light Color': 'Lichtfarbe',
  'Light shapes': 'Lichtformen',
  'Light Type': 'Lichtart',
  'Lights': 'Lichter',
  'Line along which the scene camera looks': 'Linie, entlang der die Szenenkamera blickt',
  'Line around the picture, so a black edge is visible': 'Linie um das Bild, damit ein schwarzer Rand sichtbar ist',
  'Line Thickness': 'Linienstärke',
  'Line with the mouse and key functions of the mode': 'Zeile mit den Maus- und Tastenfunktionen des Modus',
  'Linear Count': 'Anzahl linear',
  'Linear Step X': 'Linearer Schritt X',
  'Linear Step Y': 'Linearer Schritt Y',
  'Lines at one and two thirds of the picture': 'Linien bei einem und zwei Dritteln des Bildes',
  'Link document passage to timeline clip': 'Dokumentpassage mit Timeline-Clip verknüpfen',
  'Link media source': 'Medienquelle verknüpfen',
  'LMB': 'LMT',
  'LMB hold': 'LMT halten',
  'Load a source frame first.': 'Lade zuerst einen Quell-Frame.',
  'Loading cached stem separation model.': 'Stem-Modell aus dem Cache wird geladen.',
  'Loading face model': 'Gesichtsmodell wird geladen',
  'Loading landmark models': 'Landmark-Modelle werden geladen',
  'Loading media references': 'Lade Medienverweise',
  'Loading originals is paused on this device: continue the downloads in the transfers window first.':
    'Das Laden der Originale ist auf diesem Gerät pausiert: Setze die Downloads zuerst im Übertragungsfenster fort.',
  'Loading progress': 'Ladefortschritt',
  'Loading stem model directly in the worker.': 'Stem-Modell wird direkt im Worker geladen.',
  'Loading the new version…': 'Neue Version wird geladen …',
  'Loading video metadata for visual ideation timed out.':
    'Das Laden der Videodaten für die Bildideen hat zu lange gedauert.',
  'Logic is not available for this account yet. Choose the standard agent and try again.':
    'Logic ist für dieses Konto noch nicht verfügbar. Wähle den Standard-Agenten und versuch es noch einmal.',
  'Loudness envelope generation complete': 'Lautheitshüllkurve fertig',
  'Lower lip center': 'Unterlippe Mitte',
  'Lowest note': 'Tiefste Note',
  'M4A audio': 'M4A-Audio',
  'Mark beat source stale': 'Beat-Quelle veraltet',
  'Mark Region in Clip': 'Region im Clip markieren',
  'Mark the point 0, 0, 0': 'Den Punkt 0, 0, 0 markieren',
  'Mask encoder returned an empty video.': 'Der Masken-Encoder lieferte ein leeres Video.',
  'Mask memory limit reached. Export this range before starting another.':
    'Maskenspeicher voll. Exportiere diesen Bereich, bevor du einen neuen beginnst.',
  'Mask outlines': 'Maskenumrisse',
  'Mask points': 'Maskenpunkte',
  'Master fader': 'Master-Fader',
  'Master gain is +{gain} dB with no limiter enabled.': 'Master-Pegel ist +{gain} dB ohne aktiven Limiter.',
  'MasterSelects repository archive': 'MasterSelects-Projektarchiv',
  'MatAnyone2 runtime reported an error': 'MatAnyone2 meldet einen Fehler',
  'Match loudness': 'Lautheit angleichen',
  'Max while the button is held, Min when released': 'Max, solange die Taste gehalten wird, Min beim Loslassen',
  'Maximum stable - 96': 'Maximal stabil – 96',
  'Media collected into project': 'Medien ins Projekt gesammelt',
  'Media Files': 'Mediendateien',
  'Media verification': 'Medienprüfung',
  'Media was added to the timeline.': 'Medien wurden zur Timeline hinzugefügt.',
  'Melody note': 'Melodienote',
  'Melody strength': 'Melodiestärke',
  'Member is missing.': 'Mitglied fehlt.',
  'Memegen search failed ({status}).': 'Memegen-Suche fehlgeschlagen ({status}).',
  'Merging provider chunks...': 'Teile werden verbunden …',
  'MIDI Pencil Tool': 'MIDI-Stift',
  'Missing reconstruction metadata.': 'Rekonstruktions-Metadaten fehlen.',
  'MMB': 'MMT',
  'Model download failed': 'Modell-Download fehlgeschlagen',
  'Model loaded from browser cache': 'Modell aus dem Browser-Cache geladen',
  'Model not loaded on server': 'Server: Modell nicht geladen',
  'Models': 'Modelle',
  'momentary': 'tastend',
  'Momentary': 'Tastend',
  'Mono compatibility repair': 'Monokompatibilität reparieren',
  'Motion / Replicator': 'Motion / Replikator',
  'Motion / Shape': 'Motion / Form',
  'Motion path': 'Bewegungspfad',
  'Move clip': 'Clip verschieben',
  'Move playhead': 'Abspielkopf bewegen',
  'Move playhead to {time}': 'Abspielkopf auf {time}',
  'Move the playhead to the marker time and keep the current playback state':
    'Abspielkopf zur Markerzeit setzen und den Wiedergabezustand beibehalten',
  'Move the playhead to the marker time and start playback':
    'Abspielkopf zur Markerzeit setzen und Wiedergabe starten',
  'Move the playhead to the marker time and stop playback':
    'Abspielkopf zur Markerzeit setzen und Wiedergabe stoppen',
  'Move to {target}': 'Zu {target}',
  'Move to {time}.': 'Auf {time} verschieben.',
  'Move to Blade / Razor': 'Zu Klinge / Rasierer',
  'Move to blade tools': 'Zu den Klingenwerkzeugen',
  'Move to clip': 'Zum Clip',
  'Move to cut {time}': 'Zum Schnitt {time}',
  'Move to Media': 'Zu Medien',
  'Move to Media downloads': 'Zu Medien-Downloads',
  'Move to media item': 'Zum Medium',
  'Move to selection tool': 'Zum Auswahlwerkzeug',
  'Move to Selection Tool': 'Zum Auswahlwerkzeug',
  'Move to timeline position': 'Zur Timeline-Position',
  'Move transcript range': 'Transkriptbereich verschieben',
  'Move, Rotate and Scale handles of the selected 3D object':
    'Griffe zum Bewegen, Drehen und Skalieren des ausgewählten 3D-Objekts',
  'MuScriptor is running on {device}': 'MuScriptor läuft auf {device}',
  'MuScriptor model download failed': 'MuScriptor-Modell nicht geladen',
  'MuScriptor server failed to start': 'MuScriptor-Server konnte nicht starten',
  'MuScriptor server failed to stop': 'MuScriptor-Server konnte nicht stoppen',
  'MuScriptor setup failed': 'MuScriptor nicht eingerichtet',
  'MuScriptor uninstall failed': 'MuScriptor nicht deinstalliert',
  'Name above every layer frame': 'Name über jedem Ebenenrahmen',
  'Names': 'Namen',
  'Native folder picker is unavailable here. Enter the folder path manually:':
    'Die native Ordnerauswahl ist hier nicht verfügbar. Gib den Ordnerpfad von Hand ein:',
  'Native Helper could not stage MuScriptor audio in: {folders}':
    'Native Helper konnte MuScriptor-Audio nicht bereitstellen in: {folders}',
  'Native Helper did not provide a MuScriptor temp directory or project root':
    'Native Helper lieferte keinen MuScriptor-Temp-Ordner und keinen Projektordner',
  'Native Helper is not connected': 'Native Helper ist nicht verbunden',
  'Native helper not connected': 'Native Helper nicht verbunden',
  'Neck': 'Hals',
  'Needs direct line': 'Braucht Direktverbindung',
  'New edits cannot be shown here': 'Neue Änderungen hier nicht sichtbar',
  'New work kept starting while saving, so the app did not reload. Try again.':
    'Beim Speichern kam immer neue Arbeit hinzu, daher wurde die App nicht neu geladen. Versuch es noch einmal.',
  'Next Blend Mode': 'Nächster Mischmodus',
  'No active audio clips are audible in the selected export range.':
    'Im gewählten Exportbereich ist kein aktiver Audioclip hörbar.',
  'No audio': 'Kein Audio',
  'No audio recording backend could start.': 'Kein Aufnahmeweg für Audio konnte starten.',
  'No audio recording is active.': 'Es läuft keine Audioaufnahme.',
  'No audio track is available.': 'Keine Audiospur verfügbar.',
  'No audio: pick a tab in Chrome\'s share dialog and tick "Share tab audio". On Linux, Chrome delivers sound only for tabs, not for windows or the entire screen.':
    'Kein Ton: Wähle im Freigabedialog von Chrome einen Tab und hake „Tab-Audio teilen“ an. Unter Linux liefert Chrome Ton nur für Tabs, nicht für Fenster oder den ganzen Bildschirm.',
  'No Brush training result is available.': 'Kein Brush-Trainingsergebnis verfügbar.',
  'No compatible adapter': 'Kein passender Adapter',
  'No complete COLMAP model was found in sparse/ or sparse/0/.':
    'In sparse/ oder sparse/0/ wurde kein vollständiges COLMAP-Modell gefunden.',
  'No device of the room can send this media': 'Kein Gerät im Raum kann dieses Medium senden',
  'No device or cloud copy answered': 'Weder Gerät noch Cloud hat geantwortet',
  'No file path available. Re-import the video by dragging from disk.':
    'Kein Dateipfad verfügbar. Importiere das Video erneut per Ziehen von der Festplatte.',
  'No frame was rendered': 'Es wurde kein Frame gerendert',
  'No hardware video decoder for this video in this browser on Linux.':
    'Kein Hardware-Decoder für dieses Video in diesem Browser unter Linux.',
  'No MasterSelects credits left for {label}. Get credits, or choose Local Whisper to transcribe on this device for free.':
    'Keine MasterSelects-Credits mehr für {label}. Hol dir Credits oder wähle Local Whisper, um kostenlos auf diesem Gerät zu transkribieren.',
  'No message': 'Keine Nachricht',
  'No movable clips were found in the marked range.':
    'Im markierten Bereich wurden keine verschiebbaren Clips gefunden.',
  'No object at this point. Click inside the subject.': 'Hier ist kein Objekt. Klicke ins Motiv.',
  'No object remains selected. Add a point inside the subject or undo the last click.':
    'Kein Objekt mehr ausgewählt. Setze einen Punkt ins Motiv oder mach den letzten Klick rückgängig.',
  'No project folder.': 'Kein Projektordner.',
  'No project is open in this tab.': 'In diesem Tab ist kein Projekt geöffnet.',
  'No readable screen capture source is available.': 'Keine lesbare Quelle für die Bildschirmaufnahme verfügbar.',
  'No realtime H.264 capture encoder is supported.': 'Kein Echtzeit-H.264-Encoder für die Aufnahme verfügbar.',
  'No recoverable screen recording is available for this session.':
    'Für diese Sitzung gibt es keine wiederherstellbare Bildschirmaufnahme.',
  'No reliable object track. Choose a more textured area.':
    'Kein verlässliches Objekt-Tracking. Wähle einen Bereich mit mehr Struktur.',
  'No selected clips': 'Keine Clips ausgewählt',
  'No source frames in this range.': 'Keine Quellframes in diesem Bereich.',
  'No source media item is selected.': 'Kein Quellmedium ausgewählt.',
  'No space': 'Kein Platz',
  'No supported images were found in an images/ folder.':
    'Im Ordner images/ wurden keine unterstützten Bilder gefunden.',
  'No supported WebCodecs capture audio encoder is available.':
    'Kein unterstützter WebCodecs-Audio-Encoder für die Aufnahme verfügbar.',
  'No track selected.': 'Keine Spur ausgewählt.',
  'No tracked frames are visible in this clip.': 'In diesem Clip sind keine getrackten Frames sichtbar.',
  'No usable anchor pairs in the tracked range.': 'Keine brauchbaren Ankerpaare im getrackten Bereich.',
  'No usable face landmarks in the current clip range.': 'Keine brauchbaren Gesichtspunkte im aktuellen Clipbereich.',
  'No video track is available.': 'Keine Videospur verfügbar.',
  'No WebGPU adapter': 'Kein WebGPU-Adapter',
  'Nobody has this project open right now. Ask them to open it, keep the tab open, and try again.':
    'Gerade hat niemand dieses Projekt offen. Bitte die anderen, es zu öffnen und den Tab offen zu lassen, und versuch es erneut.',
  'Nobody offered you the payment.': 'Niemand hat dir die Zahlung angeboten.',
  'Node stream: {deltas} text deltas; {steps} steps while answering. First change: {first} ms; end of answer: {end} ms.':
    'Node-Stream: {deltas} Text-Deltas; {steps} Schritte bei laufender Antwort. Erste Änderung: {first} ms; Antwortende: {end} ms.',
  'Node stream: {deltas} text deltas; {steps} steps while answering. First change: {first} ms; end of answer: {end} ms. Interrupted: {error}':
    'Node-Stream: {deltas} Text-Deltas; {steps} Schritte bei laufender Antwort. Erste Änderung: {first} ms; Antwortende: {end} ms. Unterbrochen: {error}',
  'Normal Edge Trim Tool': 'Kanten trimmen',
  'Nose bridge': 'Nasenrücken',
  'Nose tip': 'Nasenspitze',
  'Not all generated outputs could be imported.': 'Nicht alle erzeugten Ergebnisse ließen sich importieren.',
  'Not here yet': 'Noch nicht hier',
  'Not reachable': 'Nicht erreichbar',
  'Not reachable when the archive was written': 'Beim Schreiben des Archivs nicht erreichbar',
  'Not saved: all eight parts are taken. Delete one first.':
    'Nicht gespeichert: Alle acht Teile sind belegt. Lösch zuerst einen.',
  'Not saved: too short. Play at least {seconds} seconds and {notes} notes.':
    'Nicht gespeichert: zu kurz. Spiel mindestens {seconds} Sekunden und {notes} Noten.',
  'Not sent': 'Nicht gesendet',
  'Not signed in / session expired — sign in to use cloud streaming.':
    'Nicht angemeldet / Sitzung abgelaufen – melde dich an, um über die Cloud zu streamen.',
  'Note {note}': 'Note {note}',
  'Note {number} ({name})': 'Note {number} ({name})',
  'Nothing differed from the version everyone has now.':
    'Nichts unterschied sich von der Version, die alle jetzt haben.',
  'Nothing is lost; saved locations stay linked.': 'Nichts geht verloren; gespeicherte Orte bleiben verknüpft.',
  'Nothing is lost. Reload this page to see them.': 'Nichts ist verloren. Lade die Seite neu, um sie zu sehen.',
  'Nothing of this file could be read for the cloud on this device.':
    'Von dieser Datei ließ sich auf diesem Gerät nichts für die Cloud lesen.',
  'NTSC 640×480': 'NTSC 640×480',
  'Null handle': 'Null-Griff',
  'Nulls': 'Nulls',
  'Object tracker timed out.': 'Objekt-Tracker: Zeitlimit.',
  'Object tracking requires original frames.': 'Objekt-Tracking braucht Original-Frames.',
  'Offset Mode': 'Versatzmodus',
  'Offset Opacity': 'Versatz Deckkraft',
  'Offset Rotation': 'Versatz Drehung',
  'Offset Scale X': 'Versatz Skal. X',
  'Offset Scale Y': 'Versatz Skal. Y',
  'One or more removed clip segments already exist.': 'Ein oder mehrere entfernte Clip-Abschnitte gibt es bereits.',
  'One or more screen recording recovery chunks are missing.':
    'Ein oder mehrere Wiederherstellungsstücke der Bildschirmaufnahme fehlen.',
  'One or more screen recording recovery runs are missing.':
    'Ein oder mehrere Wiederherstellungsabschnitte der Bildschirmaufnahme fehlen.',
  'Only on another device or in the cloud; it is downloaded first.':
    'Nur auf einem anderen Gerät oder in der Cloud; es wird zuerst heruntergeladen.',
  'Only on another device or in the cloud: it is downloaded, nothing is removed there.':
    'Nur auf einem anderen Gerät oder in der Cloud: Es wird heruntergeladen, dort wird nichts entfernt.',
  'Only people who can edit may export there.': 'Dort darf nur exportieren, wer bearbeiten kann.',
  'Only people who edit can upload media.': 'Nur wer bearbeitet, kann Medien hochladen.',
  'Only people who manage this project can change this.': 'Nur wer dieses Projekt verwaltet, kann das ändern.',
  'Only people who may edit this project can keep an older version.':
    'Nur wer dieses Projekt bearbeiten darf, kann eine ältere Version behalten.',
  'Only the person who pays can hand the payment over.': 'Nur wer zahlt, kann die Zahlung übergeben.',
  'Open {target}': '{target} öffnen',
  'Open a composition first.': 'Öffne zuerst eine Komposition.',
  'Open a project you can edit before sharing it.': 'Öffne zum Teilen ein Projekt, das du bearbeiten darfst.',
  'Open blade menu': 'Klingenmenü öffnen',
  'Open Masks': 'Masken öffnen',
  'Open Media': 'Medien öffnen',
  'Open Preview': 'Vorschau öffnen',
  'Open Project': 'Projekt öffnen',
  'Open selection menu': 'Auswahlmenü öffnen',
  'Open the composition preview before enabling feedback.':
    'Öffne die Kompositionsvorschau, bevor du Feedback einschaltest.',
  'Open timeline': 'Timeline öffnen',
  'Open tool menu': 'Werkzeugmenü öffnen',
  'Open tools': 'Werkzeuge öffnen',
  'Open Transform': 'Transformation öffnen',
  'Opening a project folder needs Chrome or Edge, or the MasterSelects Native Helper running on this computer. Start the Native Helper and try again.':
    'Zum Öffnen eines Projektordners brauchst du Chrome oder Edge oder den MasterSelects Native Helper auf diesem Computer. Starte den Native Helper und versuch es noch einmal.',
  'Opening saved project': 'Öffne gespeichertes Projekt',
  'Opening Silero VAD in ONNX Runtime.': 'Silero VAD wird in ONNX Runtime geöffnet.',
  'Opening YuNet + SFace in ONNX Runtime.': 'YuNet + SFace werden in ONNX Runtime geöffnet.',
  'Openverse search failed ({status}).': 'Openverse-Suche fehlgeschlagen ({status}).',
  'Orbit target': 'Orbit-Ziel',
  'Originals are not kept in the cloud for this project.':
    'Für dieses Projekt werden keine Originale in der Cloud behalten.',
  'Originals go into the cloud only once you confirm that you hold the rights to the material.':
    'Originale kommen erst in die Cloud, wenn du bestätigst, dass du die Rechte am Material hast.',
  'Origins': 'Ursprünge',
  'Other frames': 'Andere Rahmen',
  'Others have built on this edit or use its place. {label} again to skip it.':
    'Andere bauen auf dieser Änderung auf oder nutzen ihre Stelle. Erneut {label} überspringt sie.',
  'Out point is at or before the recording start.': 'Der Out-Punkt liegt am oder vor dem Aufnahmestart.',
  'Outline and handles of the color window': 'Umriss und Griffe des Farbfensters',
  'Outline became invalid; correct here and continue.':
    'Der Umriss wurde ungültig; korrigiere ihn hier und mach weiter.',
  'Outline the contact area with 3–32 points.': 'Umreiße die Kontaktfläche mit 3–32 Punkten.',
  'Outlines of masks; always visible while you draw one':
    'Umrisse der Masken; immer sichtbar, während du eine zeichnest',
  'Outside {constraint}': 'Außerhalb {constraint}',
  'Override Base Color': 'Grundfarbe ersetzen',
  'Overwrite Source': 'Mit Quelle überschreiben',
  'PAL 720×576': 'PAL 720×576',
  'PAL 768×576': 'PAL 768×576',
  'Part of “{label}” was not applied': 'Teil von „{label}“ nicht übernommen',
  'Part of the footprint has no reconstructed ground. Adjust the outline or use another contact frame.':
    'Ein Teil des Fußabdrucks hat keinen rekonstruierten Boden. Passe den Umriss an oder nimm einen anderen Kontakt-Frame.',
  'Pass complete at {time}s. Continue from that frame.':
    'Durchgang bei {time} s fertig. Mach ab diesem Frame weiter.',
  'Pass limit reached. Continue from the last tracked frame.':
    'Grenze des Durchgangs erreicht. Mach ab dem letzten getrackten Frame weiter.',
  'Paste the path of the project folder.': 'Füge den Pfad des Projektordners ein.',
  'Path and position keyframes of the selected layer': 'Pfad und Positions-Keyframes der ausgewählten Ebene',
  'Path handles': 'Pfadgriffe',
  'Path neighbors': 'Pfadnachbarn',
  'Pattern (groove)': 'Pattern (Groove)',
  'Pattern Offset X': 'Musterversatz X',
  'Pattern Offset Y': 'Musterversatz Y',
  'Pause playback to preview changes.': 'Wiedergabe anhalten für Vorschau.',
  'Pelvis': 'Becken',
  'Pelvis X': 'Becken X',
  'Pelvis Y': 'Becken Y',
  'Pen / Keyframe Tool': 'Stift / Keyframe',
  'Pen Mask Tool': 'Zeichenstift-Maske',
  'Pending clip placed at {time}.': 'Wartender Clip bei {time} platziert.',
  'Performance button at the top right': 'Leistungsknopf oben rechts',
  'Persist project result': 'Projektergebnis sichern',
  'Persistent browser storage is enabled for recording recovery.':
    'Dauerhafter Browser-Speicher ist für die Aufnahmesicherung aktiv.',
  'Persistent browser storage was not granted. Recording still works, but recovery artifacts may be evicted by the browser.':
    'Dauerhafter Browser-Speicher wurde nicht erlaubt. Die Aufnahme funktioniert, der Browser kann die Sicherungsdaten aber löschen.',
  'Persistent browser storage was not granted. Recording still works, but recovery data may be evicted.':
    'Dauerhafter Browserspeicher wurde nicht erlaubt. Die Aufnahme funktioniert, aber Wiederherstellungsdaten können gelöscht werden.',
  'Personal provider routes were retired. Start a new generation through MasterSelects Cloud.':
    'Eigene Anbieterwege gibt es nicht mehr. Starte eine neue Erzeugung über MasterSelects Cloud.',
  'Photo capture supports Lens Correction and Guided Perspective. Place other effects after AI Edge Fill.':
    'Die Fotoaufnahme unterstützt Objektivkorrektur und geführte Perspektive. Setze andere Effekte hinter AI Edge Fill.',
  'Photo shader unavailable.': 'Foto-Shader nicht verfügbar.',
  'Pick up media item': 'Medium aufnehmen',
  'pickup': 'Pickup',
  'Picture border': 'Bildrand',
  'Place live input': 'Live-Eingang platzieren',
  'Place on Top requires a visual source.': '„Oben platzieren“ braucht eine Bildquelle.',
  'Place screen recording': 'Bildschirmaufnahme platzieren',
  'Place source at {time}.': 'Quelle bei {time} platzieren.',
  'Place source in the timeline.': 'Quelle in die Timeline legen.',
  'Place Source on Top': 'Quelle oben platzieren',
  'Placed at {time}.': 'Bei {time} platziert.',
  'Placement must have a finite nonnegative start and positive duration.':
    'Die Platzierung braucht einen endlichen, nicht negativen Start und eine positive Dauer.',
  'Play Forward': 'Vorwärts abspielen',
  'Play from': 'Abspielen ab',
  'Play Reverse': 'Rückwärts abspielen',
  'Playing {seconds}s preview': '{seconds} s Vorschau läuft',
  'Point at {time}': 'Auf {time} zeigen',
  'Points and handles of masks; always visible while you draw one':
    'Punkte und Griffe der Masken; immer sichtbar, während du eine zeichnest',
  'Popular': 'Beliebt',
  'Pose name must not be empty.': 'Der Posenname darf nicht leer sein.',
  'pose|Crouch': 'Hocke',
  'pose|Duck': 'Ducken',
  'pose|Fall': 'Fallen',
  'pose|Fight Stance': 'Kampfhaltung',
  'pose|Grab': 'Greifen',
  'pose|Hit React': 'Treffer-Reaktion',
  'pose|Idle': 'Warten',
  'pose|Jump': 'Springen',
  'pose|Jump Air': 'Sprung Luft',
  'pose|Kick': 'Tritt',
  'pose|Land': 'Landen',
  'pose|Punch': 'Schlag',
  'pose|Run': 'Laufen',
  'pose|Run Contact': 'Laufen Kontakt',
  'pose|Run Passing': 'Laufen Mitte',
  'pose|Stand': 'Stehen',
  'pose|Throw': 'Werfen',
  'pose|Throw Wind-up': 'Wurf Ausholen',
  'pose|Walk': 'Gehen',
  'pose|Wave': 'Winken',
  'Position / Overwrite Move Tool': 'Positionieren / Überschreiben',
  'Preparing automatic Android restore': 'Bereite Android-Wiederherstellung vor',
  'Preparing derived processed waveform': 'Abgeleitete Wellenform wird vorbereitet',
  'Preparing local MuScriptor environment...': 'Lokale MuScriptor-Umgebung wird vorbereitet …',
  'Preparing loudness analysis buffers': 'Lautheitsanalyse wird vorbereitet',
  'Preparing processed waveform render': 'Bearbeitete Wellenform wird vorbereitet',
  'Preparing source audio for stem separation.': 'Quellaudio für die Stem-Trennung wird vorbereitet.',
  'Preparing stem separation.': 'Stem-Trennung wird vorbereitet.',
  'Preparing YuNet + SFace models.': 'YuNet- und SFace-Modelle werden vorbereitet.',
  'Preparing YuNet + SFace.': 'YuNet + SFace werden vorbereitet.',
  'Preproduction could not continue': 'Die Vorproduktion konnte nicht weitergehen',
  'press mode|Set': 'Setzen',
  'Press SEND ALL on the MIDImix to read them all; mapped parameters jump to the hardware positions.':
    'Drück SEND ALL am MIDImix, um alle zu lesen; zugewiesene Parameter springen auf die Stellung der Hardware.',
  'Preview (paused)': 'Vorschau (pausiert)',
  'Preview {count} keyframe operations.':
    { one: '{count} Keyframe-Vorgang zeigen.', other: '{count} Keyframe-Vorgänge zeigen.' },
  'Preview {transition} for {time}.': '{transition} für {time} zeigen.',
  'Preview batch': 'Stapel zeigen',
  'Preview blocked {transition} drop.': 'Blockierte Ablage von {transition} zeigen.',
  'Preview left fade at {time}.': 'Linke Blende bei {time} zeigen.',
  'Preview mask path': 'Maskenpfad zeigen',
  'Preview requires an unparented 2D video.': 'Die Vorschau braucht ein 2D-Video ohne Parent.',
  'Preview right fade at {time}.': 'Rechte Blende bei {time} zeigen.',
  'Preview Slot 1': 'Vorschau-Slot 1',
  'Preview Slot 2': 'Vorschau-Slot 2',
  'Preview Slot 3': 'Vorschau-Slot 3',
  'Preview Slot 4': 'Vorschau-Slot 4',
  'Preview stopped': 'Vorschau gestoppt',
  'Preview Transition Drop': 'Übergang-Ablage zeigen',
  'Previews in the cloud; the original stays on the devices.':
    'Vorschauen in der Cloud; das Original bleibt auf den Geräten.',
  'Previous Blend Mode': 'Vorheriger Mischmodus',
  'Processed MuScriptor audio is missing its timeline-state fingerprint':
    'Dem verarbeiteten MuScriptor-Audio fehlt der Fingerabdruck des Timeline-Zustands',
  'Processed waveform pyramid ready': 'Bearbeitete Wellenformpyramide bereit',
  'Processing response...': 'Antwort wird verarbeitet …',
  'Progress of playback, splats and 3D scenes; errors always show':
    'Fortschritt von Wiedergabe, Splats und 3D-Szenen; Fehler erscheinen immer',
  'Project change': 'Projektänderung',
  'Project conversion did not finish. Open the original project again and choose this folder to resume.':
    'Die Umwandlung wurde nicht abgeschlossen. Öffne das ursprüngliche Projekt erneut und wähle diesen Ordner, um fortzufahren.',
  'Project could not be opened': 'Projekt ließ sich nicht öffnen',
  'Project imported': 'Projekt importiert',
  'Project load failed': 'Laden fehlgeschlagen',
  'Project ready with warnings': 'Projekt bereit, mit Warnungen',
  'Project repaired: a {kind} that no longer existed was removed from the {list} list':
    'Projekt repariert: Ein Eintrag vom Typ {kind}, den es nicht mehr gab, wurde aus der Liste {list} entfernt',
  'Project visible': 'Projekt sichtbar',
  'Projects here can be lost: clearing site data removes them, and Private Browsing or in-app browsers delete them when the window closes. Use Save permanently (.msproj) to keep your work.':
    'Projekte hier können verloren gehen: Das Löschen der Website-Daten entfernt sie, und Privates Surfen oder In-App-Browser löschen sie beim Schließen des Fensters. Nutze „Dauerhaft speichern“ (.msproj), um deine Arbeit zu behalten.',
  'Proxy files are stored in: {path}': 'Proxy-Dateien liegen in: {path}',
  'Proxy folder not set. Please select a proxy folder first.':
    'Kein Proxy-Ordner festgelegt. Wähle zuerst einen Proxy-Ordner.',
  'Queued beat/onset analysis': 'Beat-/Onset-Analyse wartet',
  'Queued frequency/phase analysis': 'Frequenz-/Phasenanalyse wartet',
  'Queued loudness envelope generation': 'Lautheitshüllkurve wartet',
  'Queued spectrogram tile set generation': 'Spektrogramm-Kacheln warten',
  'Queued waveform pyramid generation': 'Wellenformpyramide wartet',
  'Queued waveform pyramid storage': 'Wellenform-Speichern wartet',
  'Qwen3-VL server not running. Start: cd tools/qwen3vl-server && venv\\Scripts\\python.exe server.py --preload':
    'Qwen3-VL-Server läuft nicht. Start: cd tools/qwen3vl-server && venv\\Scripts\\python.exe server.py --preload',
  'Radial Center X': 'Radialmitte X',
  'Radial Center Y': 'Radialmitte Y',
  'Radial Count': 'Anzahl radial',
  'Radial End Angle': 'Radialer Endwinkel',
  'Radial Radius': 'Radialer Radius',
  'Radial Start Angle': 'Radialer Startwinkel',
  'Range end {time}': 'Bereichsende {time}',
  'Range Selection Tool': 'Bereichsauswahl',
  'Range start {time}': 'Bereichsanfang {time}',
  'Rate Stretch Tool': 'Tempo dehnen',
  'Re-allow asks the browser for the same folders again.': '„Wieder erlauben“ fragt erneut nach denselben Ordnern.',
  'Readiness gap: aspect ratio is missing.': 'Lücke: Das Seitenverhältnis fehlt.',
  'Readiness gap: generation duration is invalid.': 'Lücke: Die Generierungsdauer ist ungültig.',
  'Readiness gap: image-to-video requires an image reference.': 'Lücke: Bild-zu-Video braucht ein Referenzbild.',
  'Readiness gap: no generation brief exists.': 'Lücke: Es gibt noch kein Generierungs-Briefing.',
  'Readiness gap: start and end frame references are required.':
    'Lücke: Start- und Endframe als Referenz sind nötig.',
  'Readiness gap: the generation prompt is too short.': 'Lücke: Der Generierungs-Prompt ist zu kurz.',
  'Readiness: a generated candidate is ready for review but not accepted.':
    'Bereitschaft: Ein erzeugter Kandidat ist bereit zur Prüfung, aber noch nicht angenommen.',
  'Readiness: generation is queued, processing, or awaiting approval.':
    'Bereitschaft: Die Generierung wartet, läuft oder braucht eine Freigabe.',
  'Reading audio source': 'Audioquelle wird gelesen',
  'Reading clips, media and compositions': 'Lese Clips, Medien und Kompositionen',
  'Reading saved project': 'Lese gespeichertes Projekt',
  'Reading selected project': 'Lese gewähltes Projekt',
  'Reading the project description and backups': 'Lese Projektbeschreibung und Sicherungen',
  'Recorded file "{name}" did not import as video.':
    'Die aufgenommene Datei „{name}“ wurde nicht als Video importiert.',
  'Recording duration': 'Aufnahmedauer',
  'Recording recovery storage is low: {available} available, roughly {reserved} reserved for this take.':
    'Wenig Speicher für die Aufnahmesicherung: {available} frei, etwa {reserved} für diesen Take reserviert.',
  'Rectangle Mask Tool': 'Rechteckmaske',
  'Redo edit': 'Wiederholen',
  'Reference image media is missing.': 'Das Medium des Referenzbilds fehlt.',
  'Reference image.': 'Referenzbild.',
  'Reference media has no readable file source': 'Das Referenzmedium hat keine lesbare Dateiquelle',
  'Reference media must be an image, video, or audio file':
    'Das Referenzmedium muss ein Bild, Video oder eine Audiodatei sein',
  'Reference media not found': 'Referenzmedium nicht gefunden',
  'Reference not captured: {message}': 'Referenz nicht aufgenommen: {message}',
  'Reference still and its wipe line': 'Referenzbild und seine Trennlinie',
  'Reference video has no preview frame available': 'Das Referenzvideo hat keinen Vorschau-Frame',
  'Relay limit': 'Relay-Grenze',
  'Release beat rule member': 'Mitglied aus Beat-Regel lösen',
  'Release shared scene outputs before distributing their source clip.':
    'Löse geteilte Szenenausgaben, bevor du ihren Quellclip verteilst.',
  'Relink the source video first.': 'Verknüpfe zuerst das Quellvideo neu.',
  'Reload the page to try again. Your edits are kept.': 'Lade neu und versuch es erneut. Deine Änderungen bleiben.',
  'Reload the page to update. Your edits are kept and sent once you are back.':
    'Lade die Seite neu. Deine Änderungen bleiben und gehen raus, sobald du zurück bist.',
  'Reload to go on editing with the others. Your edits are kept and sent after the reload.':
    'Lade neu, um mit den anderen weiterzuarbeiten. Deine Änderungen bleiben und gehen nach dem Neuladen raus.',
  'Remove animated X/Y rotation before baking 2D stabilization.':
    'Entferne die animierte X/Y-Drehung, bevor du die 2D-Stabilisierung backst.',
  'Remove in transition.': 'Eingangsübergang entfernen.',
  'Remove out transition.': 'Ausgangsübergang entfernen.',
  'Remove selected timeline media.': 'Gewählte Timeline-Medien entfernen.',
  'Remove tie': 'Bogen löschen',
  'Removing it needs the native helper; it is copied.':
    'Zum Entfernen braucht es den Native Helper; es wird kopiert.',
  'Render region': 'Renderbereich',
  'Rendered export audio is effectively silent.': 'Das gerenderte Export-Audio ist praktisch stumm.',
  'Rendered export sample peak is {peak} dBFS, so the file can clip.':
    'Der Sample-Spitzenpegel des Exports ist {peak} dBFS, die Datei kann also übersteuern.',
  'Rendered integrated loudness is {loudness} LUFS, {delta} LU away from the {target} LUFS target.':
    'Die integrierte Lautheit ist {loudness} LUFS, {delta} LU vom Ziel {target} LUFS entfernt.',
  'Rendered true peak {peak} dBTP is above the master ceiling {ceiling} dBTP.':
    'Der True Peak von {peak} dBTP liegt über der Master-Obergrenze von {ceiling} dBTP.',
  'Rendered true peak is {peak} dBTP with no master limiter enabled.':
    'Der True Peak ist {peak} dBTP ohne aktiven Master-Limiter.',
  'Rendering clip audio edit stack': 'Clip-Bearbeitungen werden gerendert',
  'Rendering clip audio effects': 'Clip-Audioeffekte werden gerendert',
  'Rendering edit stack preview': 'Stapelvorschau wird gerendert',
  'Rendering muted clip audio': 'Stummes Clip-Audio wird gerendert',
  'Rendering repair preview': 'Reparaturvorschau wird gerendert',
  'Rendering spectral image layers': 'Spektrale Bildebenen werden gerendert',
  'Rendering speed and pitch processing': 'Geschwindigkeit und Tonhöhe werden gerendert',
  'Rendering speed automation': 'Tempoautomation wird gerendert',
  'Reopen comment': 'Kommentar neu öffnen',
  'Replace With Source': 'Durch Quelle ersetzen',
  'Replay {operation}.': '{operation} wiedergeben.',
  'Replaying the saved history': 'Spiele Verlauf nach',
  'request': 'Auftrag',
  'Resolve comment': 'Kommentar erledigen',
  'Resolve existing invalid transitions before distributing clips.':
    'Behebe ungültige Übergänge, bevor du Clips verteilst.',
  'Resolving clip stem mix': 'Stem-Mix des Clips wird aufgelöst',
  'Restore media source': 'Medienquelle wiederherstellen',
  'Restore revision': 'Version wiederherstellen',
  'Restore the saved scan sources before changing this list.':
    'Stelle die gespeicherten Scan-Quellen wieder her, bevor du diese Liste änderst.',
  'Restore transcript range': 'Transkriptbereich wiederherstellen',
  'Restoring editor': 'Lade Editor',
  'Restoring project history': 'Lade Projektverlauf',
  'Restoring timeline': 'Lade Timeline',
  'Restoring workspace': 'Lade Arbeitsbereich',
  'Retained version': 'Aufbewahrte Version',
  'Return to timeline': 'Zurück zur Timeline',
  'Reusing saved scene depth; checking face and timing...':
    'Gespeicherte Szenentiefe wird genutzt; Gesicht und Timing werden geprüft …',
  'Reveal {time}': '{time} zeigen',
  'Reveal Spread': 'Aufdeckbreite',
  'Review face': 'Gesicht prüfen',
  'Right after a computer restart or under heavy load the browser can take minutes to start it.':
    'Direkt nach einem Neustart des Computers oder unter hoher Last kann der Browser Minuten brauchen, um ihn zu starten.',
  'Right brow': 'Rechte Braue',
  'Right cheek': 'Rechte Wange',
  'Right ear area (approx.)': 'Rechtes Ohr (ca.)',
  'Right eye center': 'Rechte Augenmitte',
  'Right iris / pupil center': 'Rechte Iris / Pupille',
  'Right mouth corner': 'Rechter Mundwinkel',
  'Right-click blade tools': 'Rechtsklick Klingen',
  'Right-click selection tools': 'Rechtsklick Auswahl',
  'Right-click tool group': 'Rechtsklick Gruppe',
  'Rights not verified': 'Rechte nicht geprüft',
  'Ring around the object the camera orbits': 'Ring um das Objekt, das die Kamera umkreist',
  'Ripple Overwrite Source': 'Überschreiben, nachziehen',
  'Ripple Trim Tool': 'Ripple-Trimmen',
  'RMB': 'RMT',
  'Rolling Edit Tool': 'Rollen',
  'Roto mask memory is full. Export and clear masks on another clip before tracking more frames.':
    'Der Roto-Maskenspeicher ist voll. Exportiere und leere die Masken eines anderen Clips, bevor du weitere Frames trackst.',
  'Roto selection': 'Roto-Auswahl',
  'Rotoscoping stopped. Cached models and completed masks are kept.':
    'Rotoskopie gestoppt. Geladene Modelle und fertige Masken bleiben erhalten.',
  'RTF text was imported without page layout.': 'RTF-Text wurde ohne Seitenlayout importiert.',
  'Rule is missing or read-only.': 'Regel fehlt oder ist schreibgeschützt.',
  'Rulers & guides': 'Lineale & Hilfslinien',
  'Rulers and guide lines in this mode, while rulers are on for this preview':
    'Lineale und Hilfslinien in diesem Modus, solange die Lineale dieser Vorschau an sind',
  'Runway is no longer available at Kie.ai. Choose another video model.':
    'Runway ist bei Kie.ai nicht mehr verfügbar. Wähle ein anderes Videomodell.',
  'SAM 2 selection': 'SAM-2-Auswahl',
  'SAM 2.1 timed out. Retry or shorten the range.':
    'Zeitüberschreitung bei SAM 2.1. Versuch es erneut oder kürze den Bereich.',
  'Same content as another file; it uses that copy and its own file stays.':
    'Gleicher Inhalt wie eine andere Datei; es nutzt deren Kopie, und seine eigene Datei bleibt.',
  'Save the project before sharing it.': 'Speichere das Projekt, bevor du es teilst.',
  'Saved chunk {chunk}/{total} · Deepgram {deepgram}% · OpenAI {openai}%':
    'Teil {chunk}/{total} gespeichert · Deepgram {deepgram} % · OpenAI {openai} %',
  'Saved depth calibration is invalid.': 'Die gespeicherte Tiefenkalibrierung ist ungültig.',
  'Saved depth no longer matches this clip. Use Bake cables to estimate fresh depth.':
    'Die gespeicherte Tiefe passt nicht mehr zu diesem Clip. Nutze „Kabel backen“, um die Tiefe neu zu schätzen.',
  'Saved scan photo is missing or incomplete: {name}': 'Gespeichertes Scan-Foto fehlt oder ist unvollständig: {name}',
  'Saved scene depth is unavailable. Enable Native 3D and bake scene depth first.':
    'Keine gespeicherte Szenentiefe. Schalte Native 3D ein und backe zuerst die Szenentiefe.',
  'Saving face tracking': 'Tracking wird gespeichert',
  'Scale handles': 'Skalierungsgriffe',
  'Scale handles of the selected layer; hidden handles cannot be grabbed':
    'Skalierungsgriffe der ausgewählten Ebene; ausgeblendete Griffe lassen sich nicht greifen',
  'Scan extraction requires an original video frame.': 'Die Scan-Entnahme braucht einen originalen Video-Frame.',
  'Scene navigation': 'Szenennavigation',
  'Screen capture could not start.': 'Bildschirmaufnahme konnte nicht starten.',
  'Screen capture could not stop.': 'Aufnahme nicht gestoppt.',
  'Screen capture is blocked by browser security settings.':
    'Bildschirmaufnahme ist durch die Sicherheitseinstellungen des Browsers blockiert.',
  'Screen capture is blocked by this page permissions policy.':
    'Bildschirmaufnahme ist durch die Berechtigungsrichtlinie dieser Seite blockiert.',
  'Screen capture is not available in this browser.': 'Bildschirmaufnahme ist in diesem Browser nicht verfügbar.',
  'Screen capture must be started from an active browser tab and a direct button click.':
    'Bildschirmaufnahme muss aus einem aktiven Browser-Tab mit einem direkten Klick gestartet werden.',
  'Screen capture mux queue reached its 64 MB safety limit.':
    'Die Mux-Liste der Bildschirmaufnahme hat ihre 64-MB-Grenze erreicht.',
  'Screen capture recording failed.': 'Bildschirmaufnahme fehlgeschlagen.',
  'Screen capture recording is already active.': 'Bildschirmaufnahme läuft bereits.',
  'Screen capture recording is not available.': 'Bildschirmaufnahme ist nicht verfügbar.',
  'Screen capture requires a secure browser context.': 'Bildschirmaufnahme braucht einen sicheren Browserkontext.',
  'Screen recording imported': 'Bildschirmaufnahme importiert',
  'Screen sharing was canceled or permission was denied.': 'Bildschirmfreigabe abgebrochen oder nicht erlaubt.',
  'Screen sharing was canceled.': 'Bildschirmfreigabe abgebrochen.',
  'Search folder for media': 'Ordner nach Medien durchsuchen',
  'Seedance 2.0 multimodal references are temporarily disabled. Use the IN and OUT frame slots for exact first/last-frame mode.':
    'Multimodale Referenzen sind bei Seedance 2.0 vorübergehend abgeschaltet. Nutze die IN- und OUT-Felder für exakte erste/letzte Frames.',
  'Seedance 2.5 accepts at most 10 reference audio files.':
    'Seedance 2.5 nimmt höchstens 10 Referenz-Audiodateien an.',
  'Seedance 2.5 accepts at most 10 reference videos.': 'Seedance 2.5 nimmt höchstens 10 Referenzvideos an.',
  'Seedance 2.5 accepts at most 30 reference images.': 'Seedance 2.5 nimmt höchstens 30 Referenzbilder an.',
  'Seedance 2.5 accepts at most 50 multimodal references.':
    'Seedance 2.5 nimmt höchstens 50 multimodale Referenzen an.',
  'Seedance 2.5 exact first/last frames and multimodal references are separate modes. Remove one set of inputs.':
    'Exakte erste/letzte Frames und multimodale Referenzen sind bei Seedance 2.5 getrennte Modi. Entferne eine der beiden Eingaben.',
  'Seedance 2.5 Flash accepts at most 10 reference images.':
    'Seedance 2.5 Flash nimmt höchstens 10 Referenzbilder an.',
  'Seedance 2.5 Flash accepts at most 5 reference audio files.':
    'Seedance 2.5 Flash nimmt höchstens 5 Referenz-Audiodateien an.',
  'Seedance 2.5 Flash accepts at most 5 reference videos.': 'Seedance 2.5 Flash nimmt höchstens 5 Referenzvideos an.',
  'Seedance 2.5 reference audio may total at most 30 seconds.':
    'Referenz-Audio darf bei Seedance 2.5 insgesamt höchstens 30 Sekunden lang sein.',
  'Seedance 2.5 reference videos may total at most 30 seconds.':
    'Referenzvideos dürfen bei Seedance 2.5 insgesamt höchstens 30 Sekunden lang sein.',
  'Select {tool}': '{tool} wählen',
  'Select a closed, non-inverted object mask first.': 'Wähle zuerst eine geschlossene, nicht umgekehrte Objektmaske.',
  'Select a convex, non-crossing surface first.': 'Wähle zuerst eine konvexe Fläche ohne Überkreuzung.',
  'Select a non-empty video range.': 'Wähle einen nicht leeren Videobereich.',
  'Select a solved terrain contact on the original video before creating an editable footprint.':
    'Wähle einen gelösten Geländekontakt im Originalvideo, bevor du einen bearbeitbaren Fußabdruck erstellst.',
  'Select a timeline clip before applying tracking.': 'Wähle einen Timeline-Clip, bevor du das Tracking anwendest.',
  'Select All Mask Vertices': 'Alle Maskenpunkte wählen',
  'Select an existing project folder': 'Vorhandenen Projektordner auswählen',
  'Select an object track first.': 'Wähle zuerst ein Objekt-Tracking.',
  'Select an option or enter a response.': 'Wähle eine Option oder gib eine Antwort ein.',
  'Select and solve a timeline video before applying stabilization.':
    'Wähle und löse ein Timeline-Video, bevor du die Stabilisierung anwendest.',
  'Select backward from {time}.': 'Rückwärts ab {time} auswählen.',
  'Select Blade': 'Klinge wählen',
  'Select category': 'Kategorie wählen',
  'Select clip': 'Clip auswählen',
  'Select clips': 'Clips auswählen',
  'Select cut category': 'Schnitt-Kategorie',
  'Select forward from {time}.': 'Vorwärts ab {time} auswählen.',
  'Select or track an object first.': 'Wähle oder tracke zuerst ein Objekt.',
  'Select selection category': 'Auswahl-Kategorie',
  'Select the original video and its solved terrain track.':
    'Wähle das Originalvideo und sein gelöstes Gelände-Tracking.',
  'Select tool': 'Werkzeug wählen',
  'Select Tool': 'Auswahlwerkzeug',
  'Select tool category': 'Werkzeug-Kategorie',
  'Selected frame': 'Auswahlrahmen',
  'Selection cancelled. Click again and choose the folder.':
    'Auswahl abgebrochen. Klicke erneut und wähle den Ordner.',
  'Selection contains an unknown option.': 'Die Auswahl enthält eine unbekannte Option.',
  'Selection contains locked tracks': 'Auswahl enthält gesperrte Spuren',
  'Selection is empty or covers almost the whole image. Try another point.':
    'Die Auswahl ist leer oder deckt fast das ganze Bild ab. Versuch einen anderen Punkt.',
  'Selection timed out. Try again after the model download finishes.':
    'Zeitüberschreitung bei der Auswahl. Versuch es nach dem Modell-Download erneut.',
  'Selection would create a composition cycle': 'Auswahl würde einen Kompositionszyklus erzeugen',
  'Send All': 'Send All',
  'Sending video to AI...': 'Video wird an die KI gesendet …',
  'Sends the current value of every knob and fader; it has no message of its own.':
    'Sendet den aktuellen Wert jedes Reglers und Faders; hat keine eigene Nachricht.',
  'sensitivity {value}': 'Empfindlichkeit {value}',
  'Sequences stay on the devices.': 'Sequenzen bleiben auf den Geräten.',
  'Server not available': 'Server nicht verfügbar',
  'Server not responding': 'Server antwortet nicht',
  'Set {count} clips to {blendMode}.':
    { one: '{count} Clip auf {blendMode} setzen.', other: '{count} Clips auf {blendMode} setzen.' },
  'Set {count} linked parameters': '{count} verknüpfte Parameter setzen',
  'Set {count} linked parameters over {min} to {max}': '{count} verknüpfte Parameter setzen, {min} bis {max}',
  'Set {tool}': '{tool} setzen',
  'Set blade tool': 'Klinge setzen',
  'Set In Point': 'In-Punkt setzen',
  'Set in transition to {time}.': 'Eingangsübergang auf {time} setzen.',
  'Set left fade to {time}.': 'Linke Blende auf {time} setzen.',
  'Set Out Point': 'Out-Punkt setzen',
  'Set out transition to {time}.': 'Ausgangsübergang auf {time} setzen.',
  'Set Parameter': 'Parameter setzen',
  'Set parameter value': 'Parameterwert setzen',
  'Set parameter value over {min} to {max}': 'Parameterwert setzen, {min} bis {max}',
  'Set right fade to {time}.': 'Rechte Blende auf {time} setzen.',
  'Set select tool': 'Auswahl setzen',
  'Set timeline position to {time}.': 'Timeline-Position auf {time} setzen.',
  'Several of your edits did not end up as you made them': 'Mehrere deiner Änderungen kamen anders an als gemacht',
  'Shadow Blur': 'Schattenunschärfe',
  'Shadow Offset X': 'Schattenversatz X',
  'Shadow Offset Y': 'Schattenversatz Y',
  'Shake Frequency (Hz)': 'Wackelfrequenz (Hz)',
  'Shake Seed': 'Wackel-Seed',
  'Shake Strength (deg)': 'Wackelstärke (Grad)',
  'Share the project first.': 'Teile zuerst das Projekt.',
  'Shared gusts': 'Gemeinsame Böen',
  'Sharing in the own network is not available yet.': 'Teilen im eigenen Netzwerk ist noch nicht verfügbar.',
  'Sharing is not available on this server yet.': 'Teilen ist auf diesem Server noch nicht verfügbar.',
  'Sharing needs the current MasterSelects version. Reload the page and try again.':
    'Teilen braucht die aktuelle MasterSelects-Version. Lade die Seite neu und versuch es erneut.',
  'Sharing on this network needs a newer Native Helper. Update it and try again.':
    'Teilen in diesem Netzwerk braucht einen neueren Native Helper. Aktualisiere ihn und versuch es erneut.',
  'Sharing on this network needs the Native Helper on this computer. Start it and try again.':
    'Teilen in diesem Netzwerk braucht den Native Helper auf diesem Computer. Starte ihn und versuch es erneut.',
  'Shin': 'Schienbein',
  'Show agent node work': 'Node-Arbeit des Agenten zeigen',
  'Show shared media': 'Geteilte Medien zeigen',
  'Shutter Angle': 'Verschlusswinkel',
  'Sign in to share a project.': 'Melde dich zum Teilen an.',
  'Sign in to use AI chat.': 'Für den KI-Chat anmelden.',
  'signed-in transcription': 'Transkription mit Anmeldung',
  'Silero VAD ready.': 'Silero VAD bereit.',
  'Simulating cables...': 'Kabel werden simuliert …',
  'Single files': 'Einzelne Dateien',
  'Size of point lights; size and direction of panel lights':
    'Größe der Punktlichter; Größe und Richtung der Flächenlichter',
  'Slide by {time}.': 'Um {time} sliden.',
  'Slide Tool': 'Slide-Werkzeug',
  'Slip source by {time}.': 'Quelle um {time} slippen.',
  'Slip Tool': 'Slip-Werkzeug',
  'Slot {slot}': 'Slot {slot}',
  'Slower while playing or exporting.': 'Langsamer während Wiedergabe oder Export.',
  'Slower while this tab is in the background: the browser holds it back.':
    'Langsamer, solange dieser Tab im Hintergrund ist: Der Browser bremst ihn.',
  'Solid Color': 'Flächenfarbe',
  'Someone changed the same place first.': 'Jemand hat dieselbe Stelle zuerst geändert.',
  'Someone removed or replaced what it changed.': 'Jemand hat entfernt oder ersetzt, was sie geändert hat.',
  'Someone there may have to allow the export first.': 'Dort muss vielleicht erst jemand den Export erlauben.',
  'Someone who manages it can switch on Keep in the cloud in People in this project.':
    'Wer es verwaltet, kann „In der Cloud behalten“ unter „Personen in diesem Projekt“ einschalten.',
  'Source analysis': 'Quellanalyse',
  'Source audio ready for stem separation.': 'Quellaudio für die Stem-Trennung bereit.',
  'Source dimensions are unavailable.': 'Die Quellmaße sind nicht verfügbar.',
  'Source dimensions changed after tracking.': 'Die Quellmaße haben sich nach dem Tracking geändert.',
  'Source dimensions unavailable.': 'Quellmaße nicht verfügbar.',
  'Source gap: an accepted candidate exists, but its media is missing.':
    'Quelllücke: Ein angenommener Kandidat existiert, aber sein Medium fehlt.',
  'Source gap: no source or generated candidate is attached.':
    'Quelllücke: Keine Quelle und kein generierter Kandidat zugeordnet.',
  'Source range is invalid and must be repaired.': 'Der Quellbereich ist ungültig und muss repariert werden.',
  'Source: an accepted candidate with available media can fulfill the scene now.':
    'Quelle: Ein angenommener Kandidat mit verfügbarem Medium kann die Szene jetzt füllen.',
  'Spectrogram tile set generation complete': 'Spektrogramm-Kacheln fertig',
  'Spine Lean': 'Rückenneigung',
  'Split at {count} timeline times.': 'An {count} Timeline-Zeiten teilen.',
  'Split at {time}.': 'Bei {time} teilen.',
  'Split into {parts} parts.': 'In {parts} Teile teilen.',
  'Split: bass': 'Getrennt: Bass',
  'Split: drums': 'Getrennt: Drums',
  'Split: rest': 'Getrennt: Rest',
  'Split: vocals': 'Getrennt: Gesang',
  'Spotlight Preview': 'Vorschau betonen',
  'Stabilize between 1 and 18,000 composition frames.': 'Stabilisiere zwischen 1 und 18.000 Kompositionsframes.',
  'start edge': 'Anfangskante',
  'Start media generation': 'Medienerzeugung starten',
  'Start the Native Helper on this computer, so others in the network can reach the project.':
    'Starte den Native Helper auf diesem Computer, damit andere im Netzwerk das Projekt erreichen.',
  'Starting depth model (first run can take a moment)': 'Tiefenmodell startet (der erste Lauf kann etwas dauern)',
  'Starting local transcription...': 'Lokale Transkription startet …',
  'Starting project storage': 'Starte Projektspeicher',
  'Statistics': 'Statistik',
  'Stays on the devices: originals are not kept in the cloud.':
    'Bleibt auf den Geräten: Originale werden nicht in der Cloud behalten.',
  'Stem model loader failed. Retrying with a fresh worker.':
    'Stem-Modell nicht geladen. Neuer Versuch mit neuem Worker.',
  'Stop playback and return to the start': 'Wiedergabe stoppen und zum Anfang zurück',
  'Stop the current export before starting WebCodecs capture.':
    'Stoppe den laufenden Export, bevor du die WebCodecs-Aufnahme startest.',
  'Stopped on this device.': 'Auf diesem Gerät gestoppt.',
  'Stopped on this device. Continue in the transfers window.':
    'Auf diesem Gerät gestoppt. Setze es im Übertragungsfenster fort.',
  'Stored inside the project': 'Im Projekt gespeichert',
  'Stored inside the project; a file copy goes into the media folder and the stored original stays.':
    'Im Projekt gespeichert; eine Dateikopie kommt in den Medienordner, und das gespeicherte Original bleibt.',
  'Storing beat grid manifest': 'Beat-Raster wird gespeichert',
  'Storing frequency band payload': 'Frequenzbänder werden gespeichert',
  'Storing frequency summary manifest': 'Frequenzübersicht wird gespeichert',
  'Storing loudness curve payload': 'Lautheitskurve wird gespeichert',
  'Storing loudness envelope manifest': 'Lautheitshüllkurve wird gespeichert',
  'Storing onset manifest': 'Onsets werden gespeichert',
  'Storing packed waveform pyramid payload': 'Gepackte Wellenformpyramide wird gespeichert',
  'Storing phase correlation manifest': 'Phasenkorrelation wird gespeichert',
  'Storing phase correlation payload': 'Phasenkorrelationsdaten werden gespeichert',
  'Storing separated stems.': 'Getrennte Stems werden gespeichert.',
  'Storing spectrogram tile payload': 'Spektrogramm-Kachel wird gespeichert',
  'Storing spectrogram tile set manifest': 'Spektrogramm-Kacheln werden gespeichert',
  'Storing waveform pyramid manifest': 'Wellenformpyramide wird gespeichert',
  'Strip {strip} · Fader': 'Kanal {strip} · Fader',
  'Strip {strip} · Knob {knob}': 'Kanal {strip} · Regler {knob}',
  'Strip {strip} · Mute': 'Kanal {strip} · Mute',
  'Strip {strip} · Rec Arm': 'Kanal {strip} · Rec Arm',
  'Stroke Width': 'Konturbreite',
  'Suno generation finished without an audio URL.': 'Die Suno-Erzeugung endete ohne Audio-URL.',
  'Supply every member identity exactly once.': 'Gib jede Mitglieds-ID genau einmal an.',
  'Surface & depth': 'Fläche & Tiefe',
  'Surface tracker timed out.': 'Flächen-Tracker: Zeitlimit.',
  'Switch to select tool': 'Zur Auswahl wechseln',
  'Tab audio': 'Tab-Audio',
  'Take clip from variant': 'Clip aus Variante übernehmen',
  'target time': 'Zielzeit',
  'Text & Status': 'Text & Status',
  'Text and paragraph order were imported; the original page layout is unavailable.':
    'Text und Absatzfolge wurden importiert; das Original-Seitenlayout ist nicht verfügbar.',
  'Text encoding is unclear. Choose an encoding and retry.':
    'Die Textkodierung ist unklar. Wähle eine Kodierung und versuch es noch einmal.',
  'Text preset library is invalid.': 'Die Text-Preset-Bibliothek ist ungültig.',
  'Text preset library is too large.': 'Die Text-Preset-Bibliothek ist zu groß.',
  'Text Tool (canvas)': 'Textwerkzeug (Canvas)',
  'That computer cannot be reached.': 'Der Computer ist nicht erreichbar.',
  'That computer does not have the newest edits yet.': 'Der Computer hat die neuesten Änderungen noch nicht.',
  'That computer is already exporting for someone.': 'Der Computer exportiert schon für jemanden.',
  'That device is a phone.': 'Das Gerät ist ein Telefon.',
  'That passphrase does not open your projects.': 'Dieses Schlüsselwort öffnet deine Projekte nicht.',
  'The {artifact} still needs a correction': '{artifact} braucht noch eine Korrektur',
  'The 3D points do not form a sufficiently connected surface. Try another reference area.':
    'Die 3D-Punkte bilden keine ausreichend zusammenhängende Fläche. Versuch einen anderen Referenzbereich.',
  'The active composition has no timeline data to use as a prototype source.':
    'Die aktive Komposition hat keine Timeline-Daten als Prototyp-Quelle.',
  'The agent did not get to check the errors; please check the graph.':
    'Der Agent hat die Fehler nicht mehr geprüft; bitte den Graphen kontrollieren.',
  'The always-on cloud room is not available for this project.':
    'Der ständig erreichbare Cloud-Raum ist für dieses Projekt nicht verfügbar.',
  'The assistant service cannot be reached right now. Editing by hand keeps working; try again in a moment.':
    'Der Assistent ist gerade nicht erreichbar. Von Hand bearbeiten geht weiter; versuch es gleich noch einmal.',
  'The beat artifact could not be loaded.': 'Die Beat-Daten konnten nicht geladen werden.',
  'The beat source cannot also be moved by its own rule.':
    'Die Beat-Quelle kann nicht von ihrer eigenen Regel verschoben werden.',
  'The beat source has too few beats for this member order and step.':
    'Die Beat-Quelle hat zu wenige Beats für diese Reihenfolge und Schrittweite.',
  'The beat source is missing.': 'Die Beat-Quelle fehlt.',
  'The browser could not decode this video.': 'Der Browser konnte dieses Video nicht dekodieren.',
  'The browser could not encode a sampled video frame.':
    'Der Browser konnte einen entnommenen Video-Frame nicht kodieren.',
  'The browser did not allow access to {names}.': 'Der Browser hat den Zugriff auf {names} nicht erlaubt.',
  'The browser did not decode a video image.': 'Der Browser hat kein Videobild dekodiert.',
  'The browser does not know where this file lies, so it cannot remove it; it is copied.':
    'Der Browser weiß nicht, wo diese Datei liegt, und kann sie deshalb nicht entfernen; sie wird kopiert.',
  'The browser does not support this HEVC configuration.': 'Der Browser unterstützt diese HEVC-Konfiguration nicht.',
  'The browser exposes WebGPU but could not select a GPU adapter.':
    'Der Browser bietet WebGPU, konnte aber keinen GPU-Adapter wählen.',
  'The bundled screenplay font is unavailable.': 'Die mitgelieferte Drehbuchschrift ist nicht verfügbar.',
  'The cable effect is unavailable.': 'Der Kabeleffekt ist nicht verfügbar.',
  'The cable effect was removed.': 'Der Kabeleffekt wurde entfernt.',
  'The caption source was not found.': 'Die Caption-Quelle wurde nicht gefunden.',
  'The caption track is locked.': 'Die Caption-Spur ist gesperrt.',
  'The capture audio encoder configuration is unsupported.':
    'Die Audio-Encoder-Einstellung der Aufnahme wird nicht unterstützt.',
  'The capture source dimensions are unavailable.': 'Die Maße der Aufnahmequelle sind nicht verfügbar.',
  'The capture source dimensions changed while a crop was active.':
    'Die Maße der Aufnahmequelle haben sich bei aktivem Zuschnitt geändert.',
  'The capture source has no video track.': 'Die Aufnahmequelle hat keine Videospur.',
  'The change is too large to share.': 'Die Änderung ist zu groß zum Teilen.',
  'The chosen folder ("{name}") is not {folder}. Choose exactly this folder.':
    'Der gewählte Ordner („{name}“) ist nicht {folder}. Wähle genau diesen Ordner.',
  'The chosen reference frame did not solve reliably. Choose a clearer frame with camera translation.':
    'Der gewählte Referenz-Frame ließ sich nicht verlässlich lösen. Wähle einen klareren Frame mit Kamerabewegung.',
  'The chosen word or pause range is too short.': 'Der gewählte Wort-/Pausenbereich ist zu kurz.',
  'The clip changed while baking. Bake again.': 'Der Clip hat sich beim Backen geändert. Backe erneut.',
  'The clip is unavailable, locked, or being exported.':
    'Der Clip ist nicht verfügbar, gesperrt oder wird gerade exportiert.',
  'The clip is unavailable, locked, or exporting.': 'Der Clip ist nicht verfügbar, gesperrt oder wird exportiert.',
  'The clip move differed from its validated plan.': 'Das Verschieben der Clips wich vom geprüften Plan ab.',
  'The clip source or trim changed. Track again.': 'Quelle oder Trimmung des Clips hat sich geändert. Tracke erneut.',
  'The cloud copy is read-only until its storage is paid. To keep editing between the devices, choose Back to the devices in People in this project.':
    'Die Cloud-Kopie ist schreibgeschützt, bis ihr Speicher bezahlt ist. Um zwischen den Geräten weiter zu bearbeiten, wähle „Zurück auf die Geräte“ unter „Personen in diesem Projekt“.',
  'The cloud copy is read-only until the storage is paid.':
    'Die Cloud-Kopie ist schreibgeschützt, bis der Speicher bezahlt ist.',
  'The cloud did not answer. It is tried again in a while.':
    'Die Cloud hat nicht geantwortet. Gleich geht es erneut los.',
  'The cloud refused the upload ({reason}).': 'Die Cloud hat den Upload abgelehnt ({reason}).',
  'The COLMAP dataset has no files to train.': 'Der COLMAP-Datensatz hat keine Dateien zum Trainieren.',
  'The COLMAP dataset has no sparse/ model.': 'Der COLMAP-Datensatz hat kein sparse/-Modell.',
  'The COLMAP model contains no usable sparse points.': 'Das COLMAP-Modell enthält keine brauchbaren Sparse-Punkte.',
  'The committed screen recording is missing from the Media Library.':
    'Die übernommene Bildschirmaufnahme fehlt in der Medienbibliothek.',
  'The connection to the exporting computer was lost.': 'Die Verbindung zum exportierenden Computer ist abgerissen.',
  'The contact outline is too small.': 'Der Kontaktumriss ist zu klein.',
  'The copy did not match the original; it was removed and the original stays.':
    'Die Kopie stimmte nicht mit dem Original überein; sie wurde entfernt, und das Original bleibt.',
  'the copy did not open': 'die Kopie ließ sich nicht öffnen',
  'The copy is no longer complete, so the original stays.':
    'Die Kopie ist nicht mehr vollständig, deshalb bleibt das Original.',
  'The copy of {path} could not be verified: {reason}': 'Die Kopie von {path} ließ sich nicht prüfen: {reason}',
  'the copy opened read-only': 'die Kopie ist schreibgeschützt',
  'The costs changed since you looked. Check them again.':
    'Die Kosten haben sich inzwischen geändert. Prüfe sie erneut.',
  'The credits of the paying person would not carry a month at the new size.':
    'Die Credits der zahlenden Person reichen bei der neuen Größe nicht für einen Monat.',
  'The cut end could not be set.': 'Schnittende nicht gesetzt.',
  'The cut range was not found after the first cut.':
    'Der Schnittbereich wurde nach dem ersten Schnitt nicht gefunden.',
  'The cut start could not be set.': 'Schnittanfang nicht gesetzt.',
  'The dataset ZIP contains too many files.': 'Die Datensatz-ZIP enthält zu viele Dateien.',
  'The dataset ZIP exceeds the 512 MB browser limit.':
    'Die Datensatz-ZIP überschreitet die Browsergrenze von 512 MB.',
  'The device that has this 3D sequence uses an older version of MasterSelects. It has to reload the page before it can send the files. You can also relink them here.':
    'Das Gerät mit dieser 3D-Sequenz nutzt eine ältere MasterSelects-Version. Es muss die Seite neu laden, bevor es die Dateien senden kann. Du kannst sie auch hier neu verknüpfen.',
  'The disk is full while copying {name}. Free {size} GB or more, then run it again to continue.':
    'Festplatte voll beim Kopieren von {name}. Schaffe mindestens {size} GB Platz und starte erneut, um fortzufahren.',
  'The disk is full.': 'Die Festplatte ist voll.',
  'The disk of the project folder is full, so your latest changes are not saved. They are still in this tab. Free space on that disk, then click to save again, or use Save As to put the project on another disk.':
    'Die Festplatte des Projektordners ist voll, deine letzten Änderungen sind nicht gespeichert. Sie sind noch in diesem Tab. Schaffe dort Platz und klicke, um erneut zu speichern, oder lege das Projekt mit „Speichern unter“ auf eine andere Festplatte.',
  'The document contains no machine-readable text.': 'Das Dokument enthält keinen maschinenlesbaren Text.',
  'The document XML is damaged.': 'Das Dokument-XML ist beschädigt.',
  'The editor cannot check whether the project is still in “{folder}”. Use Save As to continue with a copy.':
    'Der Editor kann nicht prüfen, ob das Projekt noch in „{folder}“ liegt. Mach mit „Speichern unter“ mit einer Kopie weiter.',
  'The editor cannot check whether the project is still in its old folder. Use Save As to continue with a copy.':
    'Der Editor kann nicht prüfen, ob das Projekt noch in seinem alten Ordner liegt. Mach mit „Speichern unter“ mit einer Kopie weiter.',
  "The editor's audio routing is not ready yet.": 'Das Audio-Routing des Editors ist noch nicht bereit.',
  'The export needs the original of {name}. {reason}': 'Der Export braucht das Original von {name}. {reason}',
  'The export needs the original of {names} and {count} more. Originals only travel over a direct connection to a device that has them. Try again when one is online, or link the file here.':
    { one: 'Der Export braucht das Original von {names} und {count} weiterer Datei. Originale kommen nur über eine direkte Verbindung zu einem Gerät, das sie hat. Versuch es erneut, wenn eines online ist, oder verknüpfe die Datei hier.', other: 'Der Export braucht das Original von {names} und {count} weiteren Dateien. Originale kommen nur über eine direkte Verbindung zu einem Gerät, das sie hat. Versuch es erneut, wenn eines online ist, oder verknüpfe die Datei hier.' },
  'The export needs the original of {names}. Originals only travel over a direct connection to a device that has them. Try again when one is online, or link the file here.':
    'Der Export braucht das Original von {names}. Originale kommen nur über eine direkte Verbindung zu einem Gerät, das sie hat. Versuch es erneut, wenn eines online ist, oder verknüpfe die Datei hier.',
  'The export was stopped.': 'Der Export wurde gestoppt.',
  'The face track or image mapping changed. Use Bake cables to estimate fresh depth.':
    'Gesichtstracking oder Bildzuordnung hat sich geändert. Nutze „Kabel backen“, um die Tiefe neu zu schätzen.',
  'The figure reaches {pixels} px below its ground.': 'Die Figur reicht {pixels} px unter ihren Boden.',
  'The file is not reachable.': 'Die Datei ist nicht erreichbar.',
  'The file is not reachable. Relink it or allow folder access, then scan again.':
    'Datei nicht erreichbar. Verknüpfe sie neu oder erlaube den Ordnerzugriff und such erneut.',
  'The file is on its way from another device.': 'Die Datei ist von einem anderen Gerät unterwegs.',
  'The Final Draft XML has no script content.': 'Das Final-Draft-XML enthält kein Drehbuch.',
  'The Final Draft XML is damaged.': 'Das Final-Draft-XML ist beschädigt.',
  'The finished file could not be fetched from the other computer.':
    'Die fertige Datei ließ sich nicht vom anderen Computer holen.',
  'The folder could not be chosen.': 'Der Ordner ließ sich nicht auswählen.',
  'The folder could not take over the project.': 'Der Ordner konnte das Projekt nicht übernehmen.',
  'The folder of "{name}" was not found. It was moved, renamed or deleted. Click "{name}" again to choose its folder.':
    'Ordner von „{name}“ nicht gefunden. Er wurde verschoben, umbenannt oder gelöscht. Klicke erneut auf „{name}“, um seinen Ordner zu wählen.',
  'The frame extraction canvas is unavailable.': 'Das Canvas zur Frame-Entnahme ist nicht verfügbar.',
  'The Gaussian splat could not be placed on the timeline.':
    'Der Gaussian Splat konnte nicht in die Timeline gelegt werden.',
  'The Gaussian Splat source is not loaded.': 'Die Gaussian-Splat-Quelle ist nicht geladen.',
  'The generated terrain could not be imported as a 3D model.':
    'Das erzeugte Gelände konnte nicht als 3D-Modell importiert werden.',
  'The generator is open source, but the underlying meme image may still be copyrighted.':
    'Der Generator ist Open Source, das zugrunde liegende Meme-Bild kann aber urheberrechtlich geschützt sein.',
  'The HEVC decoder configuration is missing.': 'Die HEVC-Decoder-Konfiguration fehlt.',
  'The HEVC decoder was closed.': 'HEVC-Decoder wurde geschlossen.',
  'The HEVC source was closed.': 'HEVC-Quelle wurde geschlossen.',
  'The HEVC stream has no decodable video packets.': 'HEVC enthält keine dekodierbaren Videopakete.',
  'The HEVC stream has no first video frame.': 'HEVC enthält kein erstes Videobild.',
  'The input delivered no audio track.': 'Der Eingang liefert keine Audiospur.',
  'The interrupted MP4 has no completely persisted media fragment to restore.':
    'Die unterbrochene MP4 hat kein vollständig gespeichertes Fragment zum Wiederherstellen.',
  'The kernel completed without a final Auto response.': 'Der Kernel endete ohne abschließende Auto-Antwort.',
  'The linked file has changed since import (different size). Relink the original.':
    'Die verknüpfte Datei hat sich seit dem Import geändert (andere Größe). Verknüpfe das Original neu.',
  'The live stream ended while it was starting.': 'Der Livestream endete schon beim Starten.',
  'The main computer could not be reached. Check that both devices are in the same network, that the project is open there, and that its firewall allows the Native Helper.':
    'Der Hauptcomputer war nicht erreichbar. Prüfe, ob beide Geräte im selben Netzwerk sind, das Projekt dort offen ist und seine Firewall den Native Helper zulässt.',
  'The marked range is too short.': 'Der markierte Bereich ist zu kurz.',
  'The marked transcript range was not found.': 'Der markierte Transcript-Bereich wurde nicht gefunden.',
  'The model geometry could not be read.': 'Die Modellgeometrie konnte nicht gelesen werden.',
  'The model source is not loaded.': 'Die Modellquelle ist nicht geladen.',
  'The Native Helper did not answer. Restart it and try again.':
    'Der Native Helper hat nicht geantwortet. Starte ihn neu und versuch es erneut.',
  'The network line could not be opened: {reason}': 'Die Netzwerkverbindung ließ sich nicht öffnen: {reason}',
  'The older version could not be kept': 'Die ältere Version ließ sich nicht behalten',
  'The older version is now the newest for everyone': 'Die ältere Version ist jetzt für alle die neueste',
  'The open project is not in temporary storage.': 'Das Projekt liegt nicht im vorübergehenden Speicher.',
  'The original changed after it was copied, so it stays.':
    'Das Original hat sich nach dem Kopieren geändert, deshalb bleibt es.',
  'The original could not go up because of an error on this device. It is tried again in the next pass.':
    'Das Original konnte wegen eines Fehlers auf diesem Gerät nicht hochgeladen werden. Der nächste Durchgang versucht es erneut.',
  'The original is kept in the cloud. Originals never come from there over mobile data, so it loads by itself as soon as this device is on Wi-Fi. You can also relink it here.':
    'Das Original liegt in der Cloud. Originale kommen von dort nie über mobile Daten, also lädt es von selbst, sobald dieses Gerät im WLAN ist. Du kannst es auch hier neu verknüpfen.',
  'The original is not in the cloud yet; the next pass tries again.':
    'Das Original ist noch nicht in der Cloud; der nächste Durchgang versucht es erneut.',
  'The original is on another device; it goes up from there.':
    'Das Original ist auf einem anderen Gerät; es wird von dort hochgeladen.',
  'The passphrase could not be checked. Try again.': 'Schlüsselwort nicht geprüft. Versuch es neu.',
  'The passphrase could not be saved. Try again.': 'Schlüsselwort nicht gespeichert. Versuch es neu.',
  'The passphrase is too short.': 'Das Schlüsselwort ist zu kurz.',
  'The payment can only go to someone who manages this project.':
    'Die Zahlung kann nur an jemanden gehen, der dieses Projekt verwaltet.',
  'The permanent copy could not be created. The temporary project was kept.':
    'Die dauerhafte Kopie ließ sich nicht anlegen. Das vorübergehende Projekt bleibt erhalten.',
  'The permanent copy could not be verified ({reason}). The temporary project was kept.':
    'Die dauerhafte Kopie ließ sich nicht prüfen ({reason}). Das vorübergehende Projekt bleibt erhalten.',
  'The photo could not be saved in the project folder.': 'Das Foto konnte nicht im Projektordner gespeichert werden.',
  'The picture from the other computer is not available': 'Das Bild vom anderen Computer ist nicht verfügbar',
  'The planning agent received one focused repair attempt but could not satisfy every required field. Your existing work was preserved.':
    'Der Planungsagent hatte einen gezielten Reparaturversuch, konnte aber nicht alle Pflichtfelder erfüllen. Deine bisherige Arbeit ist erhalten.',
  'The planning response was incomplete or internally inconsistent. Your existing work was preserved.':
    'Die Planungsantwort war unvollständig oder widersprüchlich. Deine bisherige Arbeit ist erhalten.',
  'The planning service did not respond': 'Der Planungsdienst hat nicht geantwortet',
  'The press sets the value from its velocity and it stays':
    'Der Druck setzt den Wert aus der Anschlagstärke, und er bleibt',
  'The production plan could not be validated': 'Der Produktionsplan konnte nicht geprüft werden',
  'The project archive was not completely copied into browser storage. Check the free space and try again.':
    'Das Projektarchiv wurde nicht vollständig in den Browserspeicher kopiert. Prüfe den freien Speicherplatz und versuch es noch einmal.',
  'The project changed while saving, so the app did not reload.':
    'Das Projekt hat sich beim Speichern geändert, daher wurde die App nicht neu geladen.',
  'The project could not be opened for editing here.': 'Das Projekt ließ sich hier nicht zum Bearbeiten öffnen.',
  'The project could not be paused for the move.': 'Das Projekt ließ sich für das Verschieben nicht anhalten.',
  'The project could not be saved ({reason}). No original was removed; run it again to continue.':
    'Das Projekt ließ sich nicht speichern ({reason}). Kein Original wurde entfernt; starte es noch einmal, um fortzufahren.',
  'The project could not be saved, so the app did not reload: {reason}':
    'Das Projekt konnte nicht gespeichert werden, daher wurde die App nicht neu geladen: {reason}',
  'The project could not be saved, so the app did not reload.':
    'Das Projekt konnte nicht gespeichert werden, daher wurde die App nicht neu geladen.',
  'The project could not be shared. Check the connection and try again.':
    'Das Projekt konnte nicht geteilt werden. Prüfe die Verbindung und versuch es erneut.',
  'The project description (project.msrepo.json) is missing.': 'Die Projektbeschreibung (project.msrepo.json) fehlt.',
  'The project file was repaired': 'Die Projektdatei wurde repariert',
  'The project folder "{name}" was not found. It was moved, renamed or deleted. Open it from the recent projects to choose its new place.':
    'Der Projektordner „{name}“ wurde nicht gefunden. Er wurde verschoben, umbenannt oder gelöscht. Öffne ihn über die zuletzt geöffneten Projekte, um seinen neuen Ort zu wählen.',
  'The project folder is not writable right now. Allow folder access in the toolbar, then try again.':
    'Der Projektordner ist gerade nicht beschreibbar. Erlaube den Ordnerzugriff in der Werkzeugleiste und versuch es erneut.',
  'The project folder is read-only or open in another tab':
    'Projektordner ist schreibgeschützt oder in anderem Tab offen',
  'The project has no saved state to export yet. Save once and try again.':
    'Das Projekt hat noch keinen gespeicherten Stand. Speichere einmal und versuch es erneut.',
  'The project is already kept in the cloud.': 'Das Projekt wird schon in der Cloud behalten.',
  'The project is not kept in the cloud.': 'Das Projekt wird nicht in der Cloud behalten.',
  'The project is open on another computer, but no connection to it came about. Ask them to bring its tab to the front, then try again. A VPN or a strict firewall can also block it.':
    'Das Projekt ist auf einem anderen Computer offen, aber keine Verbindung kam zustande. Bitte darum, den Tab nach vorn zu holen, und versuch es erneut. Auch ein VPN oder eine strenge Firewall kann sie blockieren.',
  'The project now opens from the chosen folder, but that copy could not be confirmed ({reason}). The temporary copy was kept, so nothing is lost: it stays listed as "Temporary" under the recent projects.':
    'Das Projekt öffnet sich jetzt aus dem gewählten Ordner, aber diese Kopie ließ sich nicht bestätigen ({reason}). Die vorübergehende Kopie bleibt erhalten, es geht also nichts verloren: Sie steht weiter als „Vorübergehend“ bei den zuletzt geöffneten Projekten.',
  'The project reached the size limit of the cloud.': 'Das Projekt hat die Größengrenze der Cloud erreicht.',
  'the project storage refused the file': 'der Projektspeicher hat die Datei abgelehnt',
  'The project was opened somewhere else meanwhile. Try again.':
    'Das Projekt wurde inzwischen woanders geöffnet. Versuch es noch einmal.',
  'The range could not be deleted.': 'Der Bereich konnte nicht gelöscht werden.',
  'The range could not be moved.': 'Bereich nicht verschoben.',
  'The reference frame could not be encoded': 'Das Referenzbild konnte nicht codiert werden',
  'The reference frame has no tracking.': 'Der Referenz-Frame hat kein Tracking.',
  'The removed transcript range is no longer available.': 'Der entfernte Transkriptbereich ist nicht mehr verfügbar.',
  'The requested source frame is missing.': 'Der angeforderte Quell-Frame fehlt.',
  'The saved camera model is incomplete.': 'Das gespeicherte Kameramodell ist unvollständig.',
  'The saved camera-solve dataset is missing.': 'Der gespeicherte Kamera-Solve-Datensatz fehlt.',
  'The saved controller photo could not be read.': 'Gespeichertes Controller-Foto nicht lesbar.',
  'The saved folder access for "{name}" is unavailable. Use Open existing to reconnect its project folder.':
    'Der gespeicherte Ordnerzugriff für „{name}“ ist nicht verfügbar. Verbinde den Projektordner über „Vorhandenes öffnen“ neu.',
  'The saved training checkpoint is incomplete.': 'Der gespeicherte Trainings-Checkpoint ist unvollständig.',
  'The saved training checkpoint is invalid.': 'Der gespeicherte Trainings-Checkpoint ist ungültig.',
  'The saved training dataset is missing.': 'Der gespeicherte Trainingsdatensatz fehlt.',
  'The scene plan could not be accepted': 'Der Szenenplan konnte nicht übernommen werden',
  'The screen capture audio worklet stopped unexpectedly.':
    'Das Audio-Worklet der Bildschirmaufnahme hat unerwartet gestoppt.',
  'The screen capture source could not be opened.': 'Die Quelle der Bildschirmaufnahme konnte nicht geöffnet werden.',
  'The screen recording has no persisted recovery data.':
    'Die Bildschirmaufnahme hat keine gespeicherten Wiederherstellungsdaten.',
  'The screen recording recovery data mixes positioned and sequential chunks.':
    'Die Wiederherstellungsdaten der Bildschirmaufnahme mischen positionierte und fortlaufende Stücke.',
  'The selected capture source stopped sharing.': 'Die gewählte Aufnahmequelle wird nicht mehr geteilt.',
  'The selected clip is locked or the timeline is being exported.':
    'Der gewählte Clip ist gesperrt oder die Timeline wird gerade exportiert.',
  'The selected H.265 setting cannot be used here, so this export uses {codec}. Choose H.264, VP9 or AV1 instead (the FFmpeg export has no H.265 either), or use Chrome on Windows or macOS.':
    'Die gewählte H.265-Einstellung geht hier nicht, daher nutzt dieser Export {codec}. Wähle stattdessen H.264, VP9 oder AV1 (der FFmpeg-Export hat auch kein H.265) oder nutze Chrome unter Windows oder macOS.',
  'The selected outline is too complex. Choose a clearer frame.':
    'Der gewählte Umriss ist zu komplex. Wähle einen klareren Frame.',
  'The selected project archive is empty.': 'Das gewählte Projektarchiv ist leer.',
  'The selected source clip does not belong to this tracking result.':
    'Der gewählte Quellclip gehört nicht zu diesem Tracking-Ergebnis.',
  'The selected source could not be placed on the timeline.':
    'Die gewählte Quelle konnte nicht in die Timeline gelegt werden.',
  'The selected source did not provide a video track.': 'Die gewählte Quelle liefert keine Videospur.',
  'The selected tracking asset is no longer available.': 'Das gewählte Tracking-Asset ist nicht mehr verfügbar.',
  'The selected video frame could not be decoded.': 'Der gewählte Video-Frame ließ sich nicht dekodieren.',
  'The server has no build info.': 'Der Server hat keine Build-Info.',
  'The sharing server did not let this browser in. Check your internet connection, reload the page and open the link again.':
    'Der Server zum Teilen hat diesen Browser nicht hereingelassen. Prüfe deine Internetverbindung, lade die Seite neu und öffne den Link erneut.',
  'The Slit Scan clip is unavailable, locked, or being exported.':
    'Der Slit-Scan-Clip ist nicht verfügbar, gesperrt oder wird gerade exportiert.',
  'The solved camera clip could not be created.': 'Der Clip der gelösten Kamera konnte nicht erstellt werden.',
  'The solved camera clip is unavailable.': 'Der Clip der gelösten Kamera ist nicht verfügbar.',
  'The solved camera has no coverage inside the selected source clip.':
    'Die gelöste Kamera deckt nichts im gewählten Quellclip ab.',
  'The solved camera intrinsics are invalid.': 'Die inneren Parameter der gelösten Kamera sind ungültig.',
  'The solved dataset contains fewer than two camera poses.':
    'Der gelöste Datensatz enthält weniger als zwei Kameraposen.',
  'The source blocks direct browser downloads. Open the source page to download it manually.':
    'Die Quelle blockiert direkte Downloads im Browser. Öffne die Quellseite und lade die Datei dort herunter.',
  'The source cable is missing.': 'Das Ausgangskabel fehlt.',
  'The source changed since import (different size).': 'Die Quelle hat sich seit dem Import geändert (andere Größe).',
  'The source clip has no monotonic media-time range for a solved camera.':
    'Der Quellclip hat keinen monotonen Medienzeitbereich für eine gelöste Kamera.',
  'The source decoder did not provide a usable frame size.':
    'Der Quelldecoder lieferte keine brauchbare Frame-Größe.',
  'The source decoder did not return the requested scan frame.':
    'Der Quelldecoder lieferte den angeforderten Scan-Frame nicht.',
  'The source download failed ({status}).': 'Download von der Quelle fehlgeschlagen ({status}).',
  'The source ended (sharing stopped or device removed).':
    'Die Quelle ist beendet (Freigabe gestoppt oder Gerät entfernt).',
  'The source has no HEVC video.': 'Die Quelle enthält kein HEVC-Video.',
  'The source has no timestamped video frames.': 'Die Quelle hat keine Video-Frames mit Zeitstempel.',
  'The source or composition changed. Bake again.': 'Quelle oder Komposition hat sich geändert. Backe erneut.',
  'The source or target track is missing.': 'Quell- oder Zielspur fehlt.',
  'The source returned an empty file.': 'Die Quelle hat eine leere Datei geliefert.',
  'The source track is locked.': 'Die Quellspur ist gesperrt.',
  'The source, selection, or stabilization changed while tracking. Previous settings were kept.':
    'Quelle, Auswahl oder Stabilisierung haben sich während des Trackings geändert. Die bisherigen Einstellungen bleiben.',
  'The surface corners are invalid.': 'Die Flächenecken sind ungültig.',
  'The tab that is editing this project did not respond. Switch to it (or close it) and try again.':
    'Der Tab, der dieses Projekt bearbeitet, antwortet nicht. Wechsle zu ihm (oder schließe ihn) und versuch es erneut.',
  'The terrain solver requires a pinhole camera model.': 'Der Gelände-Solver braucht ein Lochkameramodell.',
  'The text preset library is full.': 'Die Text-Preset-Bibliothek ist voll.',
  'The timeline changed while the Auto snapshot was being prepared.':
    'Die Timeline hat sich geändert, während der Auto-Schnappschuss vorbereitet wurde.',
  'The timeline changed while the hosted agent was reconnecting, so the run was stopped safely.':
    'Die Timeline hat sich geändert, während sich der gehostete Agent neu verbunden hat; der Lauf wurde sicher angehalten.',
  'The timeline segment to delete was not found.': 'Das zu löschende Timeline-Segment wurde nicht gefunden.',
  'The track "{name}" is locked.': 'Die Spur „{name}“ ist gesperrt.',
  'The tracking area is too small.': 'Der Tracking-Bereich ist zu klein.',
  'The tracking result contains an invalid solved camera pose.':
    'Das Tracking-Ergebnis enthält eine ungültige gelöste Kamerapose.',
  'The tracking result could not be saved.': 'Das Tracking-Ergebnis konnte nicht gespeichert werden.',
  'The tracking result has invalid camera intrinsics.': 'Das Tracking-Ergebnis hat ungültige innere Kameraparameter.',
  'The tracking result has no solved camera poses.': 'Das Tracking-Ergebnis hat keine gelösten Kameraposen.',
  'The tracking result has no valid terrain triangles to create a 3D scene.':
    'Das Tracking-Ergebnis hat keine gültigen Geländedreiecke für eine 3D-Szene.',
  'The training camera could not be placed on the timeline.':
    'Die Trainingskamera konnte nicht in die Timeline gelegt werden.',
  'The transcript range could not be restored.': 'Der Transkriptbereich konnte nicht wiederhergestellt werden.',
  'The transcript word was not found.': 'Das Transcript-Wort wurde nicht gefunden.',
  'The video source could not be decoded for visual ideation.':
    'Die Videoquelle ließ sich für die Bildideen nicht dekodieren.',
  'The WebGPU capability check failed.': 'Die WebGPU-Prüfung ist fehlgeschlagen.',
  'The word must not be empty.': 'Das Wort darf nicht leer sein.',
  'There is no direct connection to that computer, and finished files do not go through the relay.':
    'Es gibt keine direkte Verbindung zu dem Computer, und fertige Dateien gehen nicht über das Relay.',
  'There is no tracked object inside this clip.': 'In diesem Clip gibt es kein getracktes Objekt.',
  'These text settings cannot be saved as a preset.':
    'Diese Texteinstellungen lassen sich nicht als Preset speichern.',
  'Thigh': 'Schenkel',
  'Thirds': 'Drittel',
  'This {format} file has no readable document body.': 'Diese {format}-Datei hat keinen lesbaren Dokumentinhalt.',
  'This archive is not a supported document format.': 'Dieses Archiv ist kein unterstütztes Dokumentformat.',
  'This browser cannot capture tabs.': 'Dieser Browser kann keine Tabs aufnehmen.',
  'This browser cannot choose folders.': 'Dieser Browser kann keine Ordner auswählen.',
  'This browser cannot delete a single picked file; it is copied.':
    'Dieser Browser kann eine einzeln gewählte Datei nicht löschen; sie wird kopiert.',
  'This browser cannot encode H.264 depth video.': 'Dieser Browser kann kein H.264-Tiefenvideo codieren.',
  'This browser cannot open audio inputs.': 'Dieser Browser kann keine Audioeingänge öffnen.',
  'This browser cannot write project files. Update your browser before importing a project.':
    'Dieser Browser kann keine Projektdateien schreiben. Aktualisiere deinen Browser, bevor du ein Projekt importierst.',
  'This browser could not decode the image': 'Dieser Browser konnte das Bild nicht dekodieren',
  'This browser could not open its project storage. Private Browsing, in-app browsers, and low device storage can block it: open MasterSelects in a regular browser window, free some space, and try again.':
    'Dieser Browser konnte seinen Projektspeicher nicht öffnen. Privates Surfen, In-App-Browser und wenig freier Gerätespeicher können ihn blockieren: Öffne MasterSelects in einem normalen Browserfenster, schaffe etwas Platz und versuch es erneut.',
  'This browser did not give MasterSelects its permanent project storage, so projects are kept in a temporary browser database instead. They can be lost: Private Browsing and in-app browsers delete it when the window closes, and clearing site data removes it. Use Save permanently to keep your work.':
    'Dieser Browser hat MasterSelects keinen dauerhaften Projektspeicher gegeben, deshalb liegen Projekte in einer vorübergehenden Browser-Datenbank. Sie können verloren gehen: Privates Surfen und In-App-Browser löschen sie beim Schließen des Fensters, und das Löschen der Website-Daten entfernt sie. Nutze „Dauerhaft speichern“, um deine Arbeit zu behalten.',
  'This browser does not provide project file storage.': 'Dieser Browser bietet keinen Speicher für Projektdateien.',
  'This browser is missing project-file writing support. Update your browser before creating or saving projects.':
    'Diesem Browser fehlt das Schreiben von Projektdateien. Aktualisiere ihn, bevor du Projekte anlegst oder speicherst.',
  'This browser needs your permission again to read the media folders of this project.':
    'Dieser Browser braucht deine Erlaubnis, um die Medienordner dieses Projekts wieder zu lesen.',
  'This browser still refuses its permanent project storage. Save to a folder or download a .msproj archive instead.':
    'Dieser Browser verweigert weiter seinen dauerhaften Projektspeicher. Speichere stattdessen in einen Ordner oder lade ein .msproj-Archiv herunter.',
  'This cable bake is too large; use a shorter clip or fewer cables.':
    'Diese Kabelberechnung ist zu groß; nutze einen kürzeren Clip oder weniger Kabel.',
  'This clip has no centerable 3D geometry.': 'Dieser Clip hat keine zentrierbare 3D-Geometrie.',
  'This clip is already open in another Roto panel.': 'Dieser Clip ist schon in einem anderen Roto-Panel geöffnet.',
  'This clip is decoded in software instead, so playback and export are slower. For smooth editing, convert it to H.264, or use Chrome on Windows or macOS.':
    'Dieser Clip wird stattdessen in Software decodiert, daher sind Wiedergabe und Export langsamer. Für flüssiges Schneiden wandle ihn in H.264 um oder nutze Chrome unter Windows oder macOS.',
  'This clip is decoded in software on {threads} CPU threads instead, which needs more CPU than hardware decoding. If playback stutters, convert it to H.264, or use Chrome on Windows or macOS.':
    'Dieser Clip wird stattdessen in Software auf {threads} CPU-Threads decodiert, das braucht mehr CPU als Hardware-Decodierung. Ruckelt die Wiedergabe, wandle ihn in H.264 um oder nutze Chrome unter Windows oder macOS.',
  'This clip is governed by a composition rule. Release it from the rule before splitting.':
    'Dieser Clip gehört zu einer Kompositionsregel. Löse ihn aus der Regel, bevor du ihn teilst.',
  'This clip type cannot use a 2D tracking binding. Choose a 2D visual clip.':
    'Dieser Clip-Typ kann keine 2D-Tracking-Bindung nutzen. Wähle einen sichtbaren 2D-Clip.',
  'This computer is not connected to a network.': 'Dieser Computer ist mit keinem Netzwerk verbunden.',
  'This editor version does not match the room.': 'Diese Editor-Version passt nicht zum Raum.',
  'This file cannot be read on this device. Allow folder access, or relink it.':
    'Datei hier nicht lesbar. Erlaube den Ordnerzugriff oder verknüpfe sie neu.',
  'This file comes from {from}, who is not here right now. It comes by itself when {from} opens the project. You can also relink it here.':
    'Diese Datei kommt von {from}, gerade nicht da. Sie kommt von selbst, wenn {from} das Projekt öffnet. Du kannst sie auch hier neu verknüpfen.',
  'This file comes from {from}, whose device cannot send it right now. It comes by itself as soon as it can. You can also relink it here.':
    'Diese Datei kommt von {from}, deren Gerät sie gerade nicht senden kann. Sie kommt von selbst, sobald es geht. Du kannst sie auch hier neu verknüpfen.',
  'This file contains binary data, not readable text.': 'Diese Datei enthält Binärdaten, keinen lesbaren Text.',
  'This file has {size} MB. Tap to load the originals of this project, also over mobile data.':
    'Diese Datei hat {size} MB. Tippe, um die Originale dieses Projekts zu laden, auch über mobile Daten.',
  'This file has no preview for the cloud.': 'Diese Datei hat keine Vorschau für die Cloud.',
  'This file is on another device. It comes by itself when somebody who has it opens the project. You can also relink it here.':
    'Diese Datei ist auf einem anderen Gerät. Sie kommt von selbst, wenn jemand, der sie hat, das Projekt öffnet. Du kannst sie auch hier neu verknüpfen.',
  'This file is too large for the cloud.': 'Diese Datei ist zu groß für die Cloud.',
  'This file only travels over a direct connection, and your networks allow none right now. Put both devices into the same Wi-Fi, or relink the file here.':
    'Diese Datei kommt nur über eine direkte Verbindung, und eure Netzwerke erlauben gerade keine. Bring beide Geräte ins selbe WLAN oder verknüpfe die Datei hier neu.',
  'This folder already contains a converted project': 'Dieser Ordner enthält schon ein umgewandeltes Projekt',
  'This folder already contains a different project; choose an empty folder':
    'Dieser Ordner enthält schon ein anderes Projekt; wähle einen leeren Ordner',
  'This folder already contains a project. Open it with "Open project", or choose an empty folder for the new one.':
    'Dieser Ordner enthält schon ein Projekt. Öffne es mit „Projekt öffnen“ oder wähle einen leeren Ordner für das neue.',
  'This folder does not contain a MasterSelects project (no project.msrepo.json, project.json or .msproj file).':
    'Dieser Ordner enthält kein MasterSelects-Projekt (keine project.msrepo.json, project.json oder .msproj-Datei).',
  'This folder does not contain the project.': 'Dieser Ordner enthält das Projekt nicht.',
  'This folder holds the saved history of another project whose project.msrepo.json is missing. Choose an empty folder for the new project.':
    'Dieser Ordner enthält den gespeicherten Verlauf eines anderen Projekts, dessen project.msrepo.json fehlt. Wähle einen leeren Ordner für das neue Projekt.',
  'This invitation no longer works. Ask for a new link.':
    'Diese Einladung gilt nicht mehr. Bitte um einen neuen Link.',
  'This invitation no longer works. Editing also needs an account: sign in and open the link again.':
    'Diese Einladung gilt nicht mehr. Zum Bearbeiten brauchst du auch ein Konto: Melde dich an und öffne den Link erneut.',
  'This is a copy: the project is still in “{folder}”. Open it there, or use Save As to turn this copy into its own project.':
    'Das ist eine Kopie: Das Projekt liegt noch in „{folder}“. Öffne es dort oder mach diese Kopie mit „Speichern unter“ zu einem eigenen Projekt.',
  'This is a copy: the project is still in its old folder. Open it there, or use Save As to turn this copy into its own project.':
    'Das ist eine Kopie: Das Projekt liegt noch in seinem alten Ordner. Öffne es dort oder mach diese Kopie mit „Speichern unter“ zu einem eigenen Projekt.',
  'This is not a full path. Copy it from the address bar of your file manager.':
    'Das ist kein vollständiger Pfad. Kopiere ihn aus der Adresszeile deines Dateimanagers.',
  'This link does not fit the project. Ask for a new one.':
    'Dieser Link passt nicht zum Projekt. Bitte um einen neuen.',
  'This lock is made in a way this editor does not know.':
    'Dieses Schloss stammt aus einer neueren Version des Editors.',
  'This looks temporary. Your existing work was preserved; return to the last review and try again.':
    'Das sieht vorübergehend aus. Deine bisherige Arbeit ist erhalten; geh zur letzten Prüfung zurück und versuch es erneut.',
  'This MP4 export uses Opus audio in MP4 instead, which some players and editors (e.g. QuickTime) cannot open. For AAC, choose the .mov container (FFmpeg export with AAC audio), or use Chrome on Windows or macOS.':
    'Dieser MP4-Export nutzt stattdessen Opus-Audio in MP4, das manche Player und Schnittprogramme (z. B. QuickTime) nicht öffnen. Für AAC wähle den .mov-Container (FFmpeg-Export mit AAC-Audio) oder nutze Chrome unter Windows oder macOS.',
  'This MP4 export uses Opus audio in MP4 instead, which some players and editors (e.g. QuickTime) cannot open. For AAC, use Chrome on Windows or macOS.':
    'Dieser MP4-Export nutzt stattdessen Opus-Audio in MP4, das manche Player und Schnittprogramme (z. B. QuickTime) nicht öffnen. Für AAC nutze Chrome unter Windows oder macOS.',
  'This path ends in “{last}”, but the project folder is called “{folderName}”.':
    'Dieser Pfad endet auf „{last}“, aber der Projektordner heißt „{folderName}“.',
  'This PDF has no selectable text. Its original pages remain available; OCR is not available.':
    'Dieses PDF hat keinen markierbaren Text. Die Originalseiten bleiben verfügbar; OCR gibt es nicht.',
  'This project changed in another tab. Reload to see the latest saved state.':
    'Projekt wurde in einem anderen Tab geändert. Lade neu, um den neuesten Stand zu sehen.',
  'This project could not switch to typing together': 'Dieses Projekt konnte nicht auf gemeinsames Tippen umstellen',
  'This project has used up its relay traffic for this month. Put both devices into the same Wi-Fi, or relink the file here.':
    'Dieses Projekt hat sein Relay-Volumen für diesen Monat verbraucht. Bring beide Geräte ins selbe WLAN oder verknüpfe die Datei hier neu.',
  'This project is kept in browser storage. Save it to a folder first, then collect into that folder.':
    'Dieses Projekt liegt im Browserspeicher. Speichere es zuerst in einen Ordner und sammle dann in diesen Ordner.',
  'This project is no longer connected to others': 'Dieses Projekt ist nicht mehr mit anderen verbunden',
  'This project is not stored in this browser.': 'Dieses Projekt ist nicht in diesem Browser gespeichert.',
  'This project is open in another tab. Close the other tabs, then move it.':
    'Projekt ist in einem anderen Tab geöffnet. Schließe die anderen Tabs und verschiebe es dann.',
  'This project is open in another tab. Close the other tabs, then save it permanently.':
    'Projekt ist in einem anderen Tab geöffnet. Schließe die anderen Tabs und speichere es dann dauerhaft.',
  'This project is open read-only.': 'Projekt ist schreibgeschützt geöffnet.',
  'This project is read-only here.': 'Dieses Projekt ist hier schreibgeschützt.',
  'This project is read-only in this tab. Choose "Take over editing" at the top of the screen (on a phone, tap "Read-only") to edit here.':
    'Dieses Projekt ist in diesem Tab schreibgeschützt. Wähle oben „Bearbeitung übernehmen“ (auf dem Handy tippe auf „Schreibgeschützt“), um hier zu bearbeiten.',
  'This project is too large for the always-on cloud room.':
    'Dieses Projekt ist zu groß für den ständig erreichbaren Cloud-Raum.',
  'This project needs a newer MasterSelects version': 'Dieses Projekt braucht eine neuere MasterSelects-Version',
  'This project needs a newer version of MasterSelects. Reload the page to update.':
    'Dieses Projekt braucht eine neuere Version von MasterSelects. Lade die Seite neu, um zu aktualisieren.',
  'This project needs another MasterSelects version. Reload the page and try again.':
    'Dieses Projekt braucht eine andere MasterSelects-Version. Lade die Seite neu und versuch es erneut.',
  'This project was last edited in another folder, so it opened read-only. If you moved it, choose Continue here. If its old folder is on a drive that is not connected, connect the drive and open it there instead.':
    'Dieses Projekt wurde zuletzt in einem anderen Ordner bearbeitet und ist daher schreibgeschützt. Hast du es verschoben, wähle „Hier weitermachen“. Liegt der alte Ordner auf einem nicht angeschlossenen Laufwerk, schließ es an und öffne das Projekt dort.',
  'This rule is read-only.': 'Diese Regel ist schreibgeschützt.',
  'This selection produces too many mask vertices. Convert a shorter clip or export the mask video.':
    'Diese Auswahl ergibt zu viele Maskenpunkte. Wandle einen kürzeren Clip um oder exportiere das Maskenvideo.',
  'This source cannot be decoded for frame-synchronized tracking.':
    'Diese Quelle lässt sich für framegenaues Tracking nicht dekodieren.',
  'This source file is larger than the 250 MB import limit.':
    'Diese Quelldatei ist größer als die Importgrenze von 250 MB.',
  'This source has too many frames for surface tracking. Use a shorter source.':
    'Diese Quelle hat zu viele Frames für Flächen-Tracking. Nimm eine kürzere Quelle.',
  'This tab can only read the project. Take over editing first.':
    'Dieser Tab kann das Projekt nur lesen. Übernimm zuerst die Bearbeitung.',
  'This tab could not switch to read-only: {reason} Reload it.':
    'Dieser Tab konnte nicht in den Lesemodus wechseln: {reason} Lade ihn neu.',
  'This version is already the newest': 'Diese Version ist schon die neueste',
  'This version is no longer available.': 'Diese Version ist nicht mehr verfügbar.',
  'This video does not expose a usable frame size.': 'Dieses Video liefert keine brauchbare Frame-Größe.',
  'This video does not report a usable duration.': 'Dieses Video meldet keine brauchbare Dauer.',
  'This video is decoded in software for proxies and scene-cut scans, which takes longer and uses more CPU. Enable VA-API video decoding in Chrome if your GPU supports this codec, or use Chrome on Windows or macOS.':
    'Dieses Video wird für Proxys und Szenenschnitt-Suche in Software decodiert; das dauert länger und braucht mehr CPU. Schalte in Chrome die VA-API-Videodecodierung ein, wenn deine GPU diesen Codec kann, oder nutze Chrome unter Windows oder macOS.',
  'Time {time}': 'Zeit {time}',
  'Timeline changed while loading beats. Try again.':
    'Die Timeline hat sich beim Laden der Beats geändert. Versuch es noch einmal.',
  'Title safe': 'Title-Safe',
  'toggle': 'umschalten',
  'Toggle': 'Umschalten',
  'Toggle Edit Mode': 'Bearbeitungsmodus an/aus',
  'Toggle Hovered Tab Fullscreen': 'Tab unter Maus: Vollbild',
  'Toggle Loop': 'Schleife an/aus',
  'Toggle Mask Outline': 'Maskenumriss umschalten',
  'Toggle Rulers': 'Lineale umschalten',
  'Toggle Selected Vertex Handles': 'Punkt-Anfasser umschalten',
  'Toggle Timeline / Graph View': 'Timeline / Kurven umschalten',
  'Toggle timeline playback': 'Timeline-Wiedergabe umschalten',
  'Too few reliable 3D camera poses. Try a shorter range with textured ground and camera translation.':
    'Zu wenige verlässliche 3D-Kameraposen. Versuch einen kürzeren Bereich mit strukturiertem Boden und Kamerabewegung.',
  'Too many stored projects share this name. Rename the archive file and try again.':
    'Zu viele gespeicherte Projekte heißen so. Benenne die Archivdatei um und versuch es erneut.',
  'Too many tries. Wait an hour, then try again.': 'Zu viele Versuche. Versuch es in einer Stunde neu.',
  'Torso': 'Rumpf',
  'Torso passes through {name}.': 'Der Rumpf geht durch {name}.',
  'Track "{name}" is locked.': 'Spur „{name}“ ist gesperrt.',
  'Track "{track}" has input monitoring enabled; live monitored input is not rendered into export.':
    'Spur „{track}“ hat Eingangsmonitoring an; der live abgehörte Eingang wird nicht mit exportiert.',
  'Track "{track}" is record-armed; only recorded timeline clips are exported.':
    'Spur „{track}“ ist aufnahmebereit; exportiert werden nur aufgenommene Clips der Timeline.',
  'Track a range before exporting a mask video.': 'Tracke einen Bereich, bevor du ein Maskenvideo exportierst.',
  'Track and stabilize Slit Scan object': 'Slit-Scan-Objekt tracken und stabilisieren',
  'Track at most 18,000 source frames at once. Trim the clip first.':
    'Tracke höchstens 18.000 Quellframes auf einmal. Trimme zuerst den Clip.',
  'Track Select Backward Tool': 'Spur rückwärts wählen',
  'Track Select Forward All Tracks Tool': 'Alle Spuren vorwärts wählen',
  'Track Select Forward Tool': 'Spur vorwärts wählen',
  'Track this face precisely first.': 'Tracke dieses Gesicht zuerst präzise.',
  'Tracked frames contain a gap. Track the missing interval before export.':
    'Die getrackten Frames haben eine Lücke. Tracke den fehlenden Abschnitt vor dem Export.',
  'Tracked surface or object; always visible while you edit it':
    'Getrackte Fläche oder Objekt; immer sichtbar, während du sie bearbeitest',
  'Tracking {count} source frames': '{count} Quellframes werden getrackt',
  'Tracking backward · {percent}%': 'Tracking rückwärts · {percent} %',
  'Tracking cancelled': 'Tracking abgebrochen',
  'Tracking failed': 'Tracking fehlgeschlagen',
  'Tracking forward · {percent}%': 'Tracking vorwärts · {percent} %',
  'Tracking landmarks': 'Landmarks werden getrackt',
  'Training is not complete.': 'Training nicht abgeschlossen.',
  'Transcribing range {range}/{total}...': 'Bereich {range}/{total} wird transkribiert …',
  'Transcript completed but could not be saved to the project.':
    'Das Transkript ist fertig, konnte aber nicht im Projekt gespeichert werden.',
  'Transcript source or caption not found.': 'Transcript-Quelle oder Caption wurde nicht gefunden.',
  'Trigger slot {slot}': 'Slot {slot} auslösen',
  'Trim the clip to 18,000 output frames or fewer before converting to a mask.':
    'Kürze den Clip auf höchstens 18.000 Ausgabe-Frames, bevor du ihn in eine Maske umwandelst.',
  'Trim the clip to 18,000 output frames or fewer before creating its mask.':
    'Kürze den Clip auf höchstens 18.000 Ausgabe-Frames, bevor du seine Maske erstellst.',
  'True peak is stored as a 4x cubic-interpolated preview meter value.':
    'True Peak wird als 4-fach kubisch interpolierter Vorschau-Messwert gespeichert.',
  'True-peak ceiling is only applied when the master limiter is enabled.':
    'Die True-Peak-Obergrenze gilt nur bei eingeschaltetem Master-Limiter.',
  'Twitch stats request failed ({status}): invalid response.':
    'Twitch-Statistik fehlgeschlagen ({status}): ungültige Antwort.',
  'Twitch stats request failed: network error.': 'Twitch-Statistik fehlgeschlagen: Netzwerkfehler.',
  'two song versions': 'zwei Songfassungen',
  'Typing together is on in this project': 'Gemeinsames Tippen ist in diesem Projekt an',
  'Undo edit': 'Rückgängig',
  'Unfilled': 'Leer',
  'Ungroup Tracks': 'Gruppe auflösen',
  'Uninstall failed': 'Entfernen fehlgeschlagen',
  'Unsupported reconstruction version.': 'Nicht unterstützte Rekonstruktionsversion.',
  'Unsupported scan video rotation.': 'Nicht unterstützte Drehung des Scan-Videos.',
  'Unsupported sole profile.': 'Nicht unterstütztes Sohlenprofil.',
  'Unsupported video rotation.': 'Nicht unterstützte Videodrehung.',
  'Update Fade': 'Blende ändern',
  'Update Keyframes': 'Keyframes ändern',
  'Update note': 'Note ändern',
  'Update note duration': 'Notenlänge ändern',
  'Update project metadata': 'Projektdaten aktualisieren',
  'Update transform': 'Transformation ändern',
  'Update Transition': 'Übergang ändern',
  'Update tuplet note': 'Tolennote ändern',
  'Updating frame preview...': 'Vorschau wird aktualisiert …',
  'Updating the current selection.': 'Aktuelle Auswahl wird geändert.',
  'Updating the timeline position.': 'Timeline-Position wird geändert.',
  'Uploading media needs an account.': 'Medien hochladen braucht ein Konto.',
  'Uploading range {range}/{total} to {provider}...': 'Bereich {range}/{total} geht an {provider} …',
  'Uploading stopped because of an error on this device. It is tried again in a minute.':
    'Das Hochladen hat wegen eines Fehlers auf diesem Gerät gestoppt. In einer Minute geht es erneut los.',
  'Uploading to {provider}...': 'Wird an {provider} gesendet …',
  'Uploading to cloud: {done} of {count} files':
    { one: 'Lade in die Cloud: {done} von {count} Datei', other: 'Lade in die Cloud: {done} von {count} Dateien' },
  'Uploading video to AI server...': 'Video geht an den KI-Server …',
  'Upper Arm': 'Oberarm',
  'Upper lip center': 'Oberlippe Mitte',
  'Upright axis': 'Senkrechte Achse',
  'Use Embedded Texture': 'Eingebettete Textur nutzen',
  'Use local grades': 'Lokales Grading nutzen',
  'Use my value': 'Meinen Wert nehmen',
  'Use remote grades': 'Remote-Grading nutzen',
  'Validate {step}': '{step} prüfen',
  'Vector Animation': 'Vektoranimation',
  'Vector Animation / Data Binding': 'Vektoranimation / Datenbindung',
  'Verify media source': 'Medienquelle prüfen',
  'Verifying depth model': 'Tiefenmodell wird geprüft',
  'Video and linked-audio placements use the timeline frame grid.':
    'Video und verknüpftes Audio rasten auf das Frame-Raster der Timeline ein.',
  'Video could not provide a tracking frame': 'Das Video lieferte keinen Frame zum Tracken',
  'Video seek timed out at {time}s': 'Zeitlimit beim Springen ({time} s)',
  'View direction': 'Blickrichtung',
  'Wait for Preview to appear, then reopen 3D Scan. No second mobile GPU adapter was requested.':
    'Warte, bis die Vorschau erscheint, und öffne 3D-Scan dann erneut. Es wurde kein zweiter mobiler GPU-Adapter angefordert.',
  'Waiting for {from}': 'Wartet auf {from}',
  'Waiting for a safe training checkpoint…': 'Warte auf einen sicheren Trainings-Checkpoint …',
  'Waiting for the browser to start the background reader':
    'Warte darauf, dass der Browser den Hintergrundleser startet',
  'Waiting for the export to finish…': 'Warten, bis der Export fertig ist …',
  'Waiting for Wi-Fi': 'Wartet auf WLAN',
  'Waits for a connection without mobile data.': 'Wartet auf eine Verbindung ohne mobile Daten.',
  'Waveform pyramid storage complete': 'Wellenformpyramide gespeichert',
  'WebGPU adapter': 'WebGPU-Adapter',
  'WebGPU is needed to show the lens-corrected guide image.':
    'Für das objektivkorrigierte Hilfsbild wird WebGPU gebraucht.',
  'WebGPU is unavailable. Use current Chrome or Edge on a supported GPU.':
    'WebGPU ist nicht verfügbar. Nutze ein aktuelles Chrome oder Edge auf einer unterstützten GPU.',
  'WebGPU probe failed': 'WebGPU-Prüfung fehlgeschlagen',
  'WebGPU works, but this adapter lacks the subgroup feature required by Brush training.':
    'WebGPU läuft, aber diesem Adapter fehlt die Subgroup-Funktion, die das Brush-Training braucht.',
  'What it belonged to is gone.': 'Das, wozu er gehörte, ist weg.',
  'What the scene camera sees, as a cone': 'Was die Szenenkamera sieht, als Kegel',
  'Where the layer is one frame earlier and later': 'Wo die Ebene einen Frame früher und später ist',
  'Within tolerance': 'In der Toleranz',
  'Word and pause cuts are not available yet for clips with changed speed or reverse.':
    'Wort-/Pausenschnitte sind für Speed- oder Reverse-Clips noch nicht verfügbar.',
  'World grid: the floor, or the plane of the Front and Side views':
    'Weltraster: der Boden oder die Ebene der Vorder- und Seitenansicht',
  'World origin': 'Weltursprung',
  'World X axis (red)': 'X-Achse der Welt (rot)',
  'World Y axis (green) in the grid of the Front and Side views':
    'Y-Achse der Welt (grün) im Raster der Vorder- und Seitenansicht',
  'World Z axis (blue)': 'Z-Achse der Welt (blau)',
  'Write a prompt before starting chat.': 'Schreib vor dem Chat einen Prompt.',
  'X axis': 'X-Achse',
  'Y axis': 'Y-Achse',
  'You can view this project, but not edit it.': 'Du kannst dieses Projekt ansehen, aber nicht bearbeiten.',
  'You see a preview while the original is loading from the cloud.':
    'Du siehst eine Vorschau, während das Original aus der Cloud lädt.',
  'You see a preview while the original is loading.': 'Du siehst eine Vorschau, während das Original lädt.',
  'You see a preview. {detail}': 'Du siehst eine Vorschau. {detail}',
  'You see a preview. Loading the original is paused on this device; continue it in the transfers window.':
    'Du siehst eine Vorschau. Das Laden des Originals ist auf diesem Gerät pausiert; setze es im Übertragungsfenster fort.',
  'You see a preview. The original could not be kept on this device: {reason}':
    'Du siehst eine Vorschau. Das Original ließ sich auf diesem Gerät nicht behalten: {reason}',
  'You see a preview. The original has {size} MB. Tap to load the originals of this project, also over mobile data.':
    'Du siehst eine Vorschau. Das Original hat {size} MB. Tippe, um die Originale dieses Projekts zu laden, auch über mobile Daten.',
  'You see a preview. The original only travels over a direct connection, and there is none right now. It comes by itself as soon as there is one. Being in the same Wi-Fi usually helps.':
    'Du siehst eine Vorschau. Das Original kommt nur über eine direkte Verbindung, und gerade gibt es keine. Es kommt von selbst, sobald es eine gibt. Dasselbe WLAN hilft meistens.',
  'Your assistant, other tab': 'Dein Assistent, anderer Tab',
  'Your changes are kept in this tab and saved as soon as access is allowed again.':
    'Deine Änderungen bleiben in diesem Tab und werden gespeichert, sobald der Zugriff wieder erlaubt ist.',
  'Your copy is not kept on this device': 'Deine Kopie bleibt nicht auf diesem Gerät',
  'Your copy is stored in this browser': 'Deine Kopie ist in diesem Browser gespeichert',
  'Your credits do not cover this month: {count} credits are needed.':
    { one: 'Deine Credits reichen nicht für diesen Monat: {count} Credit ist nötig.', other: 'Deine Credits reichen nicht für diesen Monat: {count} Credits sind nötig.' },
  'Your credits do not cover this month.': 'Deine Credits reichen nicht für diesen Monat.',
  'Your newest edits have not reached the others yet.': 'Deine neuesten Änderungen sind noch nicht bei den anderen.',
  'Your node graph edits were reset (Undo brings them back).':
    'Deine Änderungen am Node-Graph wurden zurückgesetzt (Rückgängig holt sie zurück).',
  'Your other device': 'Dein anderes Gerät',
  'Your story and existing project media are still intact. Return to the last review and try again.':
    'Deine Geschichte und die Projektmedien sind unverändert. Geh zur letzten Prüfung zurück und versuch es erneut.',
  'Your value could not be put back': 'Dein Wert ließ sich nicht zurücksetzen',
  'YouTube request failed ({status}).': 'YouTube-Anfrage fehlgeschlagen ({status}).',
  'Z axis': 'Z-Achse',
  'Zoom Tool': 'Zoom',
};
