import type { Catalog } from '../../catalog';

/** Working together and the cloud. Which file a text stands in and the order come from `node scripts/i18n.mjs arrange`; edit the translations. */
export const collabTexts: Catalog = {
  '(you)': '(du)',
  '{amount}, {left} left': '{amount}, noch {left}',
  '{count} credits a month': '{count} Credits im Monat',
  '{count} here now': '{count} jetzt hier',
  '{count} in the cloud': '{count} in der Cloud',
  '{count} months': { one: '{count} Monat', other: '{count} Monate' },
  '{count} more': '{count} weitere',
  '{count} without original': '{count} ohne Original',
  '{done} of {total}': '{done} von {total}',
  '{done} of {total} {unit}': '{done} von {total} {unit}',
  '{kept}, {count} credits a month, paid by another managing person through {month}.':
    '{kept}, {count} Credits im Monat, bezahlt von einer anderen verwaltenden Person bis {month}.',
  '{kept}, {count} credits a month, paid by another managing person.':
    '{kept}, {count} Credits im Monat, bezahlt von einer anderen verwaltenden Person.',
  '{kept}, {count} credits a month, paid by you through {month}.':
    '{kept}, {count} Credits im Monat, bezahlt von dir bis {month}.',
  '{kept}, {count} credits a month, paid by you.': '{kept}, {count} Credits im Monat, bezahlt von dir.',
  '{name} exports on this computer': '{name} exportiert auf diesem Computer',
  '{name} gets this when you are both here.': '{name} bekommt das, wenn ihr beide hier seid.',
  '{name} is writing': '{name} schreibt',
  '{name} renders on this computer': '{name} rendert auf diesem Computer',
  '{name} to everyone': '{name} an alle',
  '{name} wants to export on this computer': '{name} möchte auf diesem Computer exportieren',
  '{name} wants to render on this computer': '{name} möchte auf diesem Computer rendern',
  '{name}: {place}. Click to chat.': '{name}: {place}. Zum Chatten klicken.',
  '{name}: {place}. Click to go there.': '{name}: {place}. Klicken, um hinzugehen.',
  '{original}. Preview could not be made': '{original}. Vorschau konnte nicht erstellt werden',
  '{percent} % · {done} of {total}': '{percent} % · {done} von {total}',
  '{size} now': '{size} jetzt',
  'About {credits} at {size} ({perGb} credits per GB, at least {minimum}).':
    'Etwa {credits} bei {size} ({perGb} Credits pro GB, mindestens {minimum}).',
  'Access for the invitation': 'Zugriff für die Einladung',
  'Access of {name}': 'Zugriff von {name}',
  'After Project and previews.': 'Nach „Projekt mit Vorschauen“.',
  'Previously uploaded media are not deleted by this choice.': 'Bereits hochgeladene Medien werden durch diese Auswahl nicht gelöscht.',
  'Project and previews': 'Projekt mit Vorschauen',
  'Includes full-length video and audio previews, pictures and analyses.': 'Mit Vorschauen für die gesamte Video- und Audiolänge, Bildern und Analysen.',
  'No media uploads or preview encoding. Relink files on each device.': 'Kein Medienupload, keine Vorschau-Berechnung. Dateien vor Ort verknüpfen.',
  'Only the edit, history, comments and media references are stored. Relink missing originals locally.': 'Gespeichert werden Schnitt, Verlauf, Kommentare und Medienverweise. Fehlende Originale lokal verknüpfen.',
  'Also the original video and sound files.': 'Auch die originalen Video- und Tondateien.',
  'analyses': 'Analysen',
  'As the originals come in, the rest of this month is charged for the new size: for all of them about {credits} this month.':
    'Sobald die Originale ankommen, wird der Rest dieses Monats für die neue Größe berechnet: für alle etwa {credits} in diesem Monat.',
  'Ask a question or report a problem.': 'Stell eine Frage oder melde ein Problem.',
  'assistant suggestions': 'Vorschläge des Assistenten',
  'Away': 'Weg',
  'Back to the devices (keep editing between the devices)':
    'Zurück auf die Geräte (zwischen den Geräten weiter bearbeiten)',
  'Between devices': 'Zwischen Geräten',
  'Can comment': 'Darf kommentieren',
  'Can edit': 'Darf ändern',
  'Can manage': 'Darf verwalten',
  'Can view': 'Darf ansehen',
  'chat': 'Chat',
  'Chat with {name}': 'Chat mit {name}',
  'Chat with {name}, {count} new': 'Chat mit {name}, {count} neu',
  'Chat with everyone': 'Chat mit allen',
  'Chat with everyone, {count} new': 'Chat mit allen, {count} neu',
  'Chat with the developer of MasterSelects': 'Chat mit dem Entwickler von MasterSelects',
  'Choose access': 'Zugriff wählen',
  'Close the transfers window': 'Übertragungsfenster schließen',
  'Close to network': 'Für Netzwerk schließen',
  'Closed: no device in the network can connect.': 'Geschlossen: Kein Gerät im Netzwerk kann sich verbinden.',
  'Cloud options': 'Cloud-Optionen',
  'Cloud transfers': 'Cloud-Übertragungen',
  'Connected through the MasterSelects relay, because your networks allow no direct line. Edits stay encrypted on the way.':
    'Über das MasterSelects-Relay verbunden, weil eure Netzwerke keine direkte Verbindung zulassen. Änderungen bleiben unterwegs verschlüsselt.',
  'Continue downloading': 'Herunterladen fortsetzen',
  'Continue uploading': 'Hochladen fortsetzen',
  'Copied. Send it by message or email. Works for 30 days.':
    'Kopiert. Schick ihn per Nachricht oder E-Mail. Gilt 30 Tage.',
  'credits a month': 'Credits im Monat',
  'data': 'Daten',
  'Did not go up': 'Nicht hochgeladen',
  'down {size}': 'runter {size}',
  'Download originals here': 'Originale hier herunterladen',
  'Each original goes up from a device that has it, while that device is idle.':
    'Jedes Original lädt ein Gerät hoch, das es hat, sobald es frei ist.',
  'Edit together, live': 'Gemeinsam bearbeiten, live',
  'editing and exporting without the media': 'Bearbeiten und Exportieren ohne die Medien',
  'Editing together needs an account. Sign in, and you continue here with this link.':
    'Gemeinsames Bearbeiten braucht ein Konto. Melde dich an, dann geht es hier mit diesem Link weiter.',
  'editing without an account': 'Bearbeiten ohne Konto',
  'Everyone': 'Alle',
  'Everything this device has is in the cloud.': 'Alles, was dieses Gerät hat, ist in der Cloud.',
  'Exported video': 'Exportiertes Video',
  'files': { one: 'Datei', other: 'Dateien' },
  'Following {name} · Stop': 'Du folgst {name} · Stopp',
  'For devices in this network. Works without an account.': 'Für Geräte in diesem Netzwerk. Geht ohne Konto.',
  'From {device}': 'Von {device}',
  'From {name}’s computer': 'Vom Computer von {name}',
  'From this device': 'Von diesem Gerät',
  'From your other device': 'Von deinem anderen Gerät',
  'Go': 'Los',
  'Go there': 'Hingehen',
  'Go to {name}: {place}': 'Zu {name}: {place}',
  'Goes to the developer of MasterSelects, not to the people in this project. Not end-to-end encrypted.':
    'Geht an den Entwickler von MasterSelects, nicht an die Leute in diesem Projekt. Nicht Ende-zu-Ende-verschlüsselt.',
  'guest': 'Gast',
  'Hand the payment to': 'Zahlung übergeben an',
  'Here now': 'Jetzt hier',
  'Hide marks and pointers': 'Markierungen und Zeiger ausblenden',
  'Hide the files': 'Dateien ausblenden',
  'How it works': 'So funktioniert es',
  'I accept these costs': 'Ich akzeptiere diese Kosten',
  'I hold the rights to this material and accept these costs':
    'Ich habe die Rechte an diesem Material und akzeptiere diese Kosten',
  'In a folder you choose': 'In einem Ordner deiner Wahl',
  'In the project': 'Im Projekt',
  'In the works: {features}.': 'In Arbeit: {features}.',
  'In this browser': 'In diesem Browser',
  'In this network only, works without internet': 'Nur in diesem Netzwerk, geht ohne Internet',
  'Invitation as a QR code': 'Einladung als QR-Code',
  'Invitation link': 'Einladungslink',
  'Invitation steps': 'Schritte der Einladung',
  'Invite': 'Einladen',
  'It is the plan of the person who pays for this project that counts. The project itself stays in the cloud without one.':
    'Es zählt der Plan der Person, die für dieses Projekt zahlt. Das Projekt selbst bleibt auch ohne Plan in der Cloud.',
  'It runs between your devices while one of you has it open, and is encrypted so that only people with a link can read it.':
    'Es läuft zwischen euren Geräten, solange jemand von euch es offen hat, und ist so verschlüsselt, dass nur Leute mit einem Link es lesen können.',
  'It runs on this computer while the project is open here; nobody needs an account.':
    'Es läuft auf diesem Computer, solange das Projekt hier offen ist; niemand braucht ein Konto.',
  'its current size': 'seiner jetzigen Größe',
  'Join': 'Beitreten',
  'Join a shared project': 'Geteiltem Projekt beitreten',
  'Joining…': 'Trete bei…',
  'Keep in the cloud': 'In der Cloud behalten',
  'Keep in the cloud.': 'In der Cloud behalten.',
  'Keep the originals in the cloud': 'Originale in der Cloud behalten',
  'Keep the originals too.': 'Auch die Originale behalten.',
  'Keep this tab open. You are connected again afterwards.':
    'Lass diesen Tab offen. Danach bist du wieder verbunden.',
  'Keep your copy': 'Deine Kopie speichern',
  'keeping a shared project in the cloud': 'ein geteiltes Projekt in der Cloud behalten',
  'Keeping media in the cloud (previews, pictures and originals) needs a plan.':
    'Medien in der Cloud (Vorschauen, Bilder und Originale) brauchen einen Plan.',
  'Keeping the editor on this device for use without internet…':
    'Speichere den Editor auf diesem Gerät für die Nutzung ohne Internet…',
  'keeping the media of a shared project in the cloud': 'die Medien eines geteilten Projekts in der Cloud behalten',
  'Last month': 'Letzter Monat',
  'Last month {credits}': 'Letzter Monat {credits}',
  'Loading {count} files': 'Lade {count} Dateien',
  'Loading {name}': 'Lade {name}',
  'Managing needs an account; without one people can edit.':
    'Verwalten braucht ein Konto; ohne Konto können Leute bearbeiten.',
  'MasterSelects is in the background on {name}, so the picture stands still':
    'MasterSelects ist auf {name} im Hintergrund, deshalb steht das Bild still',
  'Media files still come from a device that has them.': 'Mediendateien kommen weiter von einem Gerät, das sie hat.',
  'Message {name}': 'Nachricht an {name}',
  'Message everyone': 'Nachricht an alle',
  'Message the developer': 'Nachricht an den Entwickler',
  'Move to a folder': 'In Ordner schieben',
  'Moving your copy…': 'Verschiebe deine Kopie…',
  'Moving your copy… {count} files': 'Verschiebe deine Kopie… {count} Dateien',
  'Needs a MasterSelects account.': 'Braucht ein MasterSelects-Konto.',
  'Needs a plan': 'Braucht einen Plan',
  'New link': 'Neuer Link',
  'New: edit together': 'Neu: gemeinsam bearbeiten',
  'No charge': 'Kostenlos',
  'Not connected. Keep editing; your changes are sent when someone with the project is reachable.':
    'Nicht verbunden. Bearbeite ruhig weiter; deine Änderungen werden gesendet, sobald jemand mit dem Projekt erreichbar ist.',
  'Not readable on this device': 'Auf diesem Gerät nicht lesbar',
  'Not sent. Try again.': 'Nicht gesendet. Nochmal versuchen.',
  'Offered to {name}; you pay until they accept.': '{name} angeboten; du zahlst, bis die Person annimmt.',
  'Offered to another managing person; you pay until they accept.':
    'Einer anderen verwaltenden Person angeboten; du zahlst, bis sie annimmt.',
  'Older MasterSelects versions can no longer open a shared project.':
    'Ältere MasterSelects-Versionen können ein geteiltes Projekt nicht mehr öffnen.',
  'Only {name} and you can read this.': 'Nur {name} und du könnt das lesen.',
  'Only the project itself is kept there, not videos, sound or other media files: they still come from a device that has them, once it is online.':
    'Dort liegt nur das Projekt selbst, keine Videos, Töne oder anderen Mediendateien: Sie kommen weiter von einem Gerät, das sie hat, sobald es online ist.',
  'Open in browser': 'Im Browser öffnen',
  'Open to devices with a link.': 'Offen für Geräte mit einem Link.',
  'Open to network': 'Für Netzwerk öffnen',
  'Opens a page with your live preview and the comments. Works without an account.':
    'Öffnet eine Seite mit deiner Live-Vorschau und den Kommentaren. Geht ohne Konto.',
  'Or open the menu (⋯) of this browser and choose Safari.':
    'Oder öffne das Menü (⋯) dieses Browsers und wähle Safari.',
  'original': 'Original',
  'Original {done} of {total}': 'Original {done} von {total}',
  'Original {done} of {total}, {left} left': 'Original {done} von {total}, noch {left}',
  'original files': 'Originaldateien',
  'originals': 'Originale',
  'Originals {size}': 'Originale {size}',
  'Originals are kept in the cloud too. Devices load them from there while nobody else is online, never over mobile data.':
    'Auch die Originale liegen in der Cloud. Geräte laden sie von dort, solange sonst niemand online ist, nie über mobile Daten.',
  'Other devices cannot reach this project. Start the Native Helper on this computer.':
    'Andere Geräte erreichen dieses Projekt nicht. Starte den Native Helper auf diesem Computer.',
  'Others open your project through a link and edit it with you at the same time.':
    'Andere öffnen dein Projekt über einen Link und bearbeiten es gleichzeitig mit dir.',
  'Output {time}': 'Ausgabe {time}',
  'Output {time} paused': 'Ausgabe {time} pausiert',
  'Over the internet': 'Über das Internet',
  'Pause downloading': 'Herunterladen pausieren',
  'Pause the output': 'Ausgabe pausieren',
  'Pause uploading': 'Hochladen pausieren',
  'Paused: {names}': 'Pausiert: {names}',
  'Paused: {names} and {count} more': 'Pausiert: {names} und {count} weitere',
  'Pay now ({count} credits)': 'Jetzt zahlen ({count} Credits)',
  'Paying again charges this month; months that stayed unpaid are not charged.':
    'Erneutes Zahlen berechnet diesen Monat; unbezahlt gebliebene Monate werden nicht berechnet.',
  'Picture from {name}': 'Bild von {name}',
  'Play the output from your playhead': 'Ausgabe ab deinem Abspielkopf abspielen',
  'preview': 'Vorschau',
  'Preview could not be made': 'Vorschau fehlgeschlagen',
  'Preview picture': 'Vorschaubild',
  'previews': 'Vorschauen',
  'Previews {done} of {total}': 'Vorschauen {done} von {total}',
  'Previews {size}': 'Vorschauen {size}',
  'Previews, pictures and analyses of the media go there too, so others can play them while nobody else is online.':
    'Auch Vorschauen, Bilder und Analysen der Medien kommen dorthin, damit andere sie abspielen können, während sonst niemand online ist.',
  'Project {size}': 'Projekt {size}',
  'Project data': 'Projektdaten',
  'Project in the cloud': 'Projekt in der Cloud',
  'Reachable while one of you has it open.': 'Erreichbar, solange jemand von euch es offen hat.',
  'Read-only in the cloud since {date}: nothing new is stored there until it is paid.':
    'Seit {date} in der Cloud nur lesbar: Dort wird nichts Neues gespeichert, bis es bezahlt ist.',
  'relay': 'Relay',
  'Reload the page to go on editing with the others. Your edits are kept and sent after the reload.':
    'Lade die Seite neu, um mit den anderen weiterzuarbeiten. Deine Änderungen bleiben und werden danach gesendet.',
  'Removing someone or lowering their access also ends the open links that would let them back in.':
    'Wer jemanden entfernt oder den Zugriff verringert, beendet auch die offenen Links, mit denen die Person zurückkäme.',
  'Render for someone else': 'Für jemand anderen rendern',
  'review links and comments': 'Review-Links und Kommentare',
  'running a show together': 'gemeinsam eine Show fahren',
  'Runs on this computer for your network.': 'Läuft auf diesem Computer für dein Netzwerk.',
  'Say hello to everyone in the project.': 'Sag allen im Projekt Hallo.',
  'See plans': 'Pläne ansehen',
  'Send it': 'Verschicken',
  'Send it by message or email. Works for 30 days.': 'Schick ihn per Nachricht oder E-Mail. Gilt 30 Tage.',
  'Sending {count} files': 'Sende {count} Dateien',
  'Sending {name}': 'Sende {name}',
  'Share a project with a link and work on the same timeline at the same time. Sharing is free.':
    'Teile ein Projekt per Link und arbeitet gleichzeitig an derselben Timeline. Teilen ist kostenlos.',
  'Share this project': 'Dieses Projekt teilen',
  'sharing in the own network without internet': 'Teilen im eigenen Netzwerk ohne Internet',
  'Sharing…': 'Teile…',
  'Show frame': 'Frame zeigen',
  'Show list': 'Liste zeigen',
  'Show output': 'Show-Ausgabe',
  'Show the files': 'Dateien einblenden',
  'Show the frame at your playhead on the output': 'Den Frame an deinem Abspielkopf auf der Ausgabe zeigen',
  'Sign in instead': 'Stattdessen anmelden',
  'Sign in to join': 'Zum Beitreten anmelden',
  'Sign in to share': 'Zum Teilen anmelden',
  'Sign in, share a project with a link and work on the same timeline at the same time. Sharing is free.':
    'Melde dich an, teile ein Projekt per Link und arbeitet gleichzeitig an derselben Timeline. Teilen ist kostenlos.',
  'size to load|now': 'jetzt',
  'Stays on the devices': 'Bleibt auf den Geräten',
  'Stop following': 'Nicht mehr folgen',
  'Stop keeping it in the cloud (this month is not refunded)':
    'Nicht mehr in der Cloud behalten (dieser Monat wird nicht erstattet)',
  'Stop keeping the originals in the cloud': 'Originale nicht mehr in der Cloud behalten',
  'Stop showing': 'Zeigen beenden',
  'Switching on now charges {credits} for the rest of this month.':
    'Einschalten berechnet jetzt {credits} für den Rest dieses Monats.',
  'Take over the payment': 'Zahlung übernehmen',
  'The cloud copy is deleted on {date} unless it is paid.':
    'Die Cloud-Kopie wird am {date} gelöscht, wenn sie nicht bezahlt wird.',
  'The cloud copy is removed a day or two after a device here has all of it, otherwise a little over {days} days after switching off.':
    'Die Cloud-Kopie wird ein, zwei Tage entfernt, nachdem ein Gerät hier alles davon hat, sonst gut {days} Tage nach dem Ausschalten.',
  'The cloud copy stays in the cloud for now, without charge.':
    'Die Cloud-Kopie bleibt vorerst kostenlos in der Cloud.',
  'The credits of the paying person last less than two weeks.':
    'Die Credits der zahlenden Person reichen weniger als zwei Wochen.',
  'The editor also opens here without internet. Other devices need to open their link once while they have internet.':
    'Der Editor öffnet sich hier auch ohne Internet. Andere Geräte müssen ihren Link einmal öffnen, während sie Internet haben.',
  'The editor could not be kept on this device. Without internet, do not reload it.':
    'Der Editor konnte nicht auf diesem Gerät gespeichert werden. Lade ihn ohne Internet nicht neu.',
  'The finished file goes to them.': 'Die fertige Datei geht an diese Person.',
  'The folder could not be used: {reason}': 'Der Ordner kann nicht verwendet werden: {reason}',
  'The originals of this project have {size}. With them it costs about {credits} (now {now}).':
    'Die Originale dieses Projekts haben {size}. Mit ihnen kostet es etwa {credits} (jetzt {now}).',
  'The originals were switched off. They are removed from the cloud in the next days and count towards the size until then.':
    'Die Originale wurden ausgeschaltet. Sie werden in den nächsten Tagen aus der Cloud entfernt und zählen bis dahin zur Größe.',
  'The originals were switched off. They stay in the cloud for now and count towards the size until then.':
    'Die Originale wurden ausgeschaltet. Sie bleiben vorerst in der Cloud und zählen bis dahin zur Größe.',
  'The others start and stop it. Their edits appear here at once.':
    'Die anderen starten und stoppen sie. Ihre Änderungen erscheinen hier sofort.',
  'The output computer plays small previews of these files, or nothing. Link the originals there before the show.':
    'Der Ausgabecomputer spielt von diesen Dateien kleine Vorschauen oder nichts. Verknüpfe dort vor der Show die Originale.',
  'The project itself stays in the cloud without one.': 'Das Projekt selbst bleibt auch ohne Plan in der Cloud.',
  'The project stays reachable when nobody has it open, encrypted like now.':
    'Das Projekt bleibt erreichbar, wenn niemand es offen hat, verschlüsselt wie jetzt.',
  'They see the project with your media.': 'Die Person sieht das Projekt mit deinen Medien.',
  'This browser cannot keep a project here. Private windows, browsers inside apps and a full device can cause this. Open the link in a normal Chrome or Safari window.':
    'Dieser Browser kann hier kein Projekt speichern. Das kann an privaten Fenstern, Browsern in Apps oder einem vollen Gerät liegen. Öffne den Link in einem normalen Chrome- oder Safari-Fenster.',
  'This browser cannot show the picture, because WebGPU is not available here. The preview stays black; the timeline still works. For the picture, open the link in a current Chrome or Edge on a computer.':
    'Dieser Browser kann das Bild nicht zeigen, weil WebGPU hier fehlt. Die Vorschau bleibt schwarz; die Timeline funktioniert trotzdem. Für das Bild öffne den Link in einem aktuellen Chrome oder Edge auf einem Computer.',
  'This computer shows the output': 'Dieser Computer zeigt die Ausgabe',
  'This in-app browser cannot keep a project. Open the link in Chrome or Safari.':
    'Dieser In-App-Browser kann kein Projekt speichern. Öffne den Link in Chrome oder Safari.',
  'This month': 'Dieser Monat',
  'This month {credits}': 'Dieser Monat {credits}',
  'This month could not be paid. Everything keeps working until {date}, then the cloud copy becomes read-only.':
    'Dieser Monat konnte nicht bezahlt werden. Alles funktioniert bis {date} weiter, dann ist die Cloud-Kopie nur noch lesbar.',
  'This month could not be paid. Everything keeps working; the paying person needs more credits.':
    'Dieser Monat konnte nicht bezahlt werden. Alles funktioniert weiter; die zahlende Person braucht mehr Credits.',
  'This project has not been paid for over a month. The paying person needs more credits to keep it in the cloud.':
    'Dieses Projekt ist seit über einem Monat nicht bezahlt. Die zahlende Person braucht mehr Credits, um es in der Cloud zu behalten.',
  'This project has not been paid for three months. The paying person needs more credits to keep it in the cloud.':
    'Dieses Projekt ist seit drei Monaten nicht bezahlt. Die zahlende Person braucht mehr Credits, um es in der Cloud zu behalten.',
  'This project has used up its relay traffic for this month. People in other networks may not reach you until next month.':
    'Dieses Projekt hat seinen Relay-Datenverkehr für diesen Monat verbraucht. Leute in anderen Netzwerken erreichen dich vielleicht erst nächsten Monat.',
  'This project is shared. The copy is separate: edits in it do not reach the others.':
    'Dieses Projekt ist geteilt. Die Kopie ist eigenständig: Änderungen darin erreichen die anderen nicht.',
  'This project is too large to keep in the cloud: it has more than {size} MB of project data. It stays shared between the devices as before.':
    'Dieses Projekt ist zu groß für die Cloud: Es hat mehr als {size} MB Projektdaten. Es bleibt wie bisher zwischen den Geräten geteilt.',
  'Timeline, history and comments. Small, so it costs little.':
    'Timeline, Verlauf und Kommentare. Klein, daher günstig.',
  'Traffic': 'Datenverkehr',
  'Transfers': 'Übertragungen',
  'typing in the same text together': 'gemeinsam im selben Text tippen',
  'Typing together is not on in this project yet: when two people change this text, the one typed last stays. Whoever may edit switches it on by opening the project with a current version.':
    'Gemeinsames Tippen ist in diesem Projekt noch nicht an: Ändern zwei Leute diesen Text, bleibt der zuletzt getippte. Wer bearbeiten darf, schaltet es ein, indem er das Projekt mit einer aktuellen Version öffnet.',
  'up {size}': 'hoch {size}',
  'Upload from this device': 'Von diesem Gerät hochladen',
  'Uploaded': 'Hochgeladen',
  'Uploading {done} of {count} · {percent} %': 'Lade {done} von {count} hoch · {percent} %',
  'Uploading {what} of {file}: {amount} (file {number} of {count}). This goes on only while this tab is open.':
    'Lade {what} von {file} hoch: {amount} (Datei {number} von {count}). Das läuft nur, solange dieser Tab offen ist.',
  'Uploading {what} of {file}: {amount}. This goes on only while this tab is open.':
    'Lade {what} von {file} hoch: {amount}. Das läuft nur, solange dieser Tab offen ist.',
  'Uploading from this device: {why}': 'Hochladen von diesem Gerät: {why}',
  'variants': 'Varianten',
  'waiting': 'wartet',
  'Waiting for the Native Helper.': 'Warte auf den Native Helper.',
  'Watching your preview now: {names}': 'Sehen gerade deine Vorschau: {names}',
  'Where everyone is': 'Wo alle sind',
  'Where to share': 'Wo teilen',
  'while playing': 'beim Abspielen',
  'Withdraw': 'Zurückziehen',
  'Works without an account: anyone with the link can edit.': 'Geht ohne Konto: Alle mit dem Link können bearbeiten.',
  'Write to': 'Schreiben an',
  'You are asked to take over the payment. Until you accept, the person paying now keeps paying.':
    'Du wirst gebeten, die Zahlung zu übernehmen. Bis du annimmst, zahlt die bisherige Person weiter.',
  'You are on mobile data.': 'Du nutzt mobile Daten.',
  'You get your own copy. It stays in sync with everyone else.':
    'Du bekommst eine eigene Kopie. Sie bleibt mit allen anderen abgeglichen.',
  'You join as a guest.': 'Du trittst als Gast bei.',
  'You no longer have access to the shared project. Your copy stays on this device.':
    'Du hast keinen Zugriff mehr auf das geteilte Projekt. Deine Kopie bleibt auf diesem Gerät.',
  'You no longer have access to the shared project. Your copy stays on this device. If you joined with an account, sign in and reload the page.':
    'Du hast keinen Zugriff mehr auf das geteilte Projekt. Deine Kopie bleibt auf diesem Gerät. Wenn du mit einem Konto beigetreten bist, melde dich an und lade die Seite neu.',
  'Your copy is kept in this browser.': 'Deine Kopie liegt in diesem Browser.',
  'Your copy is not kept on this device: it can be gone when you close this window. To keep it, open the link in a normal Chrome or Safari window.':
    'Deine Kopie wird auf diesem Gerät nicht gespeichert: Sie kann weg sein, wenn du dieses Fenster schließt. Um sie zu behalten, öffne den Link in einem normalen Chrome- oder Safari-Fenster.',
  'Your copy is now in the folder “{folder}”.': 'Deine Kopie liegt jetzt im Ordner „{folder}“.',
  'Your credits: {balance}, enough for {months}.': 'Deine Credits: {balance}, genug für {months}.',
};
