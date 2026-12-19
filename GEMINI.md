# Projekt-Memory & Dauerhafte Regeln (`FitnessKindTogetherCoding`)

## 1. Dauerhafte Pflichtregel ab 18.12.2026 / erweitert 19.12.2026 (Aufgabe 9): Rueckgabe-PDF im FitnessKind-Stil & Dual-Ablage
- **Verbindliche Regel:** Nach jeder abgeschlossenen Arbeit / jeder Prompt-PDF wird **immer** eine saubere **Rueckgabe-PDF im FitnessKind-Stil** erzeugt (schwarzes Cover mit rotem Rand und FitnessKind-Logo, weisse gut lesbare Innenseiten, schwarze Kopfleiste, rote Akzente, Aufgabenbalken mit Umbruch ohne Abschneiden, Fusszeile mit Seitenzahl).
- **Pflicht-Inhalt bei Prompt-PDFs (Aufgabe 9, Erik 19.12.2026 15:20 Uhr):**
  - **Abschluss-Kopf auf der ersten Innenseite:** Datum/Uhrzeit (`Europe/Berlin`), Goal-Titel, Staende aller 5 Repos (Branch + Commit-SHA), Release falls vorhanden, ehrliche Zeile „Erledigt: X von Y Aufgaben, Z von W Abnahme-Punkten“ und kurze Liste der offenen Punkte oben.
  - **Kompletter urspruenglicher Prompt unveraendert:** Alle Aufgaben, alle Regeln und die komplette Abnahme-Checkliste bleiben woertlich erhalten (nichts kuerzen, umformulieren oder loeschen).
  - **Sichtbare Haken & Notizfelder:** Jede Aufgabe und jeder Abnahme-Punkt erhaelt einen sichtbaren Haken (erledigt = angehakt, offen/teilweise = leer; kein Haken ohne Beleg). Direkt unter jeder Aufgabe steht ein abgegrenztes Feld `Agent-Notiz zu Aufgabe X:` (was erledigt, Repos/Dateien, Commit/Release, Pruefung, und falls offen: was fehlt, warum, naechster Schritt fuer Erik/Muse).
  - **Visuelle Seitenpruefung vor Upload:** Jede erzeugte PDF-Seite vor dem Hochladen visuell pruefen (keine abgeschnittene Ueberschrift, Haken und Notizfelder vollstaendig sichtbar, keine leere Seite am Ende).
  - **Ehrlichkeit:** „Goal erreicht“ darf **nur** geschrieben werden, wenn alle Aufgaben und alle Abnahme-Punkte angehakt sind; sonst ehrlich **„Teilweise erledigt“** mit den offenen Punkten.
- **Zwei feste Ablageorte (gleiche Datei, gleicher Dateiname; FitnessKind-Stil-Vorlage immer exakt so beibehalten):**
  - GitHub (`FitnessKindTogetherCoding`, Branch `main`): `agent-history/pdfs/agent-bericht-YYYY-MM-DD-HHMM.pdf` (`Europe/Berlin`) + Eintrag in `agent-history/index.json` (mit Dateiname, Datum/Uhrzeit, Goal-Titel, erledigt/offen-Zahlen und Commit-Staenden aller 5 Repos).
  - Google Drive (`05_FitnessKindTogetherCoding/Agent-Berichte` ID `1h7w1YD4zDSbQma-yghqtHt7U7JIAHKSl` UND `05_FitnessKindTogetherCoding/PDF-Historie` ID `1tyd4xCvr9fkLedVh9KIbMdL8qf4vDbcg`, identische Datei & Dateiname).
  - **Dateiname in allen 5 READMEs:** Im aktuellen Goal-Eintrag aller 5 `README.md` immer den genauen Dateinamen der Rueckgabe-PDF nennen, damit Muse sie ohne Suchen ueber GitHub oder Drive findet.

## 2. Weitere verbindliche Konventionen
- **Grundsaetzlich IMMER sofort auf GitHub hochladen:** Jede neue Aenderung oder Datei in einem der 5 FitnessKind-Repositories wird nach Branch-Pruefung (`master` / `main`) sofort und ohne Rueckfrage auf GitHub gepusht und im `README.md` mit MEZ-Zeitstempel + ehrlichem Status („Goal erreicht“ nur bei 100 %, sonst „Teilweise erledigt“ + offene Punkte) vermerkt.
- Keine UI-Emojis in der Oberflaeche, keine Passwoerter/Schluessel im Repo, PDF, Index oder README, jede Zahl mit Quelle und Zeitpunkt (Europe/Berlin).
- `build-meta.json` darf niemals in `.gitignore` stehen; CI prueft automatisch, dass `build-meta.json` + Commit-SHA in `app.asar` verpackt sind.
