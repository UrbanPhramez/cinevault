# CINEVAULT – Architektur und technische Entscheidungen

## Plattform

**Progressive Web App ohne Framework und ohne Build-Schritt.** Die App besteht aus ES-Modulen, CSS-Variablen, IndexedDB und einem Service Worker.

Begründung:
- Keine Installation beim Nutzer, keine Abhängigkeiten zur Laufzeit.
- Läuft direkt aus GitHub Pages.
- Gut wartbar durch kleine Module.

Die einzige externe Bibliothek ist ZXing (lokal mitgeliefert). Sie ist nötig, weil Safari auf dem iPhone die BarcodeDetector-API nicht standardmäßig bereitstellt. Wo der Browser die API anbietet, wird sie bevorzugt genutzt.

## Datenmodell (IndexedDB `cinevault`, Schema-Version 1)

| Store | Entität | Kernfelder |
|---|---|---|
| `works` | **Work** – Film, Serie, Miniserie, Dokumentation | title (deutsch), originalTitle, altTitles, year, type, genres, countries (ISO), runtime, fsk, overview, tmdbId/tmdbType/tmdbKey, imdbId, posterPath, backdropPath, trailers, category (aus deiner Liste), personal{watched, lastWatched, favorite, rewatch, review}, upgrade{status, availability}, enrich{status, candidates} |
| `editions` | **Edition** – physische Veröffentlichung | workId, boxSetId, format (uhd/bluray/dvd/other), label, types[], seasons[], ean, Bild-/Tonangaben, coverImageId |
| `inventory` | **InventoryItem** – tatsächliches Exemplar | editionId *oder* boxSetId, status (owned/ordered), Kaufdatum, Preis, Händler, Zustand, Ort |
| `boxsets` | **BoxSet** | title, format, ean, types, coverImageId (Inhalt über `editions.boxSetId`) |
| `collections` | **Collection** – Filmreihe | name, tmdbId, parts[] (von TMDB), workIds[], excludedWorkIds[], source (spec/tmdb/manual) |
| `seasons` | **Season** | workId, number, episodeCount, airDate |
| `persons` | **Person** | tmdbId, name, profilePath, Biografie, Filmografie (Cache) |
| `credits` | **Credit** | workId, personId, kind (cast/crew), job, character, order |
| `wishlist` | **WishlistItem** | workId, format, editionWish, priority, targetPrice, status (wanted/ordered/bought), seasons[] |
| `watchHistory` | **WatchHistory** | workId, date, note |
| `ratings` | **Rating** | `${workId}\|imdb` (value, votes, fetchedAt) und `${workId}\|personal` (0–10) |
| `images` | **ImageAsset** | eigene Fotos als Blob (kind: packshot), getrennt von TMDB-Postern |
| `settings` | **Settings** | Schlüssel-Wert-Paare |
| `meta` | **SyncMetadata** | seedImported, importReview, changes (Änderungszähler), lastBackupAt |
| `snapshots` | – | interne Sicherheitskopien vor Wiederherstellungen |

**Grundsätze:**
- Ein **Werk existiert nur einmal**. Editionen und Exemplare werden getrennt verwaltet.
- Der **Besitzstatus wird abgeleitet** (`js/core/status.js`) und nie gespeichert: im Bestand mit Format(en), bestellt, Wunschliste oder nicht im Bestand.
- **Zählweise:**
  - Werke = Filme und Serien.
  - Physische Objekte = eigenständige Editionen plus Boxsets.
  - Editionen innerhalb eines Boxsets zählen nicht extra. So entsteht keine Doppelzählung.
- **Staffeln:**
  - Vorhanden ist nur, was in einer Edition steht.
  - Bekannte Staffeln liefert TMDB, fehlende Staffeln ergeben sich aus der Differenz.
  - „komplett“ ohne Staffelangabe wird erst nach dem TMDB-Abgleich mit den bekannten regulären Staffeln belegt. Grundlage ist deine Angabe „komplett“.
- **Migrationen:** Strukturänderungen werden in `db.js` als `MIGRATIONS[n]` angehängt. Bestehende Migrationen werden nie verändert.
- **Laufzeit:** Alle Daten liegen zur Laufzeit im Speicher (Maps mit Indizes). Das bleibt auch bei mehreren Tausend Titeln flott. Schreibzugriffe laufen atomar in einer IndexedDB-Transaktion und erst danach in den Speicher.

## Suche (`js/core/search.js`)

Die Suche nutzt einen **invertierten Index** über Titel, Originaltitel, alternative Titel, Filmreihe, Jahr, Genres, Länder, eigene Kategorie, Schlagwörter, Notizen, Editionen und EAN. Außerdem enthält er Besetzung, Rollen, Regie, Filmmusik, Drehbuch, Produktion und Kamera.

- **Normalisierung:** Groß- und Kleinschreibung spielen keine Rolle, Diakritika werden entfernt. Umlaute zählen gleich, egal wie geschrieben: ä = ae = a. ß wird zu ss, Apostrophe entfallen. Bindestrich-Varianten werden erkannt (Spider-Man = spiderman), ebenso römische Zahlen (II = 2).
- **Abgleich:** Treffer gibt es exakt, per Präfix und fehlertolerant über Damerau-Levenshtein. Bei 4–7 Zeichen ist eine Abweichung erlaubt, ab 8 Zeichen zwei.
- **Mehrere Suchbegriffe** werden UND-verknüpft. Gibt es keinen gemeinsamen Treffer, folgt eine Liste mit Teiltreffern.
- **Sortierung nach Relevanz:** Die Felder sind gewichtet. Phrasen im Titel geben einen Bonus, ebenso Titel im Bestand.
- **Personensuche** über einen eigenen Namensindex.

## Datenquellen

| Dienst | Nutzung | Grenzen in der App |
|---|---|---|
| TMDB API v3 | Suche, Details mit `append_to_response`, Reihen, Personen, `/find` (IMDb-ID) | ~4 Anfragen/s, Wiederholung nach `Retry-After` bei 429 |
| OMDb | `?i=tt…` → imdbRating, imdbVotes | Tageszähler (Standard 900 von 1.000), harter Stopp bei Limitmeldung |
| image.tmdb.org | Poster, Hintergründe, Porträts | Service-Worker-Cache (max. 4.000 Bilder), Vorab-Laden beim Abgleich (abschaltbar) |
| IMDb-Datensätze (nicht kommerziell) | **nicht genutzt** | Mehrere hundert MB TSV, keine CORS-Freigabe, für eine reine Browser-App ungeeignet. OMDb liefert dieselbe Bewertung. |
| Shops (medimops, Amazon, MediaMarkt, Saturn) | nur Such-Links | Keine kostenlose, erlaubte Preis-/Produkt-API; Scraping unzulässig. |
| Wikidata / Wikipedia | Weiterleitung per Link | Keine API-Abfragen nötig. |
| EAN-Datenbanken | **keine automatische Zuordnung** | Es gibt keine kostenlose, verlässliche und rechtlich klare Quelle für die Zuordnung von Disc-EANs zu Filmen. Die EAN wird gespeichert und bewusst verknüpft. Optional gibt es einen Link zur Websuche. |

## Vorschläge (`js/services/recommend.js`)

1. **Profil:** Jedes eigene Werk bekommt ein Gewicht `affinity` aus Besitz 1, (Bewertung − 5) × 0,45, Favorit +1,5, Erneut ansehen +0,6 und gesehen +0,3. Daraus entstehen normierte Profile für Genres, Kategorien, Jahrzehnte, Länder, Regie, Filmmusik und Hauptdarsteller.
2. **Kandidaten:** TMDB `/{type}/{id}/recommendations` für die 12 am stärksten gewichteten Titel. Bereits vorhandene, gewünschte, abgelehnte und unveröffentlichte Titel werden ausgeschlossen.
3. **Bewertung:** Häufigkeit der Nennung × Gewicht der Ausgangstitel, Genre- und Jahrzehnt-Passung und Qualität (TMDB-Durchschnitt ab 150 Stimmen). Für die 10 besten wird zusätzlich der Stab geprüft (`/credits`): Lieblings-Regie, -Komponisten und -Darsteller erhöhen die Passung und erscheinen als Begründung.
4. **Speicher:** Ergebnisse liegen in `settings.recs`, abgelehnte Titel in `settings.recsDismissed`. Es gibt keine Hintergrundabfragen.

## Teilen (`js/services/share.js`)

- **Format:** `#/shared?d=<Präfix><base64url>`. Präfix `z` steht für `deflate-raw` (CompressionStream), `p` für unkomprimiert (Fallback). Nutzdaten: `{v, n: Name, d: Datum, i: [{t, y, f, e, p, s, u, pp, o, up}]}`.
- **Empfänger:** Er startet im `shared-mode`, also ohne Erststart-Import, ohne Navigation und ohne Zugriff auf andere Daten.

## Externe Links (`js/services/links.js`)

- **Shops:** Such-Vorlagen mit `{q}`, in den Einstellungen anpassbar (`settings.shopTemplates`, `settings.shopsDisabled`).
- **Wikipedia:** `https://www.wikidata.org/wiki/Special:GoToLinkedPage?site=dewiki,enwiki&itemid=Q…` führt zum deutschen, sonst zum englischen Artikel. Ohne Kennung öffnet sich die Wikipedia-Suche. `wikidataId` wird bei Werken (Metadatenabgleich) und Personen (Profil laden) aus TMDB `external_ids` gespeichert.

## KI-Beratung (`js/services/assistant.js`)
`mediumPrompt(work, {wishFormat, seasons})` baut die Frage aus lokalen Daten. `assistantUrl()` hängt sie URL-kodiert an den Link des gewählten Dienstes (`ASSISTANTS`). Kein Netzwerkaufruf durch die App. `aiButton()` rendert einen Link mit `data-ask-ai`; der globale Handler in `app.js` bildet die Frage beim Tippen neu (Format aus dem umgebenden Formular), setzt `href` und kopiert die Frage.

## Filmografie und Film-Vorschau
`tmdb.mapFilmography` liefert pro Titel `groups` (Funktionen). `views/person.js` filtert danach; Zeilen verlinken auf `#/work/:id` (vorhanden) oder `#/title/:type/:id` (`views/title.js`, Daten nur im Speicher). Personen außerhalb der Sammlung: `#/person/p_<TMDB-ID>`, angelegt durch `enrich.loadPerson`.

## Texterkennung (`js/services/ocr.js`, `js/views/finder.js`)

- **Technik:** Tesseract.js 7 mit LSTM-Kern (SIMD, relaxed SIMD oder Fallback; die Bibliothek wählt selbst) und deutschen Sprachdaten (`best_int`, 1,3 MB).
- **Laden:** Erst beim ersten Gebrauch; danach liefert der Service Worker die Dateien aus dem Cache `cv-ocr-v1`, also auch offline. Sie sind nicht vorab gespeichert, damit die App-Installation klein bleibt.
- **Zwei Erkennungsdurchgänge:**
  - 1800 px für kleine Schrift.
  - 640 px für große Titelschrift, die Tesseract in voller Auflösung oft übersieht.
  - Zeilen werden zusammengeführt und nach Schrifthöhe und Zuverlässigkeit sortiert. Format- und Werbewörter (Blu-ray, 4K, Steelbook …) werden entfernt.
- **Suche:** Die besten Zeilen gehen als Suchbegriffe in die lokale fehlertolerante Suche. Die Auswahl öffnet `#/work/<id>?edit=<editionId>`; das Foto wird über `setPendingPhoto()` an den Editions-Editor übergeben.

## Offline (`sw.template.js` → `sw.js`)

- Die App-Hülle (rund 70 Dateien inkl. ZXing und Startliste) wird bei der Installation vorab gespeichert. Die Texterkennung wird nur bei Bedarf geladen und dann gespeichert.
- Version = Inhalts-Hash. Eine neue Version wartet, bis der Nutzer auf „Aktualisieren“ tippt.
- Navigation führt immer zu `index.html`, weil die App mit Hash-Routing arbeitet und deshalb auf GitHub Pages ohne Weiterleitungsregeln auskommt.
- TMDB-Bilder werden zuerst aus dem Cache geladen (CORS, keine undurchsichtigen Antworten).
- API-Aufrufe gehen immer übers Netzwerk und werden nicht im Service Worker zwischengespeichert. Die Daten speichert die App selbst in IndexedDB.

## Bekannte Einschränkungen

- **Nur echt mit deinen Schlüsseln getestet:**
  - Der TMDB/OMDb-Abgleich wurde mit simulierten Antworten auf Basis der dokumentierten API-Formate getestet. Die Arbeitsumgebung hatte keinen Zugang zu den echten Diensten.
  - Der Barcode-Scanner mit echter Kamera lässt sich erst auf dem Gerät prüfen.
- **TMDB-Logo:** Die Nutzungsbedingungen verlangen eine Quellenangabe. Der Hinweistext steht in der App unter „Über CINEVAULT“. Das offizielle Logo kann von <https://www.themoviedb.org/about/logos-attribution> ergänzt werden, es war in der Arbeitsumgebung nicht abrufbar.
- **Englische Oberfläche:** Ist noch nicht umgesetzt. Die Texte stehen direkt in den Ansichten, eine Auslagerung in `i18n` wäre der nächste Schritt.
- **Synchronisation:** Es gibt keine automatische Synchronisation zwischen Geräten, nur Backup in iCloud Drive und Wiederherstellen. Eine kostenlose, verlässliche und datenschutzgerechte Synchronisation ohne eigenen Server ist nicht umsetzbar, ohne eine zusätzliche Registrierung einzuführen.
- **Getrennter Speicher auf iOS:** iOS trennt den Speicher von Safari-Tab und Home-Bildschirm-App.
