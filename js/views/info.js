// Informationen: Version, Quellen, Lizenzen, Datenschutz, Installation, Offline-Status
import { html, render as paint } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar } from '../ui/components.js';
import { APP_VERSION } from '../core/util.js';
import { DB_VERSION } from '../core/db.js';

export function render(root) {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const sw = 'serviceWorker' in navigator && !!navigator.serviceWorker.controller;
  paint(root, html`
    ${topbar({ title: 'Über CINEVAULT', back: true })}
    <div style="display:flex;flex-direction:column;align-items:center;text-align:center;padding:10px 0 8px">
      <img src="icons/apple-touch-icon-180.png" alt="CINEVAULT-App-Icon" width="96" height="96" style="border-radius:22px;box-shadow:var(--shadow)">
      <div class="wordmark" style="font-size:20px;margin-top:18px">Cinevault</div>
      <div class="t-label" style="margin-top:8px;letter-spacing:.3em">Personal Movie Archive</div>
      <div class="t-caption" style="margin-top:10px">Version ${APP_VERSION} · Datenbankschema ${DB_VERSION}</div>
    </div>

    <div class="group-title t-label">Status</div>
    <div class="group">
      <div class="cell cell--plain"><span class="cell__main cell__title">Verbindung</span><span class="cell__value">${navigator.onLine ? 'Online' : 'Offline'}</span></div>
      <div class="cell cell--plain"><span class="cell__main cell__title">Offline-Modus</span><span class="cell__value">${sw ? 'Aktiv' : 'Nach dem nächsten Start aktiv'}</span></div>
      <div class="cell cell--plain"><span class="cell__main cell__title">Als App installiert</span><span class="cell__value">${standalone ? 'Ja' : 'Nein'}</span></div>
    </div>

    <div class="group-title t-label">Auf dem iPhone installieren</div>
    <div class="panel"><ol style="list-style:decimal;padding-left:20px;line-height:1.7;font-size:14.5px">
      <li>CINEVAULT in <strong style="display:inline">Safari</strong> öffnen.</li>
      <li>Auf das Teilen-Symbol ${icon('share', 16)} tippen.</li>
      <li>„Zum Home-Bildschirm“ wählen und „Hinzufügen“ bestätigen.</li>
      <li>CINEVAULT ab jetzt über das Icon starten – ohne Browserleiste und offline nutzbar.</li>
    </ol><p class="hint" style="margin-top:8px">Die installierte App hat in iOS einen eigenen Datenspeicher. Daten aus dem Safari-Tab werden nicht automatisch übernommen – nutze bei Bedarf Backup und Wiederherstellen.</p></div>

    <div class="group-title t-label">Quellenangaben</div>
    <div class="panel legal">
      <p><strong style="color:var(--text)">The Movie Database (TMDB)</strong> – Filmdaten, Personen, Bilder, Filmreihen, Serien und Trailer-Verweise. This product uses the TMDB API but is not endorsed or certified by TMDB. <a class="link" href="https://www.themoviedb.org/" target="_blank" rel="noopener">themoviedb.org</a></p>
      <p><strong style="color:var(--text)">OMDb API</strong> – IMDb-Bewertungen und Stimmenzahlen. <a class="link" href="https://www.omdbapi.com/" target="_blank" rel="noopener">omdbapi.com</a>. IMDb ist eine Marke von IMDb.com, Inc.; CINEVAULT ist nicht mit IMDb verbunden.</p>
      <p><strong style="color:var(--text)">YouTube</strong> – Trailer werden ausschließlich als externer Link geöffnet.</p>
    </div>

    <div class="group-title t-label">Lizenzen</div>
    <div class="panel legal">
      <p><strong style="color:var(--text)">ZXing („Zebra Crossing“) für JavaScript</strong> · Apache License 2.0 – lokale Barcode-Erkennung. Lizenztext: <a class="link" href="vendor/ZXING-LICENSE.txt" target="_blank">vendor/ZXING-LICENSE.txt</a></p>
      <p><strong style="color:var(--text)">Tesseract.js / Tesseract</strong> · Apache License 2.0 – lokale Texterkennung für Cover-Fotos, deutsche Sprachdaten (tessdata). Lizenztexte: <a class="link" href="vendor/ocr/TESSERACT-LICENSE.txt" target="_blank">vendor/ocr/</a></p>
      <p>CINEVAULT selbst verwendet keine weiteren externen Bibliotheken, Frameworks oder Schriftarten.</p>
      <p>App-Icon: vom Eigentümer bereitgestelltes CINEVAULT-Motiv.</p>
    </div>

    <div class="group-title t-label">Datenschutz</div>
    <div class="panel legal">
      <p>Alle Sammlungsdaten werden ausschließlich lokal auf diesem Gerät (IndexedDB) gespeichert. Es gibt keine Registrierung, keine Werbung, kein Tracking und keinen eigenen Server.</p>
      <p>Nur wenn du Online-Funktionen nutzt, werden Anfragen direkt von deinem Gerät an TMDB (api.themoviedb.org, image.tmdb.org) bzw. OMDb (omdbapi.com) gesendet – mit Suchbegriff, Film-IDs und deinem API-Schlüssel. Externe Links (IMDb, YouTube, Shops, Websuche) öffnen sich im Browser. Der Knopf „ChatGPT fragen“ öffnet den gewählten KI-Dienst mit einer Frage, die Titel, Jahr, Regie und Format enthält; CINEVAULT selbst sendet dabei nichts, es gelten die Datenschutzbestimmungen des Dienstes. Ist der Abgleich eingerichtet, speichert CINEVAULT deine Sammlung (ohne API-Schlüssel und Zugangsschlüssel) als Datei in deinem privaten GitHub-Repository; es gelten die Datenschutzbestimmungen von GitHub.</p>
      <p>API-Schlüssel liegen unverschlüsselt im lokalen Speicher dieser App. In einer rein clientseitigen Web-App lassen sie sich nicht vollständig vor dem Nutzer des Geräts schützen. Sie stehen nie im Quellcode und sind standardmäßig nicht in Backups enthalten.</p>
    </div>
    <p class="legal" style="text-align:center;margin-top:26px">Privates, nicht kommerzielles Projekt.<br>Meine Sammlung. Meine Filme. Mein Kino.</p>
  `);
}
