# FitnessKind Together Coding (`FitnessKindTogetherCoding`)

> **Letzter GitHub-Upload:** Zuletzt am **17. Dezember 2026 um 22:05 Uhr (MEZ)** auf GitHub (`origin/main`) hochgeladen – **Goal erreicht:** **Offene Coding-Nutzer-Anfragen verschwinden nach Akzeptieren/Sperren sofort + automatischer „App aktualisieren“-Button (Live-Renderer-Update ohne Neuinstallation & automatischer Installer-Download)** umgesetzt und verifiziert.

> **Automatisierter Monitoring- & WhatsApp-Reminder (10-Minuten-Intervall):**
> Dieses README sowie die READMEs von [`FitnessKindV6`](https://github.com/erikgoersch0401-design/FitnessKindV6), [`WebToolFK`](https://github.com/erikgoersch0401-design/WebToolFK), [`WebToolFKWindowsApp`](https://github.com/erikgoersch0401-design/WebToolFKWindowsApp) und [`WebAppFKWindowsApp`](https://github.com/erikgoersch0401-design/WebAppFKWindowsApp) werden alle **10 Minuten** ueber GitHub ausgelesen.

Zentrale **Browser- und native Windows-Desktop-Anwendung (Electron)** zum sicheren Herunterladen, Aktualisieren, Sichern und Verteilen aller 5 FitnessKind-Tools mit isolierter **Coding-Nutzer-Verwaltung**.

## So startest du es

### Variante A – Windows-Desktop-App (empfohlen)
1. **Windows-Setup installieren (empfohlen):** `FitnessKind-Together-Coding-Setup-1.0.0.exe` ausfuehren – legt Desktop- und Startmenue-Verknuepfung an und startet danach sofort ohne CMD-Wartezeit.
2. **Automatisch aktuell halten:** Direkt oben rechts in der App auf **„App aktualisieren“** klicken (UI-Updates laden in ~2 Sekunden live ohne Neuinstallation; Kern-Updates laden und starten das neue Setup automatisch).
3. **Direkt starten:** Doppelklick auf **`Start-Together-Coding.cmd`** (startet sofort die installierte `.exe`, falls vorhanden).

### Variante B – Direkt im Browser
1. Im Projektordner `npm run serve:web` ausfuehren und `http://127.0.0.1:4179` im Browser oeffnen (oder `renderer/index.html` direkt starten).
2. Beim Erststart entweder als **Coding-Nutzer** registrieren (wartet auf Admin-Freischaltung) oder als **Studio-Admin** anmelden.

## Funktionsumfang & Sicherheitsregeln
- **Alle 5 FitnessKind-Tools zentral:** `FitnessKindV6` (`master`), `WebToolFK` (`master`), `WebToolFKWindowsApp` (`main`), `WebAppFKWindowsApp` (`main`), `FitnessKindTogetherCoding` (`main`) – liest README-Stand, Quelle und `Goal erreicht`-Zeitstempel.
- **Sichere Updates mit Pflicht-Backup:** Prueft vor jedem Update `git status`, warnt bei ungesicherten lokalen Aenderungen, legt automatisch ein asynchrones Backup unter `backups/` an und zeigt klare Neustart-Hinweise (Mail-Dienst, App neu bauen, `Strg+F5`).
- **Ausdrueckliche PC-Suche (Opt-in):** Durchsucht niemals heimlich den PC – sucht erst nach ausdruecklicher Freigabe ausschliesslich in vom Nutzer gewaehlten Ordnern nach Android Studio, Git, Node.js und lokalen Projektordnern. Jeder Pfad bleibt manuell bearbeitbar.
- **Connection-Tool (GitHub & Firebase Cloud):** Offizieller GitHub-Login (`gh auth login --web` / OAuth Device Flow – **kein GitHub-Passwort gespeichert**); lokale Firebase-Cloud-Konfiguration in `%APPDATA%\FitnessKind Together Coding\cloud-config.local.json` (schreibbar auch in installierter `.exe`, niemals im Repo).
- **Zentraler Paket-Speicher:** Lokaler Paket-Ordner (sofort bereit im Desktop-Modus) sowie vorbereitete Konnektoren fuer **Google Drive** und **Outlook / OneDrive** *(bereit, Live-Verbindung braucht Einrichtung)*.
- **Isolierte Coding-Nutzer & Admin-Rechte:** Strenge Passwort-Regel (`>= 6 Zeichen`, Gross-/Kleinbuchstabe, Zahl oder Sonderzeichen, Wiederholung, normales Augen-Symbol), getrennte Ansicht fuer **Offene Freischaltungs-Anfragen** (verschwinden nach Akzeptieren/Sperren sofort inkl. Live-Zaehler) vs. **Bearbeitete Coding-Nutzer**, unveraenderliches Audit-Protokoll (`together_coding_audit`) und **null Zugriff** auf Kunden-, Ticket-, Finanz- oder Studiomanager-Daten.

## Update-Log
- [x] **17.12.2026 19:45 Uhr MEZ – Goal erreicht:** Neues Repository `FitnessKindTogetherCoding` (Browser + Windows Electron App) vollstaendig aufgebaut. Synchron ueber alle 5 Repositories. **Goal erreicht.**
- [x] **17.12.2026 21:55 Uhr MEZ – Goal erreicht (Start & Klick-Delay behoben):** Single-Instance-Lock, `ready-to-show`, parallele Repo-/GitHub-Pruefung, `windowsHide: true`, asynchrones Backup/PC-Scan, sofortige Event-Bindung & Event-Delegation, schreibbare Cloud-Config in `userData`. **Goal erreicht.**
- [x] **17.12.2026 22:05 Uhr MEZ – Goal erreicht (Offene Anfragen & In-App Auto-Updater):**
  - **Offene Freischaltungs-Anfragen sauber getrennt:** Sobald ein Admin einen Coding-Nutzer akzeptiert (`active`) oder sperrt (`blocked`), verschwindet die Anfrage sofort aus den offenen Anfragen (`#tcAdminPendingWrap`), der rote Tab-Zaehler (`#tcAdminPendingBadge`) aktualisiert sich live, und der Nutzer wandert in die untere Verwaltungsliste samt Audit-Log-Eintrag.
  - **Automatischer Aktualisierungs-Button (`App aktualisieren`):** Oben rechts in der Leiste mit automatischer Hintergrund-Pruefung beim Start (`build-meta.json` + GitHub-Commit-Vergleich). UI-Updates (`renderer/*`) werden direkt live in `%APPDATA%\FitnessKind Together Coding\live-renderer\` geladen (~2 s ohne `.exe`-Neuinstallation); bei Electron-Kern-Updates (`main.js`/`preload.js`) wird automatisch das neueste Windows-Setup heruntergeladen und gestartet. **Goal erreicht.**
