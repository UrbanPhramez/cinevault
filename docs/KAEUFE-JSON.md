# CINEVAULT – Format der Kaufdatei (JSON)

Mit einer Kaufdatei trägst du Käufe aus Rechnungen in CINEVAULT ein: **Mehr → Daten → Käufe importieren** oder **+ → Käufe importieren** (am Computer die Datei einfach ins Fenster ziehen). Vor dem Übernehmen zeigt eine Vorschau jede Zuordnung; nichts wird ohne Bestätigung geändert. Vorher legt CINEVAULT eine Sicherheitskopie an.

```json
{
  "app": "CINEVAULT",
  "kind": "purchases",
  "format": 1,
  "source": "Rechnung medimops 264406602",
  "purchases": [
    {
      "id": "medimops-264406602-2",
      "shop": "medimops",
      "orderNumber": "264406602",
      "orderDate": "2026-07-26",
      "invoiceNumber": "DE-2026-2-003754639",
      "invoiceDate": "2026-07-27",
      "price": 8.49,
      "condition": "gebraucht",
      "format": "bluray",
      "edition": "25 Jahre Edition",
      "title": "Dirty Dancing",
      "year": 1987,
      "originalTitle": "Dirty Dancing"
    },
    {
      "id": "medimops-264406602-1",
      "price": 5.49, "format": "bluray", "orderDate": "2026-07-26", "shop": "medimops",
      "boxTitle": "Die ultimative Bourne Collection", "discs": 3,
      "items": [
        { "title": "Die Bourne Identität", "year": 2002 },
        { "title": "Die Bourne Verschwörung", "year": 2004 },
        { "title": "Das Bourne Ultimatum", "year": 2007 }
      ]
    }
  ]
}
```

| Feld | Bedeutung |
|---|---|
| `id` | Feste Kennung des Kaufs. Damit erkennt CINEVAULT beim erneuten Einlesen, was schon übernommen wurde. |
| `shop`, `orderNumber`, `invoiceNumber`, `invoiceDate`, `condition`, `note` | Landen im Exemplar (Händler + Notiz). |
| `orderDate` | Kaufdatum (JJJJ-MM-TT). |
| `price` | Preis in Euro (Zahl). |
| `format` | `uhd`, `bluray` oder `dvd`. |
| `edition`, `types`, `discs`, `ean` | Edition (z. B. „Steelbook“), Merkmale (`steelbook`, `mediabook` …), Anzahl Discs, Barcode. Vorhandene Angaben werden nicht überschrieben. |
| `title`, `year`, `originalTitle`, `type`, `seasons` | Ein Titel (`type`: `movie` oder `series`; `seasons` z. B. `[1,2,3]`). Optional `tmdbId`/`tmdbType`/`imdbId` für eine eindeutige Zuordnung. |
| `items` + `boxTitle` | Box mit mehreren Titeln → wird als Boxset angelegt; vorhandene Einzel-Editionen im selben Format wandern hinein. |
| `confirm: "ask"` | Zeile ist in der Vorschau nicht vorab angehakt (z. B. Titel, die nicht in der Sammlung standen). |

Erneutes Einlesen: Schon übernommene Käufe (gleiche `id`) werden übersprungen. Bringt die Datei aber neue Angaben mit (z. B. eine nachrecherchierte `ean`, `edition`, `discs`, `types` oder `note`), trägt CINEVAULT nur die noch leeren Felder nach („Wird nachgetragen“); nichts Vorhandenes wird überschrieben.

Zuordnung: zuerst TMDB-/IMDb-ID, dann Titel bzw. Originaltitel mit Jahr (±1), sonst die Suche. Wurde ein Titel mehrfach gekauft, bekommt die vorhandene Edition den jüngsten Kauf; ältere werden als „Zweites Exemplar?“ angeboten. Unbekannte Titel werden neu angelegt (mit TMDB-Schlüssel samt Cover und Daten).
