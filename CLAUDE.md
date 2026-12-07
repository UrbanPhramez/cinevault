# CLAUDE.md – Arbeitsgrundlage für spätere Entwicklungssitzungen

Lies vor jeder Änderung: dieses Dokument, `docs/ARCHITEKTUR.md` und das Pflichtenheft. Das Pflichtenheft ist „MASTERPROMPT – CINEVAULT“ v1.0, die visuelle Vorgabe ist das UI/UX-Konzept 01.0 vom 03.12.2026.

## Unverrückbare Regeln (aus dem Pflichtenheft)
- Keine laufenden Kosten, keine kostenpflichtigen APIs, Dienste oder Bibliotheken, kein eigener Server, keine Registrierung, kein Tracking, keine Werbung.
- Keine erfundenen Filmdaten, keine geratenen Zuordnungen (EAN, TMDB, Staffeln, 4K-Verfügbarkeit). Unklares wird unter „Zur Prüfung“ vorgelegt.
- Keine simulierten Daten in der App. Simulierte API-Antworten gibt es nur in Tests.
- Werk ≠ Edition ≠ Exemplar. Ein Werk wird nur einmal gespeichert. Boxset-Inhalte werden nicht doppelt gezählt.
- Die eigene Bewertung (0–10) bleibt strikt getrennt von der IMDb-Bewertung.
- API-Schlüssel nie im Quellcode, nicht standardmäßig im Backup.
- Designsystem: Farben aus `css/base.css` (Pflichtenheft 4.3), Systemschrift, Gold sparsam einsetzen, Pillen-Badges, Kopfzeile mit goldener Überzeile und rundem Plus-Knopf, kein schwebender Button.
- `prefers-reduced-motion` beachten. Touch-Flächen mindestens 44 px.

## Arbeitsweise
- Kein Build-Prozess. ES-Module laufen direkt im Browser.
- **Nach jeder Dateiänderung:** `node tools/build-sw.mjs`, sonst sieht der Offline-Cache die Änderung nicht.
- Views exportieren `render(root, params, query)` und geben optional eine Cleanup-Funktion zurück. Für Neuzeichnen immer `renderRoute({ keepScroll: true })` aus `app.js` verwenden, nie `render()` rekursiv aufrufen.
- Für HTML ausschließlich `html\`…\`` aus `js/ui/dom.js` verwenden (escaped automatisch). `raw()` nur für eigene, sichere Strings.
- Schreibzugriffe nur über `repo.commit(ops)`. Das ist atomar, aktualisiert die Indizes und den Änderungszähler.
- Neue Store-Felder brauchen sinnvolle Standardwerte beim Lesen (`?.`, `??`). Strukturänderungen kommen nur als neue `MIGRATIONS[n]` in `db.js` dazu, `DB_VERSION` wird erhöht.
- Lokaler Server: `python3 -m http.server 8080`. Import-Test: `node tests/import.test.mjs`.

## Projektstand (Version 1.7.3, 07.12.2026)

### Neu in 1.7.3
- `planPurchases`: schon übernommene Käufe (`alreadyImported`) mit neuen Angaben → `kind: 'complete'` („Wird nachgetragen“, vorab an) über `completion(p)`: füllt nur leere Felder an Boxset/Edition (ean – nur wenn nicht schon anderswo vergeben –, label, types, discs bei Editionen) und hängt eine neue `note` an die Notiz des Exemplars. Anlass: KI-Recherche zur Suits-Box (EAN 5053083002008) sollte per JSON erfasst werden; vorher wurde der schon übernommene Kauf komplett übersprungen. Getestet: schon übernommen → EAN + Notiz nachgetragen, Sammlungssuche per EAN findet Suits; noch nicht übernommen → Boxset mit EAN; erneut → „Schon übernommen“.

### Neu in 1.7.2
- Nutzer sah nach dem Hochladen weiter 1.7.0: Repo und GitHub Pages hatten 1.7.1, aber der neue Service Worker wartete (`waiting`), bis der 8-s-Hinweis „Aktualisieren“ angetippt oder alle Tabs geschlossen wurden – normales Neuladen reicht dafür nicht. Jetzt `registerSW()` in app.js: automatisches `skipWaiting`, sobald nichts offen ist (kein `.sheet.show`/`dialog[open]`, kein fokussiertes Eingabefeld) oder die App in den Hintergrund geht; sonst Prüfung alle 2 s. `reg.update()` bei `visibilitychange` und alle 30 min. Nach dem Neuladen Toast „aktualisiert auf Version …“ (sessionStorage `cv-updated`).

### Neu in 1.7.1
- Diagnose mit dem Backup des Nutzers (Computer, 19:54): 0 Kaufdaten, 0 importRef, 0 Boxsets, Exemplare unverändert seit 03.12. → der Import wurde nie übernommen (Vorschau geschlossen, kleiner „Übernehmen“-Knopf oben rechts übersehen). Mit genau diesen Daten funktioniert der Import (39 ergänzt, 3 Boxsets, Casper 02.12.2026 / 8,45 € / medimops).
- UX: großer „Jetzt übernehmen“-Knopf am Ende der Vorschau (sticky), Warnhinweis oben, Toast beim Schließen ohne Übernehmen. `kind: 'new'` immer `on: false` (11:14 war vom Nutzer gelöscht und wäre sonst wieder angelegt worden).


### Neu in 1.7.0
- **Fehler „Kaufdaten übernommen, aber nicht sichtbar“** (Rückmeldung 07.12., Casper am Computer): `idx.inventoryByEdition` war „letzter gewinnt“ – bei mehreren Exemplar-Datensätzen je Edition konnte ein leerer den importierten verdecken. Jetzt Rangfolge (importRef > Kaufdatum > Preis > jüngste Änderung), `repo.repairInventory()` beim Start führt Doppel zusammen, `purchases.alreadyImported` zählt nur sichtbare Datensätze (sonst erneut „Wird ergänzt“).
- **Kaufanzeige:** `purchaseInfo(inv)` (strukturierte Felder `orderNumber`, `invoiceNumber`, `invoiceDate`, `usedCondition`; Fallback aus der Notiz älterer Importe), `purchaseBlock` in `work.js`, Sammlungsansicht `collectionView = 'purchases'` (`purchasesView` in `collection.js`, `purchaseList()` in `purchases.js`).
- **Abgleich** `js/services/sync.js`: GitHub Contents API, Datei `cinevault-sync.json` (Backup-Format + `syncHash`). `syncNow`: Metadaten holen → bei neuem sha laden und `restore(…,'merge',{takeSnapshot:false, reason:'sync'})` → eigenen Stand bauen, SHA-256-Fingerabdruck (nur Sammlungsdaten, Löschvermerke, Fotos; ohne Einstellungen) → nur bei Unterschied PUT mit sha; 409/422 → einmal neu versuchen. `linkDevice`: prüft privates Repo + Schreibrecht; `separateOrigin` → Rückfrage „Stand von GitHub übernehmen“ (replace). `installAutoSync`: Start (2,5 s), Rückkehr in die App (> 30 s seit letztem Abgleich), 15 s nach Änderungen, sofort beim Verlassen, bei „online“. Geräteeinstellungen `syncRepo`, `syncToken`, `syncAuto` (DEVICE_KEYS) nie in Backups/aus Backups. Öffentliche Repos werden abgelehnt.
- Getestet mit simuliertem GitHub (zwei Browser): Einrichtung, Übernahme mit getrennten Startlisten, Löschen/Bewertung automatisch, keine Uploads ohne Änderung, gleichzeitige Änderungen, Token nicht in der Datei, ungültiger Token.


### Neu in 1.6.0 – Käufe-Import
- `js/services/purchases.js`: `parsePurchaseFile` (Format `docs/KAEUFE-JSON.md`, `kind: 'purchases'`), `planPurchases` (Vorschau: update | box | new | otherFormat | extra | done), `applyPurchases`. Kaufdaten am Exemplar (`inventory`: purchaseDate, price, retailer, notes, `importRef` = Kauf-ID). Boxen → Boxset mit Inventar; Einzel-Editionen werden hineinverschoben, deren altes Inventar gelöscht. Neueste Käufe zuerst; Editionen mit fremdem `importRef` werden nicht überschrieben (→ „Zweites Exemplar?“). Neue Titel per TMDB (`pickMatch`) oder manuell.
- `js/views/purchase-import.js`: Sheet (Datei, Text einfügen, Ablagefläche), Vorschau mit Häkchen, Sicherheitskopie vor dem Übernehmen; `installDropHandler()` für JSON-Dateien im ganzen Fenster (Backups → Hinweis).
- Einstiege: Daten („Käufe importieren (JSON)“), Hinzufügen-Menü, „Sammlung importieren“ erkennt Kaufdateien.
- Arbeitsablauf mit dem Nutzer: Rechnungen (PDF) im Chat → Claude erzeugt `cinevault-kaeufe-*.json` mit den Titeln aus der Sammlung (+ Originaltitel), stabilen IDs `shop-bestellnummer-position`, Titel außerhalb der Sammlung bzw. mit unklarem Format mit `confirm: "ask"`.
- Erste Datei: 10 medimops-Rechnungen (26.07.–02.12.2026), 49 Käufe, 323,14 €.
- Desktop-Übernahme geprüft (zwei Browser, echte Oberfläche, Backup als Datei): vollständig. Abbrechen der Ersetzen-Rückfrage übernahm bisher still nichts → jetzt Meldung.


### Neu in 1.5.0 – OMDb
- `omdb.ratingsById(imdbId)`: eine Anfrage → `imdb {value, votes}`, `rt {value %}` (Ratings „Rotten Tomatoes“), `metacritic {value}` (Metascore bzw. Ratings „Metacritic“). „N/A“ → null. Format am 07.12.2026 mit echtem Schlüssel geprüft (Gladiator: 8.5 / 1.886.962 / 80 % / 67).
- `enrich.ratingOps`: drei Datensätze `ratings` (`<workId>|imdb|rt|metacritic`, `via: 'OMDb'`, `fetchedAt`, `imdbId`). „Nicht gefunden“ wird als null gespeichert (kein erneuter Abruf vor Ablauf).
- `ratingsStale(w)`: abrufen, wenn nie geholt, RT/Metacritic-Datensatz fehlt (Altbestand), IMDb-ID geändert oder älter als `ratingMaxAgeDays` (30). `refreshRatings()` priorisiert Bestand → Wünsche → Rest, stoppt bei `quota().remaining <= 0` (Tageszähler pro Kalendertag, `omdbDailyLimit` 900, max. 1.000).
- Automatik: Schlüssel speichern → `testKey` (1 Anfrage) → `refreshRatings()`. App-Start: `autoRatings()` wartet einen laufenden TMDB-Abgleich ab und lädt dann veraltete Werte.
- Anzeige: Filmseite (Pills IMDb/RT/MC, Liste mit Stimmen, Stand, IMDb-ID), Sortierungen `imdbVotes`, `rt`, `metacritic`. Schlüssel nie im Quellcode; Backups enthalten ihn nur auf ausdrücklichen Wunsch.


### Neu in 1.4.3
- Rückmeldung „Cover werden nicht angezeigt“ (Screenshots: Chrome am Mac, frischer Bestand, kein TMDB-Schlüssel → Startliste ohne Poster). Cover kommen ausschließlich über den TMDB-Abgleich bzw. per Backup vom iPhone.
- `settings.js`: Beim Speichern des TMDB-Schlüssels `tmdb.testKey()` und bei Erfolg `startEnrichment()`; Fehlermeldung bei ungültigem Schlüssel. `app.js`: 4 s nach dem Start automatisch `startEnrichment()`, wenn Schlüssel vorhanden, online und `pendingWorks()` nicht leer.


### Neu in 1.4.2
- **Löschvermerke:** `commit()` schreibt für jedes `del` in DATA_STORES `meta.tombstones["store|id"] = Zeitpunkt` (wieder angelegte IDs entfernen den Vermerk; Vermerke > 2 Jahre werden verworfen). `buildBackup` exportiert `data.tombstones`.
- `restore(…, 'merge')`: Vermerke beider Seiten vereinigt; eingehende Datensätze mit jüngerem lokalem Vermerk werden nicht wieder angelegt; eingehende Vermerke löschen lokal, wenn der Datensatz nicht danach geändert wurde. Überlebt ein Werk (später geändert), überleben auch seine Editionen/Exemplare/Wünsche (Reihenfolge Werke → Editionen → Rest), und auf der Gegenseite wird es vollständig wiederhergestellt. Fotos werden nur übernommen, wenn eine Edition/ein Boxset sie verwendet; verwaiste lokale Fotos gelöscht.
- `separateOrigin(obj)`: keine gemeinsame Werk-ID, aber ≥ 50 % gleiche Titel+Jahr → zwei getrennte Startlisten; `data.js` bietet dann „Durch Backup ersetzen“ statt Zusammenführen.
- Getestet mit zwei unabhängigen Browsern (sync.py): Löschen in beide Richtungen, Idempotenz, Konflikt, altes Backup.


### Neu in 1.4.1
- `cover()` nutzt `ownCoverId(workId)` (Coverfoto einer Edition, 4K vor Blu-ray vor DVD), wenn `pref('coverSource') !== 'tmdb'` oder kein Poster existiert. Ursache des Fehlers: Fotos wurden gespeichert, aber nur in der Editionsliste angezeigt. Eigene Fotos werden per MutationObserver global nachgeladen (`hydrateImages(document)`), damit auch per innerHTML erzeugte Listen sie zeigen.
- Wunschliste: Hero „Für den nächsten Filmabend“ entfernt (Nutzerwunsch: keine Tipps). `wishItem(item, view)` mit grid/compact/detailed, Prefs `wishlistView`, `wishlistSort`. „Als bestellt markieren“ jetzt als Knopf in der Detailansicht.
- Desktop: dieselbe URL im Browser (Layout mit Seitenleiste ab großer Breite). Daten liegen je Gerät getrennt; Übertragung per Backup-Datei mit „Zusammenführen“ (neuere Änderung gewinnt, Fotos inklusive). Automatischer Abgleich (z. B. über privates GitHub-Repo mit Token) vorgeschlagen, nicht gebaut – braucht Zustimmung (persönliche Daten, Token).


### Neu in 1.4.0
- **EAN-Suche:** Keine kostenlose, browserfähige Produktdatenbank kennt deutsche Film-EANs (getestet: UPCitemdb liefert für 4010232060723 nichts; OpenGTINDB braucht eine Kennung; medimops/Amazon haben keine freie API, CORS verhindert direkte Abfragen, Amazon PA-API braucht Partnerkonto + geheime Schlüssel). Entscheidung: kein Drittanbieter-CORS-Proxy (Datenschutz, Nutzungsbedingungen, Ausfallrisiko). Stattdessen `openEanResultSheet`: Shop-Links mit der EAN (Vorlagen aus `shops()`), KI-Knopf, Titelsuche lokal + TMDB (`searchMulti` + `searchCollections`), Zuordnung zu vorhandenem Film, neuem TMDB-Titel (`openTmdbAddSheet` mit EAN) oder Boxset (`openBoxsetEditor({ ean, title, collectionId })`).
- `collection.js`: `eanQuery()`/`worksForEan()` – EAN im Suchfeld filtert auf zugehörige Titel (inkl. Boxset-Inhalt), sonst Hinweis mit „Produkt finden“. `runOnline` leitet EANs an das Sheet weiter.
- `boxsets.js`: TMDB-Suche im Editor (Filme, Serien, Filmreihen mit Teile-Auswahl); TMDB-Einträge werden erst beim Sichern per `createWorkFromTmdb` angelegt. `tmdb.searchCollections`, `tmdb.collectionParts`.
- `app.js`: `seedRatingsOnce()` – einmalig (Einstellung `seedOwned8Done`) alle Titel im Bestand → `personal.watched = true`, Bewertung 8 nur ohne eigene Bewertung (`ratings` mit `seeded: true`).


### Neu in 1.3.1
- **Barcode:** `decodeImageFile(file)` in `barcode.js` liest EANs aus einem Foto (`<input type=file accept=image/* capture=environment>`). Versuche: ganzes Bild, Mitte, waagerechte und senkrechte Streifen (ZXing übersieht Codes im unteren Bilddrittel; getestet), zwei Binarisierer, Zeitlimit 12 s. Gemeinsames `scanPanel()`/`bindScanPanel()` in `add.js` für den Barcode-Reiter und `openScannerSheet` (Film bearbeiten, Suche).
- Grund: In Home-Screen-Web-Apps stoppt iOS die Kamera und fragt erneut nach der Erlaubnis, sobald sich der Hash ändert (WebKit-Bug 215884); außerdem fokussieren neuere iPhone-Pro-Kameras über getUserMedia erst ab ~15 cm. Das Foto über die System-Kamera umgeht beides. Live-Scan nur noch auf Knopfdruck, mit Zoom 2×, wo unterstützt.
- **Sammlungssuche:** `currentSelection()` sortiert bei Suchtext nach Relevanz (`searchWorks`-Reihenfolge) und verwirft Treffer unter 55 % des besten Werts. `expandToken` ohne Fehlertoleranz für reine Zahlen.


### Neu in 1.3.0
- **„KI fragen“ / „ChatGPT fragen“** (`js/services/assistant.js`, `aiButton` in `components.js`, globaler Klick-Handler `[data-ask-ai]` in `app.js`). Baut eine deutsche Frage (Titel, Jahr, Originaltitel, Regie, Staffeln, vorhandene Formate, gewünschtes Format) und öffnet `https://chatgpt.com/?q=…&hints=search` (bzw. `claude.ai/new?q=`, `perplexity.ai/search?q=`; Auswahl in den Einstellungen, `settings.assistant`). Die Frage wird zusätzlich kopiert, weil der `q`-Parameter inoffiziell ist und ChatGPT die Frage teils nur vorbefüllt statt sendet.
- Entscheidung: kein API-Aufruf an OpenAI o. Ä. (würde Kosten und einen Schlüssel erfordern, §2). Es wird nur ein Link geöffnet; die Antwort kommt vom Dienst des Nutzers. Ergebnis kann im Notizfeld des Wunsches festgehalten werden.
- `aiButton(subject)`: subject = Werk-ID | Info-Objekt (`candInfo` für TMDB-Treffer) | `{ ean }` (`eanPrompt`). Formular-Format wird per `formatField` gelesen (`wishFormat` im TMDB-Sheet). Die Frage bittet um EANs, aber nur aus Quellen (keine geratenen Nummern).
- **Wunsch-EAN** (`wishlist.ean`, Feld `wishEan`): Prüfziffer geprüft; `openEanResultSheet` erkennt gewünschte EANs; „Erhalten“ übernimmt die EAN in die Edition.
- **Filmografie nach Funktion** (`person.js`): `mapFilmography` liefert `groups` (cast | CREW_GROUPS-Key) und lässt „Self“-Auftritte weg. Filter-Chips nach Funktion (Vorauswahl: `?role=` aus dem Link, sonst `knownFor`) und Filme/Serien. Alte Filmografien ohne `groups` werden automatisch neu geladen.
- **Film-Vorschau** `#/title/:type/:id` (`views/title.js`): TMDB-Daten nur im Speicher; bei vorhandenem Werk Weiterleitung auf `#/work/…`. Personen außerhalb der Sammlung: `#/person/p_<TMDB-ID>` – `loadPerson` legt sie bei Bedarf an (Personen-Cache).
- Knopf erscheint: Wunschliste (Hero und Kaufen-Sheet), Wunsch-Editor (übernimmt das gerade gewählte Format), Filmdetail (im Kaufen-Bereich oder in der Knopfzeile neben Trailer/IMDb).


### Neu in 1.2.0 (Wünsche des Nutzers vom 04.12.)
- **„Gesehen“ ist ein einfacher Schalter** ohne Dialog. Monat und Jahr sind optional (über „Wann?“ bzw. „Sichtung erfassen“). `watchHistory.date` ist `YYYY-MM`, `YYYY` oder `null`; Anzeige über `fmtWatchDate`.
- **„Was schaue ich heute?“ (`tonight.js`), „Heute wiederentdecken“ und „Aus deinem Regal“ sind entfernt.** Der Nutzer will keine Schau-Empfehlungen. Nicht wieder einbauen.
- **Wunsch für vorhandenen Film** in anderem Format (Blu-ray vorhanden → 4K gewünscht) über das Vorhanden-Sheet und die Wunschliste. `createWorkFromTmdb` wendet Zusatz-Operationen jetzt auch bei vorhandenen Werken an.
- **Suchfelder** (Sammlung, Online-Suche beim Hinzufügen) haben ein Löschen-Kreuz.
- **Erfasste Filme bearbeiten** per Cover-Foto (Tesseract.js-Texterkennung, lokal, `vendor/ocr`, bei Bedarf geladen), per Barcode (bekannte EAN → Edition direkt bearbeiten) oder per Titel: `js/views/finder.js`, Route-Parameter `?edit=<editionId>`.
- **Fehler behoben:** `aria-pressed` wurde bei Wahrheitswerten leer ausgegeben (`html```-Helfer schreibt `true`/`false` nicht aus). Deshalb immer `String(...)` verwenden.
- **Hinweis zum Hochladen:** GitHub-Weboberfläche maximal 100 Dateien pro Upload; das Paket hat 110 → `icons/` separat bzw. weglassen, wenn unverändert.

### Stand 1.1.0

### Neu in 1.1.0
- **Teilbare Wunschliste:** als Link mit Nur-Lese-Ansicht `#/shared` (Daten im Link, `shared-mode` ohne Import und Navigation), als Text oder als CSV.
- **Shop-Knöpfe:** medimops, Amazon, MediaMarkt und Saturn als Such-Links, in den Einstellungen anpassbar. Eigener Produktlink pro Wunsch (`wishlist.shopUrl`). „Kaufen“ erscheint auf der Detailseite bei Wunsch oder gewünschtem Upgrade.
- **„Für dich“ (`#/foryou`):** lokales Geschmacksprofil, TMDB-Empfehlungen gewichtet mit Begründung, Ablehnen-Liste, „Aus deinem Regal“.
- **Wikipedia:** `work.wikidataId` und `person.wikidataId` aus TMDB `external_ids`. Wikipedia-Links auf Detailseite und Personenprofil; Sheet „Besetzung & Stab“ mit allen Mitwirkenden.
- **Platzhalter-Cover:** Titelgröße bei kleinen Covern korrigiert; die Jahreszahl überlagert keine Abzeichen mehr.
- **Startdatei optional:** Fehlt `data/filmsammlung.txt`, startet die App leer, und der Offline-Modus funktioniert trotzdem.

### Stand 1.0.0

### Umgesetzt
- **App-Grundlage:**
  - PWA mit Manifest, Standalone-Modus, iOS-Meta-Tags, Safe Areas, Apple Touch Icons aus dem gelieferten Motiv und 21 iOS-Startbildschirmen.
  - Service Worker mit vollständigem Offline-Betrieb, getestet.
  - Erststart-Import von `data/filmsammlung.txt`, getestet: 130 Einträge ergeben 123 Filme, 5 Serien, 130 Editionen (105 Blu-ray, 25 4K UHD).
  - Die 13 Filmreihen aus dem Pflichtenheft werden als vorläufige Gruppen angelegt und beim TMDB-Abgleich verknüpft.
- **Hauptbereiche:**
  - Übersicht „Mein Kino.“
  - Sammlung mit Raster, kompakter und detaillierter Liste, 13 Sortierungen, kombinierbaren Filtern und Suchfeld.
  - Suche „Schon im Regal?“: offline, fehlertolerant, mit Personen, EAN, Barcode und optionaler, klar getrennter Online-Suche.
- **Filme und Personen:**
  - Filmdetail mit Regie und Filmmusik gleichrangig, Stab, vollständiger Besetzung, Editionen, Staffeln, Upgrade, Filmreihe, Sichtungen, Rezension, Details und Links/Trailern (keine automatische Wiedergabe).
  - Personenprofile mit Filmen im Bestand und Filmografie; von dort auf die Wunschliste oder in die Sammlung.
- **Sammlung verwalten:**
  - Editionen mit allen Feldern aus dem Pflichtenheft und eigenem Coverfoto.
  - Boxsets mit Übernahme vorhandener Editionen.
  - Filmreihen mit automatischer Erkennung, Vollständigkeit, fehlenden Teilen und manueller Bearbeitung.
  - Serien und Staffeln.
- **Wünsche und Planung:**
  - Wunschliste mit Reitern „Wünsche“ und „4K-Upgrades“, fehlenden Teilen von Filmreihen und fehlenden Staffeln.
  - 4K-Upgrade-Verwaltung.
  - (1.2: „Was schaue ich heute?“ entfernt)
- **Statistik, Einstellungen, Hinzufügen:**
  - Statistiken.
  - Einstellungen: Darstellung dunkel/hell/System, Covergröße, Ansicht, Sortierung, Animationen; API-Schlüssel mit Verbindungstest und Status; OMDb-Tageslimit; Backup-Erinnerung.
  - Hinzufügen über TMDB-Suche, IMDb-Link, Barcode (BarcodeDetector oder ZXing) und manuell, jeweils mit Duplikatprüfung.
  - Massenimport TXT/CSV/JSON mit Vorschau, Hinweisen und Duplikaterkennung.
- **Daten:**
  - Metadaten-Abgleich, unterbrechbar und fortsetzbar.
  - „Zur Prüfung“.
  - Backup als JSON (mit Fotos, optional mit Schlüsseln), CSV und TXT, gefilterte Exporte, Wiederherstellen (Zusammenführen oder Ersetzen mit Bestätigung), automatische Sicherheitskopien, Duplikatprüfung, Bild-Cache, Datenbankinfo, Alles löschen.

### Offen / nächste Schritte
1. Echter Test mit eigenen TMDB/OMDb-Schlüsseln. Bisher wurden simulierte API-Antworten getestet, siehe `docs/ARCHITEKTUR.md`.
2. Barcode-Scanner auf dem iPhone mit echter Disc testen.
2a. Shop-Such-Links (v. a. medimops) und Wikipedia-Weiterleitung mit echten Daten prüfen.
3. Das offizielle TMDB-Logo in „Über CINEVAULT“ einbinden.
4. Optional: englische Oberfläche (Texte auslagern).
5. Optional: Sichtungsstatistik im Zeitverlauf, Druckansicht der Wunschliste.

### Bekannte Fehler
- Keine bekannt. Getestet: keine Konsolenfehler in allen Ansichten (iPhone 390 px, Querformat, Desktop 1280 px, hell und dunkel), kein horizontales Scrollen.

### Technische Einschränkungen
Siehe `docs/ARCHITEKTUR.md` → „Bekannte Einschränkungen“: kein Abgleich EAN → Film, keine IMDb-TSV-Datensätze, kein automatischer Sync, getrennter iOS-Speicher.

### Offene Prüfhinweise aus dem Import (in der App unter „Zur Prüfung“)
- „Michael Jackson’s Moonwalker“: „Special Edition (Buchausgabe)“ – ist es ein Mediabook? Ein Knopf zum Bestätigen ist vorhanden.
- „Der König der Löwen“: „Diamond Edition“ wurde unverändert als Editionsbezeichnung übernommen.
- „Band of Brothers“: „komplett“ ohne Staffelangabe; die Staffel wird nach dem TMDB-Abgleich zugeordnet.
- „Karate Kid“ (1984 und 2010): gleicher Titel, zwei eigenständige Werke.
