# CINEVAULT – Anleitung

## 1. Kostenlos veröffentlichen (GitHub Pages)

CINEVAULT ist eine reine statische Website. Es wird nichts gebaut und nichts installiert.

1. Lege ein kostenloses Konto auf <https://github.com> an.
2. Tippe auf **New repository**, Name z. B. `cinevault`. Wähle **Public**, denn GitHub Pages ist bei kostenlosen Konten nur für öffentliche Repositories verfügbar.
   - Im öffentlichen Repository liegen nur der Programmcode und deine Startliste (`data/filmsammlung.txt`).
   - Deine weiteren Daten, Fotos und API-Schlüssel bleiben ausschließlich auf deinem Gerät.
   - Wenn die Startliste nicht öffentlich sein soll, lösche `data/filmsammlung.txt` vor dem Hochladen. Importiere die Liste stattdessen in der App über **Mehr → Import & Backup → Sammlung importieren**.
3. Gehe zu **Add file → Upload files** und ziehe den *Inhalt* des Ordners `cinevault` hinein (nicht den Ordner selbst). Bestätige mit **Commit changes**.
4. Öffne **Settings → Pages**. Wähle unter *Build and deployment* die Quelle **Deploy from a branch**, dann den Branch `main` und den Ordner `/ (root)`. Speichere.
5. Nach 1–2 Minuten ist die App erreichbar unter `https://<dein-name>.github.io/cinevault/`.

**Updates einspielen:** Geänderte Dateien erneut hochladen. Die App erkennt neue Versionen selbst und zeigt „Neue Version verfügbar – Aktualisieren“. Deine Daten bleiben dabei erhalten.

> Wer am Code arbeitet: Nach Änderungen an Dateien in `js/`, `css/`, `icons/` oder `index.html` einmal `node tools/build-sw.mjs` ausführen. Das aktualisiert die Offline-Dateiliste und die Version in `sw.js`.

Alternativen ohne Kosten sind Cloudflare Pages und Netlify (Free-Tarif). Dort ebenfalls einfach den Ordner hochladen.

## 2. Auf dem iPhone installieren

1. Öffne die GitHub-Pages-Adresse in **Safari**.
2. Tippe auf das Teilen-Symbol (Quadrat mit Pfeil).
3. Wähle **Zum Home-Bildschirm** und dann **Hinzufügen**.
4. Starte CINEVAULT ab jetzt über das Icon: Vollbild, ohne Browserleiste, mit eigener Startgrafik.

Wichtig:
- Die installierte App hat in iOS einen **eigenen Speicher**. Daten, die du vorher im Safari-Tab angelegt hast, werden nicht automatisch übernommen. Übertrage sie bei Bedarf per Backup und Wiederherstellen.
- Beim ersten Start wird deine Sammlungsliste automatisch übernommen.
- Die Kamera für den Barcode-Scanner fragt beim ersten Scannen nach Erlaubnis. Falls abgelehnt, erlaubst du sie unter *Einstellungen → Apps → Safari → Kamera*.

Auf dem Mac geht es genauso: In Safari **Ablage → Zum Dock hinzufügen** wählen, in Chrome oder Edge das Installieren-Symbol in der Adressleiste.

## 3. Kostenlose API-Schlüssel

Beide Dienste sind für private, nicht-kommerzielle Nutzung kostenlos. Ohne Schlüssel funktioniert die App vollständig lokal, dann aber ohne automatische Cover und Online-Daten.

### TMDB (Filmdaten, Cover, Besetzung, Stab, Reihen, Staffeln, Trailer)
1. Registriere dich unter <https://www.themoviedb.org/signup> und bestätige die E-Mail.
2. Öffne <https://www.themoviedb.org/settings/api> und beantrage einen API-Schlüssel. Typ: **Developer** bzw. nicht-kommerziell; die Felder beschreiben dein privates Projekt.
3. Kopiere den **API-Schlüssel** (v3) oder das **API-Lesezugriffstoken** (v4). Beide funktionieren.
4. Füge ihn in CINEVAULT unter **Mehr → Einstellungen → Datenquellen → TMDB** ein und tippe auf **Verbindung testen**.

### OMDb (IMDb-Bewertungen)
1. Wähle unter <https://www.omdbapi.com/apikey.aspx> die Option **FREE (1,000 daily limit)** und trage deine E-Mail ein.
2. Bestätige den Aktivierungslink in der E-Mail.
3. Füge den Schlüssel unter **Einstellungen → Datenquellen → OMDb** ein und teste die Verbindung.

### Metadaten ergänzen
- Tippe auf **Einstellungen → Metadaten ergänzen** oder auf der Übersicht auf **Starten**.
- Der Abgleich läuft mit etwa 4 Anfragen pro Sekunde. Bei rund 130 Titeln dauert er wenige Minuten.
- Du kannst ihn jederzeit unterbrechen, er setzt beim nächsten Mal an derselben Stelle fort.
- Eindeutige Treffer (Titel und Jahr) werden automatisch zugeordnet.
- Mehrdeutige Treffer und Titel ohne Treffer landen unter **Mehr → Zur Prüfung**. Dort wählst du den richtigen Film aus.
- Deine eigenen Titel aus der Liste bleiben erhalten. Abweichende TMDB-Titel werden als alternative Titel gespeichert.
- Für OMDb gilt ein eigenes Tageslimit, Standard 900 von 1.000 möglichen Anfragen. Ist es erreicht, stellt die App bis zum nächsten Tag keine Anfragen mehr.
- Es gibt **keine** automatischen Hintergrundabfragen.

### Sicherheit der Schlüssel
Die Schlüssel stehen nie im Quellcode und nicht im GitHub-Repository. Sie liegen nur lokal auf dem Gerät und sind standardmäßig nicht in Backups enthalten. In einer reinen Browser-App lassen sie sich aber nicht vor jemandem verbergen, der dein entsperrtes Gerät benutzt. Für ein privates Projekt mit kostenlosen Schlüsseln ist das ein vertretbares Risiko. Im Zweifel kannst du einen Schlüssel jederzeit beim Anbieter neu erzeugen.

## 4. Backup und Wiederherstellung

> **Lokale Browserdaten sind kein dauerhaftes Backup.** Sie können verloren gehen, etwa durch „Websitedaten löschen“, eine Speicherbereinigung durch iOS bei Platzmangel oder das Entfernen der App vom Home-Bildschirm.

**Backup erstellen:** Gehe zu **Mehr → Import & Backup → Vollständiges Backup erstellen**. Auf dem iPhone öffnet sich der Teilen-Dialog. Wähle **In Dateien sichern** und als Ort iCloud Drive.
- Das Backup enthält alle Werke, Editionen, Exemplare, Boxsets, Filmreihen, Staffeln, Personen, Mitwirkungen, die Wunschliste, Sichtungen, Bewertungen, eigene Fotos und Einstellungen.
- API-Schlüssel sind nur enthalten, wenn du das unter **Backup mit Optionen** ausdrücklich wählst.
- Eine Erinnerung erscheint, wenn das letzte Backup länger als 14 Tage zurückliegt (einstellbar) und sich seitdem etwas geändert hat.

**Wiederherstellen:** Gehe zu **Mehr → Import & Backup → Backup wiederherstellen** und wähle die Datei.
- Die App prüft zuerst die Dateistruktur und zeigt eine Vorschau.
- **Zusammenführen**: Neue Einträge kommen hinzu. Bei gleichen Einträgen gewinnt die jüngere Änderung.
- **Vollständig ersetzen**: Erfordert die Eingabe von `ERSETZEN`.
- Vor jeder Wiederherstellung legt die App automatisch eine interne Sicherheitskopie an. Die letzten drei findest du unter **Automatische Sicherheitskopien**.

**Gerät wechseln:** Erstelle auf dem alten Gerät ein Backup in iCloud Drive. Auf dem neuen Gerät installierst du die App und wählst **Backup wiederherstellen → Vollständig ersetzen**.

**Exporte:**
- CSV mit einer Zeile pro physischer Edition
- TXT im Format deiner ursprünglichen Liste
- Gefilterte Auswahl (in der Sammlung filtern, dann das Teilen-Symbol)
- Wunschliste
- 4K-Upgrade-Liste

## 5. Bedienung in Kürze

- **Bestandsprüfung im Laden:** Öffne den Tab **Suche** und tippe den Titel, eine Person, das Jahr oder die EAN ein, oder scanne den Barcode. Das Ergebnis siehst du sofort, auch offline.
- **Plus-Knopf:** führt zu Barcode, Online-Titelsuche, IMDb-Link, manuellem Anlegen oder Import.
- **Mehrere Editionen:** Auf der Filmdetailseite unter „Meine Edition“ tippst du auf **+ Edition**. Der Film wird nur einmal gespeichert.
- **Boxsets:** Unter **Mehr → Boxsets** legst du ein Boxset an.
  - Eine Edition, die du schon einzeln im gleichen Format besitzt, wird ins Boxset übernommen statt neu angelegt. So wird nichts doppelt gezählt.
  - Deine Liste enthielt keine ausdrücklichen Boxset-Angaben. Deshalb ist anfangs kein Boxset angelegt.
- **4K-Upgrades:** Auf der Wunschliste unter dem Reiter **4K-Upgrades**, oder unter **Mehr → 4K-Upgrades** für alle Titel, die du nur auf Blu-ray besitzt.
  - Beim Erhalt der 4K-Edition fragt die App, ob die Blu-ray im Bestand bleibt.
  - Die App behauptet nie von selbst, dass eine 4K-Edition existiert.
- **Zur Prüfung:** Hier landen unklare Angaben aus dem Import, z. B. „Buchausgabe“ bei Moonwalker (Mediabook ja oder nein?), sowie mehrdeutige Treffer bei der Filmzuordnung.
