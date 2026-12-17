# FitnessKind Together Coding (`FitnessKindTogetherCoding`)

> **Letzter GitHub-Upload:** Zuletzt am **17. Dezember 2026 um 19:45 Uhr (MEZ)** auf GitHub (`origin/main`) hochgeladen – **Goal erreicht:** **Ticket Management als EIN Reiter, WhatsApp & Telegram Connection-Tool, Einheitlicher Service-Bot, Live-Umfragen mit Balkendiagramm, Bezahlung & Finanzen (Stripe empfohlen + eigenes SEPA/Rechnungssystem + 9 Anbieter) und FitnessKind Together Coding (Browser + Windows-Desktop-App)** synchron ueber alle 5 Repositories umgesetzt (`FitnessKindV6`, `WebToolFK`, `WebToolFKWindowsApp`, `WebAppFKWindowsApp`, `FitnessKindTogetherCoding`).

> **Automatisierter Monitoring- & WhatsApp-Reminder (10-Minuten-Intervall):**
> Dieses README sowie die READMEs von [`FitnessKindV6`](https://github.com/erikgoersch0401-design/FitnessKindV6), [`WebToolFK`](https://github.com/erikgoersch0401-design/WebToolFK), [`WebToolFKWindowsApp`](https://github.com/erikgoersch0401-design/WebToolFKWindowsApp) und [`WebAppFKWindowsApp`](https://github.com/erikgoersch0401-design/WebAppFKWindowsApp) werden alle **10 Minuten** ueber GitHub ausgelesen.

Zentrale **Browser- und native Windows-Desktop-Anwendung (Electron)** zum sicheren Herunterladen, Aktualisieren, Sichern und Verteilen aller 5 FitnessKind-Tools mit isolierter **Coding-Nutzer-Verwaltung**.

## So startest du es

### Variante A – Windows-Desktop-App (empfohlen)
1. **Direkt starten:** Doppelklick auf **`Start-Together-Coding.cmd`** im Ordner `FitnessKindTogetherCoding`.
2. **Windows-Setup bauen & installieren:** Doppelklick auf **`Setup-Installieren.cmd`** (erzeugt `dist\FitnessKind-Together-Coding-Setup-1.0.0.exe` mit eigenem Icon, Startmenue- und Desktop-Verknuepfung; automatischer Build auch ueber `.github/workflows/build-windows-setup.yml`).

### Variante B – Direkt im Browser
1. Im Projektordner `npm run serve:web` ausfuehren und `http://127.0.0.1:4179` im Browser oeffnen (oder `renderer/index.html` direkt starten).
2. Beim Erststart entweder als **Coding-Nutzer** registrieren (wartet auf Admin-Freischaltung) oder als **Studio-Admin** anmelden.

## Funktionsumfang & Sicherheitsregeln
- **Alle 5 FitnessKind-Tools zentral:** `FitnessKindV6` (`master`), `WebToolFK` (`master`), `WebToolFKWindowsApp` (`main`), `WebAppFKWindowsApp` (`main`), `FitnessKindTogetherCoding` (`main`) – liest README-Stand, Quelle und `Goal erreicht`-Zeitstempel.
- **Sichere Updates mit Pflicht-Backup:** Prueft vor jedem Update `git status`, warnt bei ungesicherten lokalen Aenderungen, legt automatisch ein Backup unter `backups/` an und zeigt klare Neustart-Hinweise (Mail-Dienst, App neu bauen, `Strg+F5`).
- **Ausdrueckliche PC-Suche (Opt-in):** Durchsucht niemals heimlich den PC – sucht erst nach ausdruecklicher Freigabe ausschliesslich in vom Nutzer gewaehlten Ordnern nach Android Studio, Git, Node.js und lokalen Projektordnern. Jeder Pfad bleibt manuell bearbeitbar.
- **Connection-Tool (GitHub & Firebase Cloud):** Offizieller GitHub-Login (`gh auth login --web` / OAuth Device Flow – **kein GitHub-Passwort gespeichert**); lokale Firebase-Cloud-Konfiguration in `renderer/cloud-config.local.js` (gitignored, niemals im Repo).
- **Zentraler Paket-Speicher:** Lokaler Paket-Ordner (sofort bereit im Desktop-Modus) sowie vorbereitete Konnektoren fuer **Google Drive** und **Outlook / OneDrive** *(bereit, Live-Verbindung braucht Einrichtung)*.
- **Isolierte Coding-Nutzer & Admin-Rechte:** Strenge Passwort-Regel (`>= 6 Zeichen`, Gross-/Kleinbuchstabe, Zahl oder Sonderzeichen, Wiederholung, normales Augen-Symbol), Startstatus gesperrt bis Admin-Freischaltung (`only_download`, `update`, `upload_packages`, `admin`), unveraenderliches Audit-Protokoll (`together_coding_audit`) und **null Zugriff** auf Kunden-, Ticket-, Finanz- oder Studiomanager-Daten.

## Update-Log
- [x] **17.12.2026 19:45 Uhr MEZ – Goal erreicht:** Neues Repository `FitnessKindTogetherCoding` (Browser + Windows Electron App) vollstaendig aufgebaut: 5-Tool-Dashboard mit README-Pruefung, Backup-vor-Update & Neustart-Hinweisen, ausdruecklicher Opt-in-PC-Suche, GitHub- & Firebase-Cloud-Connection-Tool (ohne Passwort-Speicherung), Paket-Speicher (Lokal bereit; Google Drive & Outlook/OneDrive: *bereit, Live-Verbindung braucht Einrichtung*), isolierter Coding-Nutzer-Registrierung mit strenger Passwort-Regel, Admin-Freischaltung/Rechten & Audit-Protokoll sowie Windows-Setup-Workflow. Synchron ueber alle 5 Repositories. **Goal erreicht.**
