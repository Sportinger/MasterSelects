import type { Catalog } from '../../catalog';

/** The phone editor. Which file a text stands in and the order come from `node scripts/i18n.mjs arrange`; edit the translations. */
export const phoneTexts: Catalog = {
  '"{name}" added at the playhead.': '„{name}“ am Abspielkopf hinzugefügt.',
  '"{name}" cannot move into itself or one of its own folders.':
    '„{name}“ kann nicht in sich selbst oder einen eigenen Unterordner.',
  '"{name}" could not be linked: {reason}.': '„{name}“ ließ sich nicht verknüpfen: {reason}.',
  '"{name}" could not be linked.': '„{name}“ ließ sich nicht verknüpfen.',
  '"{name}" could not be relinked.': '„{name}“ ließ sich nicht neu verknüpfen.',
  '"{name}" could not be reopened.': '„{name}“ ließ sich nicht wieder öffnen.',
  '"{name}" could not be restored: {error}.': '„{name}“ nicht wiederhergestellt: {error}.',
  '"{name}" has no sound to draw.': '„{name}“ hat keinen Ton zum Zeichnen.',
  '"{name}" is already showing.': '„{name}“ wird schon gezeigt.',
  '"{name}" is missing. Relink it first.': '„{name}“ fehlt. Verknüpfe es zuerst neu.',
  '"{name}" is open, but its {format} canvas is not saved yet. Watch the save status.':
    '„{name}“ ist offen, aber das Bildformat {format} ist noch nicht gespeichert. Achte auf den Speicherstatus.',
  '"{name}" is removed in the full editor': '„{name}“ wird im vollen Editor entfernt',
  '"{name}" leave the project. Files on your phone stay untouched.':
    '„{name}“ verlässt das Projekt. Dateien auf deinem Handy bleiben unberührt.',
  '"{name}" linked as a proxy.': '„{name}“ als Proxy verknüpft.',
  '“{name}” marked. Tap Bake to pre-render it.': '„{name}“ markiert. Tippe auf Backen.',
  '"{name}" saved to your downloads.': '„{name}“ in deinen Downloads gespeichert.',
  '"{name}" stays temporary: {error}': '„{name}“ bleibt temporär: {error}',
  '{action} failed: {error}': '{action} fehlgeschlagen: {error}',
  '{action} failed: {reason}.': '{action} gescheitert: {reason}.',
  '{action} has no handler.': '{action} hat keine Funktion.',
  '{action} is unavailable while an export is running.': '{action} ist während eines Exports nicht verfügbar.',
  '{action} was not applied: {reason}': '{action} wurde nicht ausgeführt: {reason}',
  '{added} of {total} added. {problem}': '{added} von {total} hinzugefügt. {problem}',
  '{clip} has no animation to copy. Key it with the diamond first.':
    '{clip} hat keine Animation zum Kopieren. Setze zuerst Keyframes mit der Raute.',
  '{controls} are driven by a node on {count} clips and stayed unchanged there. {hint}':
    { one: '{controls} werden auf {count} Clip von einem Node gesteuert und blieben dort unverändert. {hint}', other: '{controls} werden auf {count} Clips von einem Node gesteuert und blieben dort unverändert. {hint}' },
  '{controls} is driven by a node on {count} clips and stayed unchanged there. {hint}':
    { one: '{controls} wird auf {count} Clip von einem Node gesteuert und blieb dort unverändert. {hint}', other: '{controls} wird auf {count} Clips von einem Node gesteuert und blieb dort unverändert. {hint}' },
  '{corner} horizontal position in percent': '{corner}: horizontale Position in Prozent',
  '{corner} vertical position in percent': '{corner}: vertikale Position in Prozent',
  '{count} audio clips have no picture':
    { one: '{count} Audioclip hat kein Bild', other: '{count} Audioclips haben kein Bild' },
  '{count} beats': { one: '{count} Beat', other: '{count} Beats' },
  '{count} clips are on a locked track':
    { one: '{count} Clip liegt auf gesperrter Spur', other: '{count} Clips liegen auf gesperrter Spur' },
  '{count} clips of {track} now start on the beat. Done keeps it, Cancel undoes it.':
    { one: '{count} Clip von {track} sitzt jetzt auf dem Beat. „Fertig“ behält, „Abbrechen“ verwirft.', other: '{count} Clips von {track} sitzen jetzt auf dem Beat. „Fertig“ behält, „Abbrechen“ verwirft.' },
  '{count} clips with sound': { one: '{count} Clip mit Ton', other: '{count} Clips mit Ton' },
  '{count} effect keyframes (a Look keeps the values at rest, not the animation)':
    { one: '{count} Effekt-Keyframe (ein Look behält die Werte in Ruhe, nicht die Animation)', other: '{count} Effekt-Keyframes (ein Look behält die Werte in Ruhe, nicht die Animation)' },
  '{count} files became {items} (numbered files were joined into a sequence).':
    { one: 'Aus {count} Datei wurden {items} (nummerierte Dateien wurden zu einer Sequenz verbunden).', other: 'Aus {count} Dateien wurden {items} (nummerierte Dateien wurden zu einer Sequenz verbunden).' },
  '{count} files became {items}.':
    { one: 'Aus {count} Datei wurden {items}.', other: 'Aus {count} Dateien wurden {items}.' },
  '{count} guides.': { one: '{count} Hilfslinie.', other: '{count} Hilfslinien.' },
  '{count} had no matching file.': '{count} ohne passende Datei.',
  '{count} items leave the project. Files on your phone stay untouched.':
    '{count} Elemente verlassen das Projekt. Dateien auf deinem Handy bleiben unberührt.',
  '{count} keyframes deleted. Done keeps it as one undo step; Cancel brings them back.':
    { one: '{count} Keyframe gelöscht. Fertig behält es als einen Rückgängig-Schritt; Abbrechen holt ihn zurück.', other: '{count} Keyframes gelöscht. Fertig behält es als einen Rückgängig-Schritt; Abbrechen holt sie zurück.' },
  '{count} keys': { one: '{count} Keyframe', other: '{count} Keyframes' },
  '{count} Library items': { one: '{count} Bibliothekselement', other: '{count} Bibliothekselemente' },
  '{count} masks from the full editor stay as they are; a mask you make here is added on top.':
    { one: 'Eine Maske aus dem vollen Editor bleibt, wie sie ist; eine Maske, die du hier machst, kommt dazu.', other: '{count} Masken aus dem vollen Editor bleiben, wie sie sind; eine Maske, die du hier machst, kommt dazu.' },
  '{count} masks from the full editor stay as they are.':
    { one: 'Eine Maske aus dem vollen Editor bleibt, wie sie ist.', other: '{count} Masken aus dem vollen Editor bleiben, wie sie sind.' },
  '{count} missing – pick the files to relink': '{count} fehlen – Dateien zum Neuverknüpfen auswählen',
  '{count} on a locked track left out': '{count} auf gesperrter Spur ausgelassen',
  '{count} points, closed. Drag a point, tap a segment to add one.':
    { one: '{count} Punkt, geschlossen. Punkt ziehen, Segment antippen für neuen.', other: '{count} Punkte, geschlossen. Punkt ziehen, Segment antippen für neuen.' },
  '{count} points. Drag a point, tap a segment to add one.':
    { one: '{count} Punkt. Punkt ziehen, Segment antippen für neuen.', other: '{count} Punkte. Punkt ziehen, Segment antippen für neuen.' },
  '{count} points. Tap the first point (or Close path) to close the mask.':
    '{count} Punkte. Tippe den ersten Punkt (oder Pfad schließen) an, um die Maske zu schließen.',
  '{count} points. Tap to add more; a mask needs at least {min}.':
    { one: '{count} Punkt. Tippe für weitere; eine Maske braucht mindestens {min}.', other: '{count} Punkte. Tippe für weitere; eine Maske braucht mindestens {min}.' },
  '{count} selected clips skipped: {reason}.':
    { one: '{count} ausgewählter Clip übersprungen: {reason}.', other: '{count} ausgewählte Clips übersprungen: {reason}.' },
  '{count} selected without sound': '{count} ausgewählt ohne Ton',
  '{count} stems on this clip. Mix them under All parameters.':
    { one: '{count} Stem auf diesem Clip. Misch ihn unter „Alle Parameter“.', other: '{count} Stems auf diesem Clip. Misch sie unter „Alle Parameter“.' },
  '{count} titles picked. Sizes change by the same step; each title keeps its own size.':
    { one: '{count} Titel gewählt. Größen ändern sich im selben Schritt; jeder Titel behält seine eigene Größe.', other: '{count} Titel gewählt. Größen ändern sich im selben Schritt; jeder Titel behält seine eigene Größe.' },
  '{count} tool calls': { one: '{count} Werkzeugaufruf', other: '{count} Werkzeugaufrufe' },
  '{count} tools · {ready} ready now':
    { one: '{count} Werkzeug · {ready} sofort bereit', other: '{count} Werkzeuge · {ready} sofort bereit' },
  '{count} YouTube results.': { one: '{count} YouTube-Ergebnis.', other: '{count} YouTube-Ergebnisse.' },
  '{description} Needs sign-in.': '{description} Anmeldung nötig.',
  '{editor} editor': 'Editor: {editor}',
  '{effect} added with a gentle starting point.': '{effect} mit einem sanften Startwert hinzugefügt.',
  '{effect} could not be added.': '{effect} ließ sich nicht hinzufügen.',
  '{effect} has no main slider: it is on or off here. Its settings are under All parameters.':
    '{effect} hat keinen Hauptregler: hier ist er nur an oder aus. Seine Einstellungen stehen unter Alle Parameter.',
  '{effect} has no single main value: it is on or off here. Its settings are under All parameters.':
    '{effect} hat keinen Hauptwert: Hier nur an oder aus. Einstellungen unter „Alle Parameter“.',
  '{effect} is experimental: {note}': '{effect} ist experimentell: {note}',
  '{effect} on': '{effect} an',
  '{export} (top right) renders and shares the video.': '{export} (oben rechts) rendert und teilt das Video.',
  '{family} transitions': 'Übergänge: {family}',
  '{file} – {composition}: {count} clips':
    { one: '{file} – {composition}: {count} Clip', other: '{file} – {composition}: {count} Clips' },
  '{file} · tap Add to place it': '{file} · Hinzufügen tippen',
  '{file} is ready ({size} KB).': '{file} ist bereit ({size} KB).',
  '{filter} · {clips}': '{filter} · {clips}',
  '{font} could not be loaded (offline?). The title shows a fallback font until it loads.':
    '{font} konnte nicht geladen werden (offline?). Bis dahin zeigt der Titel eine Ersatzschrift.',
  '{font} has no bold weight. Pick another font for bold text.':
    '{font} hat keinen fetten Schnitt. Wähle für fetten Text eine andere Schrift.',
  '{format} sequence': '{format}-Sequenz',
  '{job} has no {action} command.': '{job} hat keinen Befehl „{action}“.',
  '{label} applied to the range.': '{label} auf den Bereich angewendet.',
  '{label} arrives with milestone {milestone} of the phone editor. {hint}':
    '{label} kommt mit Meilenstein {milestone} des Handy-Editors. {hint}',
  '{label} did not run.': '{label} lief nicht.',
  '{label} failed: {error}': '{label} fehlgeschlagen: {error}',
  '{label} failed: {error}.': '{label} fehlgeschlagen: {error}.',
  '{label} failed: {reason}': '{label} fehlgeschlagen: {reason}',
  '{label} has no handler yet.': '{label} hat noch keine Funktion.',
  '{label} is not available yet': '{label} gibt es noch nicht',
  '{label} was already closed.': '{label} war schon geschlossen.',
  '{label} was refused by the editor (empty range, locked track or not an audio clip).':
    '{label} wurde vom Editor abgelehnt (leerer Bereich, gesperrte Spur oder kein Audioclip).',
  '{label}: earlier changes in this sheet were discarded. Check the result before Done.':
    '{label}: Frühere Änderungen in diesem Fenster wurden verworfen. Prüfe das Ergebnis vor Fertig.',
  '{label}: select a range of the sound first.': '{label}: Wähl zuerst einen Bereich des Tons aus.',
  '{label}: the change failed ({error}).': '{label}: Änderung fehlgeschlagen ({error}).',
  '{label}: the change failed.': '{label}: Änderung fehlgeschlagen.',
  '{label}: the changes were discarded before Done. Please make them again.':
    '{label}: Die Änderungen wurden vor Fertig verworfen. Bitte mach sie noch einmal.',
  '{media} adds clips; tap a clip for its tools, swipe the timeline to scrub.':
    '{media} fügt Clips hinzu; tippe einen Clip für Werkzeuge, wisch die Timeline zum Scrubben.',
  '{message}. {clips} are shorter than the animation: keys past the end sit at the end':
    { one: '{message}. {clips} ist kürzer als die Animation: Keyframes hinter dem Ende sitzen am Ende', other: '{message}. {clips} sind kürzer als die Animation: Keyframes hinter dem Ende sitzen am Ende' },
  '{message}. Done keeps it as one undo step; Cancel takes it back.':
    '{message}. Fertig = ein Rückgängig-Schritt; Abbrechen nimmt es zurück.',
  '{minutes} min {seconds} s': '{minutes} min {seconds} s',
  '{name} · {count} effects': { one: '{name} · {count} Effekt', other: '{name} · {count} Effekte' },
  '{name} · {width}×{height} · {fps} fps': '{name} · {width}×{height} · {fps} fps',
  '{name} (sound of the selected video)': '{name} (Ton des ausgewählten Videos)',
  '{name} (the {count} other selected clips stay unchanged)':
    { one: '{name} (der {count} andere ausgewählte Clip bleibt unverändert)', other: '{name} (die {count} anderen ausgewählten Clips bleiben unverändert)' },
  '{name} and {count} more': { one: '{name} und {count} weiterer', other: '{name} und {count} weitere' },
  '{name} and {count} more get the same values':
    { one: '{name} und {count} weiterer bekommen dieselben Werte', other: '{name} und {count} weitere bekommen dieselben Werte' },
  '{name} could not be copied into the project ({reason}). It works until the page reloads.':
    '{name} ließ sich nicht ins Projekt kopieren ({reason}). Es funktioniert, bis die Seite neu lädt.',
  '{name} could not be imported: {reason}.': '{name} ließ sich nicht importieren: {reason}.',
  '{name} could not be imported.': '{name} ließ sich nicht importieren.',
  '{name} could not be placed: {reason}.': '{name} ließ sich nicht platzieren: {reason}.',
  '{name} has no linked sound to extract: its audio is already a separate clip, or the video has no sound.':
    '{name} hat keinen verknüpften Ton zum Extrahieren: Sein Audio ist schon ein eigener Clip, oder das Video hat keinen Ton.',
  '{name} has no media file loaded on this device yet (relink or wait for it to load).':
    '{name} hat auf diesem Gerät noch keine geladene Mediendatei (neu verknüpfen oder warten, bis sie lädt).',
  '{name} has no mix control, so its strength cannot change. Its effects can be edited in Effects.':
    '{name} hat keinen Mischregler, die Stärke lässt sich nicht ändern. Die Effekte kannst du unter Effekte bearbeiten.',
  '{name} has no sound to transcribe.': '{name} hat keinen Ton zum Transkribieren.',
  '{name} has no transcript yet. Transcribe it first.': '{name} hat noch kein Transkript. Transkribiere zuerst.',
  '{name} is {duration} s long, shorter than the {used} s this clip uses: the end shows its last frame or stays empty.':
    '{name} ist {duration} s lang, kürzer als die {used} s, die dieser Clip nutzt: Das Ende zeigt sein letztes Frame oder bleibt leer.',
  '{name} is not a video; only a video can replace a video clip.':
    '{name} ist kein Video; nur ein Video kann einen Videoclip ersetzen.',
  '{name} is not a video. Pick a video file.': '{name} ist kein Video. Wähle eine Videodatei.',
  '{name} is on a locked track. Unlock it in the full editor first.':
    '{name} liegt auf einer gesperrten Spur. Entsperr sie zuerst im vollen Editor.',
  '{name} is only linked for this session. Pick it again after reloading.':
    '{name} ist nur für diese Sitzung verknüpft. Wähle es nach dem Neuladen erneut aus.',
  '{name} is still importing. Try again in a moment.': '{name} wird noch importiert. Versuch es gleich noch einmal.',
  '{name} off': '{name} aus',
  '{name} on': '{name} an',
  '{name} placed.': '{name} platziert.',
  '{name} settings': '{name}: Einstellungen',
  '{name}, open now': '{name}, gerade geöffnet',
  '{name}, starts at {start}, {length} long': '{name}, beginnt bei {start}, {length} lang',
  '{name}: {problem}': '{name}: {problem}',
  '{name}: blacks out inside; tap for outside': '{name}: schwärzt innen; tippen für außen',
  '{name}: blacks out outside; tap for inside': '{name}: schwärzt außen; tippen für innen',
  '{name}: move the {corner} corner of the output': '{name}: {corner} Ecke der Ausgabe verschieben',
  '{name}: move the {corner} corner of the source region': '{name}: {corner} Ecke des Quellbereichs verschieben',
  "{name}: the new footage keeps this clip's place, length, effects and keyframes.":
    '{name}: Das neue Material behält Platz, Länge, Effekte und Keyframes dieses Clips.',
  '{newProject} picks a canvas (9:16 for stories).': '{newProject} wählt eine Leinwand (9:16 für Storys).',
  '{note} It needs a signed-in account: Settings, Account.':
    '{note} Dafür brauchst du ein angemeldetes Konto: Einstellungen, Konto.',
  '{panel} could not be shown: {error}. Close this sheet and try again, or use the full editor.':
    '{panel} nicht anzeigbar: {error}. Schließ das Fenster und versuch es erneut oder nutze den vollen Editor.',
  '{parameter} is driven by a node, so it cannot be set here. {hint}':
    'Ein Node steuert {parameter}, hier nicht einstellbar. {hint}',
  '{platform} search opened in a new tab (if nothing opened, allow pop-ups for this site). Copy a video link there and paste it below; your project stays open here.':
    '{platform}-Suche in einem neuen Tab geöffnet (falls nichts aufging, erlaube Pop-ups für diese Seite). Kopiere dort einen Videolink und füge ihn unten ein; dein Projekt bleibt hier offen.',
  '{problem} Changes are not saved in this browser.': '{problem} Änderungen werden hier nicht gespeichert.',
  '{property} has no keyframe at the playhead. Tap one of its keys to jump there first.':
    '{property} hat keinen Keyframe am Abspielkopf. Tippe zuerst einen seiner Keyframes an, um hinzuspringen.',
  '{property} keyframe at {time}': 'Keyframe von {property} bei {time}',
  '{property} keyframe at {time}, not selected': 'Keyframe von {property} bei {time}, nicht ausgewählt',
  '{property} keyframe at {time}, selected': 'Keyframe von {property} bei {time}, ausgewählt',
  '{provider} needs a signed-in account, so Captions will not transcribe until you sign in or choose On this device.':
    '{provider} braucht ein angemeldetes Konto, deshalb transkribiert Untertitel erst, wenn du dich anmeldest oder Auf diesem Gerät wählst.',
  '{reason} Select a clip to use it on that clip.': '{reason} Wähle einen Clip, um ihn dort zu nutzen.',
  '{reasons}, so left out.': '{reasons}, deshalb ausgelassen.',
  '{reasons}, so nothing can change here.': '{reasons}, deshalb lässt sich hier nichts ändern.',
  '{shape} has no height; it is a straight edge across the picture.':
    '{shape} hat keine Höhe; es ist eine gerade Kante quer durchs Bild.',
  '{shape} has no separate height; Width sizes it.': '{shape} hat keine eigene Höhe; Breite bestimmt die Größe.',
  '{shape} has no width; it is a straight edge across the picture.':
    '{shape} hat keine Breite; es ist eine gerade Kante quer durchs Bild.',
  '{start} – {end} · {frames} frames. Export and loop use this range.':
    '{start} – {end} · {frames} Frames. Export und Schleife nutzen diesen Bereich.',
  '{start} to {end} · the timing stays': '{start} bis {end} · das Timing bleibt',
  '{status} · {type}, {duration}': '{status} · {type}, {duration}',
  '{status} · no transition': '{status} · kein Übergang',
  '{status} ({control} is node-driven on {count} other clips, unchanged)':
    { one: '{status} ({control} wird auf {count} anderen Clip von einem Node gesteuert, unverändert)', other: '{status} ({control} wird auf {count} anderen Clips von einem Node gesteuert, unverändert)' },
  '{status}. {detail}': '{status}. {detail}',
  '{status}. {detail} Tap to edit here.': '{status}. {detail} Tippe zum Bearbeiten hier.',
  '{target} · new effects go to all {count} selected clips':
    '{target} · neue Effekte gehen auf alle {count} ausgewählten Clips',
  '{time} · bar {bar} · {meter}': '{time} · Takt {bar} · {meter}',
  '{time} · pauses': '{time} · hält an',
  '{title} arrives with milestone {milestone} of the phone editor.':
    '{title} kommt mit Meilenstein {milestone} des Handy-Editors.',
  '{title} is being built for the phone. Until then, use the full editor.':
    '{title} wird gerade für das Handy gebaut. Bis dahin nutze den vollen Editor.',
  '{tool} has no request text.': '{tool} hat keinen Auftragstext.',
  '{track} · at {time} s': '{track} · bei {time} s',
  '{track} · Select': '{track} · Auswählen',
  '{track} (main track)': '{track} (Hauptspur)',
  '{track}: more settings': '{track}: weitere Einstellungen',
  '{type} · {count} clips': { one: '{type} · {count} Clip', other: '{type} · {count} Clips' },
  '{usage} MB of {quota} MB · kept by the browser': '{usage} MB von {quota} MB · vom Browser behalten',
  '{usage} MB of {quota} MB · the browser may clear it': '{usage} MB von {quota} MB · der Browser darf ihn leeren',
  '{value} is outside this slider; dragging sets a value inside it.':
    '{value} liegt außerhalb dieses Reglers; Ziehen setzt einen Wert innerhalb.',
  '{value} percent': '{value} Prozent',
  '{value} seconds': '{value} Sekunden',
  '{width} × {height} · frame at {time} s · {format}': '{width} × {height} · Frame bei {time} s · {format}',
  '{width} × {height} · not available': '{width} × {height} · nicht verfügbar',
  '{width}×{height} · {fps} fps · {seconds} s': '{width}×{height} · {fps} fps · {seconds} s',
  '% from top': '% von oben',
  '+ {name}': '+ {name}',
  '+ Chord': '+ Akkord',
  '+1 s': '+1 s',
  '+10 s': '+10 s',
  '−1 s': '−1 s',
  '−10 s': '−10 s',
  '1:1 (100 %)': '1:1 (100 %)',
  '3D and camera clips move in scene units; animate them in the full editor':
    '3D- und Kamera-Clips bewegen sich in Szeneneinheiten; animiere sie im vollen Editor',
  '3D and splat sequences': '3D- und Splat-Sequenzen',
  '3D model': '3D-Modell',
  "A child follows its parent's position, rotation and size; parenting keeps it where it is now.":
    'Ein Kind folgt Position, Drehung und Größe seines Eltern-Clips; beim Verknüpfen bleibt es, wo es ist.',
  'A clip runs out of footage here: its edge frame holds for {seconds}.':
    'Einem Clip geht hier das Material aus: sein Randframe steht {seconds} lang.',
  'A closed path needs at least 3 points.': 'Ein geschlossener Pfad braucht 3 Punkte.',
  'A composition cannot be placed inside itself.': 'Eine Komposition kann nicht in sich selbst liegen.',
  'A composition instead': 'Stattdessen eine Komposition',
  'A curve changes the pace inside the clip and keeps its length, around the base speed {speed}.':
    'Eine Kurve ändert das Tempo innerhalb des Clips und behält seine Länge, rund um die Grundgeschwindigkeit {speed}.',
  'A dragged edge lines its points up with the points next to it.':
    'Eine gezogene Kante richtet ihre Punkte an den Nachbarpunkten aus.',
  'A dragged edge stays exactly horizontal or vertical.':
    'Eine gezogene Kante bleibt genau waagerecht oder senkrecht.',
  'A fade can be at most half the clip ({seconds} s); it was shortened.':
    'Eine Blende darf höchstens den halben Clip lang sein ({seconds} s); sie wurde gekürzt.',
  'A filled box behind the text is not in the MasterSelects text engine yet: titles have fill, outline and shadow. For a backdrop, put a colour clip or shape under the title in the full editor.':
    'Ein gefüllter Kasten hinter dem Text ist noch nicht in der Text-Engine von MasterSelects: Titel haben Füllung, Kontur und Schatten. Für einen Hintergrund lege im vollen Editor einen Farb-Clip oder eine Form unter den Titel.',
  'A folder backup writes the project into a folder you pick, and this phone browser has no folder picker. The full editor on a computer has it; here, Project archive (.msproj) saves a complete copy instead.':
    'Eine Ordnersicherung schreibt das Projekt in einen Ordner deiner Wahl, und dieser Handy-Browser kann keinen Ordner auswählen. Der volle Editor auf einem Computer kann es; hier speichert Projektarchiv (.msproj) stattdessen eine vollständige Kopie.',
  'A key is saved on this device.': 'Ein Schlüssel ist hier gespeichert.',
  'A look does not keep {items}.': 'Ein Look behält nicht: {items}.',
  'A node drives the size of {titles}: that size stays; the other values apply.':
    'Ein Node steuert die Größe von {titles}: diese Größe bleibt; die anderen Werte gelten.',
  'A node graph drives part of this transform; those values stay as they are.':
    'Ein Node-Graph steuert einen Teil dieser Transformation; diese Werte bleiben, wie sie sind.',
  'A node graph drives this value. Change it at its source in the full editor.':
    'Ein Node-Graph steuert diesen Wert. Ändere ihn an seiner Quelle im vollen Editor.',
  'A path holds at most 128 points.': 'Ein Pfad hat höchstens 128 Punkte.',
  'A path needs an unlocked video track. Add one under Tracks first.':
    'Ein Pfad braucht eine entsperrte Videospur. Füge zuerst unter Spuren eine hinzu.',
  'A pen mask needs at least {min} points. Tap the preview to add {count} more, or Clear to keep no pen path.':
    'Eine Stiftmaske braucht mindestens {min} Punkte. Tippe noch {count} in die Vorschau oder Leeren für keinen Stiftpfad.',
  'A pen path sits where you drew it: drag its points on the preview to move or reshape it.':
    'Ein Stiftpfad liegt, wo du ihn gezeichnet hast: zieh seine Punkte in der Vorschau, um ihn zu bewegen oder zu formen.',
  'A phone browser cannot address a second screen on its own: casting or a cable only mirrors this screen, and there is no browser or app transport for an independent second picture. Use the fullscreen preview (the fullscreen button next to play) or Output windows in the full editor on a computer.':
    'Ein Handy-Browser kann keinen zweiten Bildschirm selbst ansteuern: Streamen oder ein Kabel spiegeln nur diesen Bildschirm, und es gibt keinen Browser- oder App-Weg für ein eigenes zweites Bild. Nutze die Vollbildvorschau (die Vollbild-Taste neben Abspielen) oder Ausgabefenster im vollen Editor auf einem Computer.',
  'A phone browser only gets the files you pick, not their place on the phone, and it cannot open the file manager. The name above tells you which file it is; Replace the source file picks a new one, and Export or Share saves results where you choose.':
    'Ein Handy-Browser bekommt nur die Dateien, die du auswählst, nicht ihren Ort auf dem Handy, und er kann den Dateimanager nicht öffnen. Der Name oben sagt dir, welche Datei es ist; „Quelldatei ersetzen“ wählt eine neue, und Export oder Teilen speichert Ergebnisse, wo du willst.',
  'A project keeps at least one composition. Create another one first.':
    'Ein Projekt behält mindestens eine Komposition. Erstell zuerst eine weitere.',
  'A project named "{name}" already exists.': 'Ein Projekt namens „{name}“ gibt es schon.',
  'A ring follows every finger, for screen recordings. Same setting as the full editor’s input display.':
    'Ein Ring folgt jedem Finger, für Bildschirmaufnahmen. Dieselbe Einstellung wie die Eingabeanzeige im vollen Editor.',
  'A shape is selected; turn it into a path, or deselect it to draw a new one.':
    'Eine Form ist ausgewählt; mach einen Pfad daraus oder hebe die Auswahl auf für einen neuen.',
  'A still frame is taken at the playhead.': 'Ein Standbild wird am Abspielkopf aufgenommen.',
  'a track': 'eine Spur',
  'A word cannot be empty. Use Cut word to remove it from the video.':
    'Ein Wort darf nicht leer sein. Ausschneiden entfernt es aus dem Video.',
  'AAC is not available here; the sound is encoded as Opus, which some players cannot play.':
    'AAC ist hier nicht verfügbar; der Ton wird als Opus codiert, das manche Player nicht abspielen.',
  'Account and credits': 'Konto und Credits',
  'Account, theme, cache and version': 'Konto, Design, Cache und Version',
  'Action replay': 'Schrittwiedergabe',
  'Add ({count})': 'Hinzufügen ({count})',
  'Add a clip first': 'Erst Clip hinzufügen',
  'Add a media file to the queue first.': 'Erst eine Mediendatei in die Liste.',
  'Add a score clip': 'Noten-Clip hinzufügen',
  'Add a score clip at the playhead to write notes.': 'Füg für Noten am Abspielkopf einen Noten-Clip hinzu.',
  'Add a title, then style several together here.': 'Füge einen Titel hinzu und gestalte hier mehrere zusammen.',
  'Add a transition between {a} and {b}': 'Übergang zwischen {a} und {b} hinzufügen',
  'Add a video, photo or sound, then view it here and place part of it.':
    'Füg ein Video, Foto oder einen Ton hinzu, sieh es hier an und platziere einen Teil.',
  'Add adjustment effect': 'Einstellungsebenen-Effekt',
  'Add an effect': 'Effekt hinzufügen',
  'Add an output first.': 'Füg zuerst eine Ausgabe hinzu.',
  'Add at {time}': 'Bei {time} setzen',
  'Add audio': 'Audio einfügen',
  'Add audio track': 'Audiospur hinzufügen',
  'Add captions': 'Untertitel anlegen',
  'Add captions for the whole timeline': 'Untertitel für die ganze Timeline hinzufügen',
  'Add change at {time}': 'Wechsel bei {time} hinzufügen',
  'add colour, empty or MIDI clips': 'Farb-, Leer- oder MIDI-Clips hinzufügen',
  'Add composition': 'Komposition hinzufügen',
  'Add horizontal guide': 'Waagerechte Hilfslinie',
  'Add media': 'Medien zufügen',
  'Add MIDI track': 'MIDI-Spur hinzufügen',
  'add or remove transitions': 'Übergänge setzen oder löschen',
  'Add point after': 'Punkt danach hinzufügen',
  'Add title': 'Neuer Titel',
  'Add to the queue': 'In die Liste',
  'Add to timeline': 'Zur Timeline hinzufügen',
  'Add track': 'Spur hinzufügen',
  'Add vertical guide': 'Senkrechte Hilfslinie',
  'Add video track': 'Videospur hinzufügen',
  'Add, name and jump to markers': 'Marker setzen, benennen, anspringen',
  'add, rename or reorder tracks': 'Spuren anlegen, umbenennen, ordnen',
  'Add, rename, order, lock and mute': 'Anlegen, benennen, ordnen, sperren, stumm',
  'Added {count} clips.': { one: '{count} Clip hinzugefügt.', other: '{count} Clips hinzugefügt.' },
  'Added {track}.': '{track} hinzugefügt.',
  'Added a track.': 'Spur hinzugefügt.',
  'Added in this order': 'In dieser Reihenfolge',
  'Adding audio is in progress. Wait until it finishes.': 'Audio wird gerade hinzugefügt. Warte, bis es fertig ist.',
  'Adding media failed: {reason}': 'Hinzufügen gescheitert: {reason}',
  'Adding media is in progress. Wait until it finishes.':
    'Medien werden gerade hinzugefügt. Warte, bis es fertig ist.',
  'Adding media to the timeline failed: {reason}.': 'Medien zur Timeline hinzufügen fehlgeschlagen: {reason}.',
  'Adding the overlay failed: {error}': 'Overlay fehlgeschlagen: {error}',
  'Adding the overlay is in progress. Wait until it finishes.':
    'Das Overlay wird gerade hinzugefügt. Warte, bis es fertig ist.',
  'Adding the sound failed: {error}.': 'Ton hinzufügen fehlgeschlagen: {error}.',
  'Adding…': 'Füge hinzu…',
  'Addresses, keys and long ids are removed. Nothing leaves your phone unless you share it.':
    'Adressen, Schlüssel und lange IDs sind entfernt. Nichts verlässt dein Handy, solange du es nicht teilst.',
  'Adjust': 'Anpassen',
  'Adjust colour': 'Farbe anpassen',
  'Adjust volume': 'Lautstärke anpassen',
  'Adjustment layer': 'Einstellungsebene',
  'Adjustment layers render every effect except {effects}.':
    'Einstellungsebenen rendern jeden Effekt außer {effects}.',
  'Adjustment layers render every effect.': 'Einstellungsebenen rendern jeden Effekt.',
  'Advanced': 'Erweitert',
  'After the last clip of the track': 'Nach dem letzten Clip der Spur',
  'Again': 'Erneut',
  'AI audio': 'KI-Audio',
  'Align neighbours': 'An Nachbarn ausrichten',
  'Aligns the text inside the title area (the whole picture for a new title).':
    'Richtet den Text im Titelbereich aus (bei einem neuen Titel das ganze Bild).',
  'All compositions ({count})': 'Alle Kompositionen ({count})',
  'All options (desktop export panel)': 'Alle Optionen (Export-Panel am Desktop)',
  'All parameters': 'Alle Parameter',
  'All parameters…': 'Alle Parameter…',
  'All settings': 'Alle Einstellungen',
  'All style settings (font, shadow, spacing)…': 'Alle Stileinstellungen (Schrift, Schatten, Abstand) …',
  'All tools': 'Alle Werkzeuge',
  'All tools, same projects': 'Alle Werkzeuge, dieselben Projekte',
  'An export is running. Cancel it and close?': 'Ein Export läuft. Abbrechen und schließen?',
  'An export is running. Update when it has finished.': 'Ein Export läuft. Aktualisiere, wenn er fertig ist.',
  'An import is running.': 'Ein Import läuft.',
  'animate a stick figure': 'ein Strichmännchen animieren',
  'animate position, mask or scale': 'Position, Maske, Skalierung animieren',
  'animation': 'Animation',
  'Animation and images': 'Animation und Bilder',
  'Animation keys land at the same times as on the copied clip.':
    'Animations-Keyframes landen zu denselben Zeiten wie auf dem kopierten Clip.',
  'Animation type': 'Animationsart',
  'animation|In': 'In',
  'animation|Out': 'Out',
  'another composition': 'eine andere Komposition',
  'Another composition was opened meanwhile.': 'Inzwischen wurde eine andere Komposition geöffnet.',
  'Another recording is running in this project. Stop it first.':
    'In diesem Projekt läuft schon eine Aufnahme. Stopp sie zuerst.',
  'Another source': 'Andere Quelle',
  'Another transcription is running. Wait for it or cancel it first.':
    'Eine andere Transkription läuft. Warte darauf oder brich sie zuerst ab.',
  'App': 'App',
  'Append to main track': 'An Hauptspur anhängen',
  'Append: {start}–{end} on {track}; nothing else moves.':
    'Anhängen: {start}–{end} auf {track}; sonst verschiebt sich nichts.',
  'Applied audio effects': 'Angewendete Audioeffekte',
  'Applied effects': 'Angewendete Effekte',
  'Applied to all {count} cuts': 'Auf alle {count} Schnitte gelegt',
  'Applies only to the selected range (edges are feathered). Bypass or remove it under Stack; listen there too.':
    'Wirkt nur auf den ausgewählten Bereich (die Ränder werden weich ausgeblendet). Unter „Stapel“ kannst du es umgehen, entfernen und anhören.',
  'Applies to {count} selected clips.': 'Gilt für {count} ausgewählte Clips.',
  'Apply to all cuts': 'Auf alle Schnitte',
  'Apply to all cuts ({count})': 'Auf alle Schnitte ({count})',
  'Ask for an edit in your own words, or pick a task under All tools → Assistant. Changes land on the timeline as normal steps you can undo.':
    'Beschreib eine Änderung in eigenen Worten oder wähle eine Aufgabe unter Alle Werkzeuge → Assistent. Änderungen landen als normale Schritte in der Timeline.',
  'Ask for an edit…': 'Bitte um Änderung …',
  'Ask for three versions': 'Drei Versionen anfragen',
  'Ask the assistant': 'Assistenten fragen',
  'Ask the assistant: {task}': 'Assistent fragen: {task}',
  'Asking for the microphone…': 'Mikrofon wird angefragt…',
  'at {start} – {end}': 'bei {start} – {end}',
  'at {time}': 'bei {time}',
  'at {time} · {duration} s': 'bei {time} · {duration} s',
  'at {time} · {state}': 'bei {time} · {state}',
  'At the playhead on a free track above': 'Am Abspielkopf auf einer freien Spur darüber',
  'At the playhead; covers what is there': 'Am Abspielkopf; überdeckt, was dort liegt',
  'At the playhead; later clips move right': 'Am Abspielkopf; spätere Clips rücken nach rechts',
  'Audio & files': 'Audio & Dateien',
  'audio clips have no picture to animate (use Volume for fades)':
    'Audioclips haben kein Bild zum Animieren (nimm Lautstärke für Blenden)',
  'Audio clips have no picture to key. Volume keyframes come with the audio tools.':
    'Audioclips haben kein Bild für Keyframes. Lautstärke-Keyframes kommen mit den Audio-Werkzeugen.',
  'Audio cuts only take a crossfade, in the full editor too.':
    'Audioschnitte nehmen nur eine Überblendung, auch im vollen Editor.',
  'Audio edits': 'Audiobearbeitung',
  'Audio effect tools': 'Audioeffekt-Werkzeuge',
  'Audio effects · all parameters': 'Audioeffekte · alle Parameter',
  'Audio effects (EQ, compressor, reverb…)': 'Audioeffekte (EQ, Kompressor, Hall…)',
  'Audio focus': 'Audio-Fokus',
  'Audio repair and edits': 'Audioreparatur und Bearbeitungen',
  'Audio tools': 'Audiowerkzeuge',
  'Audio tracks…': 'Audiospuren…',
  'Automatic follows whichever spoken clip plays at each moment. Trim or move the caption clip on the timeline to change where captions start and end.':
    'Automatisch folgt dem gesprochenen Clip, der gerade läuft. Trimme oder verschiebe den Untertitel-Clip in der Timeline, um zu ändern, wo Untertitel beginnen und enden.',
  'Available': 'Verfügbar',
  'Back to {name}': 'Zurück zu {name}',
  'Back to editing': 'Zurück zum Bearbeiten',
  'Back to main tools': 'Zurück zu Hauptwerkzeugen',
  'Back to projects': 'Zurück zu den Projekten',
  'Back to the timeline': 'Zurück zur Timeline',
  'background colour': 'Hintergrundfarbe',
  'Background colour': 'Hintergrundfarbe',
  'Background for empty areas': 'Hintergrund für leere Flächen',
  'Bake this range': 'Bereich backen',
  'baked': 'gebacken',
  'Baked: playback uses the pre-rendered frames.': 'Gebacken: Die Wiedergabe nutzt die fertigen Frames.',
  'baking': 'backt',
  'Baking a composition range encodes it as video, and this browser has no WebCodecs video encoder. Clip regions still bake here; the full editor on a computer bakes composition ranges. {hint}':
    'Ein Kompositionsbereich wird beim Backen als Video kodiert, und dieser Browser hat keinen WebCodecs-Video-Encoder. Clip-Bereiche lassen sich hier backen; Kompositionsbereiche backt der volle Editor am Computer. {hint}',
  'Baking failed or was stopped; the region shows why.':
    'Backen fehlgeschlagen oder gestoppt; der Bereich zeigt den Grund.',
  'Baking…': 'Backt …',
  'Batch export failed.': 'Stapelexport fehlgeschlagen.',
  'Batch queue': 'Stapelliste',
  'Beat grid': 'Beat-Raster',
  'Beat rules in the Nodes editor…': 'Beat-Regeln im Node-Editor…',
  'Beats from': 'Beats aus',
  'Beats of {name} are ready.': 'Die Beats von {name} sind fertig.',
  'Below': 'Unter',
  'Best quality': 'Beste Qualität',
  'Between {first} and {second}': 'Zwischen {first} und {second}',
  'Bit rate': 'Bitrate',
  'Black inside': 'Innen schwarz',
  'Black outside': 'Außen schwarz',
  'Black point': 'Schwarzpunkt',
  'Block cursor': 'Blockcursor',
  'Both channels': 'Beide Kanäle',
  'Bottom left': 'Unten links',
  'Bottom right': 'Unten rechts',
  'Box behind': 'Kasten dahinter',
  'browser storage': 'Browserspeicher',
  'browser storage (IndexedDB)': 'Browserspeicher (IndexedDB)',
  'build a named scene and change it': 'eine benannte Szene bauen und ändern',
  'Build and wire effect and clip node graphs': 'Node-Graphen für Effekte und Clips bauen und verbinden',
  'build or change an effect graph': 'einen Effekt-Graphen bauen oder ändern',
  'bypassed': 'umgangen',
  'cached thumbnails, waveforms, analyses and media copies of old projects':
    'zwischengespeicherte Vorschaubilder, Wellenformen, Analysen und Medienkopien alter Projekte',
  'Cancel a contract': 'Vertrag kündigen',
  'Cancel queue': 'Stapel abbrechen',
  'Cancel separation': 'Trennung abbrechen',
  'Cancel the range recording': 'Bereichsaufnahme abbrechen',
  'Cancel the running export?': 'Laufenden Export abbrechen?',
  'Cancelling…': 'Wird abgebrochen…',
  'Cannot decode: {reason}': 'Nicht dekodierbar: {reason}',
  'Cannot save this setup: {reason}': 'Nicht speicherbar: {reason}',
  'Canvas {width} × {height} ({aspect})': 'Leinwand {width} × {height} ({aspect})',
  'Canvas format': 'Leinwandformat',
  'CAPITALS': 'VERSALIEN',
  'Caption clips': 'Untertitel-Clips',
  'Caption style': 'Untertitelstil',
  'Caption timing': 'Untertitel-Timing',
  'Caption tools': 'Untertitel-Werkzeuge',
  'Caption words': 'Untertitelwörter',
  'Captions · all settings': 'Untertitel · alle Einstellungen',
  'Captions {start} to {end}': 'Untertitel {start} bis {end}',
  'Captions for the timeline': 'Untertitel für die Timeline',
  'change effects and position': 'Effekte und Position ändern',
  'Changes are kept as browser recovery until you create a project.':
    'Änderungen bleiben als Browser-Notkopie, bis du ein Projekt anlegst.',
  'Changes on this page apply right away, the same as in the full editor.':
    'Änderungen auf dieser Seite gelten sofort, genau wie im vollen Editor.',
  'Changing captions': 'Untertitel ändern',
  'check and tidy the timeline': 'die Timeline prüfen und aufräumen',
  'Check for update': 'Nach Update suchen',
  'Check that hardware acceleration is enabled in your browser.':
    'Prüfe, ob die Hardwarebeschleunigung in deinem Browser eingeschaltet ist.',
  'Checking the folder this project was last edited in…':
    'Prüfe den Ordner, in dem dieses Projekt zuletzt bearbeitet wurde …',
  'Checking the project': 'Projekt wird geprüft',
  'Checking what this browser can encode…': 'Prüfe, was dieser Browser codieren kann…',
  'Checking your account…': 'Dein Konto wird geprüft …',
  'Choose a proxy folder': 'Proxy-Ordner wählen',
  'Choose Install MasterSelects or Add to Home screen.':
    'Wähle „MasterSelects installieren“ oder „Zum Startbildschirm“.',
  'Choose your canvas': 'Wähl deine Leinwand',
  'Chord ↑': 'Akkord ↑',
  'Chord ↓': 'Akkord ↓',
  'Chorus, beat, cue…': 'Refrain, Beat, Cue …',
  'Clean up': 'Aufräumen',
  'Clear and reload': 'Leeren und neu laden',
  'Clear range': 'Bereich leeren',
  'Clear the in/out range': 'In/Out-Bereich löschen',
  'Clear the queue': 'Liste leeren',
  'Clicks on the beats while playing; never in the export.': 'Klickt beim Abspielen auf den Schlägen; nie im Export.',
  'Clip details': 'Clip-Details',
  'Clip handles': 'Clip-Griffe',
  'Clip handles, rulers, guides, 1:1 and before/after compare':
    'Clip-Griffe, Lineale, Hilfslinien, 1:1 und Vorher/Nachher-Vergleich',
  'Clip handles: drag to move, pinch to scale, twist to rotate':
    'Clip-Griffe: ziehen verschiebt, zwei Finger skalieren und drehen',
  'Clip tools': 'Clipwerkzeuge',
  'Clips of': 'Clips von',
  'Close gaps': 'Lücken schließen',
  'Close gaps on this track': 'Lücken auf dieser Spur schließen',
  'Close gaps: off': 'Lücken schließen: aus',
  'Close gaps: on': 'Lücken schließen: an',
  'Closed path with {count} points. Drag a point to move it, drag its round handle to bend the curve.':
    { one: 'Geschlossener Pfad mit {count} Punkt. Zieh einen Punkt zum Verschieben, seinen runden Anfasser zum Biegen.', other: 'Geschlossener Pfad mit {count} Punkten. Zieh einen Punkt zum Verschieben, seinen runden Anfasser zum Biegen.' },
  'Closing previous project': 'Vorheriges Projekt wird geschlossen',
  'Collecting…': 'Wird gesammelt …',
  'Color Keyframes': 'Farb-Keyframes',
  'Colour {number}': 'Farbe {number}',
  'Colour controls': 'Farbregler',
  'Colour editor ›': 'Farbeditor ›',
  'colour grade': 'Grading',
  'Colour grade': 'Grading',
  'Combo': 'Kombi',
  'Combo animation': 'Kombi-Animation',
  'Compact layout on small windows': 'Kompaktes Layout in kleinen Fenstern',
  'Compare alternatives': 'Alternativen vergleichen',
  'Compare before / after': 'Vorher / nachher vergleichen',
  'Compare line': 'Vergleichslinie',
  'Compare line: untreated on the left, with effects on the right':
    'Vergleichslinie: links unbearbeitet, rechts mit Effekten',
  'Compare shows the clip without its effects left of the line, with them on the right. It is a preview aid: exports stay fully edited.':
    'Der Vergleich zeigt den Clip links der Linie ohne seine Effekte, rechts mit ihnen. Er ist nur eine Hilfe in der Vorschau: Exporte bleiben vollständig bearbeitet.',
  'Compare three versions (A/B/C)': 'Drei Versionen vergleichen (A/B/C)',
  'Compare versions': 'Versionen vergleichen',
  'Composition · {size}': 'Komposition · {size}',
  'Composition {start}–{end}': 'Komposition {start}–{end}',
  'Composition range': 'Kompositionsbereich',
  'Composition settings': 'Kompositionseinstellungen',
  'Compositions: {name} is open. Open the composition list':
    'Kompositionen: {name} ist offen. Liste der Kompositionen öffnen',
  'Confirm; the app icon appears on your home screen.':
    'Bestätige; das App-Symbol erscheint auf deinem Startbildschirm.',
  'Confirming on disk': 'Auf Datenträger bestätigen',
  'Contrast pivot': 'Kontrast-Pivot',
  'Conversation': 'Unterhaltung',
  'Convert project media files one by one with the project export settings.':
    'Wandelt Mediendateien des Projekts nacheinander mit den Exporteinstellungen des Projekts um.',
  'Copied {count} keyframes. Move the playhead (also on another clip) and tap Paste.':
    { one: '{count} Keyframe kopiert. Bewege den Abspielkopf (auch auf einen anderen Clip) und tippe auf Einfügen.', other: '{count} Keyframes kopiert. Bewege den Abspielkopf (auch auf einen anderen Clip) und tippe auf Einfügen.' },
  'Copied {groups} of {clip}': '{groups} von {clip} kopiert',
  'copied from': 'Kopierquelle',
  'Copied from {clip}.': 'Kopiert von {clip}.',
  'Copied. Paste it into your note or issue.': 'Kopiert. Füge es in deine Notiz oder Meldung ein.',
  'Copied. Select where it goes, then Paste.': 'Kopiert. Wähl aus, wohin es soll, dann „Einfügen“.',
  'Copy & paste': 'Kopieren & Einfügen',
  'Copy failed: the range is empty or not on an audio clip.':
    'Kopieren fehlgeschlagen: Bereich leer oder nicht auf einem Audioclip.',
  'Copy file name': 'Dateinamen kopieren',
  'Copy from {clip}': 'Von {clip} kopieren',
  'Copy keyframes': 'Keyframes kopieren',
  'Copy or cut a range first; Paste puts it into the selected range.':
    'Erst einen Bereich kopieren oder ausschneiden; „Einfügen“ setzt ihn in die Auswahl.',
  'Copy or cut a range first.': 'Erst Bereich kopieren/schneiden.',
  'Copy or paste colour': 'Farbe kopieren oder einfügen',
  'Copy or paste effects': 'Effekte kopieren oder einfügen',
  'Copy report': 'Bericht kopieren',
  'Copying {count} files ({size}) into the project…':
    { one: '{count} Datei ({size}) wird ins Projekt kopiert …', other: '{count} Dateien ({size}) werden ins Projekt kopiert …' },
  'Copying {name} into the project…': '{name} wird ins Projekt kopiert …',
  'Copying is not allowed here.': 'Kopieren ist hier nicht erlaubt.',
  'Copying is not allowed here. Long-press the field and copy.':
    'Kopieren ist hier nicht erlaubt. Halte das Feld gedrückt und kopiere.',
  'Copying is not allowed here. Select the text and copy it by hand.':
    'Kopieren ist hier nicht erlaubt. Markiere den Text und kopiere ihn von Hand.',
  'Copying…': 'Kopiere …',
  'corner pin': 'Corner Pin',
  'corner|bottom left': 'untere linke',
  'corner|bottom right': 'untere rechte',
  'corner|top left': 'obere linke',
  'corner|top right': 'obere rechte',
  'Corners of the source region (percent of the composition)': 'Ecken des Quellbereichs (Prozent der Komposition)',
  'Corners on the output (percent of the screen)': 'Ecken auf der Ausgabe (Prozent des Bildschirms)',
  'Could not copy the message.': 'Kopieren fehlgeschlagen.',
  'Could not nest the clips.': 'Verschachteln fehlgeschlagen.',
  'Could not nest: {reason}.': 'Nicht verschachtelt: {reason}.',
  'Could not open the composition: {error}': 'Komposition nicht geöffnet: {error}',
  'Could not open this editor: {error}': 'Editor nicht geöffnet: {error}',
  'Could not open this sheet: {error}': 'Fenster nicht geöffnet: {error}',
  'Could not rename to "{name}".': 'Umbenennen in „{name}“ misslang.',
  'Could not rename to "{name}". A project with that name may already exist.':
    'Umbenennen in „{name}“ fehlgeschlagen. Den Namen gibt es vielleicht schon.',
  'create a custom AI node': 'eine eigene KI-Node anlegen',
  'create a particle swarm': 'einen Partikelschwarm anlegen',
  'Create account': 'Konto anlegen',
  'Create copy': 'Kopie anlegen',
  'create or nest compositions': 'Kompositionen bauen, verschachteln',
  'create shapes and motion templates': 'Formen und Bewegungsvorlagen anlegen',
  'Create, switch, nest and duplicate': 'Anlegen, wechseln, verschachteln, kopieren',
  'Created and opened {name}.': '{name} erstellt und geöffnet.',
  'Creating': 'Wird angelegt',
  'Creating “{name}”': '„{name}“ wird angelegt',
  'Creating captions': 'Untertitel erstellen',
  'Creating the project': 'Projekt wird erstellt',
  'Creating your project': 'Dein Projekt wird angelegt',
  'Crop & transform': 'Zuschnitt/Transformation',
  'Crop or transform': 'Zuschnitt/Transformation',
  'Crop ratio': 'Zuschnittformat',
  'Cropping is switched off for this clip in the full editor; turn the Cropping section on there to see it.':
    'Zuschneiden ist für diesen Clip im vollen Editor ausgeschaltet; schalte dort den Bereich Zuschneiden ein, um es zu sehen.',
  'Curve handles snap to 45° steps.': 'Kurvenanfasser rasten in 45°-Stufen.',
  'Curves editor': 'Kurven-Editor',
  'Custom fps': 'Eigene fps',
  'Custom sizes, frame rate and duration are in the composition settings of the full editor.':
    'Eigene Größen, Bildrate und Dauer stehen in den Kompositionseinstellungen des vollen Editors.',
  'Cut "{word}" from the video.': '„{word}“ aus dem Video geschnitten.',
  'Cut (frames)': 'Schnitt (Frames)',
  'cut and reorder clips': 'Clips schneiden und umsortieren',
  'Cut at end': 'Schnitt am Ende',
  'Cut at start': 'Schnitt am Anfang',
  'Cut out; the range is on the clipboard.': 'Ausgeschnitten, Bereich in der Zwischenablage.',
  'Cut the clip at the playhead; later clips move up to close the gap.':
    'Schneidet den Clip am Abspielkopf; spätere Clips rücken nach und schließen die Lücke.',
  'cut the clips to the beat': 'die Clips auf den Beat schneiden',
  'Cut word': 'Ausschneiden',
  'Cutting the word': 'Wort herausschneiden',
  'Dash gap': 'Strichabstand',
  'Dash length': 'Strichlänge',
  'Dash offset': 'Strichversatz',
  'Data': 'Daten',
  'decide storyboard options with me': 'mit mir Storyboard-Varianten wählen',
  'Decode': 'Dekodieren',
  'Deepgram text and timing plus OpenAI speakers, with your MasterSelects credits.':
    'Text und Timing von Deepgram plus Sprecher von OpenAI, mit deinen MasterSelects-Credits.',
  'Deepgram text plus OpenAI speakers, uses your credits.':
    'Text von Deepgram plus Sprecher von OpenAI, nutzt deine Credits.',
  'default grade': 'Standard-Grading',
  'Delete {name} and its clips?': '{name} und ihre Clips löschen?',
  'Delete {property} keyframe at playhead': 'Keyframe von {property} am Abspielkopf löschen',
  'Delete & close gap': 'Lückenlos löschen',
  'Delete + close gap': 'Lückenlos löschen',
  'Delete composition': 'Komposition löschen',
  'Delete keyframe': 'Keyframe löschen',
  'Delete preset "{name}"': 'Preset „{name}“ löschen',
  'Delete saved look {name}': 'Gespeicherten Look {name} löschen',
  'Delete the selected note or mark': 'Ausgewählte Note oder Zeichen löschen',
  'Delete these captions': 'Diese Untertitel löschen',
  'Delete?': 'Löschen?',
  'Deleted “{name}”. Clips that use it keep their effects.':
    '„{name}“ gelöscht. Clips, die ihn nutzen, behalten ihre Effekte.',
  'Deleted {count} items and {clips} using it.':
    { one: '{count} Element gelöscht und {clips}, die es nutzen.', other: '{count} Elemente gelöscht und {clips}, die sie nutzen.' },
  'Deleted {count} items.': { one: '{count} Element gelöscht.', other: '{count} Elemente gelöscht.' },
  'Deleted {name}.': '{name} gelöscht.',
  'Deleted {track} and its {count} clips. Cancel brings it back.':
    { one: '{track} und sein {count} Clip gelöscht. Abbrechen holt sie zurück.', other: '{track} und seine {count} Clips gelöscht. Abbrechen holt sie zurück.' },
  'Deleted {track}. Cancel brings it back.': '{track} gelöscht. Abbrechen holt sie zurück.',
  'Deleted preset "{name}".': 'Preset „{name}“ gelöscht.',
  'Deleted.': 'Gelöscht.',
  'Deleting captions': 'Untertitel löschen',
  'Deleting failed: {error}': 'Löschen fehlgeschlagen: {error}',
  'Deleting…': 'Wird gelöscht …',
  'describe what is on the timeline': 'beschreiben, was auf der Timeline ist',
  'Desktop native helper': 'Native Helper am Desktop',
  'Desktop only': 'Nur am Desktop',
  'Desktop panel': 'Desktop-Panel',
  'Details of {name}': 'Details von {name}',
  'Details shows the name, colour and parent of the selected clip.':
    'Details zeigt Name, Farbe und Eltern-Clip des ausgewählten Clips.',
  'Detect beats': 'Beats erkennen',
  'Detect the beats of this clip first.': 'Erkenne zuerst die Beats dieses Clips.',
  'Detecting beats…': 'Beats werden erkannt…',
  'Discard': 'Verwerfen',
  'Discard and export again': 'Verwerfen und neu exportieren',
  'Done · {fields}': 'Fertig · {fields}',
  'Done selecting': 'Auswahl fertig',
  'Done.': 'Fertig.',
  'Double-clicking a caption word in the picture is a feature of the desktop preview; the phone preview has no word editor. Tap the word under Words instead: it changes the same word. The full editor has it (tap the project name, then Full editor).':
    'Ein Doppelklick auf ein Untertitelwort im Bild gibt es nur in der Desktop-Vorschau; die Handy-Vorschau hat keinen Worteditor. Tippe stattdessen unter Wörter auf das Wort: es ändert dasselbe Wort. Der volle Editor hat es (tippe auf den Projektnamen, dann auf Voller Editor).',
  'Download from link': 'Von Link herunterladen',
  'Download queue': 'Download-Liste',
  'Download queue (native helper)': 'Download-Liste (Native Helper)',
  'Downloading from a web address needs yt-dlp and the native helper, desktop programs a phone browser cannot run (and the browser may not read other sites’ cookies). Save the video with the platform’s own app or your browser, then tap Import a downloaded file. Or copy the link and download it in the full editor on a computer.':
    'Herunterladen von einer Webadresse braucht yt-dlp und den Native Helper, Desktop-Programme, die ein Handy-Browser nicht ausführen kann (und der Browser darf die Cookies anderer Seiten nicht lesen). Speichere das Video mit der App der Plattform oder deinem Browser und tippe dann auf „Heruntergeladene Datei importieren“. Oder kopiere den Link und lade es im vollen Editor auf einem Computer herunter.',
  'Drag across the sound to select a range': 'Über den Ton ziehen, um einen Bereich auszuwählen',
  'Drag across the waveform to select a range, or tap All.':
    'Zieh über die Wellenform für einen Bereich oder tipp auf „Alle“.',
  'Drag the range along the clip': 'Bereich entlang des Clips ziehen',
  'Drag the selected clip on the preview to move it, pinch to scale, twist two fingers to rotate. Each gesture is one undo step.':
    'Zieh den ausgewählten Clip in der Vorschau, um ihn zu verschieben; zwei Finger skalieren und drehen ihn. Jede Geste ist ein Schritt.',
  'Dragging a point resizes the whole shape; rectangles and ellipses keep their form.':
    'Einen Punkt ziehen ändert die Größe der ganzen Form; Rechtecke und Ellipsen behalten ihre Form.',
  'Dragging a point sideways scales its curve handles; the point stays.':
    'Einen Punkt seitwärts ziehen skaliert seine Kurvenanfasser; der Punkt bleibt.',
  'Draw a free path by finger, edit points, reveal and dash it':
    'Pfad mit dem Finger zeichnen, Punkte bearbeiten, aufdecken, stricheln',
  'Draw a new path or turn the selected shape into a path first.':
    'Zeichne zuerst einen neuen Pfad oder mach aus der ausgewählten Form einen Pfad.',
  'Draw a new path, or select a shape clip to edit its path.':
    'Zeichne einen neuen Pfad oder wähle einen Form-Clip, um dessen Pfad zu ändern.',
  'Draw new path': 'Neuen Pfad zeichnen',
  'draw or animate a mask': 'Maske zeichnen oder animieren',
  'Draw the path with one finger on the preview.': 'Zeichne den Pfad mit einem Finger auf der Vorschau.',
  'Duplicate clip': 'Clip duplizieren',
  'Duplicate composition': 'Komposition duplizieren',
  'Duplicated {count} items.': { one: '{count} Element dupliziert.', other: '{count} Elemente dupliziert.' },
  'Duplicated {name}.': '{name} dupliziert.',
  'Each composition stores a background colour, but the editor does not draw it yet, on the desktop either: empty areas stay black. Put a solid colour clip on the lowest video track instead.':
    'Jede Komposition speichert eine Hintergrundfarbe, aber der Editor zeichnet sie noch nicht, auch nicht am Desktop: Leere Flächen bleiben schwarz. Leg stattdessen einen Farbflächen-Clip auf die unterste Videospur.',
  'Edit "{word}"': '„{word}“ bearbeiten',
  'Edit a word in the picture': 'Ein Wort im Bild bearbeiten',
  'Edit as points': 'Als Punkte bearbeiten',
  'Edit curve points': 'Kurvenpunkte bearbeiten',
  'Edit in Nodes': 'In Nodes bearbeiten',
  'edit my video for me': 'mein Video für mich schneiden',
  'Edit notes (piano roll)': 'Noten bearbeiten (Piano Roll)',
  'Edit points': 'Punkte bearbeiten',
  'Edit sound range': 'Tonbereich bearbeiten',
  'Edit stack': 'Bearbeitungen',
  'Edit the notes of the selected MIDI clip': 'Noten des ausgewählten MIDI-Clips bearbeiten',
  'Edit title': 'Titel bearbeiten',
  'Edit transition content': 'Inhalt des Übergangs bearbeiten',
  'edited node graphs of {effects}': 'bearbeitete Node-Graphen von {effects}',
  'Editing is unavailable while an export is running.': 'Während eines Exports kannst du nicht bearbeiten.',
  'Editors': 'Editoren',
  'Effect curves': 'Effektkurven',
  'Effect groups': 'Effektgruppen',
  'effects': 'Effekte',
  'Effects go to {name}; select one clip at a time to change another.':
    'Effekte gehen auf {name}; wähl je einen Clip aus, um einen anderen zu ändern.',
  'Effects go to the first clip; select one clip at a time to change another.':
    'Effekte gehen auf den ersten Clip; wähl je einen Clip aus, um einen anderen zu ändern.',
  'Effects, colour and animation between clips': 'Effekte, Farbe und Animation zwischen Clips',
  'Encoding': 'Codieren',
  'End trimmed; the gap is closed.': 'Ende getrimmt, Lücke geschlossen.',
  'English and German, the same pages as in the full editor. No project needs to be open.':
    'Englisch und Deutsch, dieselben Seiten wie im vollen Editor. Es muss kein Projekt offen sein.',
  'Enter {name}': '{name} betreten',
  'Enter a rest': 'Pause eingeben',
  'EQ, compressor, reverb and more': 'EQ, Kompressor, Hall und mehr',
  'Errors this session': 'Fehler in dieser Sitzung',
  'Every clip keeps its share of the frame: a clip that filled the width still does.':
    'Jeder Clip behält seinen Anteil am Bild: Ein Clip, der die Breite füllte, tut es weiterhin.',
  'Every clip keeps its size in pixels; it may overflow or leave empty areas.':
    'Jeder Clip behält seine Größe in Pixeln; er kann überstehen oder leere Flächen lassen.',
  'Every cut on this track already follows this sheet. Cancel keeps the other cuts as they were.':
    'Jeder Schnitt auf dieser Spur folgt schon diesen Einstellungen. Abbrechen lässt die anderen Schnitte, wie sie waren.',
  'Every media file is in the queue.': 'Alle Mediendateien sind eingereiht.',
  'Every speech clip already has a transcript.': 'Jeder Sprach-Clip hat schon ein Transkript.',
  'Exit fullscreen': 'Vollbild beenden',
  'Experimental': 'Experimentell',
  'Export (all options)': 'Export (alle Optionen)',
  'Export again': 'Erneut exportieren',
  'Export cancelled. Nothing was saved.': 'Export abgebrochen. Nichts wurde gespeichert.',
  'Export the file first, then save it.': 'Erst exportieren, dann speichern.',
  'Export the file first, then share it.': 'Erst exportieren, dann teilen.',
  'Exporting the in/out range set on the timeline.': 'Exportiert den In/Out-Bereich der Timeline.',
  'Exporting the in/out range.': 'Exportiert den In/Out-Bereich.',
  'Exporting the time of the selected clips.': 'Exportiert die Zeit der ausgewählten Clips.',
  'Extra masks, mask modes and mask animation are in the full editor.':
    'Weitere Masken, Maskenmodi und Maskenanimation gibt es im vollen Editor.',
  'Extract audio': 'Audio extrahieren',
  'Fade in': 'Einblenden',
  'Fade in & out': 'Ein- und ausblenden',
  'Fade out': 'Ausblenden',
  'Failed without a reason.': 'Ohne Grund fehlgeschlagen.',
  'Failed: {reason}': 'Fehlgeschlagen: {reason}',
  'Fast middle': 'Schnelle Mitte',
  'File name copied.': 'Dateiname kopiert.',
  'File size': 'Dateigröße',
  'Files missing': 'Dateien fehlen',
  'Files of this project were deleted while it was open, so changes cannot be saved there. Your work is still here: duplicate the project in the project sheet to keep it.':
    'Dateien dieses Projekts wurden gelöscht, während es offen war, deshalb lassen sich Änderungen dort nicht speichern. Deine Arbeit ist noch da: Dupliziere das Projekt im Projektblatt, um sie zu behalten.',
  'Fill with room tone': 'Mit Raumton füllen',
  'Filled from {count} quiet passages of this clip.':
    { one: 'Aus {count} leisen Stelle dieses Clips gefüllt.', other: 'Aus {count} leisen Stellen dieses Clips gefüllt.' },
  'Fills the selected clip; speed adapts': 'Füllt den gewählten Clip; Tempo passt sich an',
  'Filter groups': 'Filtergruppen',
  'Filter: {name}': 'Filter: {name}',
  'Filters': 'Filter',
  'Find and remove silence': 'Stille finden und entfernen',
  'Finding silence failed: {error}.': 'Stillesuche fehlgeschlagen: {error}.',
  'Finishing the file…': 'Datei wird fertiggestellt…',
  'First frame after loading': 'Erster Frame nach dem Laden',
  'First revision': 'Erste Revision',
  'Fit and Fill need the picture’s size, which this clip does not report.':
    'Einpassen und Füllen brauchen die Bildgröße, die dieser Clip nicht meldet.',
  'Fit to a length': 'Auf eine Länge anpassen',
  'Fit to fill': 'Einpassen',
  'Fit to fill: {start}–{end} on {track}; the source speed adapts to the length.':
    'Einpassen: {start}–{end} auf {track}; die Geschwindigkeit der Quelle passt sich der Länge an.',
  'fix the sound': 'den Ton reparieren',
  'Flip stem': 'Hals drehen',
  'Flip the stem direction': 'Richtung des Notenhalses umdrehen',
  'folder': 'Ordner',
  'Folder · {count} items': { one: 'Ordner · {count} Element', other: 'Ordner · {count} Elemente' },
  'Folder "{name}" created.': 'Ordner „{name}“ erstellt.',
  'Folder access needed': 'Ordnerzugriff nötig',
  'Folder access was not allowed. Tap Reopen "{name}" again and allow access in the browser prompt.':
    'Ordnerzugriff nicht erlaubt. Tippe noch einmal auf „{name}“ wieder öffnen und erlaube den Zugriff im Browser.',
  'Folder name': 'Ordnername',
  'Folder path': 'Ordnerpfad',
  'Footage (frames)': 'Material (Frames)',
  'Frame {frame} · {time}': 'Frame {frame} · {time}',
  'Frames {first}–{last} · {count} frames ({seconds} s)':
    { one: 'Frames {first}–{last} · {count} Frame ({seconds} s)', other: 'Frames {first}–{last} · {count} Frames ({seconds} s)' },
  'From bottom': 'Von unten',
  'From left': 'Von links',
  'From right': 'Von rechts',
  'From top': 'Von oben',
  'Frozen on the playhead frame. Undo brings the motion back.':
    'Am Abspielkopf-Frame eingefroren. Rückgängig holt die Bewegung zurück.',
  'Full edit stack (bake, cleanup)…': 'Alle Bearbeitungen (Backen, Aufräumen)…',
  'Full editor': 'Voller Editor',
  'Full editor · all tools': 'Voller Editor · alle Werkzeuge',
  'Full editor only': 'Nur im vollen Editor',
  'Full editor; off zooms around the pointer': 'Voller Editor; aus zoomt um den Mauszeiger',
  'full frame': 'ganzes Bild',
  'Fullscreen preview': 'Vollbildvorschau',
  'Gain changes only the selected range; fades shape its edges (at most half the range each).':
    'Die Verstärkung ändert nur den ausgewählten Bereich; Blenden formen seine Ränder (jede höchstens den halben Bereich).',
  'Gaps closed.': 'Lücken geschlossen.',
  'Generate captions': 'Untertitel erstellen',
  'Get a key': 'Schlüssel holen',
  'Give the composition a name first.': 'Gib der Komposition zuerst einen Namen.',
  'Give the composition a name.': 'Gib der Komposition einen Namen.',
  'Give the folder a name.': 'Gib dem Ordner einen Namen.',
  'Give the track a name.': 'Gib der Spur einen Namen.',
  'Give the version a name.': 'Gib der Version einen Namen.',
  'Goes on a track above the main picture at the playhead.': 'Kommt am Abspielkopf auf eine Spur über dem Hauptbild.',
  'graded': 'mit Grading',
  'Grouping': 'Gruppierung',
  'Grow & shrink': 'Wachsen & schrumpfen',
  'Guest access: the server lets this device use the assistant within its guest limit.':
    'Gastzugang: Der Server lässt dieses Gerät den Assistenten im Rahmen seines Gastlimits nutzen.',
  'Guide': 'Anleitung',
  'Guided tours': 'Geführte Touren',
  'Guides belong to a composition; open one first.': 'Hilfslinien gehören zu einer Komposition; öffne zuerst eine.',
  'H.264 at {width} × {height} is not available here; exporting WebM (VP9), which some apps cannot open.':
    'H.264 in {width} × {height} ist hier nicht verfügbar; exportiert wird WebM (VP9), das manche Apps nicht öffnen können.',
  'Handing over': 'Wird übergeben',
  'Handles only': 'Nur Anfasser',
  'Heart': 'Herz',
  'Hide {panel}': '{panel} ausblenden',
  'Hide {track}': '{track} ausblenden',
  'Hide finished': 'Fertige ausblenden',
  'highlight colour': 'Hervorhebungsfarbe',
  'Highlight look': 'Hervorhebungsstil',
  'Highlight what': 'Was hervorheben',
  'Holds the playhead frame': 'Hält den Frame am Abspielkopf',
  'Home screen icon': 'Startbildschirm-Symbol',
  'Horizontal alignment': 'Horizontale Ausrichtung',
  'Hosted Deepgram Nova-3, with your MasterSelects credits.':
    'Gehostetes Deepgram Nova-3, mit deinen MasterSelects-Credits.',
  'Hosted Nova-3, uses your credits.': 'Nova-3 online, nutzt deine Credits.',
  'Hosted OpenAI Whisper, with your MasterSelects credits.':
    'Gehostetes OpenAI Whisper, mit deinen MasterSelects-Credits.',
  'Hosted transcription needs a signed-in account with credits. Sign in (Settings, Account), or switch to "On this phone" to transcribe here for free.':
    'Gehostete Transkription braucht ein angemeldetes Konto mit Credits. Melde dich an (Einstellungen, Konto) oder wechsle zu „Auf diesem Handy“, um hier kostenlos zu transkribieren.',
  'Hosted, uses your credits.': 'Online, nutzt deine Credits.',
  'How clips follow the new format': 'Wie Clips dem neuen Format folgen',
  'How the assistant shows its steps on the timeline while it works. It only changes what you see, never the result.':
    'Wie der Assistent seine Schritte in der Timeline zeigt, während er arbeitet. Das ändert nur, was du siehst, nie das Ergebnis.',
  'https://…': 'https://…',
  'Image format': 'Bildformat',
  'Import a downloaded file': 'Heruntergeladene Datei importieren',
  'Import a numbered sequence': 'Nummerierte Sequenz importieren',
  'Import a video, sound or image first.': 'Importier zuerst ein Video, einen Ton oder Bild.',
  'Import project file · .msproj': 'Projektdatei importieren · .msproj',
  'Imported {count} files into the Library.':
    { one: '{count} Datei in die Bibliothek importiert.', other: '{count} Dateien in die Bibliothek importiert.' },
  'Imported {count} files.': { one: '{count} Datei importiert.', other: '{count} Dateien importiert.' },
  'Imported {done} of {total}.': '{done} von {total} importiert.',
  'Importing “{name}”': '„{name}“ wird importiert',
  'Importing {count} files…':
    { one: '{count} Datei wird importiert …', other: '{count} Dateien werden importiert …' },
  'Importing {file}…': '{file} wird importiert …',
  'Importing {index} of {total}: {name}': 'Importiere {index} von {total}: {name}',
  'Importing {name}…': '{name} wird importiert …',
  'Importing the project': 'Projekt wird importiert',
  'Imports, proxies, waveforms and analyses show up here while they run.':
    'Importe, Proxys, Wellenformen und Analysen erscheinen hier, solange sie laufen.',
  'Imprint, privacy, terms, cancel a contract': 'Impressum, Datenschutz, AGB, Vertrag kündigen',
  'In and out': 'In und Out',
  'In animation': 'In-Animation',
  'In at {time}': 'In bei {time}',
  'In cannot be after Out: it sits at {time}.': 'In kann nicht nach Out liegen: Es steht bei {time}.',
  'In here': 'In hier',
  'In MasterSelects only MIDI clips and storyboard scenes have their own name; every other clip shows the name of its media (rename the media in Library). {hint}':
    'In MasterSelects haben nur MIDI-Clips und Storyboard-Szenen einen eigenen Namen; jeder andere Clip zeigt den Namen seiner Medien (benenne die Medien in der Bibliothek um). {hint}',
  'In set at {time}.': 'In bei {time} gesetzt.',
  'In to out': 'In bis Out',
  'Include media: no (smaller, media must be relinked)': 'Medien einschließen: nein (kleiner, Medien neu verknüpfen)',
  'Include media: yes': 'Medien einschließen: ja',
  'Include sound': 'Mit Ton',
  'Insert: {start}–{end} on {track}; later clips move right.':
    'Einfügen: {start}–{end} auf {track}; spätere Clips rücken nach rechts.',
  'Inside a project': 'In einem Projekt',
  'Install the app': 'App installieren',
  'Installed. Open MasterSelects from your home screen.':
    'Installiert. Öffne MasterSelects von deinem Startbildschirm.',
  'Interrupted while recording': 'Während der Aufnahme unterbrochen',
  'It is open now; {name} opens instead.': 'Sie ist offen; dafür öffnet sich {name}.',
  'It is used inside {names}; those clips lose their content.':
    'Sie wird in {names} benutzt; diese Clips verlieren ihren Inhalt.',
  'Item': 'Element',
  'Its layers, masks, effects and keys': 'Seine Ebenen, Masken, Effekte und Keyframes',
  'its source file is not available in this tab': 'seine Quelldatei ist in diesem Tab nicht verfügbar',
  'its track is locked': 'seine Spur ist gesperrt',
  'Jobs': 'Aufträge',
  'Jobs · {count} running': 'Aufträge · {count} laufen',
  'Jump to {name} at {time}': 'Zu {name} bei {time} springen',
  'Jump to {time}': 'Springe zu {time}',
  'Jump to marker at {time}': 'Zum Marker bei {time} springen',
  'Jump to the latest message': 'Zur neuesten Nachricht springen',
  'Karaoke': 'Karaoke',
  'Keep everything': 'Alles behalten',
  'Keep exporting': 'Weiter exportieren',
  'Keep it': 'Behalten',
  'Keep layout': 'Layout behalten',
  'Keep pitch': 'Tonhöhe halten',
  'Keep pixel size': 'Pixelgröße behalten',
  'Keep rendered part': 'Gerenderten Teil behalten',
  'Keep rendered part works for video exports once the first frame is rendered.':
    '„Gerenderten Teil behalten“ geht bei Videoexporten, sobald der erste Frame gerendert ist.',
  'Keep this screen open until the export finishes.': 'Lass diesen Bildschirm offen, bis der Export fertig ist.',
  'Keeps its {fps} fps unless you pick one.': 'Behält ihre {fps} fps, solange du keine wählst.',
  'Keeps its size {width}×{height} unless you pick a format.':
    'Behält ihre Größe {width}×{height}, solange du kein Format wählst.',
  'Keeps this sheet, opens Properties': 'Behält Änderungen, öffnet Eigenschaften',
  'Kept: projects stored in this browser and in project folders. The open project is saved first, then the app reloads.':
    'Bleibt erhalten: Projekte in diesem Browser und in Projektordnern. Das offene Projekt wird zuerst gespeichert, dann lädt die App neu.',
  'Keyboard shortcuts': 'Tastenkürzel',
  'Keyboard shortcuts need a keyboard. Set them in the full editor on a computer.':
    'Tastenkürzel brauchen eine Tastatur. Stell sie im vollen Editor auf einem Computer ein.',
  'Keyframe added': 'Keyframe hinzugefügt',
  'Keyframe clipboard': 'Keyframe-Zwischenablage',
  'Keyframed: a change sets a key at the playhead.': 'Mit Keyframes: Änderung setzt Keyframe am Abspielkopf.',
  'Keyframes cannot change while an export is running.': 'Während eines Exports lassen sich Keyframes nicht ändern.',
  'Keys pasted at the playhead. Done keeps the changes as one undo step; Cancel takes them back.':
    'Keyframes am Abspielkopf eingefügt. Fertig behält sie als einen Rückgängig-Schritt; Abbrechen nimmt sie zurück.',
  'Label (optional)': 'Titel (optional)',
  'Label colour': 'Farbmarkierung',
  'Landscape editor': 'Querformat-Editor',
  'large': 'groß',
  'Larger': 'Größer',
  'Last project': 'Letztes Projekt',
  'Left out: {names} (their sound is on a locked track). Unlock the track in the full editor to change it too.':
    { one: 'Ausgelassen: {names} (sein Ton liegt auf einer gesperrten Spur). Entsperr die Spur im vollen Editor, um ihn auch zu ändern.', other: 'Ausgelassen: {names} (ihr Ton liegt auf einer gesperrten Spur). Entsperr die Spur im vollen Editor, um ihn auch zu ändern.' },
  'Legal and contact': 'Rechtliches und Kontakt',
  'Length in seconds': 'Länge in Sekunden',
  'Level and fades': 'Pegel und Blenden',
  'Levels, pan, sends and master of every track': 'Pegel, Panorama, Sends und Master jeder Spur',
  'Library (top level)': 'Bibliothek (oberste Ebene)',
  'Library item': 'Bibliothekselement',
  'Lift / extract a range': 'Bereich heben / extrahieren',
  'Lift and extract an in/out range arrive with the range tools; until then use Split and Delete + close gap. {hint}':
    'Herausheben und Extrahieren eines In/Out-Bereichs kommen mit den Bereichswerkzeugen; bis dahin nutze Teilen und Lückenlos löschen. {hint}',
  'Line height': 'Zeilenhöhe',
  'Linear and Mirror reach far past the picture; use Rectangle, Circle, Star or Heart to edit points.':
    'Linear und Spiegel reichen weit über das Bild hinaus; nimm Rechteck, Kreis, Stern oder Herz, um Punkte zu bearbeiten.',
  'Lining clips up by their sound is not on the phone yet. {hint}':
    'Clips am Ton ausrichten gibt es auf dem Handy noch nicht. {hint}',
  'Link': 'Link',
  'Link {count} selected clips': '{count} Clips verknüpfen',
  'Link a proxy file': 'Proxy-Datei verknüpfen',
  'Link copied.': 'Link kopiert.',
  'link motion with parents and repeats': 'Bewegung an Eltern und Wiederholungen koppeln',
  'Link with overlapping clip': 'Mit überlappendem Clip verknüpfen',
  'Linked · {name}': 'Verknüpft · {name}',
  'Linked clips move and trim together (picture and its sound).':
    'Verknüpfte Clips werden zusammen verschoben und getrimmt (Bild und sein Ton).',
  'Linked proxy': 'Verknüpfter Proxy',
  'linked resources (images, paths) of {effects}': 'verknüpfte Ressourcen (Bilder, Pfade) von {effects}',
  'Linked.': 'Verknüpft.',
  'Listen: edited': 'Anhören: bearbeitet',
  'Listen: original': 'Anhören: Original',
  'Listening to {name}…': 'Höre {name} ab…',
  'Load original': 'Original laden',
  'Loaded "{name}".': '„{name}“ geladen.',
  'Loading {panel}…': '{panel} wird geladen …',
  'Loading the editor…': 'Editor wird geladen …',
  'Loading the score editor…': 'Partitur-Editor wird geladen…',
  'Loading versions…': 'Lade Versionen …',
  'Loads the FFmpeg encoder first (a large download). Slow on a phone.':
    'Lädt zuerst den FFmpeg-Encoder (ein großer Download). Langsam auf dem Handy.',
  'Local AI models': 'Lokale KI-Modelle',
  'Local Whisper runs on this device: private, free, slower. The first run downloads the model.':
    'Lokales Whisper läuft auf diesem Gerät: privat, kostenlos, langsamer. Der erste Lauf lädt das Modell herunter.',
  'Local Whisper. Private, no account, slower.': 'Whisper auf dem Gerät. Privat, ohne Konto, langsamer.',
  'Lock {track}': '{track} sperren',
  'Lock axis': 'Achse sperren',
  'locked': 'gesperrt',
  'Long-press a clip and drag it': 'Clip lange drücken und ziehen',
  'Longest screen freeze': 'Längster Bildschirmstillstand',
  'Look name': 'Name des Looks',
  'Looking for silence…': 'Suche nach Stille…',
  'Looks inside a project': 'Looks in einem Projekt',
  'Loop playback': 'Schleife abspielen',
  'Lower one octave': 'Eine Oktave tiefer',
  'Lower one step': 'Einen Schritt tiefer',
  'Main tools': 'Hauptwerkzeuge',
  'Make a first change so there is something to export.':
    'Mach eine erste Änderung, damit es etwas zu exportieren gibt.',
  'Make a first change, then save a version.': 'Erst etwas ändern, dann eine Version speichern.',
  'make a lower third or title stack': 'Bauchbinde oder Titelstapel machen',
  'make a title or animated text': 'Titel oder animierten Text machen',
  'make an editable node graph': 'bearbeitbaren Node-Graphen bauen',
  'Make proxy': 'Proxy erstellen',
  'Making {percent}%': 'Wird erstellt {percent} %',
  'Making a proxy…': 'Proxy wird erstellt …',
  'Mark': 'Setzen',
  'Mark a composition range or a whole clip above, then Bake it for smooth playback.':
    'Markiere oben einen Kompositionsbereich oder ganzen Clip und backe ihn für flüssige Wiedergabe.',
  'marked': 'markiert',
  'Marker added at {time}.': 'Marker bei {time} hinzugefügt.',
  'Marker colour': 'Markerfarbe',
  'Markers ({count})': 'Marker ({count})',
  'Mask · {parameter}': 'Maske · {parameter}',
  'mask · black inside': 'Maske · innen schwarz',
  'mask · black outside': 'Maske · außen schwarz',
  'Mask name': 'Maskenname',
  'Mask on {name} (the {count} other selected clips stay unchanged).':
    { one: 'Maske auf {name} (der {count} andere ausgewählte Clip bleibt unverändert).', other: 'Maske auf {name} (die {count} anderen ausgewählten Clips bleiben unverändert).' },
  'Mask on {name}.': 'Maske auf {name}.',
  'Mask pen: tap to add points': 'Maskenstift: tippen für Punkte',
  'Mask shape': 'Maskenform',
  'MasterSelects AI uses your account, not keys. The optional YouTube Data API key lets the Library search YouTube inside the app; it is kept only in this browser and never goes into a project file.':
    'MasterSelects AI nutzt dein Konto, keine Schlüssel. Mit dem optionalen Schlüssel für die YouTube Data API durchsucht die Bibliothek YouTube in der App; er bleibt nur in diesem Browser und kommt nie in eine Projektdatei.',
  'MasterSelects already runs as an installed app on this device.':
    'MasterSelects läuft auf diesem Gerät schon als installierte App.',
  'MatAnyone2, MuScriptor and the other local models run in the desktop native helper with Python (and an NVIDIA GPU for MatAnyone2), which a phone browser cannot install or start. Browser AI (segmentation, transcription on this device) needs no helper; projects keep their helper results and open on the desktop to continue.':
    'MatAnyone2, MuScriptor und die anderen lokalen Modelle laufen im Native Helper am Desktop mit Python (und einer NVIDIA-GPU für MatAnyone2), den ein Handy-Browser weder installieren noch starten kann. Browser-KI (Segmentierung, Transkription auf diesem Gerät) braucht keinen Helper; Projekte behalten ihre Helper-Ergebnisse und lassen sich am Desktop weiterbearbeiten.',
  'Match input shape': 'Wie Eingang formen',
  'Match output shape': 'Form der Ausgabe übernehmen',
  'Math scene': 'Mathe-Szene',
  'max': 'max.',
  'Media jobs': 'Medienaufträge',
  'Media, folders and reusable assets': 'Medien, Ordner und wiederverwendbare Assets',
  'medium': 'mittel',
  'Metronome clicks': 'Metronom-Klicks',
  'Metronome off.': 'Metronom aus.',
  'Metronome on: it clicks while playing.': 'Metronom an: Es klickt beim Abspielen.',
  'Microphone access was refused. Allow the microphone for this site in the browser settings, then try again.':
    'Der Mikrofonzugriff wurde verweigert. Erlaube das Mikrofon für diese Seite in den Browsereinstellungen und versuch es noch einmal.',
  'Microphone choice': 'Mikrofonwahl',
  'Microphone warming up…': 'Mikrofon wärmt sich auf…',
  'MIDI clip name': 'Name des MIDI-Clips',
  'Missing – pick the file': 'Fehlt – Datei auswählen',
  'Missing – relink it': 'Fehlt – neu verknüpfen',
  'Missing · {details}': 'Fehlt · {details}',
  'Mixer': 'Mischer',
  'Mixer: sends, track effects, master': 'Mixer: Sends, Spureffekte, Master',
  'More': 'Mehr',
  'More audio tools': 'Mehr Audiowerkzeuge',
  'More for {name}': 'Mehr zu {name}',
  'More for marker': 'Mehr zum Marker',
  'More settings': 'Mehr Einstellungen',
  'Move ({count})': 'Verschieben ({count})',
  'Move {count} items to': { one: '{count} Element nach', other: '{count} Elemente nach' },
  'Move {count} temporary projects to permanent storage':
    { one: '{count} temporäres Projekt dauerhaft speichern', other: '{count} temporäre Projekte dauerhaft speichern' },
  'Move a cut: this clip and its neighbour change length together, nothing else moves.':
    'Verschiebt einen Schnitt: Dieser Clip und sein Nachbar ändern zusammen die Länge, sonst bewegt sich nichts.',
  'Move a word in time': 'Wort zeitlich schieben',
  'Move down': 'Nach unten',
  'Move range': 'Bereich ziehen',
  'Move temporary projects': 'Temporäre Projekte verschieben',
  'Move temporary projects to permanent storage': 'Temporäre Projekte dauerhaft speichern',
  'Move the clip between its neighbours; they shorten or lengthen to fill.':
    'Verschiebt den Clip zwischen seinen Nachbarn; sie werden kürzer oder länger und füllen auf.',
  'Move the playhead and tap the diamond in the transport to key position, scale, rotation or opacity.':
    'Bewege den Abspielkopf und tippe auf die Raute im Transport, um Position, Skalierung, Drehung oder Deckkraft zu keyen.',
  'Move the playhead inside the selected clip first: the trim cuts the clip at the playhead and closes the gap.':
    'Bewege den Abspielkopf zuerst in den ausgewählten Clip: Das Trimmen schneidet den Clip am Abspielkopf und schließt die Lücke.',
  'Move the playhead inside the selected clip to split it.':
    'Setz den Abspielkopf in den ausgewählten Clip, um ihn zu teilen.',
  'Move the playhead inside this clip first: Freeze frame holds the frame under the playhead for the whole clip.':
    'Setz den Abspielkopf zuerst in diesen Clip: „Standbild“ hält den Frame unter dem Abspielkopf für den ganzen Clip.',
  'Move the playhead onto a video clip with sound, then extract its audio.':
    'Setz den Abspielkopf auf einen Videoclip mit Ton und extrahier dann sein Audio.',
  'Move the playhead onto the selected clip to key it there.':
    'Bewege den Abspielkopf auf den ausgewählten Clip, um ihn dort zu keyen.',
  'Move the playhead onto this clip: the copied keys start at the playhead.':
    'Bewege den Abspielkopf auf diesen Clip: Die kopierten Keyframes beginnen am Abspielkopf.',
  'Move the playhead to a moment, then tap Add above.': 'Bewege den Abspielkopf und tippe oben auf Hinzufügen.',
  'Move up': 'Nach oben',
  'Moved {count} items.': { one: '{count} Element verschoben.', other: '{count} Elemente verschoben.' },
  'Moved {moved} of {total} to permanent storage.': '{moved} von {total} in den dauerhaften Speicher verschoben.',
  'Moved clips and trim handles snap to clip edges, the playhead, markers and the beat grid. Off moves freely.':
    'Verschobene Clips und Trimm-Griffe rasten an Clip-Kanten, Abspielkopf, Markern und Beat-Raster ein. Aus bewegt frei.',
  'Moved.': 'Verschoben.',
  'Moving clips is unavailable while an export is running.':
    'Clips verschieben ist nicht möglich, während ein Export läuft.',
  'Multiple lines': 'Mehrere Zeilen',
  'Music & sounds': 'Musik & Töne',
  'Mute {track}': '{track} stumm',
  'Muted · tap to unmute': 'Stumm · zum Einschalten tippen',
  'Muted: the clip stays silent in playback and export; its level is kept for later.':
    'Stumm: Der Clip bleibt bei Wiedergabe und Export still; sein Pegel bleibt für später erhalten.',
  'My project': 'Mein Projekt',
  'Name of the copy': 'Name der Kopie',
  'Name this effect stack': 'Diesen Effektstapel benennen',
  'Name this version': 'Diese Version benennen',
  'Name, source colour, parent clip, null object': 'Name, Quellfarbe, übergeordneter Clip, Null-Objekt',
  'native helper': 'Native Helper',
  'Native helper': 'Native Helper',
  'Native OptiX renderer': 'Nativer OptiX-Renderer',
  'Needs a keyboard': 'Braucht eine Tastatur',
  'Needs an NVIDIA desktop': 'Braucht einen NVIDIA-Desktop',
  'Nest {count} clips': { one: '{count} Clip verschachteln', other: '{count} Clips verschachteln' },
  'Nest clips': 'Verschachteln',
  'Nested into a new composition. Undo restores the clips.':
    'In neue Komposition verschachtelt. Rückgängig holt die Clips zurück.',
  'Nested on this timeline': 'Verschachtelt in dieser Timeline',
  'Nesting is unavailable while an export is running.': 'Verschachteln ist nicht möglich, während ein Export läuft.',
  'New after': 'Neu nach',
  'New composition': 'Neue Komposition',
  'New folder': 'Neuer Ordner',
  'New guides start in the middle; drag them on the preview, drop one on its ruler to remove it. Clips snap to guides.':
    'Neue Hilfslinien starten in der Mitte; zieh sie in der Vorschau, leg eine auf ihr Lineal, um sie zu entfernen. Clips rasten daran ein.',
  'New here? Three steps to your first edit.': 'Neu hier? Drei Schritte zu deinem ersten Schnitt.',
  'New marker': 'Neuer Marker',
  'New MIDI clip at the playhead': 'Neuer MIDI-Clip am Abspielkopf',
  'New version {version} available – tap to update': 'Neue Version {version} verfügbar – zum Aktualisieren tippen',
  'New version newer available – tap to update': 'Neue Version verfügbar – zum Aktualisieren tippen',
  'Next note': 'Nächste Note',
  'No alternatives yet': 'Noch keine Alternativen',
  'No audio clip is under the playhead. Move the playhead onto the clip to replace.':
    'Unter dem Abspielkopf liegt kein Audioclip. Setz den Abspielkopf auf den Clip, der ersetzt werden soll.',
  'No audio effects on this clip yet. Tap one below to add it.':
    'Noch keine Audioeffekte. Tipp unten auf einen, um ihn hinzuzufügen.',
  'No audio track could be prepared for the punch recording.':
    'Für die Punch-Aufnahme konnte keine Audiospur vorbereitet werden.',
  'No audio track could be prepared for the voiceover.':
    'Für das Voiceover konnte keine Audiospur vorbereitet werden.',
  'No bake regions yet': 'Noch keine Back-Bereiche',
  'No beats could be detected in {name} (see the log).': 'In {name} wurden keine Beats erkannt (siehe Log).',
  'No captions on this timeline yet.': 'Noch keine Untertitel in dieser Timeline.',
  'No clip lies under the playhead. Move the playhead onto a clip, or tap a clip on the timeline.':
    'Unter dem Abspielkopf liegt kein Clip. Bewege den Abspielkopf auf einen Clip oder tippe einen Clip in der Timeline an.',
  'No clip on the timeline has a transcript yet. Transcribe at least one speech clip first.':
    'Noch kein Clip in der Timeline hat ein Transkript. Transkribiere zuerst mindestens einen Sprach-Clip.',
  'No clip selected': 'Kein Clip ausgewählt',
  'No clip selected: select a clip to copy from it. You can still paste what you copied before.':
    'Kein Clip ausgewählt: Wähle einen, um davon zu kopieren. Früher Kopiertes kannst du trotzdem einfügen.',
  "No clip touches this clip's end.": 'Kein Clip berührt das Ende dieses Clips.',
  "No clip touches this clip's end. Pick the other cut or move the clips together.":
    'Kein Clip berührt das Ende dieses Clips. Wähle den anderen Schnitt oder schieb die Clips zusammen.',
  "No clip touches this clip's start.": 'Kein Clip berührt den Anfang dieses Clips.',
  "No clip touches this clip's start. Pick the other cut or move the clips together.":
    'Kein Clip berührt den Anfang dieses Clips. Wähle den anderen Schnitt oder schieb die Clips zusammen.',
  'No clip uses it.': 'Kein Clip nutzt es.',
  'No clips in this composition yet. Add media to start editing.':
    'Noch keine Clips in dieser Komposition. Füge Medien hinzu, um zu schneiden.',
  'No composition': 'Keine Komposition',
  'No composition is open.': 'Keine Komposition geöffnet.',
  'No credits left on your account. Requests that need credits will be refused.':
    'Auf deinem Konto sind keine Credits mehr. Anfragen, die Credits brauchen, werden abgelehnt.',
  'No earlier keyframe in this clip.': 'Kein früherer Keyframe in diesem Clip.',
  'No effect matches “{query}”.': 'Kein Effekt passt zu „{query}“.',
  'No effects yet. Tap one below to add it.': 'Noch keine Effekte. Tippe unten einen an.',
  'No file was picked.': 'Keine Datei gewählt.',
  'No filter': 'Kein Filter',
  'No folder picked; nothing was written.': 'Kein Ordner gewählt; nichts wurde geschrieben.',
  'No folder picked; the proxy storage stays as it was.':
    'Kein Ordner gewählt; der Proxy-Speicher bleibt, wie er war.',
  'No folder was picked; nothing changed.': 'Kein Ordner gewählt; nichts geändert.',
  'No guides yet.': 'Keine Hilfslinien.',
  'No in or out point is set, so the whole edit is exported.':
    'Kein In- oder Out-Punkt gesetzt, darum wird der ganze Schnitt exportiert.',
  'No interrupted recordings are waiting. If the page closes while you record, the take can be rescued here.':
    'Es warten keine unterbrochenen Aufnahmen. Schließt sich die Seite während der Aufnahme, kannst du den Take hier retten.',
  'No job is running, waiting or failed.': 'Kein Auftrag läuft, wartet oder scheiterte.',
  'No key saved.': 'Kein Schlüssel.',
  'No keyframes yet': 'Noch keine Keyframes',
  'No later keyframe in this clip.': 'Kein späterer Keyframe in diesem Clip.',
  'No markers yet': 'Noch keine Marker',
  'No media jobs': 'Keine Medienaufträge',
  'No media yet. Tap Import to add videos, photos or sounds.':
    'Noch keine Medien. Tippe auf Import für Videos, Fotos oder Töne.',
  'No microphone was found on this device.': 'Auf diesem Gerät wurde kein Mikrofon gefunden.',
  'No MIDI track could be created.': 'MIDI-Spur ließ sich nicht erstellen.',
  'No more room in that direction: the edit stops at the limit.':
    'In diese Richtung ist kein Platz mehr: Die Bearbeitung stoppt an der Grenze.',
  'No other composition in this project.': 'Keine andere Komposition in diesem Projekt.',
  'No other project is in temporary storage on this device.':
    'Auf diesem Gerät ist kein anderes Projekt im temporären Speicher.',
  'No other temporary projects on this device.': 'Keine anderen temporären Projekte auf diesem Gerät.',
  'No output yet. An output is a projector or screen the show plays on: add one, then map slices and masks onto it.':
    'Noch keine Ausgabe. Eine Ausgabe ist ein Projektor oder Bildschirm der Show: Füg eine hinzu und leg Slices und Masken darauf.',
  'No outputs yet.': 'Noch keine Ausgaben.',
  'No panel was chosen. Open one from All tools.': 'Kein Panel gewählt. Öffne eins über „Alle Werkzeuge“.',
  'No presets in this project yet.': 'Noch keine Presets in diesem Projekt.',
  'No preview': 'Keine Vorschau',
  'No project': 'Kein Projekt',
  'No project is waiting for folder access.': 'Kein Projekt wartet auf Ordnerzugriff.',
  'No project was opened, created or saved since this page loaded.':
    'Seit dem Laden der Seite wurde kein Projekt geöffnet, angelegt oder gespeichert.',
  'No projects in this browser yet. Create one above; it is stored in this browser, no folder needed.':
    'Noch keine Projekte in diesem Browser. Erstell oben eins; es wird in diesem Browser gespeichert, kein Ordner nötig.',
  'No quiet passage found in this clip: the range is filled with generated soft noise (-66 dB) instead of real room tone.':
    'Keine leise Stelle in diesem Clip gefunden: Der Bereich wird mit erzeugtem leisem Rauschen (-66 dB) statt echtem Raumton gefüllt.',
  'No range edits on this clip yet.': 'Noch keine Bereichsbearbeitungen.',
  'No range: export and loop use the whole composition.':
    'Kein Bereich: Export und Schleife nutzen die ganze Komposition.',
  'no reason given': 'kein Grund angegeben',
  "No saved filters yet. In Effects, name a clip's effect stack and tap Save as look.":
    'Noch keine gespeicherten Filter. Benenne unter Effekte den Effektstapel und tippe auf Als Look speichern.',
  'No saved project is open.': 'Kein gespeichertes Projekt offen.',
  'No saved versions yet.': 'Keine Versionen gespeichert.',
  'No score track could be created.': 'Notenspur ließ sich nicht erstellen.',
  'No score yet': 'Noch keine Noten',
  'No silence below {db} dB longer than {seconds} s found.':
    'Keine Stille unter {db} dB gefunden, die länger als {seconds} s ist.',
  'No slices: the output shows the full frame. Add a slice to pick a region and pin its corners.':
    'Keine Slices: Die Ausgabe zeigt das ganze Bild. Füg einen Slice hinzu, um Bereich und Ecken festzulegen.',
  'No sound selected': 'Kein Ton ausgewählt',
  'No spoken words fall inside this caption clip. Transcribe its source (Generate) or move the clip over speech.':
    'In diesen Untertitel-Clip fallen keine gesprochenen Wörter. Transkribiere seine Quelle (Erstellen) oder schiebe den Clip über Sprache.',
  'No target clip selected.': 'Kein Ziel-Clip ausgewählt.',
  'No thumbnail could be made for "{name}".': 'Für „{name}“ ließ sich kein Vorschaubild erstellen.',
  'No titles yet': 'Noch keine Titel',
  'No transcript yet': 'Noch kein Transkript',
  'No unlinked clip of the other kind overlaps this one.':
    'Kein unverknüpfter Clip der anderen Art überlappt diesen.',
  'No video clip is under the playhead. Move the playhead onto the clip to replace.':
    'Unter dem Abspielkopf liegt kein Videoclip. Setz den Abspielkopf auf den Clip, der ersetzt werden soll.',
  'No video or audio clip on this timeline yet. Add media first.':
    'Noch kein Video- oder Audioclip in dieser Timeline. Füge zuerst Medien hinzu.',
  'No video track is available for the title.': 'Für den Titel ist keine Videospur frei.',
  'No videos yet: pick one from the phone.': 'Noch keine Videos: Wähle eins vom Handy.',
  'No Web MIDI in this browser; mappings stay visible':
    'Kein Web MIDI in diesem Browser; Zuordnungen bleiben sichtbar',
  'Node graph': 'Node-Graph',
  'Node graph of the open composition': 'Node-Graph der geöffneten Komposition',
  'Noise reduction': 'Rauschminderung',
  'Noise reduction is an audio effect: tap Audio effects below (or select the clip, then Audio effects) and add Noise Reduction. This Volume sheet keeps to level and fades.':
    'Rauschminderung ist ein Audioeffekt: Tipp unten auf „Audioeffekte“ (oder wähl den Clip aus, dann „Audioeffekte“) und füg Noise Reduction hinzu. Dieses Lautstärke-Fenster bleibt bei Pegel und Blenden.',
  'None here yet.': 'Hier noch keine.',
  'Normalize (peak -1 dB)': 'Normalisieren (Spitze -1 dB)',
  'Normalize could not be added.': 'Normalisieren nicht möglich.',
  'Normalized to -1 dB peak.': 'Auf -1 dB Spitze normalisiert.',
  'Not available': 'Nicht verfügbar',
  'Not in the phone export yet.': 'Noch nicht im Handy-Export.',
  'Not in the phone export yet. Tap "All options" to use the desktop export panel.':
    'Noch nicht im Handy-Export. Tipp auf „Alle Optionen“, um das Export-Panel des Desktops zu nutzen.',
  'Not installed. You can install it any time from here.':
    'Nicht installiert. Du kannst es jederzeit hier installieren.',
  'Not on a phone': 'Nicht auf dem Handy',
  'Not on phone yet': 'Noch nicht auf dem Handy',
  'Not on the phone': 'Nicht auf dem Handy',
  'Not on the phone yet': 'Noch nicht auf dem Handy',
  'Not saved': 'Ungespeichert',
  'Not sent: {error}. Your text is still here; try again.':
    'Nicht gesendet: {error}. Dein Text ist noch da; versuch es erneut.',
  'not set': 'ungesetzt',
  'Not signed in: only “On this phone” works.': 'Nicht angemeldet: nur „Auf diesem Handy“ geht.',
  'Notation': 'Notation',
  'Notation…': 'Notation…',
  'Nothing copied yet: tap Select, pick keys and tap Copy first.':
    'Noch nichts kopiert: Auswählen, Keyframes antippen, dann Kopieren.',
  'Nothing copied yet. Copy from a clip above, then pick the clips to paste onto.':
    'Noch nichts kopiert. Kopiere oben von einem Clip und wähle dann die Clips zum Einfügen.',
  'Nothing copied yet. Copy from a clip first.': 'Noch nichts kopiert. Kopiere zuerst von einem Clip.',
  'Nothing could be duplicated.': 'Nichts ließ sich duplizieren.',
  'Nothing failed, so there is nothing to retry.': 'Nichts ist fehlgeschlagen, also nichts zu wiederholen.',
  'Nothing is missing.': 'Es fehlt nichts.',
  'Nothing matches “{query}”. Try a shorter word, or open the full editor from the project name.':
    'Nichts passt zu „{query}“. Versuch ein kürzeres Wort oder öffne den vollen Editor über den Projektnamen.',
  'Nothing of this recording was saved, so it cannot be added. Discard it.':
    'Von dieser Aufnahme ist nichts gespeichert, sie lässt sich nicht hinzufügen. Verwirf sie.',
  'Nothing running': 'Nichts läuft',
  'Nothing selected: adds an adjustment layer at the playhead':
    'Nichts ausgewählt: fügt am Abspielkopf eine Einstellungsebene hinzu',
  'Nothing to export yet. Add a visible clip to the timeline first.':
    'Noch nichts zu exportieren. Füg zuerst einen sichtbaren Clip zur Timeline hinzu.',
  'Nothing to move.': 'Nichts zu verschieben.',
  'Nothing to paste yet: copy effects, colour or animation from a clip first.':
    'Noch nichts zum Einfügen: Kopiere zuerst Effekte, Farbe oder Animation von einem Clip.',
  'Nothing to place.': 'Nichts zu platzieren.',
  'Nothing to undo: the editor history has no step left.':
    'Nichts rückgängig zu machen: Der Verlauf hat keinen Schritt mehr.',
  'Nothing to view yet': 'Noch nichts anzusehen',
  'Nothing to warm up: no clip on the timeline plays through a browser video element (clips decoded with WebCodecs load their frames on demand).':
    'Nichts vorzuwärmen: Kein Clip in der Timeline spielt über ein Video-Element des Browsers (mit WebCodecs dekodierte Clips laden ihre Frames bei Bedarf).',
  'Nothing was imported.': 'Es wurde nichts importiert.',
  'Nothing was imported. Pick numbered .glb, .ply or splat files of one sequence.':
    'Es wurde nichts importiert. Wähle nummerierte .glb-, .ply- oder Splat-Dateien einer Sequenz.',
  'Now {seconds} s': 'Jetzt {seconds} s',
  'Now editing the copy "{name}". "{original}" stays as it was.':
    'Du bearbeitest jetzt die Kopie „{name}“. „{original}“ bleibt, wie es war.',
  'Null created on a new track; {count} clips follow it. Move or rotate the null to move them.':
    'Null-Objekt auf neuer Spur; {count} Clips folgen ihm. Verschiebe oder drehe es, um sie zu bewegen.',
  'Null created on a new track; the clip follows it. Move or rotate the null to move them.':
    'Null-Objekt auf neuer Spur; der Clip folgt ihm. Verschiebe oder drehe es, um sie zu bewegen.',
  'OCR is not available yet: reading text in pictures needs a local OCR engine that MasterSelects does not ship yet, on the phone or in the full editor. It stays here, locked, until it does.':
    'OCR gibt es noch nicht: Text in Bildern zu lesen braucht eine lokale OCR-Engine, die MasterSelects noch nicht mitliefert, weder auf dem Handy noch im vollen Editor. Bis dahin bleibt es hier, gesperrt.',
  'Oct ↑': 'Okt ↑',
  'Oct ↓': 'Okt ↓',
  'Off jumps at this point.': 'Aus springt an dieser Stelle.',
  'On a locked track: unlock the track to paste onto this clip.':
    'Auf einer gesperrten Spur: Entsperre die Spur, um in diesen Clip einzufügen.',
  'On a locked track: unlock the track to style this title.':
    'Auf gesperrter Spur: entsperre die Spur, um diesen Titel zu gestalten.',
  'On iPhone the home-screen app has its own storage: bring a project over with Projects > Project archive (.msproj) and Import project file.':
    'Auf dem iPhone hat die App auf dem Startbildschirm ihren eigenen Speicher: Bring ein Projekt mit Projekte > Projektarchiv (.msproj) und Projektdatei importieren hinüber.',
  'On the home screen': 'Auf dem Startbildschirm',
  'On the phone a second tap on a clip deselects it and pinch keeps the playhead in place.':
    'Auf dem Handy hebt ein zweites Tippen auf einen Clip die Auswahl auf; Zoomen lässt den Abspielkopf stehen.',
  'On this device': 'Auf diesem Gerät',
  'On this phone': 'Auf diesem Handy',
  'On top': 'Obendrauf',
  'On top: {start}–{end} on {track}; nothing below changes.':
    'Obendrauf: {start}–{end} auf {track}; darunter ändert sich nichts.',
  'One clip per': 'Ein Clip pro',
  'One word per slot: the timing belongs to a single word.':
    'Ein Wort pro Platz: das Timing gehört zu genau einem Wort.',
  'Only a baked region can be unbaked.': 'Nur Gebackenes lässt sich verwerfen.',
  'Only a visual clip on an unlocked video track can be baked.':
    'Nur ein Bild-Clip auf einer entsperrten Videospur lässt sich backen.',
  'Only clips on video tracks have a position to parent.':
    'Nur Clips auf Videospuren haben eine Position zum Verknüpfen.',
  'Only media files and compositions can be added from here. Text and shapes have their own tools.':
    'Von hier lassen sich nur Mediendateien und Kompositionen hinzufügen. Text und Formen haben eigene Werkzeuge.',
  'Only this clip changes; the other {count} selected clips keep their speed. Select a clip on its own to change it.':
    'Nur dieser Clip ändert sich; die anderen {count} ausgewählten Clips behalten ihre Geschwindigkeit. Wähl einen Clip allein aus, um ihn zu ändern.',
  'Only this clip changes; the other selected clip ({name}) keeps its speed. Select a clip on its own to change it.':
    'Nur dieser Clip ändert sich; der andere ausgewählte Clip ({name}) behält seine Geschwindigkeit. Wähl einen Clip allein aus, um ihn zu ändern.',
  'Only videos and images have a thumbnail.': 'Nur Videos und Bilder haben ein Vorschaubild.',
  'Only videos get a proxy.': 'Nur Videos bekommen einen Proxy.',
  'Open {name}': '{name} öffnen',
  'Open a project before splitting.': 'Öffne ein Projekt, bevor du teilst.',
  'Open a project folder': 'Projektordner öffnen',
  'Open a project with a composition before exporting.': 'Öffne vor dem Export ein Projekt mit einer Komposition.',
  'Open a project, then tap the assistant button in the top bar.':
    'Öffne ein Projekt und tippe dann oben in der Leiste auf den Assistenten-Knopf.',
  'Open masterselects.com in Safari.': 'Öffne masterselects.com in Safari.',
  'Open on a display': 'Auf Bildschirm öffnen',
  'Open on display': 'Auf Bildschirm öffnen',
  'Open or create a project first: the assistant works on the open project.':
    'Öffne oder erstelle zuerst ein Projekt: Der Assistent arbeitet am geöffneten Projekt.',
  'Open search': 'Suche öffnen',
  'Open the browser menu (⋮).': 'Öffne das Browsermenü (⋮).',
  'Open the browser menu.': 'Öffne das Browsermenü.',
  'Open, rename and save projects': 'Projekte öffnen, benennen, speichern',
  'OpenAI Whisper': 'OpenAI Whisper',
  'Opened {date}': 'Geöffnet {date}',
  'Opening “{name}”': '„{name}“ wird geöffnet',
  'Opening {name}': '{name} wird geöffnet',
  'Opening storage': 'Speicher wird geöffnet',
  'Opening the full editor': 'Voller Editor wird geöffnet',
  'Opening the project folder': 'Projektordner wird geöffnet',
  'Opening your last project': 'Letztes Projekt wird geöffnet',
  'Opening your project': 'Dein Projekt wird geöffnet',
  'Opens in landscape': 'Öffnet im Querformat',
  'Opens Properties': 'Öffnet Eigenschaften',
  'Opens the platform in a new tab; it has no search the app may use.':
    'Öffnet die Plattform in neuem Tab; ihre Suche darf die App nicht nutzen.',
  'Opens YouTube in a new tab. Save a YouTube key under Settings > Integrations to search here instead.':
    'Öffnet YouTube in neuem Tab. Mit einem YouTube-Schlüssel unter Einstellungen > Integrationen suchst du hier.',
  'Out animation': 'Out-Animation',
  'Out at {time}': 'Out bei {time}',
  'Out cannot be before In or past the end: it sits at {time}.':
    'Out kann nicht vor In oder hinter dem Ende liegen: Es steht bei {time}.',
  'Out here': 'Out hier',
  'Out set at {time}.': 'Out bei {time} gesetzt.',
  'Outline colour': 'Konturfarbe',
  'Output mapping kept for this session; browser storage is not available':
    'Ausgabe-Mapping für diese Sitzung behalten; der Browserspeicher ist nicht verfügbar',
  'Output mapping saved': 'Ausgabe-Mapping gespeichert',
  'Overlay added.': 'Overlay hinzugefügt.',
  'Overlay added. {problem}': 'Overlay hinzugefügt. {problem}',
  'Overlay at playhead': 'Überlagern am Abspielkopf',
  'Overlay place': 'Overlay-Position',
  'Overlay size': 'Größe des Overlays',
  'Overlays at the playhead': 'Overlays am Abspielkopf',
  'Overwrite: {start}–{end} on {track}; what was there is covered.':
    'Überschreiben: {start}–{end} auf {track}; was dort lag, wird überdeckt.',
  'Packing the project…': 'Projekt wird gepackt …',
  'Packing…': 'Packe …',
  "Painting in the spectrogram needs the timeline's spectral view with a precise pointer; the phone has no spectral view. The full editor has it (tap the project name, then Full editor). Image layers painted there can be switched or removed here under Clean up, Repair.":
    'Malen im Spektrogramm braucht die Spektralansicht der Timeline und einen genauen Zeiger; das Handy hat keine Spektralansicht. Der volle Editor hat sie (tipp auf den Projektnamen, dann „Voller Editor“). Dort gemalte Bildebenen kannst du hier unter „Aufräumen“, „Reparatur“ umschalten oder entfernen.',
  'Panels: AI & analysis': 'Panels: KI & Analyse',
  'Panels: Audio': 'Panels: Audio',
  'Panels: Colour': 'Panels: Farbe',
  'Panels: Edit': 'Panels: Bearbeiten',
  'Panels: Live & output': 'Panels: Live & Ausgabe',
  'Panels: Media & project': 'Panels: Medien & Projekt',
  'Parent {count} clips to a new null': '{count} Clips an neues Null-Objekt hängen',
  'Parent clip': 'Eltern-Clip',
  'Parent removed; it stays where it is.': 'Eltern-Clip entfernt; er bleibt, wo er ist.',
  'Parent to a new null': 'An neues Null-Objekt hängen',
  'Parented to “{name}”; it stays where it is.': 'An „{name}“ gehängt; er bleibt, wo er ist.',
  'Paste {count}': 'Einfügen {count}',
  'Paste attributes': 'Attribute einfügen',
  'Paste onto ({picked} of {total})': 'Einfügen in ({picked} von {total})',
  'Paste onto {count} clips': { one: 'In {count} Clip einfügen', other: 'In {count} Clips einfügen' },
  'Paste or pick a link first.': 'Erst Link einfügen oder wählen.',
  'Paste your API key': 'API-Schlüssel einfügen',
  'Pasted {count} files into the library.':
    { one: '{count} Datei in die Bibliothek eingefügt.', other: '{count} Dateien in die Bibliothek eingefügt.' },
  'Pasted {done} of {total}.': '{done} von {total} eingefügt.',
  'Pasted {groups} onto {count} clips':
    { one: '{groups} in {count} Clip eingefügt', other: '{groups} in {count} Clips eingefügt' },
  'Pasting {count} files…': { one: 'Füge {count} Datei ein …', other: 'Füge {count} Dateien ein …' },
  'Pasting is not allowed here. Long-press the field and paste.':
    'Einfügen ist hier nicht erlaubt. Halte das Feld gedrückt und füge ein.',
  'Pasting replaces the colour grade of every picked clip, with their animation.':
    'Einfügen ersetzt das Grading jedes gewählten Clips samt Animation.',
  'Pasting replaces the effects and the colour grade of every picked clip, with their animation.':
    'Einfügen ersetzt Effekte und Grading jedes gewählten Clips samt Animation.',
  'Pasting replaces the effects of every picked clip, with their animation.':
    'Einfügen ersetzt die Effekte jedes gewählten Clips samt Animation.',
  'Pasting…': 'Fügt ein …',
  'Path mode': 'Pfadmodus',
  'Path traced': 'Path Tracing',
  'Path: drag points, tap a segment to add a point': 'Pfad: Punkte ziehen, Segment antippen für neuen Punkt',
  'Path: draw with one finger': 'Pfad: mit einem Finger zeichnen',
  'Pause playback here': 'Wiedergabe hier anhalten',
  'Pen': 'Stift',
  'per caption': 'pro Untertitel',
  'Phone projects live in this browser. Save to a folder writes a complete copy with its media into a folder you pick (picking it again adds only what changed); Export .msproj above makes one file to share.':
    'Handy-Projekte liegen in diesem Browser. In Ordner speichern schreibt eine vollständige Kopie mit ihren Medien in einen Ordner deiner Wahl (wählst du ihn noch einmal, kommt nur Geändertes dazu); .msproj exportieren oben macht eine Datei zum Teilen.',
  'Photo or video': 'Foto oder Video',
  'Photos & videos': 'Fotos & Videos',
  'Piano roll': 'Piano Roll',
  'Pick a curve first: its points then open in the Curves editor (Properties, Retime).':
    'Wähl zuerst eine Kurve: Ihre Punkte öffnen sich dann im Kurven-Editor (Eigenschaften, Retime).',
  'Pick a cut first: a transition goes between two clips that meet on a track.':
    'Wähle zuerst einen Schnitt: ein Übergang liegt zwischen zwei Clips, die sich auf einer Spur treffen.',
  'Pick a different name for the copy.': 'Wähle einen anderen Namen für die Kopie.',
  'Pick a file': 'Datei wählen',
  'Pick a file to view it and place part of it.': 'Wähl eine Datei zum Ansehen und Platzieren eines Teils.',
  'Pick a reveal first.': 'Wähle zuerst ein Aufdecken.',
  'Pick a score clip': 'Noten-Clip wählen',
  'Pick a shape first.': 'Wähle zuerst eine Form.',
  'Pick a transition first: direction, colour, softness and its offset belong to a transition at this cut.':
    'Wähle zuerst einen Übergang: Richtung, Farbe, Weichheit und Versatz gehören zu einem Übergang an diesem Schnitt.',
  'Pick a transition first: its content is a composition of the two clips at this cut, which you can then edit layer by layer.':
    'Wähle zuerst einen Übergang: sein Inhalt ist eine Komposition aus den beiden Clips an diesem Schnitt, die du dann Ebene für Ebene bearbeiten kannst.',
  'Pick a video from this phone': 'Video von diesem Handy wählen',
  'Pick all numbered files of one sequence (model_0001.glb, model_0002.glb …). They become one item that plays frame by frame.':
    'Wähle alle nummerierten Dateien einer Sequenz (model_0001.glb, model_0002.glb …). Sie werden ein Element, das Frame für Frame abspielt.',
  'Pick another photo or video': 'Anderes Foto oder Video wählen',
  'Pick at least one clip to paste onto (clips on locked tracks cannot change).':
    'Wähle mindestens einen Clip zum Einfügen (Clips auf gesperrten Spuren lassen sich nicht ändern).',
  'Pick at least one clip to paste onto.': 'Wähle mindestens einen Clip zum Einfügen.',
  'Pick music or a sound': 'Musik oder Ton wählen',
  'Pick one or more files. They are copied into the project so it reopens later.':
    'Wähle eine oder mehrere Dateien. Sie werden ins Projekt kopiert, damit es später wieder aufgeht.',
  'Pick the titles to style first: tap them in the list below.':
    'Wähle zuerst die Titel zum Gestalten: tippe sie in der Liste unten an.',
  'Pick the titles to style together.': 'Wähle die Titel zum gemeinsamen Gestalten.',
  'Pick what to copy first: effects, colour grade or animation.':
    'Wähle zuerst, was du kopieren willst: Effekte, Grading oder Animation.',
  'Pick what to paste: effects, colour grade or animation.':
    'Wähle, was du einfügen willst: Effekte, Grading oder Animation.',
  'Picked “{title}”.': '„{title}“ ausgewählt.',
  'Pictures along video clips.': 'Bilder entlang der Videoclips.',
  'Place and light 3D objects, splats and cameras': '3D-Objekte, Splats und Kameras platzieren und beleuchten',
  'Place at least {count} points first.': 'Setze zuerst mindestens {count} Punkte.',
  'Place source': 'Quelle platzieren',
  'Placed.': 'Platziert.',
  'Placement mode': 'Platzierungsart',
  'Placing failed: {error}': 'Platzieren fehlgeschlagen: {error}',
  'Placing on the timeline…': 'Wird in der Timeline platziert …',
  'Placing the overlay…': 'Overlay wird platziert …',
  'Placing…': 'Platziere…',
  'plan a story from my material': 'Geschichte aus meinem Material planen',
  'plan first, then carry out': 'erst planen, dann ausführen',
  'Play repeats the range (or the whole composition).':
    'Abspielen wiederholt den Bereich (oder die ganze Komposition).',
  'Play versions A/B/C of a range and accept one': 'Versionen A/B/C eines Bereichs abspielen, eine übernehmen',
  'Playback failed: {error}': 'Wiedergabe fehlgeschlagen: {error}',
  'Playhead {time} · new sound starts here': 'Abspielkopf {time} · neuer Ton beginnt hier',
  'Playhead at {time} in the clip, no keyframe here.': 'Abspielkopf bei {time} im Clip, hier kein Keyframe.',
  'Playhead at bar {bar}, beat {beat}.': 'Abspielkopf bei Takt {bar}, Schlag {beat}.',
  'Playhead on a keyframe ({count} properties).':
    { one: 'Abspielkopf auf einem Keyframe ({count} Eigenschaft).', other: 'Abspielkopf auf einem Keyframe ({count} Eigenschaften).' },
  'Playing the pre-roll; recording starts at punch-in.': 'Vorlauf läuft; die Aufnahme beginnt am Punch-in.',
  'Playing: {message}': 'Wiedergabe: {message}',
  'Plays from {seconds} s before punch-in, records only between in and out, then stops and adds the take there.':
    'Spielt ab {seconds} s vor dem Punch-in, nimmt nur zwischen In und Out auf, stoppt dann und legt den Take dorthin.',
  'Plays the clip backwards': 'Spielt den Clip rückwärts',
  'Plays the selected range (or the clip) without moving the playhead.':
    'Spielt den ausgewählten Bereich (oder den Clip), ohne den Abspielkopf zu bewegen.',
  'Point constraints': 'Punktbeschränkungen',
  'Points move only straight across or straight up and down.':
    'Punkte bewegen sich nur genau waagerecht oder genau senkrecht.',
  'Pop': 'Pop',
  'Pop in & out': 'Pop rein und raus',
  'Position (frames)': 'Position (Frames)',
  'Pre-render a range or clip for smooth playback': 'Bereich oder Clip vorab rendern für flüssige Wiedergabe',
  'Preferences, theme and cache': 'Einstellungen, Design und Cache',
  'Prepare archive': 'Archiv vorbereiten',
  'Preparing editor': 'Editor wird vorbereitet',
  'Preparing the sound': 'Ton wird vorbereitet',
  'Preparing: {message}': 'Vorbereiten: {message}',
  'Preparing…': 'Vorbereiten…',
  'Preset speeds': 'Feste Tempi',
  'Presets are keyframes on position, scale, rotation and opacity; they open unchanged in the full editor.':
    'Presets sind Keyframes auf Position, Skalierung, Drehung und Deckkraft; sie öffnen sich unverändert im vollen Editor.',
  'Preview and displays': 'Vorschau und Bildschirme',
  'Preview area': 'Vorschaubereich',
  'Preview engine': 'Vorschau-Engine',
  'Preview failed: {message}': 'Vorschau-Fehler: {message}',
  'Preview renderer is not working': 'Der Vorschau-Renderer funktioniert nicht',
  'Preview view': 'Vorschauansicht',
  'Preview view: handles, rulers, guides, 1:1 and compare':
    'Vorschauansicht: Griffe, Lineale, Hilfslinien, 1:1 und Vergleich',
  'Preview zoom': 'Vorschau-Zoom',
  'Previous note': 'Vorige Note',
  'Privacy policy': 'Datenschutzerklärung',
  'Pro video': 'Profi-Video',
  'Problem': 'Problem',
  'Problem: {error}': 'Problem: {error}',
  'Project storage problem': 'Problem mit dem Projektspeicher',
  'Project tempo': 'Projekttempo',
  'Project: open the project list': 'Projekt: Projektliste öffnen',
  'Projector outputs: sources, slices, corner pin, masks': 'Projektor-Ausgaben: Quellen, Slices, Corner Pin, Masken',
  'Projects saved in a folder on this device': 'Projekte in einem Ordner auf diesem Gerät',
  'Proxies are now stored in “{folder}”.': 'Proxys liegen jetzt in „{folder}“.',
  'Proxies are stored in the folder “{folder}”.': 'Proxys liegen im Ordner „{folder}“.',
  'Proxies are stored in this project’s storage on this device.':
    'Proxys liegen im Speicher dieses Projekts auf diesem Gerät.',
  'Proxies, waveforms, imports and analysis': 'Proxys, Wellenformen, Importe und Analyse',
  'Proxy · {name}': 'Proxy · {name}',
  'Proxy again': 'Proxy erneut',
  'Proxy folder': 'Proxy-Ordner',
  'Proxy stopped.': 'Proxy gestoppt.',
  'Proxy storage': 'Proxy-Speicher',
  'Pull every clip on {track} together so no empty space is left.':
    'Schiebt alle Clips auf {track} zusammen, sodass keine Lücke bleibt.',
  'Pull every clip on this track together so no empty space is left.':
    'Schiebt alle Clips auf dieser Spur zusammen, sodass keine Lücke bleibt.',
  'Punch-out must be at least 0.1 s after punch-in.': 'Der Punch-out muss mindestens 0,1 s nach dem Punch-in liegen.',
  'Put {count} clips on the beat': { one: '{count} Clip auf den Beat', other: '{count} Clips auf den Beat' },
  'Put clips on a video track first: their clips go on the beat in time order.':
    'Leg zuerst Clips auf eine Videospur: Ihre Clips kommen der Zeit nach auf den Beat.',
  'Put clips on the beat': 'Clips auf den Beat',
  'Put on the beat': 'Auf den Beat',
  'Raise one octave': 'Eine Oktave höher',
  'Raise one step': 'Einen Schritt höher',
  'Ramp from the previous tempo': 'Rampe vom vorigen Tempo',
  'Range {start} – {end} ({length} s)': 'Bereich {start} – {end} ({length} s)',
  'Range cleared: export uses the whole composition.': 'Bereich gelöscht: Der Export nutzt die ganze Komposition.',
  'Range cleared.': 'Bereich gelöscht.',
  'range edit': 'bearbeitet',
  'Range marked. Tap Bake to pre-render it.': 'Bereich markiert. Tippe auf Backen.',
  'Range tools': 'Bereichswerkzeuge',
  'Read text in pictures (OCR)': 'Text in Bildern lesen (OCR)',
  'Read text in pictures (OCR) · not available yet': 'Text in Bildern lesen (OCR) · noch nicht verfügbar',
  'Reading project': 'Projekt wird gelesen',
  'Reading workspace': 'Arbeitsbereich lesen',
  'Reads through the timeline’s videos once so the first scrub is smooth.':
    'Liest die Videos der Timeline einmal durch, damit das erste Scrubben flüssig läuft.',
  'Ready · {size} · {file}': 'Fertig · {size} · {file}',
  'Ready-made project templates are not in MasterSelects yet, on the phone or the desktop. Looks are: open a project, select a clip and tap Filters. Motion templates of shape clips are in All tools > Properties.':
    'Fertige Projektvorlagen gibt es in MasterSelects noch nicht, weder auf dem Handy noch am Desktop. Looks schon: Öffne ein Projekt, wähl einen Clip aus und tippe auf Filter. Motion-Vorlagen für Form-Clips findest du unter Alle Werkzeuge > Eigenschaften.',
  'Recent errors': 'Letzte Fehler',
  'Recent project loads': 'Letzte Projektladevorgänge',
  'Recent projects': 'Letzte Projekte',
  'Record {start} – {end}': '{start} – {end} aufnehmen',
  'Record a range': 'Bereich aufnehmen',
  'Record a range (punch-in)': 'Bereich aufnehmen (Punch-in)',
  'Record from the playhead': 'Ab Abspielkopf aufnehmen',
  'Recording could not be finished: {error}': 'Die Aufnahme konnte nicht beendet werden: {error}',
  'Recording could not start: {error}': 'Die Aufnahme konnte nicht starten: {error}',
  'Recording from {time}': 'Aufnahme ab {time}',
  'Recording. It stops by itself at punch-out.': 'Aufnahme läuft. Sie stoppt von selbst am Punch-out.',
  'Recovery': 'Notkopie',
  'Redeem a gift': 'Geschenk einlösen',
  'Redo failed.': 'Wiederholen misslang.',
  'Redo waits for {label}: tap Done to keep its changes as one undo step, or Cancel to revert them.':
    'Wiederholen wartet auf {label}: Fertig behält die Änderungen als einen Schritt, Abbrechen verwirft sie.',
  'Redo waits until the current edit is finished.': 'Wiederholen wartet, bis die Bearbeitung fertig ist.',
  'Region removed.': 'Bereich entfernt.',
  'Regions ({count})': 'Bereiche ({count})',
  'Relinked {done} of {total}.': '{done} von {total} neu verknüpft.',
  'remembered folder access and saved integration keys':
    'gemerkte Ordnerzugriffe und gespeicherte Integrationsschlüssel',
  'Remove {effect}': '{effect} entfernen',
  'Remove keyframes': 'Keyframes entfernen',
  'Remove keyframes at playhead': 'Keyframes am Abspielkopf entfernen',
  'remove pauses and filler words': 'Pausen und Füllwörter entfernen',
  'Remove silence': 'Stille entfernen',
  'Removed {count} keyframes': { one: '{count} Keyframe entfernt', other: '{count} Keyframes entfernt' },
  'Removed {count} silent parts ({seconds} s).':
    { one: '{count} stille Stelle entfernt ({seconds} s).', other: '{count} stille Stellen entfernt ({seconds} s).' },
  'rename and tidy project media': 'Projektmedien umbenennen, aufräumen',
  'Rename composition': 'Komposition umbenennen',
  'Rename this clip': 'Diesen Clip umbenennen',
  'Renamed to "{name}".': 'Umbenannt in „{name}“.',
  'Renamed to “{name}”.': 'Umbenannt in „{name}“.',
  'Renaming…': 'Benenne um …',
  'Render and share a video': 'Video rendern und teilen',
  'Renderer: WebGPU on this phone (preview and export).': 'Renderer: WebGPU auf diesem Handy (Vorschau und Export).',
  'Renew': 'Erneuern',
  'Reopen {name} · allow folder access': '{name} wieder öffnen · Ordnerzugriff erlauben',
  'Reopen last project': 'Letztes Projekt öffnen',
  'Reopening “{name}”': 'Öffne „{name}“ erneut',
  'Reopening {name}': '{name} öffnet erneut',
  'Reopening your project': 'Öffne dein Projekt erneut',
  'Reorder': 'Umordnen',
  'Repair suggestions and edit list…': 'Reparaturvorschläge und Liste…',
  'Replace clip': 'Clip ersetzen',
  'Replace the source file': 'Quelldatei ersetzen',
  'Replace: {start}–{end} on {track}; the old clip is replaced.':
    'Ersetzen: {start}–{end} auf {track}; der alte Clip wird ersetzt.',
  'Replaces {count} existing keyframes in the animated range.':
    { one: 'Ersetzt {count} vorhandenen Keyframe im animierten Bereich.', other: 'Ersetzt {count} vorhandene Keyframes im animierten Bereich.' },
  'Replaces the selected clip; later clips follow': 'Ersetzt den ausgewählten Clip; spätere Clips folgen',
  'Replay is off: the assistant changes the timeline without showing the steps. Pick Short or Full first.':
    'Die Wiedergabe ist aus: Der Assistent ändert die Timeline, ohne die Schritte zu zeigen. Wähle zuerst Kurz oder Voll.',
  'replay|Full': 'Voll',
  'Report an issue': 'Problem melden',
  'Rescue recording': 'Aufnahme retten',
  'Rescue recordings': 'Aufnahmen retten',
  'Rescued: {count} clips at {time}. Kept as its own undo step.':
    { one: 'Gerettet: {count} Clip bei {time}. Als eigener Rückgängig-Schritt behalten.', other: 'Gerettet: {count} Clips bei {time}. Als eigener Rückgängig-Schritt behalten.' },
  'Reset all': 'Alle zurück',
  'Reset caches': 'Caches zurücksetzen',
  'Reset clip position': 'Clip-Position zurücksetzen',
  'Reset crop': 'Zuschnitt zurück',
  'Restored "{name}". The newer state stays in History.':
    '„{name}“ wiederhergestellt. Der neuere Stand bleibt im Verlauf.',
  'Restoring was cancelled because the project changed. Try again.':
    'Wiederherstellen abgebrochen: Das Projekt hat sich geändert. Versuch es erneut.',
  'Retry failed': 'Fehler erneut',
  'Retry failed ({count})': 'Fehler erneut ({count})',
  'Reveal and dash values with keyframes get a keyframe at the playhead: set a keyframe with the diamond to animate the line drawing itself. Colour and width are under All settings → Motion.':
    'Aufdeck- und Strichwerte mit Keyframes bekommen einen Keyframe am Abspielkopf: setze mit der Raute einen Keyframe, damit sich die Linie selbst zeichnet. Farbe und Breite stehen unter Alle Einstellungen → Motion.',
  'Reveal applies to the selected titles only.': 'Aufdecken gilt nur für die ausgewählten Titel.',
  'Reveal builds a title character by character, so it needs a text clip. Select a title to use it.':
    'Aufdecken baut einen Titel Zeichen für Zeichen auf und braucht einen Text-Clip. Wähle dafür einen Titel aus.',
  'Reveal from': 'Aufdecken ab',
  'Reveal offset': 'Aufdeck-Versatz',
  'Reveal to': 'Aufdecken bis',
  'review the picture and the cuts': 'das Bild und die Schnitte prüfen',
  'Ripple overwrite': 'Überschreiben + Lücke',
  'Ripple overwrite: {start}–{end} on {track}; later clips follow the new length.':
    'Überschreiben + Lücke: {start}–{end} auf {track}; spätere Clips folgen der neuen Länge.',
  'Ripple, roll, slip and slide': 'Ripple, Roll, Slip und Slide',
  'Rise': 'Heben',
  'Rise & fall': 'Heben & senken',
  'Room tone fill failed: {error}': 'Raumton-Füllung fehlgeschlagen: {error}',
  'Room tone fill failed: the editor refused the range (see the log).':
    'Raumton-Füllung fehlgeschlagen: Der Editor hat den Bereich abgelehnt (siehe Log).',
  'Room: {earlier} f earlier, {later} f later.': 'Spielraum: {earlier} f früher, {later} f später.',
  'Ruler lanes, MIDI markers, annotations': 'Linealbahnen, MIDI-Marker, Anmerkungen',
  'Ruler lanes, MIDI-triggered markers and timeline annotations are not on the phone yet. {hint}':
    'Linealbahnen, per MIDI ausgelöste Marker und Timeline-Anmerkungen gibt es auf dem Handy noch nicht. {hint}',
  'Run queue': 'Alle starten',
  'Running…': 'Läuft …',
  's pause': 's Pause',
  'Save and reload': 'Speichern und neu laden',
  'Save as copy': 'Als Kopie speichern',
  'Save as look': 'Als Look speichern',
  'Save changes the word everywhere this recording is used. Cut word removes it from the video and sound.':
    'Speichern ändert das Wort überall, wo diese Aufnahme benutzt wird. Ausschneiden entfernt es aus Video und Ton.',
  'Save file': 'Datei speichern',
  'Save preset': 'Preset speichern',
  'Save to a folder · needs a folder picker': 'In Ordner speichern · braucht eine Ordnerauswahl',
  'Save word': 'Wort speichern',
  'Saved “{name}”. Find it under Filters → Saved.': '„{name}“ gespeichert. Zu finden unter Filter → Gespeichert.',
  'Saved {count} settings.': { one: '{count} Einstellung gespeichert.', other: '{count} Einstellungen gespeichert.' },
  'Saved looks': 'Eigene Looks',
  'Saved on this device': 'Auf diesem Gerät gespeichert',
  'Saved preset "{name}" (the selected-clips range is not stored in presets).':
    'Preset „{name}“ gespeichert (der Bereich ausgewählter Clips wird nicht gespeichert).',
  'Saved preset "{name}".': 'Preset „{name}“ gespeichert.',
  'Saved to the folder. That copy opens on its own in any MasterSelects.':
    'Im Ordner gespeichert. Diese Kopie öffnet sich eigenständig in jedem MasterSelects.',
  'Saved to your downloads.': 'In deinen Downloads gespeichert.',
  'Saving and clearing…': 'Speichern und leeren …',
  'Saving and closing…': 'Speichern und schließen …',
  'Saving and opening…': 'Speichern und öffnen …',
  'Saving editor state': 'Editorzustand speichern',
  'Saving failed.': 'Speichern misslungen.',
  'Saving the file failed.': 'Speichern fehlgeschlagen.',
  'Saving the take…': 'Take wird gespeichert…',
  'Saving to the folder…': 'Wird im Ordner gespeichert …',
  'Scaled down from {width} × {height}.': 'Verkleinert von {width} × {height}.',
  'Scene cuts': 'Szenenschnitte',
  'Scene descriptions': 'Szenenbeschreibungen',
  'Scene title': 'Szenentitel',
  'Scratch open': 'Entwurf öffnen',
  'Search the web source': 'Webquelle durchsuchen',
  'Search tools and panels': 'Werkzeuge und Panels suchen',
  'Search tools, panels and assistant tasks': 'Werkzeuge, Panels und Assistent-Aufgaben suchen',
  'Search…': 'Suchen …',
  'Searching the clip for room tone…': 'Suche Raumton im Clip…',
  'Searching YouTube in the app with your key.': 'Sucht in der App mit deinem Schlüssel auf YouTube.',
  'Searching…': 'Wird gesucht …',
  'Second click deselects': 'Zweiter Klick hebt Auswahl auf',
  'Second screen output': 'Ausgabe auf zweitem Bildschirm',
  'Select a clip': 'Clip auswählen',
  'Select a clip first, then split it at the playhead.':
    'Wähl zuerst einen Clip aus und teil ihn dann am Abspielkopf.',
  'Select a clip first, then tap {action}.': 'Wähl erst einen Clip aus, dann tippe {action}.',
  'Select a clip first, then tap the diamond to key its position, scale, rotation and opacity at the playhead.':
    'Wähle zuerst einen Clip aus und tippe dann auf die Raute, um Position, Skalierung, Drehung und Deckkraft am Abspielkopf zu keyen.',
  'Select a clip first: a filter changes that clip. To change everything below a point, add an adjustment layer from Effects instead. {note}':
    'Wähle zuerst einen Clip aus: ein Filter ändert diesen Clip. Um alles unterhalb einer Stelle zu ändern, füge stattdessen unter Effekte eine Einstellungsebene hinzu. {note}',
  'Select a clip first: Adjust changes the colour of the selected clips. For the whole picture, use Effects with nothing selected: it adds an adjustment layer; select that layer and Adjust grades everything below it.':
    'Wähle zuerst einen Clip aus: Anpassen ändert die Farbe der ausgewählten Clips. Für das ganze Bild nimm Effekte, ohne etwas auszuwählen: das fügt eine Einstellungsebene hinzu; wähle diese Ebene aus, dann färbt Anpassen alles darunter.',
  'Select a clip first.': 'Wähle zuerst einen Clip aus.',
  'Select a clip on the timeline first to mark the whole clip.':
    'Wähle zuerst einen Clip in der Timeline, um ihn ganz zu markieren.',
  'Select a clip on the timeline first: this tool works on the selected clip.':
    'Wähl zuerst einen Clip in der Timeline aus: Dieses Werkzeug arbeitet mit dem ausgewählten Clip.',
  'Select a clip to adjust its colour': 'Wähle einen Clip, um die Farbe anzupassen',
  'Select a clip to apply a filter': 'Wähle einen Clip für einen Filter',
  'Select a clip with a picture first.': 'Wähle zuerst einen Clip mit Bild aus.',
  'Select a clip with sound first.': 'Wähl zuerst einen Clip mit Ton aus.',
  'Select a range first; then drag it along the clip.':
    'Wähl zuerst einen Bereich aus; zieh ihn dann entlang des Clips.',
  'Select a range of the sound first: drag across the waveform, or tap All.':
    'Wähl zuerst einen Bereich des Tons aus: Zieh über die Wellenform oder tipp auf „Alle“.',
  'Select a rectangle, ellipse, polygon or star shape clip first.':
    'Wähle zuerst einen Form-Clip aus: Rechteck, Ellipse, Polygon oder Stern.',
  'Select a score clip to write notes, or add one at the playhead.':
    'Wähl einen Noten-Clip aus oder füg einen am Abspielkopf hinzu.',
  'Select a score clip to write notes. Add a score track and clip in the Audio sheet: More audio tools, Notation.':
    'Wähl einen Noten-Clip aus, um Noten zu schreiben. Notenspur und Clip fügst du im Audio-Fenster hinzu: Mehr Audiowerkzeuge, Notation.',
  'Select a title (a text clip on an unlocked track) to edit its text and style.':
    'Wähl einen Titel (Text-Clip auf ungesperrter Spur), um Text und Stil zu bearbeiten.',
  'Select a title (a text clip on an unlocked track) to style it together with other titles.':
    'Wähl einen Titel (Text-Clip auf ungesperrter Spur), um ihn mit anderen Titeln zu gestalten.',
  'Select a video clip first, then tap Replace.': 'Wähle zuerst einen Videoclip, dann Ersetzen.',
  'Select a video or audio clip first.': 'Wähl zuerst einen Video- oder Audioclip aus.',
  'Select a video, image or title clip to animate it.': 'Wähle einen Video-, Bild- oder Titel-Clip zum Animieren.',
  'Select an audio clip (or a video with sound) first, then open Sound range.':
    'Wähl zuerst einen Audioclip (oder ein Video mit Ton) aus und öffne dann „Tonbereich“.',
  'Select clip at playhead': 'Clip am Abspielkopf auswählen',
  'Select clips on the timeline first: they move into a new composition that takes their place.':
    'Wähl zuerst Clips in der Timeline aus: Sie wandern in eine neue Komposition, die ihren Platz einnimmt.',
  'Select one or more clips first, or choose another range.':
    'Wähl zuerst Clips aus oder nimm einen anderen Bereich.',
  'Select one or more clips first.': 'Wähl zuerst einen oder mehr Clips aus.',
  'Select part of a sound: cut, copy, gain, fades, reverse, channels, effects, repair, room tone':
    'Teil eines Tons auswählen: schneiden, kopieren, Pegel, Blenden, umkehren, Kanäle, Effekte, Reparatur, Raumton',
  'Select something to delete first.': 'Wähle zuerst etwas zum Löschen aus.',
  'Select something to duplicate first.': 'Wähle zuerst etwas zum Duplizieren aus.',
  'Select something to move first.': 'Wähle zuerst etwas zum Verschieben aus.',
  'Select the clip to copy from first, then open Copy & paste.':
    'Wähle zuerst den Quell-Clip, dann Kopieren & Einfügen.',
  'Select the clips to nest first, then open Compositions.': 'Wähl erst die Clips aus, dann öffne Kompositionen.',
  'Select the next higher note of the chord': 'Nächsthöhere Note des Akkords auswählen',
  'Select the next lower note of the chord': 'Nächsttiefere Note des Akkords auswählen',
  'Selected {count}': '{count} ausgewählt',
  'Selected clips': 'Ausgew. Clips',
  'Selected items': 'Ausgewählte Elemente',
  'Separate stems': 'Stems trennen',
  'Set an in or out point on the timeline first.': 'Setz zuerst einen In- oder Out-Punkt in der Timeline.',
  'Set In and Out first (Timeline → Range or the In/Out buttons under the timeline).':
    'Setze zuerst In und Out (Timeline → Bereich oder die In/Out-Knöpfe unter der Timeline).',
  'Set In and Out first: baking pre-renders the marked range.':
    'Setze zuerst In und Out: Backen rendert den markierten Bereich vor.',
  'Set In at the playhead': 'In-Punkt am Abspielkopf setzen',
  'Set In at the playhead first, then nudge it by frames.':
    'Setze zuerst In am Abspielkopf und verschiebe es dann frameweise.',
  'set markers and playback speed': 'Marker und Abspieltempo setzen',
  'set or ease keyframes': 'Keyframes setzen oder glätten',
  'Set Out at the playhead': 'Out-Punkt am Abspielkopf setzen',
  'Set Out at the playhead first, then nudge it by frames.':
    'Setze zuerst Out am Abspielkopf und verschiebe es dann frameweise.',
  'Settings and offset': 'Einstellungen und Versatz',
  'Settings applied.': 'Einstellungen angewendet.',
  'Shadow colour': 'Schattenfarbe',
  'Shape keyframe curves and easing': 'Keyframe-Kurven und Easing formen',
  'Shape path': 'Formpfad',
  'Share and Save work once the export is ready.': 'Teilen und Speichern gehen, sobald der Export fertig ist.',
  'Share cancelled. The archive is still ready.': 'Teilen abgebrochen. Das Archiv ist noch bereit.',
  'Share cancelled. The video is still here.': 'Teilen abgebrochen. Das Video ist noch da.',
  'Share file': 'Datei teilen',
  'Shared.': 'Geteilt.',
  'Sharing failed: {error}. Try Save instead.': 'Teilen fehlgeschlagen: {error}. Nimm „Speichern“.',
  'Sharing failed. Try Save instead.': 'Teilen fehlgeschlagen. Nimm „Speichern“.',
  'Sharing is not available here; saved to your downloads instead.':
    'Teilen geht hier nicht; stattdessen in deinen Downloads gespeichert.',
  'Sheet "{name}" does not exist.': 'Das Fenster „{name}“ gibt es nicht.',
  'Sheet size: {size}. Tap to resize, or use the up and down arrow keys':
    'Fenstergröße: {size}. Tippen zum Ändern oder Pfeiltasten hoch und runter',
  'Sheets': 'Fenster',
  'Short': 'Kurz',
  'Shortened · {size} · {file}': 'Gekürzt · {size} · {file}',
  'Shortened to fit the clip: In and Out together cannot be longer than the clip.':
    'Gekürzt, damit es in den Clip passt: In und Out zusammen dürfen nicht länger als der Clip sein.',
  'Show {panel}': '{panel} einblenden',
  'Show {track}': '{track} einblenden',
  'Show beats and snap to them': 'Schläge zeigen und daran einrasten',
  'Show earlier or later footage; the clip keeps its place and length.':
    'Zeigt früheres oder späteres Material; der Clip behält Platz und Länge.',
  'Show in file manager': 'Im Dateimanager zeigen',
  'Show me': 'Zeig es mir',
  'Show on clips': 'Auf Clips zeigen',
  'Show the track first.': 'Blende die Spur zuerst ein.',
  'Show the welcome again': 'Begrüßung wieder zeigen',
  'Show touches': 'Berührungen zeigen',
  'show what the last request changed': 'zeigen, was die letzte Anfrage geändert hat',
  "Showing an output on a projector or second screen needs a separate output window on that display, which a phone browser cannot open. Build and save the mapping here; the full editor's Output Manager opens it on the display (Restore).":
    'Eine Ausgabe auf einem Projektor oder zweiten Bildschirm braucht dort ein eigenes Ausgabefenster, das ein Handy-Browser nicht öffnen kann. Bau und speichere das Mapping hier; der Ausgabe-Manager des vollen Editors öffnet es auf dem Bildschirm (Wiederherstellen).',
  'showing now': 'wird gezeigt',
  'Sign in first; the gift code field is in your account.':
    'Melde dich zuerst an; das Geschenkcode-Feld ist in deinem Konto.',
  'Sign in under Account to use hosted transcription. On this device works without an account.':
    'Melde dich unter Konto an, um die Transkription auf dem Server zu nutzen. Auf diesem Gerät geht ohne Konto.',
  'Signed in · {credits} credits': 'Angemeldet · {credits} Credits',
  'Signed in: hosted transcription uses your credits.': 'Angemeldet: gehostete Transkription nutzt deine Credits.',
  'Signed out. Sign in to use the assistant; editing by hand keeps working.':
    'Abgemeldet. Melde dich an, um den Assistenten zu nutzen; von Hand bearbeiten geht weiter.',
  'Silence removal works on audio clips. For a video, extract its sound first (Audio, Extract audio), then select the sound clip.':
    'Stille entfernen geht bei Audioclips. Bei einem Video extrahier zuerst seinen Ton (Audio, Audio extrahieren) und wähl dann den Ton-Clip aus.',
  'Silence the range': 'Bereich stummschalten',
  'Single line': 'Eine Zeile',
  'Size adjusted to {width} × {height} (even numbers between {min} and {max}).':
    'Größe auf {width} × {height} angepasst (gerade Zahlen zwischen {min} und {max}).',
  'Skip the welcome': 'Begrüßung überspringen',
  'Slice name': 'Name des Slice',
  'Slices & masks': 'Slices & Masken',
  'Slide needs a clip touching each side of this one.': 'Slide braucht auf beiden Seiten einen angrenzenden Clip.',
  'Slide through': 'Durchschieben',
  'Slow down': 'Langsamer',
  'Slow middle': 'Langsame Mitte',
  'small': 'klein',
  'Smaller': 'Kleiner',
  'Snap clips': 'Clips einrasten',
  'Snap handles': 'Anfasser einrasten',
  'Snapping belongs to the clip handles; turn them on first.':
    'Einrasten gehört zu den Clip-Griffen; schalte sie zuerst ein.',
  'Snapping off: clips move freely.': 'Einrasten aus: Clips bewegen sich frei.',
  'Snapping on.': 'Einrasten an.',
  'Snapping, beat grid, in/out range, tempo, metronome, view':
    'Einrasten, Beat-Raster, In/Out-Bereich, Tempo, Metronom, Ansicht',
  'Soft line': 'Weiche Linie',
  'Solo {track}': '{track} solo',
  'Some cached previews could not be cleaned up.': 'Einige Vorschauen im Cache blieben liegen.',
  'Some keyframes could not be removed.': 'Einige Keyframes ließen sich nicht entfernen.',
  'Some of these values are driven by a node graph and stay as they are.':
    'Einige dieser Werte steuert ein Node-Graph; sie bleiben, wie sie sind.',
  'Some timeline settings could not be put back; check Timeline → Snap and View.':
    'Einige Timeline-Einstellungen ließen sich nicht zurücksetzen; prüfe Timeline → Einrasten, Ansicht.',
  'Something went wrong.': 'Etwas ist schiefgegangen.',
  'sort media and compositions': 'Medien und Kompositionen sortieren',
  'Sound of {name}': 'Ton von {name}',
  'Sound only · {duration} · {format}': 'Nur Ton · {duration} · {format}',
  'Sound range': 'Tonbereich',
  'Sound range…': 'Tonbereich…',
  'Sound-only formats always include the sound.': 'Reine Tonformate enthalten immer den Ton.',
  'Sound-only formats have no picture.': 'Reine Tonformate haben kein Bild.',
  'Source and time': 'Quelle und Zeit',
  'Source colour': 'Quellfarbe',
  'Source colour: {colour}. Every clip of this source shows it.':
    'Quellfarbe: {colour}. Jeder Clip dieser Quelle zeigt sie.',
  'Source label colour': 'Farbmarkierung der Quelle',
  'Source monitor': 'Quellmonitor',
  'Source position': 'Position in der Quelle',
  'Source: {source} · track {track}': 'Quelle: {source} · Spur {track}',
  'Source: automatic.': 'Quelle: automatisch.',
  'Spectral editing': 'Spektralbearbeitung',
  'Spectrum, faces, transcript lanes': 'Spektrum-, Gesichts-, Transkriptbahnen',
  'Speech clips': 'Sprach-Clips',
  'Speech to text': 'Sprache zu Text',
  'Speech, music and sounds (AI Studio)…': 'Sprache, Musik, Töne (AI Studio)…',
  'Speed changes how fast footage plays, so it needs a video or audio clip. This is a {type} clip, which has no footage to speed up; change its length with the trim handles instead.':
    'Geschwindigkeit ändert, wie schnell Material abläuft, und braucht deshalb einen Video- oder Audioclip. Das hier ist ein {type}-Clip ohne Material zum Beschleunigen; ändere seine Länge stattdessen mit den Trim-Griffen.',
  'Speed curves': 'Tempokurven',
  'Speed is limited to {min}–{max}; it was set to {speed}.': 'Geschwindigkeit nur {min}–{max}; gesetzt auf {speed}.',
  'Speed mode': 'Tempomodus',
  'Speed up': 'Schneller',
  'Spin in': 'Hereindrehen',
  'Spin in & out': 'Rein- & rausdrehen',
  'Spin out': 'Hinausdrehen',
  'Splat effector': 'Splat-Effektor',
  'Split at both edges; the middle piece is selected.':
    'An beiden Rändern geteilt; das mittlere Stück ist ausgewählt.',
  'Split cuts the clip at both edges of the range. Cut leaves a gap and keeps the sound on the clipboard; Paste into range replaces the selected range with it.':
    'Teilen schneidet den Clip an beiden Rändern des Bereichs. Ausschneiden lässt eine Lücke und legt den Ton in die Zwischenablage; „In Bereich einfügen“ ersetzt den ausgewählten Bereich damit.',
  'Split failed: {error}': 'Teilen fehlgeschlagen: {error}',
  'split into parts or remove ranges': 'in Teile teilen oder Bereiche entfernen',
  'Split is unavailable while an export is running.': 'Teilen ist nicht möglich, während ein Export läuft.',
  'Splits voice, drums, bass and the rest into stems. Runs on this device in the background; the first run downloads the model.':
    'Trennt Stimme, Schlagzeug, Bass und den Rest in Stems. Läuft im Hintergrund auf diesem Gerät; beim ersten Mal wird das Modell geladen.',
  'Stack': 'Stapel',
  'Start a project': 'Projekt starten',
  'Start trimmed; the gap is closed.': 'Anfang getrimmt, Lücke geschlossen.',
  'started as {width} × {height}': 'begonnen als {width} × {height}',
  'Starting': 'Startet',
  'Starting MasterSelects': 'MasterSelects startet',
  'Starting preview…': 'Vorschau startet …',
  'Starting the microphone…': 'Mikrofon startet…',
  'Starts {start} · {frames} frames ({length}) · source {in}–{out}':
    'Beginnt {start} · {frames} Frames ({length}) · Quelle {in}–{out}',
  'state|Open': 'Geöffnet',
  'Stem separation could not start: {error}.': 'Die Stem-Trennung konnte nicht starten: {error}.',
  'Stem separation failed: {error}.': 'Stem-Trennung fehlgeschlagen: {error}.',
  'Stem separation was cancelled.': 'Die Stem-Trennung wurde abgebrochen.',
  'Stems ready ({count}). Mix them under All parameters.':
    'Stems fertig ({count}). Misch sie unter „Alle Parameter“.',
  'Stems ready. Mix them under All parameters.': 'Stems fertig. Misch sie unter „Alle Parameter“.',
  'Step ↑': 'Schritt ↑',
  'Step ↓': 'Schritt ↓',
  'Still checking what this browser can encode.': 'Prüfe noch, was dieser Browser codieren kann.',
  'Still checking what this browser can encode. Try again in a moment.':
    'Prüfe noch, was dieser Browser codieren kann. Versuch es gleich noch einmal.',
  'Still frame': 'Standbild',
  'Still image: placed with its default length.': 'Standbild: wird mit seiner Standardlänge platziert.',
  'Stop early': 'Früher stoppen',
  'Stop proxy {percent}%': 'Proxy stoppen {percent} %',
  'Stop the recording first.': 'Stopp zuerst die Aufnahme.',
  'Stop the voiceover first.': 'Stopp zuerst das Voiceover.',
  'Stop warm-up': 'Vorwärmen stoppen',
  'Stop warm-up ({percent}%)': 'Vorwärmen stoppen ({percent} %)',
  'Stopped, not added': 'Gestoppt, nicht hinzugefügt',
  'Storage and sequences': 'Speicher und Sequenzen',
  'Storage: {used} of {total} used.': 'Speicher: {used} von {total} belegt.',
  'Stored at': 'Gespeichert in',
  'Straight edges': 'Gerade Kanten',
  'Strength leaves {effects} as they are: no mix control.':
    { one: 'Stärke lässt {effects}, wie es ist: kein Mischregler.', other: 'Stärke lässt {effects}, wie sie sind: kein Mischregler.' },
  'Style several titles at once': 'Mehrere Titel auf einmal gestalten',
  'Style titles': 'Titel gestalten',
  'Subtitle file (SRT)': 'Untertiteldatei (SRT)',
  'Swap the media of a clip': 'Medien eines Clips austauschen',
  'Swaps the selected clip, keeps its length': 'Tauscht den ausgewählten Clip, behält seine Länge',
  'sync audio and build a multicam': 'Ton synchronisieren, Multicam bauen',
  'Sync by audio': 'Per Audio sync.',
  'take back the last request': 'die letzte Anfrage zurücknehmen',
  'Taking over editing from the other tab…': 'Bearbeitung wird vom anderen Tab übernommen …',
  'Tap a clip to edit it': 'Clip zum Bearbeiten tippen',
  'Tap a point on the preview first.': 'Tippe erst einen Punkt in der Vorschau an.',
  'Tap Add to Home Screen, then Add.': 'Tippe „Zum Home-Bildschirm“ und „Hinzufügen“.',
  'Tap again to delete': 'Zum Löschen nochmal',
  "Tap Done first to keep this sheet's changes, then rescue the recording. A rescued take is kept as its own undo step, so Cancel cannot lose it.":
    'Tipp zuerst auf „Fertig“, um die Änderungen zu behalten, dann rette die Aufnahme. Ein geretteter Take ist ein eigener Rückgängig-Schritt; „Abbrechen“ verliert ihn nicht.',
  'Tap Install app or Add to Home screen.': 'Tippe „App installieren“ oder „Zum Startbildschirm“.',
  'Tap Select, then tap the keys to copy.': 'Auswählen, dann Keyframes zum Kopieren antippen.',
  'Tap Select, then tap the keys to delete.': 'Auswählen, dann Keyframes zum Löschen antippen.',
  'Tap Share (the square with the arrow).': 'Tippe auf Teilen (das Quadrat mit dem Pfeil).',
  'Tap the picture to go back': 'Zurück: Bild antippen',
  'Tap the preview to place the first point. Keep your finger down and drag to pull a curve.':
    'Tippe auf die Vorschau, um den ersten Punkt zu setzen. Lass den Finger unten und ziehe, um eine Kurve zu formen.',
  'Tap the staff to add a note. Score clips do not sound in the timeline or the export yet.':
    'Tipp auf das Notensystem, um eine Note hinzuzufügen. Noten-Clips klingen in der Timeline und im Export noch nicht.',
  'tap to restore': 'tippen: zurückholen',
  'Target clip: {name}': 'Ziel-Clip: {name}',
  'Target: {name}.': 'Ziel: {name}.',
  'Target: on': 'Ziel: an',
  'Tell the developer what works, what does not, or what you miss. Nothing is sent until you tap Send.':
    'Sag dem Entwickler, was funktioniert, was nicht oder was dir fehlt. Nichts wird gesendet, bevor du auf Senden tippst.',
  'Templates / Looks': 'Vorlagen / Looks',
  'Tempo change added at {time}.': 'Tempowechsel bei {time} hinzugefügt.',
  'Tempo changes ({count})': 'Tempowechsel ({count})',
  'Tempo map': 'Tempo-Map',
  'Temporary: {names}': 'Temporär: {names}',
  'Terms and conditions': 'AGB',
  'text colour': 'Textfarbe',
  'Text colour': 'Textfarbe',
  'Text font size': 'Text: Schriftgröße',
  'Text letter spacing': 'Text: Laufweite',
  'Text line height': 'Text: Zeilenhöhe',
  'Text reveal': 'Text: Einblenden',
  'Text reveal spread': 'Text: Einblendbreite',
  'Text shadow blur': 'Text: Schattenunschärfe',
  'Text shadow offset x': 'Text: Schattenversatz X',
  'Text shadow offset y': 'Text: Schattenversatz Y',
  'Text stroke width': 'Text: Konturbreite',
  'Text style': 'Textstil',
  'Text to speech, AI music and sound effects run in AI Studio with your account and credits; it shows what is missing.':
    'Sprachausgabe, KI-Musik und Soundeffekte laufen im AI Studio mit deinem Konto und deinen Credits; dort siehst du, was fehlt.',
  'Text value': 'Text: Wert',
  'Thanks, your note was sent.': 'Danke, deine Notiz wurde gesendet.',
  'That clip is no longer on the timeline.': 'Dieser Clip ist nicht mehr in der Timeline.',
  'That did not work.': 'Das hat nicht geklappt.',
  'That linked file is not available here. Relink it first.':
    'Die verknüpfte Datei fehlt hier. Verknüpfe sie zuerst neu.',
  'That preset no longer exists.': 'Dieses Preset gibt es nicht mehr.',
  'That track already follows this one: parenting it back would make a loop.':
    'Diese Spur folgt schon dieser hier: Zurückverknüpfen ergäbe eine Schleife.',
  'That video is no longer in the project.': 'Dieses Video ist nicht mehr im Projekt.',
  'The 3D scene renders path traced: slower, with real light.':
    'Die 3D-Szene rendert mit Path Tracing: langsamer, mit echtem Licht.',
  'The 3D scene renders with Raster.': 'Die 3D-Szene rendert mit Raster.',
  'The archive came out empty.': 'Das Archiv ist leer geworden.',
  'The assistant builds versions A, B and C of {start} to {end}; play them here and accept one.':
    'Der Assistent baut die Versionen A, B und C von {start} bis {end}; spiel sie hier ab und übernimm eine.',
  'The assistant builds versions A, B and C of the whole composition; play them here and accept one.':
    'Der Assistent baut die Versionen A, B und C der ganzen Komposition; spiel sie hier ab und übernimm eine.',
  'The assistant keeps working. Open it again to follow the request.':
    'Der Assistent arbeitet weiter. Öffne ihn wieder, um die Anfrage zu verfolgen.',
  'The audio of {name} could not be separated (is its track locked?).':
    'Das Audio von {name} konnte nicht getrennt werden (ist seine Spur gesperrt?).',
  'The backup failed: {error}': 'Sicherung misslungen: {error}',
  'The browser asks for folder access again after a restart. Your project is unchanged.':
    'Nach einem Neustart fragt der Browser erneut nach Ordnerzugriff. Dein Projekt ist unverändert.',
  'The browser no longer offers installing right now; use the steps below.':
    'Der Browser bietet die Installation gerade nicht mehr an; folge den Schritten unten.',
  'The browser paused storage access. Your changes are kept in this tab.':
    'Der Browser hat den Speicherzugriff pausiert. Deine Änderungen bleiben in diesem Tab.',
  'The browser preview cannot keep up outside 0.25x–4x; the export uses the exact speed.':
    'Außerhalb von 0,25x–4x kommt die Browser-Vorschau nicht mit; der Export nutzt die genaue Geschwindigkeit.',
  'The browser’s install dialog failed. Use the steps below.':
    'Der Installationsdialog schlug fehl. Folge den Schritten unten.',
  'The caption clip was not deleted (is its track locked?).':
    'Der Untertitel-Clip wurde nicht gelöscht (ist seine Spur gesperrt?).',
  'The chosen range is empty.': 'Der gewählte Bereich ist leer.',
  'the clip': 'den Clip',
  'The clip already has this name.': 'Der Clip heißt schon so.',
  'The clip already is {ratio}; nothing to crop.': 'Der Clip ist schon {ratio}; nichts zuzuschneiden.',
  'The clip could not be deleted.': 'Der Clip konnte nicht gelöscht werden.',
  'The clip could not be duplicated here.': 'Der Clip konnte hier nicht dupliziert werden.',
  'The clip could not be moved there.': 'Clip nicht dorthin verschiebbar.',
  'The clip could not be ripple-trimmed here.': 'Der Clip ließ sich hier nicht ripple-trimmen.',
  'The clip could not be slid.': 'Der Clip ließ sich nicht sliden.',
  'The clip could not be slipped.': 'Der Clip ließ sich nicht slippen.',
  'The clip could not be split at the playhead.': 'Der Clip konnte am Abspielkopf nicht geteilt werden.',
  'The clip could not be trimmed.': 'Der Clip konnte nicht getrimmt werden.',
  'The clip could not take this video (is the track locked?).':
    'Der Clip konnte dieses Video nicht übernehmen (ist die Spur gesperrt?).',
  'The clip has no track.': 'Der Clip hat keine Spur.',
  'The clip is gone.': 'Der Clip ist weg.',
  'The clip is no longer on the timeline.': 'Der Clip ist nicht mehr in der Timeline.',
  'The clip no longer exists.': 'Den Clip gibt es nicht mehr.',
  'The clip shows a composition now. Tap Cancel to start over with the original footage.':
    'Der Clip zeigt jetzt eine Komposition. Tippe auf Abbrechen, um mit dem Originalmaterial neu zu beginnen.',
  'The clip sits on a locked track; unlock the track in the full editor to change its speed.':
    'Der Clip liegt auf einer gesperrten Spur; entsperr die Spur im vollen Editor, um seine Geschwindigkeit zu ändern.',
  'The clip sits on a locked track. Unlock the track in the full editor first.':
    'Der Clip liegt auf einer gesperrten Spur. Entsperre die Spur zuerst im vollen Editor.',
  'The clip to copy from no longer exists.': 'Den Clip zum Kopieren gibt es nicht mehr.',
  'The clipboard holds no image, file or link.': 'Zwischenablage ohne Bild, Datei oder Link.',
  'The clipboard holds text, not media or a link: "{text}". Titles are added with Text.':
    'Die Zwischenablage enthält Text, keine Medien und keinen Link: „{text}“. Titel fügst du mit Text hinzu.',
  'The clipboard is empty.': 'Die Zwischenablage ist leer.',
  'The clips could not be linked (is a track locked?).':
    'Die Clips ließen sich nicht verknüpfen (ist eine Spur gesperrt?).',
  'The clips could not be put on the beat (see the log).':
    'Die Clips konnten nicht auf den Beat gelegt werden (siehe Log).',
  'The clips could not be unlinked (is a track locked?).':
    'Die Verknüpfung ließ sich nicht lösen (ist eine Spur gesperrt?).',
  'The composition could not be created.': 'Die Komposition konnte nicht erstellt werden.',
  'The composition could not be opened: {error}': 'Die Komposition konnte nicht geöffnet werden: {error}',
  'The composition did not open. Try again.': 'Komposition nicht geöffnet. Versuch es erneut.',
  'The composition no longer exists.': 'Die Komposition gibt es nicht mehr.',
  "The content's graph, landscape": 'Der Graph des Inhalts, im Querformat',
  'The copied attributes were replaced by another copy. Copy again.':
    'Die kopierten Attribute wurden durch eine andere Kopie ersetzt. Kopiere erneut.',
  'The copy could not be saved. The original is unchanged.':
    'Die Kopie ließ sich nicht speichern. Das Original ist unverändert.',
  'The current version is not saved yet. Wait for the save status, then try again.':
    'Der aktuelle Stand ist noch nicht gespeichert. Warte auf den Speicherstatus, dann versuch es erneut.',
  'The cut could not be moved.': 'Schnitt nicht verschiebbar.',
  'The download queue of the full editor runs through the native helper, a desktop program. Files you already downloaded and imported stay in the Library and work here.':
    'Die Download-Liste des vollen Editors läuft über den Native Helper, ein Desktop-Programm. Dateien, die du schon heruntergeladen und importiert hast, bleiben in der Bibliothek und funktionieren hier.',
  'The editor could not add a path on this track.': 'Der Editor konnte auf dieser Spur keinen Pfad hinzufügen.',
  'The editor could not build this transition’s content: one of the clips has no known media length yet.':
    'Der Editor konnte den Inhalt dieses Übergangs nicht bauen: von einem der Clips ist die Medienlänge noch nicht bekannt.',
  'The editor could not create the null for this selection (see the log).':
    'Der Editor konnte für diese Auswahl kein Null-Objekt erstellen (siehe Log).',
  'The editor could not mark this range (it is empty).':
    'Der Editor konnte diesen Bereich nicht markieren (er ist leer).',
  'The editor created no caption clip.': 'Der Editor erzeugte keinen Untertitel-Clip.',
  'The editor did not accept the keyframe (is the track locked?).':
    'Der Editor hat den Keyframe nicht angenommen (ist die Spur gesperrt?).',
  'The editor did not accept this stack as a look (unknown effects).':
    'Der Editor hat diesen Stapel nicht als Look angenommen (unbekannte Effekte).',
  'The editor did not apply the parent (see the log).': 'Der Editor hat den Eltern-Clip nicht gesetzt (siehe Log).',
  'The editor did not apply the track parent (see the log).':
    'Der Editor hat die Eltern-Spur nicht gesetzt (siehe Log).',
  'The editor did not change the captions.': 'Der Editor hat die Untertitel nicht geändert.',
  'The editor did not create captions.': 'Der Editor hat keine Untertitel erstellt.',
  'The editor did not remove the silence (is the track locked?).':
    'Der Editor hat die Stille nicht entfernt (ist die Spur gesperrt?).',
  'The editor did not start stem separation for this clip.':
    'Der Editor hat die Stem-Trennung für diesen Clip nicht gestartet.',
  'The editor does not draw a composition background yet, on the phone or in exports, so empty areas stay black. Use Fill in Crop & transform to cover the frame meanwhile.':
    'Der Editor zeichnet noch keinen Kompositionshintergrund, weder auf dem Handy noch im Export, daher bleiben leere Flächen schwarz. Nutze solange „Füllen“ unter „Zuschneiden & Transformieren“, um das Bild zu füllen.',
  'The editor does not export subtitle files yet; captions are burned into the video on export.':
    'Der Editor exportiert noch keine Untertiteldateien; Untertitel werden beim Export ins Video eingebrannt.',
  'The editor refused the adjustment layer (see the log for the reason).':
    'Der Editor hat die Einstellungsebene abgelehnt (Grund im Log).',
  'The editor refused this parent.': 'Der Editor lehnt diesen Eltern-Clip ab.',
  'The editor replaces the source of video clips only. For a photo, text or sound clip, delete it and add the new one.':
    'Der Editor ersetzt die Quelle nur bei Videoclips. Einen Foto-, Text- oder Tonclip löschst du und fügst den neuen hinzu.',
  'The editor set {seconds} (its maximum for this look).':
    'Der Editor hat {seconds} gesetzt (sein Maximum für diesen Look).',
  'The editor set {seconds} (its minimum for this look).':
    'Der Editor hat {seconds} gesetzt (sein Minimum für diesen Look).',
  "The editor's speeds run from {min} to {max}, so the clip lasts {seconds} s.":
    'Der Editor kennt Geschwindigkeiten von {min} bis {max}, darum dauert der Clip {seconds} s.',
  'The effect {effect} is not in this editor version.': 'Den Effekt {effect} gibt es in dieser Editor-Version nicht.',
  'The end cannot move further.': 'Das Ende geht nicht weiter.',
  'The export produced an empty file. Try again.': 'Der Export ergab eine leere Datei. Versuch es nochmal.',
  'The file is being finished with the rendered part.': 'Die Datei wird mit dem gerenderten Teil fertiggestellt.',
  'The first effect adds a {seconds} s adjustment layer that changes everything below it. {note}':
    'Der erste Effekt fügt eine Einstellungsebene von {seconds} s hinzu, die alles darunter ändert. {note}',
  'The frames were written to the folder "{folder}". There is no single file to share.':
    'Die Frames wurden in den Ordner „{folder}“ geschrieben. Es gibt keine einzelne Datei zum Teilen.',
  'The goo touch blobs belong to the full editor. On the phone every surface is a precision surface (timeline, sliders, preview), so the blobs would cover what you touch; use Show touches instead.':
    'Die Goo-Tropfen beim Berühren gehören zum vollen Editor. Auf dem Handy ist jede Fläche eine Präzisionsfläche (Timeline, Regler, Vorschau), die Tropfen würden also verdecken, was du berührst; nutze stattdessen Berührungen zeigen.',
  'The guided tours point at the full editor’s controls. Open the Guide, or take the tour in the full editor.':
    'Die geführten Touren zeigen auf die Bedienelemente des vollen Editors. Öffne die Anleitung oder mach die Tour im vollen Editor.',
  'The import failed: {reason}.': 'Import fehlgeschlagen: {reason}.',
  'The in/out range is empty. Move the out point after the in point.':
    'Der In/Out-Bereich ist leer. Setz den Out-Punkt hinter den In-Punkt.',
  'The installed app opens the full editor (its address is the full editor’s); this phone editor stays at masterselects.com/m in the browser.':
    'Die installierte App öffnet den vollen Editor (ihre Adresse ist die des vollen Editors); dieser Handy-Editor bleibt unter masterselects.com/m im Browser.',
  'the item no longer exists': 'das Element gibt es nicht mehr',
  'The kept recording was deleted.': 'Die aufbewahrte Aufnahme wurde gelöscht.',
  'The key was not saved: {error}. Browser storage may be blocked (private window).':
    'Schlüssel nicht gespeichert: {error}. Vielleicht ist der Browserspeicher gesperrt (privates Fenster).',
  'The last point of an open path has no segment after it.':
    'Nach dem letzten Punkt eines offenen Pfads kommt kein Segment.',
  'The last project could not be restored. Open it again from the project list.':
    'Das letzte Projekt konnte nicht wiederhergestellt werden. Öffne es wieder aus der Projektliste.',
  'The level was refused by the editor (locked track or empty range).':
    'Der Editor hat den Pegel abgelehnt (gesperrte Spur oder leerer Bereich).',
  'The media file no longer exists.': 'Die Mediendatei gibt es nicht mehr.',
  'The MIDI clip could not be created (see the log).': 'Der MIDI-Clip konnte nicht erstellt werden (siehe Log).',
  'The model can change once this request has finished or been stopped.':
    'Das Modell lässt sich wechseln, sobald diese Anfrage fertig ist oder gestoppt wurde.',
  'The name cannot be empty.': 'Der Name darf nicht leer sein.',
  'The native helper (fast decoding, web downloads with yt-dlp, MatAnyone2, MuScriptor) is a desktop program with Python and local models; neither iPhone Safari nor the Android app can install or run it, so the phone never tries to reach it. Export the project and continue on a computer for these steps.':
    'Der Native Helper (schnelles Dekodieren, Web-Downloads mit yt-dlp, MatAnyone2, MuScriptor) ist ein Desktop-Programm mit Python und lokalen Modellen; weder Safari auf dem iPhone noch die Android-App können ihn installieren oder ausführen, deshalb versucht das Handy nie, ihn zu erreichen. Exportiere das Projekt und mach für diese Schritte auf einem Computer weiter.',
  'The native OptiX renderer runs as a local CUDA/OptiX process with NVIDIA drivers, which a phone browser cannot run. The phone renders with WebGPU, the same picture the export uses.':
    'Der native OptiX-Renderer läuft als lokaler CUDA/OptiX-Prozess mit NVIDIA-Treibern, den ein Handy-Browser nicht ausführen kann. Das Handy rendert mit WebGPU, dasselbe Bild, das auch der Export nutzt.',
  'the offline copy of the app': 'die Offline-Kopie der App',
  'The original could not be saved first, so no copy was made.':
    'Das Original ließ sich vorher nicht speichern, also keine Kopie.',
  'The other tab did not hand over. Close it, then try again.':
    'Der andere Tab hat nicht übergeben. Schließ ihn und versuch es erneut.',
  'The overlay could not be added.': 'Overlay nicht hinzugefügt.',
  'The paste did not run.': 'Das Einfügen lief nicht.',
  'The path could not be added; see the log for details.':
    'Der Pfad konnte nicht hinzugefügt werden; Details im Log.',
  'The path is already closed.': 'Der Pfad ist schon geschlossen.',
  'The path is already empty.': 'Der Pfad ist schon leer.',
  'The pen path was closed to make the mask.': 'Der Stiftpfad wurde zur Maske geschlossen.',
  'The phone records from the default microphone. Choosing another input is in the full editor: Settings, Audio.':
    'Das Handy nimmt mit dem Standardmikrofon auf. Einen anderen Eingang wählst du im vollen Editor: Einstellungen, Audio.',
  'The phone sets 0 to {percent} % (+{db} dB). Louder levels need the full editor.':
    'Das Handy stellt 0 bis {percent} % ein (+{db} dB). Für lautere Pegel brauchst du den vollen Editor.',
  'The piano roll edits the notes of one MIDI clip. Select a MIDI clip on the timeline or create a new one at the playhead.':
    'Die Piano Roll bearbeitet die Noten eines MIDI-Clips. Wähl einen MIDI-Clip in der Timeline aus oder erstell einen neuen am Abspielkopf.',
  'The piano roll edits the notes of one MIDI clip. Select a MIDI clip on the timeline, pick one below, or create a new one at the playhead.':
    'Die Piano Roll bearbeitet die Noten eines MIDI-Clips. Wähl einen MIDI-Clip in der Timeline oder unten aus oder erstell einen neuen am Abspielkopf.',
  'The playhead is outside this clip.': 'Abspielkopf außerhalb dieses Clips.',
  'The playhead is past the end; the marker sits at the end ({time}).':
    'Der Abspielkopf steht hinter dem Ende; der Marker sitzt am Ende ({time}).',
  'The preset could not be saved.': 'Preset ließ sich nicht speichern.',
  'The preview engine is still starting.': 'Die Vorschau-Engine startet noch.',
  'The project archive could not be imported. {error}': 'Das Projektarchiv konnte nicht importiert werden. {error}',
  'The project could not be closed. {error}': 'Das Projekt konnte nicht geschlossen werden. {error}',
  'The project could not be duplicated. The original is unchanged.':
    'Das Projekt konnte nicht dupliziert werden. Das Original ist unverändert.',
  'The project could not be exported: {error}.': 'Das Projekt konnte nicht exportiert werden: {error}.',
  'The project could not be saved first, so nothing was cleared.':
    'Das Projekt ließ sich vorher nicht speichern, also wurde nichts geleert.',
  'The project could not be saved, so it stays open. Check the save status and try again.':
    'Das Projekt ließ sich nicht speichern und bleibt offen. Prüfe den Speicherstatus und versuch es erneut.',
  'The project could not be saved, so the phone editor stays open. Check the save status and try again.':
    'Das Projekt ließ sich nicht speichern, der Handy-Editor bleibt offen. Prüfe den Speicherstatus und versuch es erneut.',
  'The project could not be saved. {error}': 'Projekt nicht gespeichert. {error}',
  'The project folder could not be opened.': 'Der Projektordner konnte nicht geöffnet werden.',
  'The project list could not be loaded: {error}': 'Die Projektliste konnte nicht geladen werden: {error}',
  'The project tempo already starts at 0: move the playhead to where the tempo changes.':
    'Das Projekttempo beginnt schon bei 0: Bewege den Abspielkopf dorthin, wo sich das Tempo ändert.',
  'The project was created, but it could not be saved. Check the browser storage and try again.':
    'Das Projekt wurde angelegt, konnte aber nicht gespeichert werden. Prüfe den Browserspeicher und versuch es noch einmal.',
  'The project was created, but it has no composition to set up.':
    'Das Projekt wurde angelegt, hat aber keine Komposition zum Einrichten.',
  'The punch range recorded nothing; no clip was added.':
    'Im Punch-Bereich wurde nichts aufgenommen; kein Clip hinzugefügt.',
  'The recording could not be rescued: {error}': 'Die Aufnahme konnte nicht gerettet werden: {error}',
  'The recording was empty; no clip was added.': 'Die Aufnahme war leer; kein Clip hinzugefügt.',
  'The region is already gone.': 'Der Bereich ist schon weg.',
  'The region was not baked.': 'Der Bereich war nicht gebacken.',
  'The render engine could not be changed (see the log).':
    'Die Render-Engine konnte nicht gewechselt werden (siehe Log).',
  'The renderer stopped during this session. Reload to restart it.':
    'Der Renderer ist in dieser Sitzung stehen geblieben. Lade neu, um ihn zu starten.',
  'The reset did not finish: {error}.': 'Zurücksetzen nicht beendet: {error}.',
  'The score clip could not be created (see the log).': 'Der Noten-Clip konnte nicht erstellt werden (siehe Log).',
  'The selected clip has no sound of its own. Select an audio clip, or a video whose sound is linked to it.':
    'Der ausgewählte Clip hat keinen eigenen Ton. Wähl einen Audioclip aus oder ein Video, mit dem sein Ton verknüpft ist.',
  'The selected clips had different settings; Done gives them all these values.':
    'Die ausgewählten Clips hatten verschiedene Einstellungen; „Fertig“ gibt allen diese Werte.',
  'The selected title no longer exists.': 'Den ausgewählten Titel gibt es nicht mehr.',
  'The shape clip no longer exists.': 'Den Form-Clip gibt es nicht mehr.',
  'The shape sits on a locked track. Unlock the track first.':
    'Die Form liegt auf einer gesperrten Spur. Entsperre zuerst die Spur.',
  'The sheet was closed before the silence was removed, so nothing was cut.':
    'Das Fenster wurde geschlossen, bevor die Stille entfernt war, darum wurde nichts geschnitten.',
  'The sound along audio clips.': 'Der Ton entlang der Audioclips.',
  'The sound is copied into the project and starts at the playhead on a free audio track.':
    'Der Ton wird ins Projekt kopiert und beginnt am Abspielkopf auf einer freien Audiospur.',
  'The sound of {name} is now its own clip: move, trim or delete it without the picture.':
    'Der Ton von {name} ist jetzt ein eigener Clip: Verschieb, trimm oder lösch ihn ohne das Bild.',
  'The sound of this clip is on a locked track. Unlock the track first (Tracks).':
    'Der Ton dieses Clips liegt auf einer gesperrten Spur. Entsperr zuerst die Spur (Spuren).',
  'The sound of this clip is on a locked track. Unlock the track in the full editor first.':
    'Der Ton dieses Clips liegt auf einer gesperrten Spur. Entsperr die Spur zuerst im vollen Editor.',
  'The source changed type. Remove the job and add it again.':
    'Quelle hat den Typ gewechselt. Auftrag entfernen und neu hinzufügen.',
  'The source could not be placed.': 'Quelle ließ sich nicht platzieren.',
  'The source could not be switched: {reason}.': 'Die Quelle ließ sich nicht wechseln: {reason}.',
  'The source could not be switched.': 'Die Quelle ließ sich nicht wechseln.',
  'The source does not play here: {error}.': 'Die Quelle spielt hier nicht ab: {error}.',
  'The source file cannot be read on this phone. Relink it in the Library item.':
    'Die Quelldatei lässt sich auf diesem Handy nicht lesen. Verknüpf sie im Bibliothekseintrag neu.',
  'The source file could not be opened. Relink it, then retry.':
    'Quelldatei ließ sich nicht öffnen. Verknüpf sie neu und versuch es nochmal.',
  'The source file is missing. Relink it in its Library item.':
    'Die Quelldatei fehlt. Verknüpf sie in ihrem Bibliothekseintrag neu.',
  'The source file is not on this device any more. Relink it first (Replace the source file).':
    'Die Quelldatei ist nicht mehr auf diesem Gerät. Verknüpfe sie zuerst neu (Quelldatei ersetzen).',
  'The source is no longer in the project.': 'Die Quelle ist nicht mehr im Projekt.',
  "The spectrum view, face regions, transcript and note lanes are drawn only by the full editor's timeline; the phone timeline shows thumbnails and waveforms. {hint}":
    'Spektrumansicht, Gesichtsbereiche, Transkript- und Notenbahnen zeichnet nur die Timeline des vollen Editors; die Handy-Timeline zeigt Vorschaubilder und Wellenformen. {hint}',
  'The start cannot move further.': 'Der Anfang geht nicht weiter.',
  'The stored projects could not be listed.': 'Projektliste ließ sich nicht laden.',
  'The stored value lies outside {min} to {max}; a change here brings it back in.':
    'Der gespeicherte Wert liegt außerhalb von {min} bis {max}; eine Änderung hier holt ihn zurück.',
  "The take could not be added: {error} It stays in the recovery list of the full editor's Audio Mixer.":
    'Der Take konnte nicht hinzugefügt werden: {error} Er bleibt in der Wiederherstellungsliste des Audio-Mixers im vollen Editor.',
  'The take could not be added: {error} It stays under Rescue recordings.':
    'Der Take konnte nicht hinzugefügt werden: {error} Er bleibt unter „Aufnahmen retten“.',
  'The take lands on a free audio track from where the recording started. Cancel throws every take of this sheet away.':
    'Der Take landet auf einer freien Audiospur ab dem Startpunkt der Aufnahme. „Abbrechen“ verwirft alle Takes dieses Fensters.',
  'The tempo stays between {min} and {max} BPM.': 'Das Tempo bleibt zwischen {min} und {max} BPM.',
  'The theme colours the full editor and its panels; Light, System on a light device and a bright Custom theme also make the phone screens light.':
    'Das Design färbt den vollen Editor und seine Panels; Hell, System auf einem hellen Gerät und ein helles eigenes Design machen auch die Handy-Bildschirme hell.',
  'The thumbnail could not be renewed: {reason}.': 'Das Vorschaubild ließ sich nicht erneuern: {reason}.',
  'the timeline did not accept it': 'die Timeline hat es nicht angenommen',
  'The track follows “{name}”.': 'Die Spur folgt „{name}“.',
  'The track has no parent now.': 'Die Spur hat keine Eltern-Spur mehr.',
  'The track is locked. Unlock it in Tracks first.': 'Die Spur ist gesperrt. Entsperre sie zuerst unter Spuren.',
  'The track of this clip is locked. Unlock it in the Tracks sheet to edit its sound.':
    'Die Spur dieses Clips ist gesperrt. Entsperr sie im Spuren-Fenster, um ihren Ton zu bearbeiten.',
  'The two clips no longer touch, so this cut has no transition.':
    'Die Clips berühren sich nicht mehr, dieser Schnitt hat keinen Übergang.',
  'The update check needs a connection. Try again when you are online.':
    'Die Update-Prüfung braucht eine Verbindung. Versuch es erneut, wenn du online bist.',
  'The value lies outside the slider ({min} to {max}); moving it brings it back in.':
    'Der Wert liegt außerhalb des Reglers ({min} bis {max}); Verschieben holt ihn zurück.',
  'The version could not be saved: {error}.': 'Version nicht gespeichert: {error}.',
  'The waveform could not be renewed: {reason}.': 'Die Wellenform ließ sich nicht erneuern: {reason}.',
  'The waveform is still being drawn; it appears when ready.':
    'Die Wellenform wird noch gezeichnet; sie erscheint, sobald sie fertig ist.',
  'The waveform is still being read. Selecting works already.':
    'Die Wellenform wird noch gelesen. Auswählen geht schon.',
  'The waveform of "{name}" could not be made.': 'Die Wellenform von „{name}“ ließ sich nicht erstellen.',
  'The WebGPU preview renderer could not be initialized.':
    'Der WebGPU-Vorschau-Renderer konnte nicht gestartet werden.',
  'The whole request is one step: one tap takes all {count} changes back. An edit of yours made while it ran stays and splits it there.':
    'Die ganze Anfrage ist ein Schritt: Ein Tippen nimmt alle {count} Änderungen zurück. Eigene Änderungen während der Anfrage bleiben und teilen sie dort.',
  'The whole request is one step: one tap takes all of its changes back.':
    'Die ganze Anfrage ist ein Schritt: Ein Tippen nimmt alle ihre Änderungen zurück.',
  'The word could not be cut: {error}': 'Wort nicht geschnitten: {error}',
  'The word could not be saved: its transcript was not found.': 'Wort nicht gespeichert: sein Transkript fehlt.',
  'There are no captions on this timeline yet. Add them under Generate first.':
    'In dieser Timeline gibt es noch keine Untertitel. Füge sie zuerst unter Erstellen hinzu.',
  'There are no gaps on this track.': 'Auf dieser Spur gibt es keine Lücken.',
  'There is no point to take back yet.': 'Es gibt noch keinen Punkt zum Zurücknehmen.',
  'There is no range to clear yet.': 'Es gibt noch keinen Bereich zum Löschen.',
  'There is no room after the clip for a copy.': 'Hinter dem Clip ist kein Platz für eine Kopie.',
  'There is no transition at this cut any more.': 'An diesem Schnitt gibt es keinen Übergang mehr.',
  'There is no transition at this cut yet. Pick one first, then open its settings.':
    'An diesem Schnitt gibt es noch keinen Übergang. Wähl zuerst einen und öffne dann seine Einstellungen.',
  'These clips use it and are removed too:': 'Diese Clips nutzen es und fallen mit weg:',
  'These keys could not be copied.': 'Keyframes nicht kopierbar.',
  'Thinking…': 'Denkt nach …',
  'This browser can install MasterSelects as an app.': 'Dieser Browser kann MasterSelects als App installieren.',
  'This browser can only encode Opus, not AAC. Use WAV or MP3.':
    'Dieser Browser kann nur Opus codieren, kein AAC. Nimm WAV oder MP3.',
  'This browser cannot encode {codec} at {width} × {height}.':
    'Dieser Browser kann {codec} nicht in {width} × {height} codieren.',
  'This browser cannot encode AAC. Use WAV or MP3.': 'Dieser Browser kann kein AAC codieren. Nimm WAV oder MP3.',
  'This browser cannot encode audio. The file will have no sound.':
    'Dieser Browser kann kein Audio codieren. Die Datei hat keinen Ton.',
  'This browser cannot encode H.264 at {width} × {height} and {fps}.':
    'Dieser Browser kann H.264 nicht in {width} × {height} mit {fps} codieren.',
  'This browser cannot encode video (WebCodecs is missing).':
    'Dieser Browser kann kein Video codieren (WebCodecs fehlt).',
  'This browser cannot encode video (WebCodecs is missing). Try a current Chrome, Edge or Safari.':
    'Dieser Browser kann kein Video codieren (WebCodecs fehlt). Versuch ein aktuelles Chrome, Edge oder Safari.',
  'This browser cannot give the app a folder of your choice (no folder picker on phones). Proxies are kept in the project storage the browser manages for this site; they work the same and stay until you delete the project.':
    'Dieser Browser kann der App keinen Ordner deiner Wahl geben (auf Handys gibt es keine Ordnerauswahl). Proxys liegen im Projektspeicher, den der Browser für diese Seite verwaltet; sie funktionieren genauso und bleiben, bis du das Projekt löschst.',
  'This browser cannot open project folders. Import a .msproj archive instead, or open the folder in the full editor on a computer.':
    'Dieser Browser kann keine Projektordner öffnen. Importiere stattdessen ein .msproj-Archiv oder öffne den Ordner im vollen Editor auf einem Computer.',
  'This browser did not let MasterSelects read the clipboard. Long-press the Library list and choose Paste, or allow clipboard access for this site.':
    'Dieser Browser ließ MasterSelects die Zwischenablage nicht lesen. Halte die Bibliotheksliste gedrückt und wähle Einfügen, oder erlaube der Seite den Zugriff.',
  'This browser does not allow copying here.': 'Dieser Browser erlaubt hier kein Kopieren.',
  'This browser does not report its storage space.': 'Dieser Browser meldet seinen Speicherplatz nicht.',
  'This browser gives the page no microphone here (it needs a secure https address and microphone support).':
    'Dieser Browser gibt der Seite hier kein Mikrofon (dafür braucht es eine sichere https-Adresse und Mikrofonunterstützung).',
  'This browser has no install button for the app; add it by hand:':
    'Dieser Browser hat keine Installieren-Taste für die App; füge sie von Hand hinzu:',
  'This browser has no WebAssembly, so the FFmpeg encoder cannot run.':
    'Dieser Browser hat kein WebAssembly, darum kann der FFmpeg-Encoder nicht laufen.',
  'This browser still refuses its permanent project storage, so the projects stay temporary. Save them as .msproj archives instead.':
    'Dieser Browser verweigert weiter seinen dauerhaften Projektspeicher, deshalb bleiben die Projekte temporär. Speichere sie stattdessen als .msproj-Archive.',
  'This build cannot check for updates (no build info on the server).':
    'Diese Version kann nicht nach Updates suchen (keine Build-Infos auf dem Server).',
  'This clears on this device:': 'Das wird auf diesem Gerät geleert:',
  'This clip already changes its speed with keyframes. A preset would silently override them, so presets stay off; shape the keyframes in the Curves editor (Editors, Curves).':
    'Dieser Clip ändert seine Geschwindigkeit schon mit Keyframes. Ein Preset würde sie stillschweigend überschreiben, darum bleiben Presets aus; form die Keyframes im Kurven-Editor (Editoren, Kurven).',
  'This clip cannot be animated here: {reason}.': 'Dieser Clip lässt sich hier nicht animieren: {reason}.',
  'This clip has a freeze frame from the full editor. Changing the speed or picking a preset replaces it.':
    'Dieser Clip hat ein Standbild aus dem vollen Editor. Eine neue Geschwindigkeit oder ein Preset ersetzt es.',
  'This clip has a loop from the full editor. Changing the speed or picking a preset replaces it.':
    'Dieser Clip hat eine Schleife aus dem vollen Editor. Eine neue Geschwindigkeit oder ein Preset ersetzt sie.',
  'This clip has a speed curve from the full editor. Changing the speed or picking a preset replaces it.':
    'Dieser Clip hat eine Tempokurve aus dem vollen Editor. Eine neue Geschwindigkeit oder ein Preset ersetzt sie.',
  'This clip has drawn volume keyframes. Change them with the Keyframe tool or in the full editor; this sheet would overwrite them.':
    'Dieser Clip hat gezeichnete Lautstärke-Keyframes. Ändere sie mit dem Keyframe-Werkzeug oder im vollen Editor; dieses Fenster würde sie überschreiben.',
  'This clip has no animation to copy. Move the playhead and tap the diamond to key it first.':
    'Dieser Clip hat keine Animation zum Kopieren. Bewege den Abspielkopf und tippe zuerst auf die Raute, um ihn zu keyen.',
  'This clip has no effects to copy. Add one in Effects first.':
    'Dieser Clip hat keine Effekte. Füge zuerst einen unter Effekte hinzu.',
  'This clip has no effects to save as a look. Add effects first.':
    'Dieser Clip hat keine Effekte für einen Look. Füge zuerst Effekte hinzu.',
  'This clip has no footage range to put a speed curve on.':
    'Dieser Clip hat keinen Materialbereich für eine Tempokurve.',
  'This clip has no length to fit.': 'Der Clip hat keine Länge zum Einpassen.',
  'This clip has no media item to colour (the label colour belongs to the source, so all its clips share it).':
    'Dieser Clip hat kein Medienelement zum Einfärben (die Farbmarkierung gehört zur Quelle, alle ihre Clips teilen sie).',
  'This clip has no sound. Select an audio clip or a video clip with sound.':
    'Dieser Clip hat keinen Ton. Wähl einen Audioclip oder einen Videoclip mit Ton aus.',
  'This clip has speed keyframes: like on the desktop, the slider sets the speed at the playhead.':
    'Dieser Clip hat Geschwindigkeits-Keyframes: Wie am Desktop setzt der Regler die Geschwindigkeit am Abspielkopf.',
  'This clip is not linked.': 'Dieser Clip ist nicht verknüpft.',
  'This clip is on a locked track. Unlock the track in the full editor to change its keyframes.':
    'Dieser Clip liegt auf einer gesperrten Spur. Entsperre die Spur im vollen Editor, um seine Keyframes zu ändern.',
  'This clip moves and trims together with its partner.':
    'Dieser Clip wird mit seinem Partner verschoben und getrimmt.',
  'This clip shows a composition. Replace works on video clips; open the composition to change its content.':
    'Dieser Clip zeigt eine Komposition. Ersetzen funktioniert bei Videoclips; öffne die Komposition, um ihren Inhalt zu ändern.',
  'This clip shows all of its footage: trim it shorter first, then slip.':
    'Dieser Clip zeigt sein ganzes Material: Trimme ihn zuerst kürzer, dann slippen.',
  'This clip takes its name from its media.': 'Dieser Clip übernimmt den Namen seiner Medien.',
  'This clip touches no other clip on its track. Move two clips together, or tap the square at a cut on the timeline, then pick a transition.':
    'Dieser Clip berührt keinen anderen Clip auf seiner Spur. Schiebe zwei Clips zusammen oder tippe in der Timeline auf das Quadrat an einem Schnitt und wähle dann einen Übergang.',
  'This clip’s mask is animated with keyframes. Edit it in the full editor, or remove its keyframes there first.':
    'Die Maske dieses Clips ist mit Keyframes animiert. Bearbeite sie im vollen Editor oder entferne dort zuerst ihre Keyframes.',
  "This clip's sound is already separate.": 'Der Ton dieses Clips ist schon getrennt.',
  'This composition already has the most guides it can hold ({max}).':
    'Diese Komposition hat schon die meisten Hilfslinien, die sie fassen kann ({max}).',
  'This composition cannot be duplicated.': 'Diese Komposition lässt sich nicht duplizieren.',
  'This composition cannot stand in here (it would contain itself, or the track is locked).':
    'Diese Komposition kann hier nicht einspringen (sie enthielte sich selbst, oder die Spur ist gesperrt).',
  'This composition has no guides yet.': 'Diese Komposition hat noch keine Hilfslinien.',
  'This composition no longer exists.': 'Diese Komposition gibt es nicht mehr.',
  'This editor is being built for the phone. Until then, use the full editor.':
    'Dieser Editor wird gerade fürs Handy gebaut. Nutze bis dahin den vollen Editor.',
  'This editor is not available on the phone.': 'Dieser Editor ist auf dem Handy nicht verfügbar.',
  'This file has no sound.': 'Diese Datei hat keinen Ton.',
  'This filter has no mix control, so its strength cannot change. Its effects can be edited in Effects.':
    'Dieser Filter hat keinen Mischregler, seine Stärke lässt sich nicht ändern. Seine Effekte kannst du unter Effekte bearbeiten.',
  'This folder is empty.': 'Dieser Ordner ist leer.',
  'This format has no bitrate setting.': 'Dieses Format hat keine Bitrate-Einstellung.',
  'This format has no sound.': 'Dieses Format hat keinen Ton.',
  'This is already a new conversation.': 'Das ist schon eine neue Unterhaltung.',
  'This item no longer exists.': 'Dieses Element gibt es nicht mehr.',
  'this kind of item is renamed in the full editor': 'diese Art Element benennst du im vollen Editor um',
  'This kind of item is renamed in the full editor.': 'Diese Art Element benennst du im vollen Editor um.',
  'This mode cannot place the source here.': 'Diese Art kann die Quelle hier nicht platzieren.',
  'This mode replaces a clip: select the clip on the timeline first (or tap "Use the clip under the playhead").':
    'Diese Art ersetzt einen Clip: Wähl zuerst den Clip in der Timeline aus (oder tipp auf „Clip unter dem Abspielkopf“).',
  'This path needs at least {count} points.': 'Dieser Pfad braucht mindestens {count} Punkte.',
  'This project is open for editing in another tab.': 'Dieses Projekt ist in einem anderen Tab zum Bearbeiten offen.',
  'This project is open read-only here, so the library cannot change.':
    'Das Projekt ist hier schreibgeschützt; die Bibliothek bleibt unverändert.',
  'This project is open read-only here.': 'Dieses Projekt ist hier nur zum Lesen offen.',
  'This provider': 'Dieser Anbieter',
  'This recording was already added; nothing was added twice.':
    'Diese Aufnahme wurde schon hinzugefügt; nichts wurde doppelt hinzugefügt.',
  'This region is baking right now.': 'Dieser Bereich backt gerade.',
  'This shape is not a path yet. Turn it into a path to edit its points.':
    'Diese Form ist noch kein Pfad. Mach einen Pfad daraus, um ihre Punkte zu bearbeiten.',
  'This sheet has changes that are not kept yet. Tap Done first, then open Audio, Beats again: detecting writes the beats into the clip right away.':
    'Dieses Fenster hat Änderungen, die noch nicht behalten sind. Tipp zuerst auf „Fertig“ und öffne dann wieder Audio, Beats: Das Erkennen schreibt die Beats sofort in den Clip.',
  'This slice uses a mesh warp. MasterSelects has no mesh editor on any device yet; Reset turns it into a corner pin you can edit here.':
    'Dieser Slice nutzt ein Mesh-Warp. MasterSelects hat noch auf keinem Gerät einen Mesh-Editor; Zurücksetzen macht daraus einen Corner Pin, den du hier bearbeiten kannst.',
  'This tab only': 'Nur dieser Tab',
  'This tab still works from temporary storage. Move the open project first (tap the storage status), then the others.':
    'Dieser Tab arbeitet noch aus dem temporären Speicher. Verschieb zuerst das offene Projekt (tippe auf den Speicherstatus), dann die anderen.',
  'This title was already closed.': 'Dieser Titel wurde schon geschlossen.',
  'This track has only this one cut.': 'Diese Spur hat nur diesen einen Schnitt.',
  'This track is already at the bottom of its section.': 'Diese Spur ist schon ganz unten in ihrem Bereich.',
  'This track is already at the top of its section.': 'Diese Spur ist schon ganz oben in ihrem Bereich.',
  'This track is locked. Unlock it to change the parent.':
    'Spur gesperrt. Entsperre sie, um den Eltern-Clip zu ändern.',
  'This track is locked. Unlock it to edit its clips.': 'Spur gesperrt. Entsperre sie, um ihre Clips zu bearbeiten.',
  'This track no longer exists.': 'Diese Spur gibt es nicht mehr.',
  'This transition is not available in this version of the editor.':
    'Diesen Übergang gibt es in dieser Version des Editors nicht.',
  'This Volume sheet keeps to level and fades. To place this clip left or right, tap Audio effects below and add Pan; for a whole track use Tracks, More, Pan.':
    'Dieses Lautstärke-Fenster bleibt bei Pegel und Blenden. Um den Clip links oder rechts zu platzieren, tipp unten auf „Audioeffekte“ und füg Pan hinzu; für eine ganze Spur nimm Spuren, Mehr, Pan.',
  'This works on video, photo and title clips. Select one on a video track.':
    'Das geht mit Video-, Foto- und Titel-Clips. Wähle einen auf einer Videospur aus.',
  'Thumbnail renewed.': 'Vorschaubild erneuert.',
  'Time & channels': 'Zeit & Kanäle',
  'Time unit': 'Zeiteinheit',
  'Timeline area': 'Timeline-Bereich',
  'Timeline controls': 'Timeline-Steuerung',
  'Timeline. Swipe to scrub, pinch to zoom, tap a clip to select it. Arrow keys step frames.':
    'Timeline. Wischen zum Scrubben, Pinch zum Zoomen, Clip antippen zum Auswählen. Pfeiltasten gehen frameweise.',
  'Title animation is in the clip tools: tap Done, keep the title selected and tap Animation (In, Out, Combo and character Reveal).':
    'Titelanimation steckt in den Clip-Werkzeugen: tippe auf Fertig, lass den Titel ausgewählt und tippe auf Animation (In, Out, Kombi und Aufdecken).',
  'Title text': 'Titeltext',
  'Titles ({picked} of {total})': 'Titel ({picked} von {total})',
  'To bottom': 'Nach unten',
  'To left': 'Nach links',
  'To right': 'Nach rechts',
  'To top': 'Nach oben',
  'Top left': 'Oben links',
  'Top right': 'Oben rechts',
  'Touch and input': 'Berührung und Eingabe',
  'Track and master effects': 'Spur- und Master-Effekte',
  'Track colour': 'Spurfarbe',
  'Track focus': 'Spurfokus',
  'Track height': 'Spurhöhe',
  'Track parent': 'Eltern-Spur',
  'Transcribe all': 'Alle transkribieren',
  'Transcribe on this phone': 'Auf diesem Handy transkribieren',
  'Transcribe, edit and style captions': 'Untertitel erstellen, bearbeiten, gestalten',
  'Transcribing · {percent} %': 'Wird transkribiert · {percent} %',
  'Transcribing · {percent} % · {message}': 'Wird transkribiert · {percent} % · {message}',
  'Transcribing…': 'Wird transkribiert …',
  'Transcription failed: {error}.': 'Transkription fehlgeschlagen: {error}.',
  'Transcription failed.': 'Transkription fehlgeschlagen.',
  'Transcription provider': 'Transkriptionsanbieter',
  'Transform clip': 'Clip transformieren',
  'Transition between {a} and {b}: {transition}. Tap to change it.':
    'Übergang zwischen {a} und {b}: {transition}. Zum Ändern antippen.',
  'Transition duration in seconds': 'Dauer des Übergangs in Sekunden',
  'Transition families': 'Übergangsfamilien',
  'Trim end here': 'Ende hier trimmen',
  'Trim end of {clip}. Drag, or use the arrow keys to move one frame.':
    'Ende von {clip} trimmen. Ziehen oder mit den Pfeiltasten um einen Frame verschieben.',
  'Trim mode': 'Trimmmodus',
  'Trim modes': 'Trimmmodi',
  'Trim modes ripple, roll, slip and slide the selected clip.':
    'Trimmmodi trimmen den ausgewählten Clip per Ripple, Rollen, Slip und Slide.',
  'Trim start here': 'Anfang hier trimmen',
  'Trim start of {clip}. Drag, or use the arrow keys to move one frame.':
    'Anfang von {clip} trimmen. Ziehen oder mit den Pfeiltasten um einen Frame verschieben.',
  'Turn Compare on first.': 'Schalte zuerst Vergleichen ein.',
  'Turn on the beat grid first: the division sets which beats clips snap to and the ruler shows.':
    'Schalte erst das Beat-Raster ein: Die Unterteilung bestimmt, an welchen Schlägen Clips einrasten und das Lineal zeigt.',
  'Turn shape into path': 'Form in Pfad umwandeln',
  'Turn your phone for more room': 'Dreh dein Handy für mehr Platz',
  'Turn your phone sideways: the editor gets the whole width.':
    'Dreh dein Handy quer: Der Editor bekommt die ganze Breite.',
  'Type a length in seconds, for example 2.5.': 'Gib eine Länge in Sekunden ein, zum Beispiel 2,5.',
  'Type a name first.': 'Gib zuerst einen Namen ein.',
  'Type a name for the look first.': 'Gib dem Look zuerst einen Namen.',
  'Type a name for the preset first.': 'Gib zuerst einen Namen für das Preset ein.',
  'Type a number in percent, for example 25 or 12.5': 'Gib eine Zahl in Prozent ein, zum Beispiel 25 oder 12,5',
  'Type a punch-in and punch-out time in seconds.': 'Gib Punch-in- und Punch-out-Zeit in Sekunden ein.',
  'Type a title first.': 'Gib zuerst einen Titel ein.',
  'Type the new length': 'Neue Länge eingeben',
  'Type the request again and send it.': 'Gib die Anfrage erneut ein und sende sie.',
  'Type the title above to see the style in the preview.':
    'Gib oben den Titel ein, um den Stil in der Vorschau zu sehen.',
  'Type what you are looking for first.': 'Gib zuerst ein, was du suchst.',
  'Type your title': 'Gib deinen Titel ein',
  'Typewriter': 'Schreibmaschine',
  'Unbaked: the region stays marked.': 'Verworfen: Der Bereich bleibt markiert.',
  'unchanged': 'unverändert',
  'Undo brings it back.': 'Rückgängig holt sie zurück.',
  'Undo failed.': 'Rückgängig misslang.',
  'Undo takes this change back.': 'Rückgängig nimmt das zurück.',
  'Undo this request': 'Anfrage zurücknehmen',
  'Undo waits for {label}: tap Done to keep its changes as one undo step, or Cancel to revert them.':
    'Rückgängig wartet auf {label}: Fertig behält die Änderungen als einen Schritt, Abbrechen verwirft sie.',
  'Undo waits until the current edit is finished.': 'Rückgängig wartet, bis die Bearbeitung fertig ist.',
  'Unknown canvas format "{format}".': 'Unbekanntes Bildformat „{format}“.',
  'unknown storage': 'unbekannter Speicher',
  'Unlink audio and video': 'Audio und Video trennen',
  'Unlinked.': 'Getrennt.',
  'Unlock the track before deleting it.': 'Entsperre die Spur, bevor du sie löschst.',
  'Unlock the track first.': 'Entsperre zuerst die Spur.',
  'Unsupported transition type: {type}': 'Nicht unterstützter Übergangstyp: {type}',
  'Untitled clip': 'Unbenannter Clip',
  'Update checks are off in this browser.': 'Die Update-Prüfung ist in diesem Browser aus.',
  'Update to {version}': 'Auf {version} aktualisieren',
  'Updated preset "{name}" (the selected-clips range is not stored in presets).':
    'Preset „{name}“ aktualisiert (der Bereich ausgewählter Clips wird nicht gespeichert).',
  'Updated preset "{name}".': 'Preset „{name}“ aktualisiert.',
  'Upscaled from {width} × {height}.': 'Hochskaliert von {width} × {height}.',
  'Usage statistics': 'Nutzungsstatistik',
  'Use {name} (original)': '{name} verwenden (Original)',
  'Use a current Chrome, Edge or Safari with hardware acceleration turned on, then reload.':
    'Nutze ein aktuelles Chrome, Edge oder Safari mit eingeschalteter Hardwarebeschleunigung und lade dann neu.',
  'Use a hex colour like #ff8800.': 'Nimm eine Hex-Farbe wie #ff8800.',
  'Use proxies: off': 'Proxys verwenden: aus',
  'Use proxies: on': 'Proxys verwenden: an',
  'Use the clip under the playhead': 'Clip unter dem Abspielkopf',
  'Use the full editor meanwhile: tap the project name, then Full editor.':
    'Nutze bis dahin den vollen Editor: Tippe auf den Projektnamen, dann auf Voller Editor.',
  'Use the range': 'Bereich verwenden',
  'Uses the project tempo (Tempo tab). The ruler shows bars and beats.':
    'Nutzt das Projekttempo (Tab Tempo). Das Lineal zeigt Takte und Schläge.',
  'Using the linked file.': 'Verknüpfte Datei aktiv.',
  'Using the original.': 'Das Original wird verwendet.',
  'Values with keyframes get a keyframe at the playhead. You can also drag, pinch and twist the selected clip right on the preview. 3D and anchor point are in the full editor.':
    'Werte mit Keyframes bekommen einen Keyframe am Abspielkopf. Du kannst den ausgewählten Clip auch direkt in der Vorschau ziehen, zoomen und drehen. 3D und Ankerpunkt gibt es im vollen Editor.',
  'Version "{name}" saved.': 'Version „{name}“ gespeichert.',
  'Version {version} is ready. Reload to update; your project is saved first.':
    'Version {version} ist bereit. Lade neu zum Aktualisieren; dein Projekt wird vorher gespeichert.',
  'Version {version}{revision}': 'Version {version}{revision}',
  'Version {version}{revision} · local build': 'Version {version}{revision} · lokaler Build',
  'Versions could not be listed: {error}.': 'Versionsliste nicht geladen: {error}.',
  'Versions need a saved project.': 'Für Versionen erst speichern.',
  'Vertical alignment': 'Vertikale Ausrichtung',
  'Video encoder': 'Video-Encoder',
  'Video focus': 'Video-Fokus',
  'Video link': 'Videolink',
  'Video under the playhead: {name}': 'Video unter dem Abspielkopf: {name}',
  'Videos in this project ({count})': 'Videos in diesem Projekt ({count})',
  'View a file, mark In/Out, insert or overwrite': 'Datei ansehen, In/Out setzen, einfügen oder überschreiben',
  'Voiceover': 'Voiceover',
  'Voices sound natural at other speeds': 'Stimmen klingen bei anderem Tempo natürlich',
  'Volume could not be changed: {error}.': 'Lautstärke nicht änderbar: {error}.',
  'Volume was switched off (bypassed) in the full editor; changing it here switches it back on.':
    'Die Lautstärke wurde im vollen Editor ausgeschaltet (umgangen); eine Änderung hier schaltet sie wieder ein.',
  'Wait until the beats are detected.': 'Warte, bis die Beats erkannt sind.',
  'Wait until the export has finished.': 'Warte, bis der Export fertig ist.',
  'Wait until the queue has finished.': 'Warte, bis die Liste fertig ist.',
  'Waiting for earlier work': 'Wartet auf frühere Arbeit',
  'Waiting for folder access': 'Wartet auf Ordnerzugriff',
  'Warm up': 'Vorwärmen',
  'Warm up playback': 'Wiedergabe vorwärmen',
  "Warm-up finished for {count} clips. It fills the browser's cache; it does not make proxies.":
    { one: 'Vorwärmen für {count} Clip fertig. Es füllt den Cache des Browsers; Proxys erstellt es nicht.', other: 'Vorwärmen für {count} Clips fertig. Es füllt den Cache des Browsers; Proxys erstellt es nicht.' },
  'Warm-up stopped.': 'Vorwärmen gestoppt.',
  'Watch every angle and cut between them': 'Alle Winkel ansehen und dazwischen schneiden',
  'Watch the edit on the whole screen': 'Den Schnitt bildschirmfüllend ansehen',
  'Waveform gesture': 'Geste auf der Wellenform',
  'Waveform renewed.': 'Wellenform erneuert.',
  'Web MIDI works in this browser': 'Web MIDI funktioniert in diesem Browser',
  'Web sources': 'Webquellen',
  'Welcome': 'Willkommen',
  'What adjustment layers render': 'Was Einstellungsebenen rendern',
  'What the handles edit': 'Was die Griffe bearbeiten',
  'What to copy': 'Was kopieren',
  'What to paste': 'Was einfügen',
  'Wheels, curves, colour nodes and scopes': 'Farbräder, Kurven, Farbnodes und Scopes',
  'Which cut': 'Welcher Schnitt',
  'White point': 'Weißpunkt',
  'whole clip': 'ganzer Clip',
  'Whole clip': 'Ganzer Clip',
  'Whole clip “{name}”': 'Ganzer Clip „{name}“',
  'Whole edit': 'Ganzer Schnitt',
  'Whole shape': 'Ganze Form',
  'Whole source · {count} frames ({seconds} s)':
    { one: 'Ganze Quelle · {count} Frame ({seconds} s)', other: 'Ganze Quelle · {count} Frames ({seconds} s)' },
  'With a time of 0 the steps are checked but not animated, so there is nothing to group.':
    'Bei einer Zeit von 0 werden die Schritte geprüft, aber nicht animiert, deshalb gibt es nichts zu gruppieren.',
  'With their animation, onto several clips': 'Mit ihrer Animation, auf mehrere Clips',
  'Withdrawal policy': 'Widerrufsbelehrung',
  'Word': 'Wort',
  'Word highlight: off': 'Worthervorhebung: aus',
  'Word highlight: on': 'Worthervorhebung: an',
  'Word times come from the speech recognition (and its word alignment) and stay when you correct a word. The editor has no control to shift a single word, on the desktop either; re-run the transcription to retime the words.':
    'Wortzeiten kommen aus der Spracherkennung (und ihrer Wortausrichtung) und bleiben, wenn du ein Wort korrigierst. Der Editor hat keinen Regler, um ein einzelnes Wort zu verschieben, auch auf dem Desktop nicht; transkribiere neu, um die Wörter neu zu timen.',
  'Words come from': 'Wörter kommen aus',
  'Write notes on a staff and play them': 'Noten ins Notensystem schreiben, abspielen',
  'write notes or a script': 'Notizen oder ein Skript schreiben',
  'write storyboard scene cards': 'Storyboard-Szenenkarten schreiben',
  'Write to the person who builds MasterSelects': 'Schreib der Person, die MasterSelects baut',
  'Write what the assistant should do first.': 'Schreib zuerst, was der Assistent tun soll.',
  'Writing the answer…': 'Schreibt die Antwort …',
  'Writing the new project': 'Neues Projekt wird geschrieben',
  'Writing workspace': 'Arbeitsbereich schreiben',
  'You are offline. The assistant needs the internet; editing by hand keeps working.':
    'Du bist offline. Der Assistent braucht das Internet; von Hand bearbeiten geht weiter.',
  'You have the latest version ({version}).': 'Du hast die neueste Version ({version}).',
  'Your changes are saved on this device.': 'Deine Änderungen sind hier gespeichert.',
  'Your last project is still waiting for folder access. Open the projects home and tap Reopen to allow it.':
    'Dein letztes Projekt wartet noch auf Ordnerzugriff. Öffne die Projektübersicht und tippe auf Wieder öffnen, um ihn zu erlauben.',
  'Your projects, ready to continue': 'Deine Projekte, bereit zum Weitermachen',
  'your settings and preferences': 'deine Einstellungen',
  'YouTube answered {status}': 'YouTube antwortete {status}',
  'YouTube API key': 'YouTube-API-Schlüssel',
  'YouTube Data API v3 key': 'Schlüssel YouTube Data API v3',
  'YouTube key removed from this device.': 'YouTube-Schlüssel hier entfernt.',
  'YouTube key saved on this device.': 'YouTube-Schlüssel hier gespeichert.',
  'YouTube search failed: {reason}. Check the key under Settings > Integrations.':
    'YouTube-Suche fehlgeschlagen: {reason}. Prüfe den Schlüssel unter Einstellungen > Integrationen.',
  'YouTube search key': 'YouTube-Suchschlüssel',
  'Zoom around the playhead': 'Um den Abspielkopf zoomen',
};
