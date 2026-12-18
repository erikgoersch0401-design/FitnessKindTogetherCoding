# Projekt-Memory & Dauerhafte Regeln (`FitnessKindTogetherCoding`)

## 1. Dauerhafte Pflichtregel ab 18.12.2026: Agent-Historie PDF-Zusammenfassung & Upload
- **Verbindliche Regel:** Nach jeder abgeschlossenen Arbeit / Session wird **immer** eine saubere **PDF-Zusammenfassung** aller erledigten Aufgaben, betroffenen Repositories, Commits, Tests und Hinweise erzeugt.
- **Ablageort im Repo (`FitnessKindTogetherCoding`):**
  - PDF-Datei: `agent-history/pdfs/agent-bericht-YYYY-MM-DD-HHMM.pdf`
  - Verzeichnis-Eintrag (fuer die Chat-Manager-Verlaufsansicht in Together Coding): `agent-history/index.json` (mit `id`, `title`, `source: "github_report"`, `createdAt`, `createdAtIso`, `summary`, `repos`, `commits`, `pdfFile`, `pdfSizeBytes`, `messages`).
- **Verteilung:** Direkt auf GitHub (`origin/main`) pushen und zusaetzlich in Eriks Google-Drive-Ordner (`1v0GTrlDL7IlYPs70mTGbwjk35cBqLTDz`) hochladen.

## 2. Weitere verbindliche Konventionen
- **Grundsaetzlich IMMER sofort auf GitHub hochladen:** Jede neue Aenderung oder Datei in einem der 5 FitnessKind-Repositories wird nach Branch-Pruefung (`master` / `main`) sofort und ohne Rueckfrage auf GitHub gepusht und im `README.md` mit MEZ-Zeitstempel + „Goal erreicht“ vermerkt.
- Keine UI-Emojis in der Oberflaeche, keine Passwoerter/Schluessel im Repo, jede Zahl mit Quelle und Zeitpunkt (Europe/Berlin).
- `build-meta.json` darf niemals in `.gitignore` stehen; CI prueft automatisch, dass `build-meta.json` + Commit-SHA in `app.asar` verpackt sind.
- `README.md` immer mit MEZ-Zeitstempel und „Goal erreicht“ aktualisieren.
