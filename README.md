# CINEVAULT – Personal Movie Archive

Private, kostenlose Web-App (PWA) zur Verwaltung einer physischen Filmsammlung: Blu-ray, 4K UHD, Serien, Filmreihen, Boxsets und Sondereditionen. Primär für das iPhone gestaltet, läuft aber auch auf iPad, Mac und in jedem modernen Browser.

*Meine Sammlung. Meine Filme. Mein Kino.*

## Auf einen Blick

- **Keine laufenden Kosten**: Es ist eine statische Website ohne Server, ohne Build-Prozess und ohne Abhängigkeiten zur Laufzeit. Gehostet wird kostenlos, z. B. auf GitHub Pages.
- **Offline-fähig**: Sammlung, Bestandsprüfung, Suche, Filter, Statistik und manuelles Hinzufügen funktionieren ohne Internet.
- **Deine Sammlung ist schon drin**: Die Datei `data/filmsammlung.txt` wird beim ersten Start vollständig übernommen. Das sind 123 Filme und 5 Serien in 130 Editionen, davon 105 Blu-ray und 25 4K UHD.
- **Optionale Online-Daten**: Mit kostenlosen Schlüsseln für TMDB (Cover, Besetzung, Stab, Reihen, Staffeln, Trailer) und OMDb (echte IMDb-Bewertungen) lassen sich Daten ergänzen.
- **Datensicherung**: vollständige JSON-Backups (z. B. in iCloud Drive) sowie Export als CSV oder TXT.
- **Neu in 1.1**:
  - Teilbare Wunschliste als Link mit Nur-Lese-Ansicht, als Text oder als CSV.
  - Shop-Knöpfe für medimops, Amazon, MediaMarkt und Saturn sowie ein eigener Produktlink pro Wunsch.
  - „Für dich“ mit Geschmacksprofil und Filmvorschlägen.
  - Wikipedia-Links zu Filmen und allen Mitwirkenden, dazu die Gesamtansicht „Besetzung & Stab“.
- **Neu in 1.7.3**:
  - Käufe-Import trägt bei schon übernommenen Käufen fehlende Angaben nach (EAN, Edition, Discs, Merkmale, Notiz) – Vorhandenes wird nie überschrieben. So lassen sich z. B. Barcodes aus einer Recherche nachreichen.
- **Neu in 1.7.2**:
  - Updates kommen von selbst: Eine neue Version wird automatisch aktiv, sobald kein Fenster und keine Eingabe offen ist (danach Hinweis „aktualisiert auf …“). Die App sieht beim Zurückkehren und alle 30 Minuten nach Updates.
- **Neu in 1.7.1**:
  - Käufe-Import: großer Knopf „… Käufe jetzt übernehmen“ am Ende der Vorschau, Hinweis „Vorschau – noch nichts übernommen“, Warnung beim Schließen ohne Übernehmen. Titel, die nicht (mehr) in der Sammlung sind, werden nicht vorab angehakt.
- **Neu in 1.7**:
  - **Automatischer Abgleich iPhone ↔ Computer** über ein privates Repository im eigenen GitHub-Konto (kostenlos, Fine-grained Token nur für dieses Repository, bleibt lokal). Abgleich beim Öffnen, beim Zurückkehren in die App und kurz nach Änderungen; Löschungen, Käufe und Fotos inklusive; gleichzeitige Änderungen werden zusammengeführt.
  - **Sammlung → Ansicht „Käufe“** (Einkaufswagen-Symbol): alle Käufe nach Monat mit Datum, Händler, Edition, Preis, Bestell- und Rechnungsnummer; Summe, Durchschnitt, Monatssummen; Suche und Filter wirken mit.
  - **Filmseite:** Kaufangaben als hervorgehobener Block („Gekauft am … bei … · Preis · Bestellung/Rechnung“); fehlen sie, steht dort ein Hinweis.
  - **Fehler behoben:** Gab es zu einer Edition mehrere Exemplar-Datensätze, konnten importierte Kaufangaben unsichtbar bleiben. Jetzt gewinnt der Datensatz mit Kaufangaben, Doppel werden beim Start zusammengeführt, und der Import trägt solche Käufe erneut ein.
- **Neu in 1.6**:
  - **Käufe importieren (JSON):** Rechnungen an Claude schicken → JSON-Datei → in CINEVAULT einlesen (Mehr → Daten, + → Käufe importieren, am Computer per Ziehen ins Fenster). Vorschau mit Häkchen; Kaufdatum, Preis, Händler, Bestell-/Rechnungsnummer, Edition und EAN werden eingetragen, Boxen werden Boxsets, Unbekanntes wird neu angelegt. Erneutes Einlesen ist unschädlich. Format: `docs/KAEUFE-JSON.md`.
  - Wiederherstellen: Abbrechen der Rückfrage wird gemeldet; die Erfolgsmeldung nennt das Datum des eingelesenen Backups.
- **Neu in 1.5**:
  - **OMDb komplett:** IMDb-Bewertung mit Stimmenzahl, Rotten Tomatoes (Tomatometer) und Metacritic (Metascore) – alles aus einer Anfrage pro Titel, eindeutig zugeordnet über die IMDb-ID aus TMDB. Anzeige auf der Filmseite, Sortierung der Sammlung nach allen drei Werten.
  - Eigener OMDb-Schlüssel in den Einstellungen (nur lokal gespeichert). Nach dem Eintragen wird er geprüft und die Bewertungen werden automatisch geladen; beim App-Start lädt CINEVAULT fehlende oder veraltete Werte selbst nach.
  - Zwischenspeicher: erneuter Abruf erst nach 30 Tagen (oder wenn sich die IMDb-ID ändert). Tageslimit: Sicherheitsgrenze 900 von 1.000 kostenlosen Anfragen, einstellbar; eigene Filme zuerst, dann Wünsche.
- **Neu in 1.4.3**:
  - Nach dem Eintragen des TMDB-Schlüssels prüft CINEVAULT ihn sofort und lädt Cover und Filmdaten automatisch. Fehlen beim Start noch Daten (z. B. nach einem Backup-Import), lädt die App sie selbstständig weiter.
- **Neu in 1.4.2**:
  - **Löschen wird beim Zusammenführen übertragen.** Jede Löschung hinterlässt einen Löschvermerk, der im Backup mitreist. Auf dem anderen Gerät wird der Eintrag dann ebenfalls gelöscht – außer er wurde dort danach noch geändert (dann bleibt er samt Editionen und Wünschen). Ein altes Backup holt Gelöschtes nicht zurück.
  - **Zwei Startlisten erkannt:** Hat ein neues Gerät die Filmliste selbst angelegt, bietet CINEVAULT beim ersten Zusammenführen an, einmalig zu ersetzen – sonst stünde jeder Film doppelt da.
- **Neu in 1.4.1**:
  - **Eigene Coverfotos** erscheinen jetzt überall (Sammlung, Listen, Filmseite) statt nur als kleines Vorschaubild bei der Edition. Einstellung „Coverbild“: eigenes Foto oder TMDB-Poster bevorzugen.
  - **Wunschliste** ohne „Für den nächsten Filmabend“-Karte: alle Wünsche sofort als Liste, in drei Ansichten (Cover-Raster, kompakt, mit Details) und sortierbar (Priorität, Titel, Jahr, zuletzt hinzugefügt, Format).
- **Neu in 1.4**:
  - **Barcode-Nummern in jeder Suche:** Sammlung, Suche und „+ → Online“ erkennen eine eingetippte EAN. Bekannte Nummern öffnen den Titel; unbekannte öffnen „Produkt finden“: medimops, Amazon, MediaMarkt, Saturn, Google und KI direkt mit der Nummer, darunter eine Titelsuche (Sammlung + TMDB inkl. Filmreihen).
  - **Boxsets aus TMDB-Filmreihen:** z. B. „X-Men Filmreihe“ → Teile ankreuzen → Boxset mit EAN. Vorhandene Einzel-Editionen im selben Format werden übernommen.
  - **Einmalig:** Alle Titel, die beim Update im Bestand sind, wurden als gesehen markiert und mit 8/10 bewertet (eigene Bewertungen bleiben).
- **Neu in 1.3.1**:
  - **Barcode per Foto:** „Barcode fotografieren“ öffnet die normale iPhone-Kamera (Autofokus, Makro, volle Auflösung). Das Foto wird lokal ausgewertet, auch in Streifen, damit ein Barcode am Bildrand gefunden wird. Dafür ist keine Kamera-Freigabe nötig. Der Live-Scanner startet nur noch auf Knopfdruck.
  - **Suche in der Sammlung nach Relevanz:** Der beste Treffer steht oben; schwache Nebentreffer (Tippfehler-Toleranz, ähnliche Namen) fallen weg, Jahreszahlen werden exakt gesucht.
- **Neu in 1.3**:
  - Knopf **„ChatGPT fragen“** bei Wünschen, im Wunsch-Editor und auf jeder Filmseite: öffnet ChatGPT (wahlweise Claude oder Perplexity) mit einer fertigen Frage, welche Fassungen es in Deutschland gibt (DVD, Blu-ray, 4K UHD), wie gut die 4K-Fassung ist und ob sich 4K oder Blu-ray lohnt. Die Frage wird zusätzlich in die Zwischenablage kopiert. Keine API, keine Kosten.
  - Der KI-Knopf erscheint auch direkt bei den Suchtreffern unter **Wünsche → Titel suchen** und beim **Barcode** („Welche Fassung ist das?“). Die KI soll auch die EAN der empfohlenen Fassung nennen – nur belegte Nummern. Wünsche haben ein EAN-Feld; ein Scan im Laden erkennt den Wunsch, beim Kauf wird die EAN übernommen.
  - **Filmografie nach Funktion:** Auf der Personenseite nur Regie, Filmmusik, Drehbuch, Schauspiel usw., getrennt nach Filmen und Serien. Jeder Titel ist antippbar; Filme außerhalb der Sammlung öffnen eine Filmseite (live von TMDB) mit Stab und Besetzung, deren Namen wieder zu Personen führen.
- **Neu in 1.2**:
  - Erfasste Filme lassen sich per **Cover-Foto** (lokale Texterkennung) oder **Barcode** finden und bearbeiten.
  - „Gesehen“ genügt ein Tipp; Monat und Jahr sind optional.
  - Vorhandene Filme lassen sich in einem anderen Format wünschen (z. B. 4K statt Blu-ray).
  - Suchfelder haben ein Löschen-Kreuz.
  - „Was schaue ich heute?“ und „Heute wiederentdecken“ sind entfallen.

## Schnellstart

| Ziel | Anleitung |
|---|---|
| App kostenlos veröffentlichen (GitHub Pages) | [docs/ANLEITUNG.md § 1](docs/ANLEITUNG.md#1-kostenlos-veröffentlichen-github-pages) |
| Auf dem iPhone installieren | [docs/ANLEITUNG.md § 2](docs/ANLEITUNG.md#2-auf-dem-iphone-installieren) |
| API-Schlüssel einrichten (TMDB, OMDb) | [docs/ANLEITUNG.md § 3](docs/ANLEITUNG.md#3-kostenlose-api-schlüssel) |
| Backup und Wiederherstellung | [docs/ANLEITUNG.md § 4](docs/ANLEITUNG.md#4-backup-und-wiederherstellung) |
| Architektur, Datenmodell, Entscheidungen | [docs/ARCHITEKTUR.md](docs/ARCHITEKTUR.md) |
| Projektstand und nächste Schritte | [CLAUDE.md](CLAUDE.md) |

Lokal ausprobieren (Service Worker und Kamera brauchen `localhost` oder HTTPS):

```bash
cd cinevault
python3 -m http.server 8080
# → http://localhost:8080
```

## Projektstruktur

```
index.html              App-Hülle, iOS-Meta-Tags, Startbildschirme
manifest.webmanifest    PWA-Manifest
sw.js                   Service Worker (generiert aus sw.template.js)
css/                    base (Tokens) · layout · components · views
js/app.js               Start, Router, Erststart-Import
js/core/                db (IndexedDB) · repo (Datenzugriff) · model · status · search · query · stats · prefs · util
js/services/            tmdb · omdb · enrich · importer · backup · barcode · images · http · links · share · recommend
js/ui/                  dom (sicheres Templating) · icons · components
js/views/               je eine Datei pro Ansicht
data/filmsammlung.txt   Startbestand
vendor/zxing.min.js     Barcode-Erkennung (Apache 2.0)
vendor/ocr/             Texterkennung Tesseract.js + deutsche Sprachdaten (Apache 2.0), wird erst bei Bedarf geladen
icons/                  App-Icons, Favicons, iOS-Startbildschirme
tools/build-sw.mjs      erzeugt sw.js (nur bei Code-Änderungen nötig)
tests/                  Node-Test für den Import
```

## Quellen und Lizenzen

- Filmdaten und Bilder stammen von **The Movie Database (TMDB)**. This product uses the TMDB API but is not endorsed or certified by TMDB.
- IMDb-Bewertungen kommen über die **OMDb API**. IMDb ist eine Marke von IMDb.com, Inc.
- **ZXing** für JavaScript steht unter der Apache License 2.0 (`vendor/ZXING-LICENSE.txt`).
- **Tesseract.js** und **Tesseract** stehen unter der Apache License 2.0 (`vendor/ocr/`).
- Privates, nicht-kommerzielles Projekt.
