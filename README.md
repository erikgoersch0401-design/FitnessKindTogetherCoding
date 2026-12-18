# FitnessKind Together Coding (`FitnessKindTogetherCoding`)

> **Letzter GitHub-Upload:** Zuletzt am **18. Dezember 2026 um 19:35 Uhr (MEZ)** auf GitHub (`origin/main`) hochgeladen – **Goal erreicht:** **Update-Warteschlange (FIFO), „Alle aktualisieren“-Button & dynamischer „Oeffnen“-Button**: Mehrere Programm-Updates laufen geordnet nacheinander ueber eine sichtbare Warteschlange (`#tcQueuePanel`, Fortschrittsbalken, Einzel-Entfernen & Backup-Nachholung); neuer Button **„Alle aktualisieren“** aktualisiert alle ausstehenden Tools (Together Coding automatisch als Letztes); sobald GitHub/Cloud bestaetigt, dass ein Programm bereits aktuell ist, wechselt die Beschriftung des jeweiligen Buttons automatisch auf **„Oeffnen“**. **Live-UI-Update-faehig (~2 Sek. ohne Neuinstallation).**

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
- **Alle 5 FitnessKind-Tools zentral, mit Warteschlange & „Alle aktualisieren“:** Auf der Startseite (`Tools & Updates`) aktualisiert **„Alle aktualisieren“** alle veralteten/fehlenden Programme geordnet ueber eine **FIFO-Update-Warteschlange** (`#tcQueuePanel`) mit Fortschrittsbalken und automatischem Backup. Sobald GitHub/Cloud bestaetigt, dass ein Programm bereits aktuell ist, zeigt der jeweilige Haupt-Button direkt **„Oeffnen“** statt „Oeffnen (aktualisiert)“.
- **Sichere Updates mit Pflicht-Backup:** Prueft vor jedem Update `git status`, warnt bei ungesicherten lokalen Aenderungen, legt automatisch ein asynchrones Backup unter `backups/` an (ueberspringt unnoetige Kopien, wenn das Repo bereits exakt aktuell & sauber ist) und zeigt klare Neustart-Hinweise.
- **Ausdrueckliche PC-Suche (Opt-in):** Durchsucht niemals heimlich den PC – sucht erst nach ausdruecklicher Freigabe ausschliesslich in vom Nutzer gewaehlten Ordnern nach Android Studio, Git, Node.js und lokalen Projektordnern. Jeder Pfad bleibt manuell bearbeitbar.
- **Connection-Tool (GitHub & Firebase Cloud):** Offizieller GitHub-Login (`gh auth login --web` / OAuth Device Flow – **kein GitHub-Passwort gespeichert**); lokale Firebase-Cloud-Konfiguration in `%APPDATA%\FitnessKind Together Coding\cloud-config.local.json` (schreibbar auch in installierter `.exe`, niemals im Repo).
- **Zentraler Paket-Speicher:** Lokaler Paket-Ordner (sofort bereit im Desktop-Modus) sowie vorbereitete Konnektoren fuer **Google Drive** und **Outlook / OneDrive** *(bereit, Live-Verbindung braucht Einrichtung)*.
- **Isolierte Coding-Nutzer & Admin-Rechte:** Strenge Passwort-Regel (`>= 6 Zeichen`, Gross-/Kleinbuchstabe, Zahl oder Sonderzeichen, Wiederholung, normales Augen-Symbol), getrennte Ansicht fuer **Offene Freischaltungs-Anfragen** (verschwinden nach Akzeptieren/Sperren sofort inkl. Live-Zaehler) vs. **Bearbeitete Coding-Nutzer**, unveraenderliches Audit-Protokoll (`together_coding_audit`) und **null Zugriff** auf Kunden-, Ticket-, Finanz- oder Studiomanager-Daten.

## Update-Log
- [x] **17.12.2026 19:45 Uhr MEZ – Goal erreicht:** Neues Repository `FitnessKindTogetherCoding` (Browser + Windows Electron App) vollstaendig aufgebaut. Synchron ueber alle 5 Repositories. **Goal erreicht.**
- [x] **17.12.2026 21:55 Uhr MEZ – Goal erreicht (Start & Klick-Delay behoben):** Single-Instance-Lock, `ready-to-show`, parallele Repo-/GitHub-Pruefung, `windowsHide: true`, asynchrones Backup/PC-Scan, sofortige Event-Bindung & Event-Delegation, schreibbare Cloud-Config in `userData`. **Goal erreicht.**
- [x] **17.12.2026 22:05 Uhr MEZ – Goal erreicht (Offene Anfragen & In-App Auto-Updater):** Getrennte Ansicht fuer offene Freischaltungs-Anfragen (verschwinden sofort nach Entscheidung inkl. Live-Zaehler) + automatischer **„App aktualisieren“**-Button oben rechts + automatisches GitHub-Release `v1.0.0`. **Goal erreicht.**
- [x] **18.12.2026 18:45 Uhr MEZ – Goal erreicht (Direktes „Oeffnen (aktualisiert)“ pro Programm auf der Startseite):**
  - Jede der 5 Programm-Karten auf der Startseite (`Tools & Updates`) hat jetzt einen eigenen Haupt-Button **„Oeffnen (aktualisiert)“** (`tc:updateAndOpenTool`).
  - Aktualisiert zuerst sicher (schneller `HEAD == origin/<branch>`-Check ohne unnoetiges Warten; bei Aenderungen Backup-Warnung + Auto-Backup) und startet danach direkt das jeweilige Programm (`FitnessKindV6` in Android Studio, `WebToolFK` frisch im Browser ueber lokalen Preview-Server, `WebToolFKWindowsApp` & `WebAppFKWindowsApp` direkt aktuell, `FitnessKindTogetherCoding` ueber den In-App-Updater). **Goal erreicht.**
- [x] **18.12.2026 19:00 Uhr MEZ – Goal erreicht (Unfehlbarer Update-Check fuer Self-Updater & 5-Tool-Dashboard):**
  - **Ursache 1 behoben (`.gitignore`):** `build-meta.json` wurde zuvor durch `.gitignore` von `electron-builder` aus `app.asar` ausgeschlossen — jetzt aus `.gitignore` entfernt + CI-Pruefung in `.github/workflows/build-windows-setup.yml`, die den Build abbricht, falls `build-meta.json` oder der Commit-SHA jemals in `app.asar` fehlen sollten.
  - **Ursache 2 behoben (kein falsches „aktuell“):** Fehlt lokal die Build-Commit-ID (`localCommitMissing`), setzt `checkSelfUpdateCore` jetzt zwingend `hasUpdate = true` (statt `false`), zeigt im Popup **Installierter Stand** (`currentCommit`, Quelle) und **GitHub-Stand** (`remoteShortCommit`) direkt nebeneinander und bietet zusaetzlich **„Trotzdem neu installieren“** an.
  - **Ursache 3 behoben (echter Commit-SHA + neuester README-Stand):** `tc:fetchRepoReadmes` prueft jetzt fuer alle 5 Tools den echten 40-Zeichen GitHub-Commit-SHA mit `Cache-Control: no-cache` (`localFullHead !== remoteFullHead`) sowie das **neueste** README-Datum statt des aeltesten Update-Log-Eintrags. **Goal erreicht.**
- [x] **18.12.2026 19:35 Uhr MEZ – Goal erreicht (FIFO-Update-Warteschlange, „Alle aktualisieren“-Button & dynamischer „Oeffnen“-Button):**
  - **Echte FIFO-Update-Warteschlange (`#tcQueuePanel`):** Mehrere Programm-Updates (sowohl einzeln geklickt als auch per Sammel-Button) werden sauber nacheinander ohne Kollisionen abgearbeitet — inkl. Fortschrittsbalken, Live-Zaehler (`abgeschlossen / wartend` mit Quelle & Zeitpunkt), Einzel-Entfernen, Wartende-leeren und direktem **„Backup & aktualisieren“**-Knopf bei lokalen Aenderungen.
  - **Neuer Button „Alle aktualisieren“ (`#tcBtnUpdateAll`):** Auf der Startseite oben rechts neben „Stand jetzt pruefen“; prueft Cloud-Staende, reiht alle veralteten/fehlenden Programme geordnet ein und plant `FitnessKindTogetherCoding` automatisch als Letztes ein.
  - **Dynamische Beschriftung „Oeffnen“ bei aktuellem Cloud-Stand:** Sobald GitHub/Cloud bestaetigt, dass ein Programm bereits aktuell ist (`isToolVerifiedUpToDate`), wechselt der Haupt-Button automatisch auf gruen **„Oeffnen“** (statt „Oeffnen (aktualisiert)“). **Reines Renderer-Update — per In-App „App aktualisieren“ in ~2 Sekunden live installierbar. Goal erreicht.**
