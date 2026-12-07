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

**Updates einspielen:** Im Repository auf **Add file → Upload files** gehen, den *Inhalt* des neuen Ordners `cinevault` hineinziehen und **Commit changes** klicken. Vorhandene Dateien werden dabei ersetzt, neue kommen hinzu. GitHub nimmt im Browser höchstens **100 Dateien** auf einmal an. Ist das Paket größer, lädst du es in zwei Durchgängen hoch, z. B. zuerst alles außer `icons` und danach den Ordner `icons`. Den Ordner `icons` kannst du ganz weglassen, wenn er sich seit dem letzten Update nicht geändert hat. Die App erkennt neue Versionen selbst und zeigt „Neue Version verfügbar – Aktualisieren“. Deine Daten bleiben dabei erhalten.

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

## 6. Neu in Version 1.1

### Wunschliste teilen
Gehe zu **Wünsche → Teilen-Symbol oben rechts**. Optional trägst du deinen Namen ein und wählst aus, ob 4K-Upgrades und bereits Bestelltes mitgeschickt werden.
- **Als Link teilen**: Der Empfänger sieht eine schön gestaltete Nur-Lese-Seite mit Covern und Shop-Knöpfen.
  - Er braucht kein Konto und sieht nichts von deiner übrigen Sammlung.
  - Die Wunschliste steckt komprimiert im Link selbst, es wird nichts hochgeladen.
  - Der Link zeigt den Stand beim Teilen. Nach Änderungen teilst du einfach erneut.
- **Als Text teilen**: eine nummerierte Liste mit Format, Edition und Priorität für iMessage oder WhatsApp, optional mit allen Shop-Links.
- **Als CSV-Datei**: für Tabellenkalkulationen.

### Shop-Links
Jeder Wunsch hat Knöpfe für **medimops, Amazon, MediaMarkt und Saturn**.
- Sie öffnen die Suche des Shops nach Titel, Format, Staffeln und Editionswunsch, z. B. „Interstellar 4K UHD Steelbook“.
- Für eine bestimmte Edition trägst du im Wunsch einen **eigenen Produktlink** ein. Er erscheint dann als goldener Knopf „Mein Link“.
- Live-Preise gibt es nicht: Keiner dieser Shops bietet dafür eine kostenlose, erlaubte Schnittstelle.
- Ändert ein Shop sein Adressformat, passt du es unter **Einstellungen → Shops für die Wunschliste** an. Dort lassen sich einzelne Shops auch ausblenden.

### Für dich (Geschmacksprofil und Vorschläge)
Zu finden unter **Übersicht → Für dich** oder **Mehr → Für dich**.
- **Profil:** Es wird lokal aus deinem Bestand berechnet. Eigene Bewertungen, Favoriten, „Erneut ansehen“ und Sichtungen zählen stärker. Schwach bewertete Filme gelten als Abneigung.
- **Neue Vorschläge:** Mit TMDB-Schlüssel tippst du auf **Vorschläge laden**.
  - Das kostet etwa 25 Anfragen, die nur auf deinen Wunsch gestellt werden.
  - Jeder Vorschlag nennt seinen Grund, z. B. „Weil du „Gladiator“ magst · Musik: Hans Zimmer · Drama & Historie“.
  - Mit Herz kommt er auf die Wunschliste, mit „Besitze ich“ in die Sammlung, mit ✕ wird er nie wieder vorgeschlagen.

### Wikipedia und Besetzung
- **Filmdetail:** Unter „Links & Trailer“ führt **Wikipedia** direkt zum deutschen Artikel, sonst zum englischen. Mit **Besetzung & Stab** siehst du alle Mitwirkenden, jeweils mit Wikipedia-Knopf: Regie, Filmmusik, Drehbuch, Produktion, Kamera, Schnitt und die komplette Besetzung.
- **Personenprofile:** Auch hier gibt es einen Wikipedia-Knopf.
- **Wie genau der Link ist:** Er ist exakt, sobald TMDB die Wikidata-Kennung geliefert hat. Bei Filmen geschieht das beim Metadatenabgleich, bei Personen beim ersten Öffnen ihres Profils. Davor öffnet sich die Wikipedia-Suche mit dem Namen.
- **Bereits abgeglichene Filme:** Sie erhalten die Kennung beim nächsten **Metadaten aktualisieren**.

## 7. Neu in Version 1.2

### Erfasste Filme bearbeiten: per Cover-Foto oder Barcode
Du erreichst die Funktion auf drei Wegen: **Plus → Erfassten Film bearbeiten**, das **Kamera-Symbol** oben in der Sammlung oder auf der Filmseite.
- **Cover-Foto:** Fotografiere das Cover oder wähle ein Foto aus.
  - Der Titel wird direkt auf dem iPhone erkannt; es wird nichts hochgeladen.
  - Danach zeigt die App passende Titel aus deiner Sammlung. Ein Tipp öffnet die Edition zum Bearbeiten.
  - Auf Wunsch wird das Foto gleich als eigenes Coverfoto der Edition gespeichert.
  - Beim ersten Mal lädt die App die Texterkennung (ca. 5 MB), danach funktioniert sie auch offline.
  - Stark gestaltete Schriftzüge erkennt sie nicht immer. Dann korrigierst du den Text im Suchfeld kurz.
- **Barcode:**
  - Ist die EAN bereits gespeichert, öffnet sich sofort die passende Edition.
  - Ist sie unbekannt, ordnest du sie einem erfassten Film zu. Danach öffnet sich die Edition zum Ergänzen.
- **Titel:** klassisch über die Suche.

### Gesehen
- Ein Tipp auf **Ungesehen/Gesehen** auf der Filmseite genügt.
- Wer möchte, tippt im Hinweis auf **Wann?** und wählt Monat und Jahr. Beides ist optional.
- Unter „Sichtungen“ lassen sich weitere Sichtungen ergänzen.

### Vorhandenen Film in anderem Format wünschen
Besitzt du einen Film auf Blu-ray und möchtest ihn in 4K, geht das auf zwei Wegen:
- Auf der Filmseite über **Wunschliste**.
- Über **Plus → Titel suchen**. Dann erscheint „Als Wunsch in anderem Format (z. B. 4K UHD)“.

Der Film bleibt einmal gespeichert. Die Blu-ray bleibt im Bestand, und der Wunsch zeigt „bereits vorhanden: Blu-ray“. Beim Kauf ergänzt du die 4K-Edition, und die App fragt, ob die Blu-ray bleibt.

### Suchfelder
Die Suchfelder in der Sammlung und beim Hinzufügen haben ein **✕**. Damit löschst du den vorherigen Suchbegriff mit einem Tipp.

## 8. Neu in Version 1.3

### „ChatGPT fragen“: Blu-ray oder 4K?
Bei jedem Wunsch, im Wunsch-Editor und auf jeder Filmseite gibt es den goldenen Knopf **ChatGPT fragen** (✦).
- Er öffnet ChatGPT mit einer fertigen Frage: Welche Fassungen gibt es in Deutschland (DVD, Blu-ray, 4K UHD, Steelbook, Mediabook)? Wie wird die 4K-Fassung bewertet (echtes 4K oder hochskaliert, HDR, deutscher Ton)? Lohnt sich 4K oder ist die Blu-ray besser? Am Ende steht eine Empfehlung mit Quellen.
- Ist die ChatGPT-App installiert, öffnet iOS meist die App, sonst chatgpt.com in Safari.
- Steht die Frage nur im Eingabefeld, tippe auf Senden. Erscheint sie gar nicht, ist sie bereits kopiert: ins Feld tippen, **Einfügen**, senden.
- Im Wunsch-Editor übernimmt die Frage das gerade gewählte Format.
- Die Empfehlung kannst du im Feld **Notizen** des Wunsches festhalten.
- Unter **Einstellungen → KI-Beratung** lässt sich statt ChatGPT auch Claude oder Perplexity wählen.

Den Knopf gibt es auch hier:
- **Wünsche → + → Titel suchen:** unter jedem Treffer (z. B. „Der Wüstenplanet“ 1984 und „Dune“ 2021).
- **Im Formular „Auf die Wunschliste“** nach Antippen eines Treffers. Die Frage übernimmt das gewählte Format.
- **Wünsche → + → Barcode scannen:** Ist die Nummer unbekannt, fragt „KI fragen: Welche Fassung ist das?“, was sich hinter der EAN verbirgt und ob sie sich lohnt.

**EAN:** Die KI soll zur empfohlenen Fassung die EAN (Barcode-Nummer) nennen, aber nur, wenn sie in einer Quelle steht. Trag sie beim Wunsch ins Feld **EAN der gewünschten Fassung** ein. Scannst du im Laden genau diese Fassung, zeigt CINEVAULT „steht auf deiner Wunschliste“. Beim Kauf wird die EAN in die Edition übernommen. Prüfe die Nummer auf der Hülle – CINEVAULT prüft nur die Prüfziffer.

Wichtig: Die Antwort stammt von der KI und kann falsch sein. Prüfe die genannten Quellen (z. B. bluray-disc.de), bevor du kaufst.

### Filmografie und Filmwissen zum Durchklicken
- Tippe auf einer Filmseite auf einen Namen (Regie, Filmmusik, Besetzung …). Die Personenseite zeigt Biografie, Daten und die **Filmografie**.
- Oben wählst du die Funktion: **Regie**, **Filmmusik**, **Drehbuch**, **Schauspiel**, **Produktion** … Kommst du über „Regie“, ist Regie schon ausgewählt. Darunter **Filme** oder **Serien**.
- Die Liste zeigt alle Titel, die bei TMDB für diese Funktion erfasst sind. Auftritte „als er selbst“ in Dokus zählen nicht als Rolle.
- Jeder Titel ist antippbar. Filme aus deiner Sammlung öffnen deine Filmseite. Andere Filme öffnen eine Filmseite mit Handlung, Stab, Besetzung, Trailer, Wikipedia, KI-Knopf und **Auf die Wunschliste**. Deren Namen führen wieder zu Personen – so klickst du dich von Spielberg zu „E.T.“ und von dort zu John Williams.
- Dafür ist Internet und der TMDB-Schlüssel nötig. Gespeichert wird ein fremder Film erst, wenn du ihn hinzufügst.

## 9. Neu in Version 1.3.1

### Barcode: fotografieren statt live scannen
- **+ → Barcode → Barcode fotografieren** öffnet die normale iPhone-Kamera. Den Barcode nah, gerade und scharf fotografieren und auf „Foto verwenden“ tippen. CINEVAULT liest die Nummer aus dem Foto, lokal auf dem iPhone.
- Dafür fragt die App nicht nach der Kamera-Erlaubnis, weil die iPhone-Kamera selbst das Foto macht.
- **Stattdessen live scannen** gibt es weiterhin. Dort fragt iOS bei Apps auf dem Home-Bildschirm leider nach jedem Seitenwechsel erneut nach der Erlaubnis; das ist ein bekannter Fehler von iOS, den CINEVAULT nicht abstellen kann.
- Wird nichts erkannt: näher heran, ohne Spiegelung der Folie, oder die 13-stellige Nummer unter dem Barcode eintippen.

**Warum ein Scan „keinen Film“ findet:** Deine Filme kamen aus der Textliste und haben noch keine EAN. Beim ersten Scan einer Hülle erscheint deshalb „Diese EAN ist noch keinem Film zugeordnet“. Tippe dort unter **Mit vorhandenem Film verknüpfen** den Titel und wähle den Film. Ab dann erkennt CINEVAULT diese Hülle bei jedem Scan sofort.

### Suche in der Sammlung
Beim Tippen steht der passendste Titel jetzt oben (z. B. „Gl“ → Gladiator). Unscharfe Nebentreffer werden ausgeblendet, sobald es klare Treffer gibt. Während einer Suche steht in der Leiste „Relevanz“; ohne Suchtext gilt wieder deine Sortierung.

## 10. Neu in Version 1.4

### Barcode-Nummer suchen und zuordnen
- Du kannst die 13-stellige Nummer in **jede Suche** eintippen: Sammlung, Suche oder **+ → Online**. Kennt CINEVAULT die Nummer, öffnet sich der Titel bzw. das Boxset.
- Ist sie unbekannt, erscheint **„Produkt finden“**:
  1. **Was ist das?** – medimops, Amazon, MediaMarkt, Saturn oder Google öffnen sich direkt mit der Nummer. Dort siehst du den Titel (z. B. „X-Men Trilogie“). Oder frag die KI.
  2. **Titel auswählen** – tipp den Titel ein. Du siehst Treffer aus deiner Sammlung (EAN zuordnen) und von TMDB, auch **Filmreihen**.
- **Trilogien und Boxen:** Wähle die Filmreihe (z. B. „X-Men Filmreihe“), kreuze die Teile an, die in der Box sind, gib dem Boxset einen Namen und sichere. Filme, die du schon einzeln im selben Format hast, wandern ins Boxset – nichts wird doppelt gezählt.
- Ab dann findet jeder Scan dieser Nummer das Boxset sofort.

Warum CINEVAULT die Nummer nicht selbst bei medimops oder Amazon nachschlägt: Beide bieten dafür keine freie Schnittstelle, und kostenlose Produktdatenbanken kennen deutsche Film-Barcodes kaum. Ein eigener Server wäre nötig – das widerspricht „keine Kosten“.

### Bewertung und „gesehen“
Beim Update auf 1.4 wurden alle Titel, die in deiner Sammlung sind, einmalig als **gesehen** markiert und mit **8/10** bewertet. Bewertungen, die du schon selbst vergeben hattest, blieben erhalten. Neue Titel bekommen das nicht automatisch.

## 11. Neu in Version 1.4.1

### Eigene Coverfotos
Ein Foto, das du bei einer Edition hinterlegst (Film → Edition bearbeiten → Foto aufnehmen / wählen), ist jetzt das Cover des Films – in der Sammlung, in Listen und oben auf der Filmseite. Unter **Einstellungen → Coverbild** kannst du stattdessen das TMDB-Poster bevorzugen.

### Wunschliste
Alle Wünsche stehen sofort als Liste da. Oben rechts wählst du die Ansicht: Cover-Raster, kompakte Liste oder Liste mit Details (dort auch „bestellt“ und „erhalten“). Links tippst du auf „Sortiert: …“ für Priorität, Titel, Jahr, zuletzt hinzugefügt oder Format. Die Wahl bleibt gespeichert.

### CINEVAULT am Computer
Öffne https://urbanphramez.github.io/cinevault/ im Browser am Mac oder PC – dort gibt es eine große Ansicht mit Seitenleiste, und Tippen geht mit Tastatur viel schneller.
Wichtig: Jedes Gerät hat seine eigenen Daten. So überträgst du sie:
1. Am iPhone: **Mehr → Daten → Backup erstellen** und die Datei per AirDrop, iCloud Drive oder Mail an den Computer schicken.
2. Am Computer: **Mehr → Daten → Backup einlesen → Zusammenführen**. Ebenso den TMDB-Schlüssel einmal in den Einstellungen eintragen.
3. Am Computer erfassen, dann umgekehrt ein Backup zum iPhone schicken und dort zusammenführen.
Beim Zusammenführen gewinnt die jeweils neuere Änderung; eigene Coverfotos werden mit übertragen. Seit Version 1.4.2 wird auch **Löschen** übertragen: Was du auf einem Gerät löschst, verschwindet beim Zusammenführen auch auf dem anderen. Ausnahme: Hast du den Eintrag dort danach noch geändert, bleibt er erhalten. Ein älteres Backup bringt Gelöschtes nicht zurück.

**Beim allerersten Übertragen auf den Computer:** Der Computer legt beim ersten Start die Filmliste selbst an. Tippst du auf „Zusammenführen“, erkennt CINEVAULT das und bietet „Durch Backup ersetzen“ an – bitte bestätigen, sonst stünde jeder Film doppelt da. Danach klappt das Zusammenführen in beide Richtungen.

Hinweis: Löschungen von vor Version 1.4.2 sind nicht vermerkt und werden nicht übertragen.

## 12. Cover am Computer (Version 1.4.3)
Ein neuer Computer startet mit der Filmliste **ohne Cover** – die Bilder kommen von TMDB. Zwei Wege:
- **TMDB-Schlüssel eintragen:** Mehr → Einstellungen → TMDB. Sobald du den Schlüssel einfügst, prüft CINEVAULT ihn und lädt Cover und Filmdaten automatisch (bei 128 Filmen einige Minuten; die App bleibt nutzbar).
- **Oder Backup vom iPhone übernehmen** (Mehr → Daten → Backup einlesen → „Durch Backup ersetzen“). Dann kommen alle Cover, eigenen Fotos und Änderungen vom iPhone mit.

## 13. Bewertungen von IMDb, Rotten Tomatoes und Metacritic (Version 1.5)
1. Kostenlosen OMDb-Schlüssel besorgen (omdbapi.com → „FREE“, Link in der E-Mail bestätigen).
2. **Mehr → Einstellungen → OMDb** den Schlüssel einfügen. CINEVAULT prüft ihn sofort und lädt dann die Bewertungen für alle Filme mit IMDb-ID – zuerst deine Sammlung, dann die Wünsche.
3. Auf jeder Filmseite stehen oben **IMDb**, **RT** (Rotten Tomatoes, in Prozent) und **MC** (Metacritic, 0–100), weiter unten mit Stimmenzahl und Datum.
4. In der Sammlung kannst du nach IMDb-Bewertung, Anzahl der IMDb-Stimmen, Rotten Tomatoes oder Metacritic sortieren.

Gut zu wissen:
- Die Zuordnung läuft über die IMDb-ID, die CINEVAULT von TMDB bekommt. Filme ohne TMDB-Verknüpfung erhalten deshalb keine Bewertungen.
- Werte werden gespeichert und erst nach 30 Tagen neu abgefragt. Pro Film genügt eine Anfrage für alle drei Werte.
- Der kostenlose Schlüssel erlaubt 1.000 Anfragen am Tag; CINEVAULT hört vorsichtshalber bei 900 auf (einstellbar) und macht am nächsten Tag weiter.
- Nicht jeder Titel hat alle drei Werte – vor allem Serien und deutsche Filme haben oft keinen Rotten-Tomatoes- oder Metacritic-Wert. Dann steht dort „–“.
- Der Schlüssel bleibt nur auf deinem Gerät. Am Computer trägst du ihn dort noch einmal ein.

## 14. Käufe aus Rechnungen übernehmen (Version 1.6)
1. Schick Claude deine Rechnungen (PDF) – du bekommst eine Datei `cinevault-kaeufe-….json` zurück.
2. In CINEVAULT: **+ → Käufe importieren** oder **Mehr → Daten → Käufe importieren (JSON)** → **Datei wählen**. Am Computer kannst du die Datei auch einfach ins CINEVAULT-Fenster ziehen. Am iPhone liegt sie nach dem Sichern in der Dateien-App.
3. Die Vorschau zeigt jeden Kauf mit Zuordnung: **Wird ergänzt** (Kaufdatum, Preis, Händler, Edition), **Neues Boxset**, **Neu in der Sammlung**, **Zweites Exemplar?**. Nicht angehakt sind Titel, die nicht in deiner Liste standen, und ältere Doppelkäufe – hake sie an, wenn sie dazugehören.
4. **Übernehmen** tippen. Vorher legt CINEVAULT automatisch eine Sicherheitskopie an (Daten → Sicherheitskopien).

Dieselbe Datei nochmal einzulesen schadet nicht – bereits Übernommenes wird erkannt und übersprungen. Das Dateiformat steht in `docs/KAEUFE-JSON.md`.

## 15. Automatischer Abgleich iPhone ↔ Computer (Version 1.7)
Einmal einrichten, danach gleichen iPhone und Computer selbstständig ab – beim Öffnen der App, beim Zurückkehren und kurz nach jeder Änderung. Käufe, eigene Fotos, Bewertungen und Löschungen werden übertragen.

1. **Privates Repository anlegen:** github.com/new → Name z. B. `cinevault-daten` → **Private** → Create repository.
2. **Zugangsschlüssel erstellen:** github.com → Profilbild → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
   - Name: CINEVAULT, Ablauf z. B. 1 Jahr
   - Repository access: **Only select repositories** → `cinevault-daten`
   - Permissions → Repository permissions → **Contents: Read and write**
   - Generate token → Token kopieren (beginnt mit `github_pat_`).
3. **Zuerst auf dem Gerät mit dem vollständigsten Stand** (z. B. iPhone): Mehr → Einstellungen → **Abgleich iPhone ↔ Computer** → Repository `UrbanPhramez/cinevault-daten` und Token eintragen → **Verbinden & abgleichen**.
4. **Dann auf dem anderen Gerät** dasselbe eintragen. Hat es eine eigene Startliste, fragt CINEVAULT „Stand von GitHub übernehmen?“ → **Übernehmen**.

Gut zu wissen:
- Der Token bleibt nur auf dem jeweiligen Gerät und steht nie in Backups oder in der Datei auf GitHub. Läuft er ab, meldet CINEVAULT das – dann neuen Token eintragen.
- Ändern beide Geräte gleichzeitig etwas, werden beide Änderungen zusammengeführt; bei demselben Eintrag gewinnt die jüngere Änderung.
- Im Repository siehst du unter „Commits“ jeden Abgleich und kannst alte Stände wiederherstellen.
- Ohne Internet arbeitet CINEVAULT normal weiter und gleicht ab, sobald wieder Verbindung besteht.

## 16. Ansicht „Käufe“ (Version 1.7)
Sammlung → oben rechts das **Einkaufswagen-Symbol**: alle Käufe nach Monat, mit Datum, Händler, Edition, Preis, Bestell- und Rechnungsnummer, dazu Gesamtsumme, Durchschnitt und Monatssummen. Suchfeld und Filter wirken mit (z. B. nur 4K oder nur „Bourne“). Auf jeder Filmseite steht der Kauf als hervorgehobener Block unter „Meine Edition“.
