(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function nowBerlin() {
    if (window.FKTogetherCoding && typeof window.FKTogetherCoding.formatBerlinNow === "function") {
      return window.FKTogetherCoding.formatBerlinNow();
    }
    return new Date().toISOString();
  }

  // Umfassende Wissensdatenbank ueber alle 5 FitnessKind-Programme & Together Coding
  const TOOLS_KNOWLEDGE = {
    FitnessKindV6: {
      repo: "FitnessKindV6",
      branch: "master",
      tech: "Android App (Kotlin / Gradle / Firebase)",
      summary: "Native Android-Mitglieder-App mit Home Studios Map, Community & Experience/Moments inkl. Kommentar-Uebersicht (Text, Emoji, Sticker/GIF, Bild, Audio, Antworten, Reaktionen, Melden), Chat, QR-Check-in & Backup-Chip, Unified Support-Bot und Bezahlungs-Warnungen.",
      keyPaths: [
        "app/src/main/java/.../UnifiedSupportBotManager.kt (einheitlicher 9-Punkte-Bot)",
        "app/build/outputs/apk/debug/app-debug.apk (Debug-APK zum Teilen nach Gradle-Build)",
        "firestore.rules & storage.rules (synchron ueber alle Repos)"
      ],
      tips: "Nach Git-Update in Android Studio Gradle synchronisieren (Sync Project with Gradle Files) und ueber Build -> Build Bundle(s) / APK(s) -> Build APK(s) die neue app-debug.apk erzeugen."
    },
    WebToolFK: {
      repo: "WebToolFK",
      branch: "master",
      tech: "Studiomanager (app/index.html) & Member WebApp (app/webapp.html) + lokaler Mail-Dienst",
      summary: "Zentrale Web-Basis fuer den FitnessKind Studiomanager und die Member-WebApp: Nutzerverwaltung (Kunden & Intern mit Chip-Kennung), Ticket Management (7-Tage-Regel, WhatsApp/E-Mail/Chat, 'Ich uebernehme', interne Notizen), Wiedervorlagen mit Live-Zaehler, Briefkopf fuer PDF im Inhalte-Bereich, System-Mail-Vorlagen & Domain-DNS-Anleitung (MX/SPF/DKIM/DMARC), Bezahlung & SEPA (ohne Roh-Kreditkartendaten), Zugangskontrolle (RFID/Drehkreuz Online-Status & Live-Historie), Dashboard-Startscreen und Unified-Bot inkl. Umfragen.",
      keyPaths: [
        "app/index.html & app/script.js (Studiomanager-Hauptoberflaeche)",
        "app/ticket-bot-hub.js & app/unified-bot.js (Ticket Management, 9-Punkte-Bot & Umfragen)",
        "app/payments-module.js (Bezahlung, SEPA-Mandate, offene Forderungen)",
        "app/user-management.js (Stammdaten, Chip-Kennung, Wiedervorlagen, System-Mails)",
        "app/webapp.html (Mitglieder-WebApp)",
        "mail-service/server.js (lokaler Mail-Backup- & Versand-Dienst — bei Aenderungen neu starten!)"
      ],
      tips: "Aenderungen in WebToolFK/app muessen 1:1 mit WebToolFKWindowsApp/renderer und WebAppFKWindowsApp/renderer synchron bleiben."
    },
    WebToolFKWindowsApp: {
      repo: "WebToolFKWindowsApp",
      branch: "main",
      tech: "Native Windows-Desktop-App (Electron) fuer FitnessKind Studio Manager",
      summary: "Paketiert den Studiomanager (renderer/ ist die 1:1-Kopie von WebToolFK/app) als native Windows-App inkl. automatischem Hintergrundstart des lokalen Mail-Dienstes (mail-service/server.js) ohne CMD-Fenster und NSIS-Setup-Installer.",
      keyPaths: [
        "renderer/ (1:1-Kopie von WebToolFK/app)",
        "Start-WebTool-Windows.cmd (Direktstart aus dem Repo)",
        ".github/workflows/ (automatischer Windows-Setup-.exe-Build)"
      ],
      tips: "Bei Aenderungen am Mail-Dienst oder am Electron-Hauptprozess die Windows-App vollstaendig schliessen und neu starten."
    },
    WebAppFKWindowsApp: {
      repo: "WebAppFKWindowsApp",
      branch: "main",
      tech: "Native Windows-Desktop-App (Electron) fuer FitnessKind Member App",
      summary: "Separate native Windows-Desktop-App fuer die Mitglieder-WebApp (webapp.html) und Webseite (webseite.html) mit 1:1-Paritaet zu WebToolFK/app.",
      keyPaths: [
        "renderer/webapp.html (1:1-Kopie von WebToolFK/app/webapp.html)",
        "Start-FitnessKind-App-Windows.cmd (Direktstart)"
      ],
      tips: "Nach Update schliessen und neu starten; Setup-.exe wird automatisch ueber GitHub Actions gebaut."
    },
    FitnessKindTogetherCoding: {
      repo: "FitnessKindTogetherCoding",
      branch: "main",
      tech: "Zentrale Update-, Backup-, Warteschlangen- & Coding-Nutzer-App (Electron + Browser)",
      summary: "Verwaltet alle 5 FitnessKind-Tools zentral: 40-Zeichen GitHub-Commit-SHA-Pruefung, FIFO-Update-Warteschlange, 'Alle aktualisieren', Echtzeit-Ladebalken pro App, dynamischer gruener 'Oeffnen'-Button bei aktuellem Cloud-Stand, automatisches Backup vor Updates, Live-UI-Update ohne Neustart (~2 Sek.), natives Windows-Benachrichtigungssystem, 1-Klick-GitHub-Login und isolierte Coding-Nutzer-Freischaltung.",
      keyPaths: [
        "main.js (Electron-Hauptprozess, Git/GitHub-Engine, Windows-Notifications, Agent-Backend)",
        "preload.js (sichere IPC-Bruecke)",
        "renderer/app.js & renderer/agent.js (UI, Warteschlange, Fortschrittsbalken, Coding-Agent)",
        "build-meta.json (in app.asar gepackt & per CI verifiziert)"
      ],
      tips: "UI-Updates uebernimmt Together Coding in ~2 Sekunden live ohne Neustart; bei Aenderungen an main.js/preload.js laedt 'App aktualisieren' automatisch den neuen Windows-Installer."
    }
  };

  const TAB_HELP = {
    tools: {
      title: "Reiter: Tools & Updates (Startseite)",
      bullets: [
        "<strong>Alle aktualisieren:</strong> Prueft alle 5 Repos gegen GitHub/Cloud und aktualisiert veraltete oder fehlende Programme geordnet ueber die FIFO-Warteschlange (Together Coding automatisch als Letztes).",
        "<strong>Gruener Button 'Oeffnen':</strong> Erscheint automatisch, sobald GitHub/Cloud bestaetigt, dass das Programm bereits aktuell ist.",
        "<strong>Roter Button 'Oeffnen (aktualisiert)':</strong> Aktualisiert zuerst sicher (mit automatischem Backup bei Aenderungen) und startet das Programm direkt danach.",
        "<strong>Live-Ladebalken:</strong> Jede laufende Anwendung zeigt direkt in ihrer Karte den echten Fortschritt (0%-100%) und den aktuellen Schritt.",
        "<strong>Windows-Benachrichtigungen:</strong> Oben ein-/ausschaltbar inkl. Test-Benachrichtigung — meldet automatisch, welches Programm ein neues Update hat."
      ]
    },
    paths: {
      title: "Reiter: PC-Suche & Pfade",
      bullets: [
        "<strong>Keine heimliche Suche:</strong> Together Coding durchsucht deinen PC erst, wenn du Ordner eintraegst und die Freigabe-Checkbox aktivierst.",
        "<strong>Pfade bearbeitbar:</strong> Standard-Zielordner, Android Studio (studio64.exe), Git, Node.js sowie jeder der 5 Repo-Ordner sind jederzeit manuell anpassbar.",
        "<strong>Tipp fuer Android:</strong> Hinterlege den Pfad zu <code>studio64.exe</code>, damit 'Oeffnen' bei FitnessKindV6 direkt Android Studio startet."
      ]
    },
    connections: {
      title: "Reiter: Verbindungen (GitHub & Firebase Cloud)",
      bullets: [
        "<strong>GitHub Connection-Tool:</strong> Einmalige Anmeldung ueber <strong>GitHub-Anmeldung starten (gh auth login --web)</strong> — oeffnet PowerShell und verbindet per offiziellem OAuth Device Flow ohne Passwort-Speicherung.",
        "<strong>Firebase Cloud:</strong> Speichert deine lokalen Firebase-Werte in <code>%APPDATA%\\FitnessKind Together Coding\\cloud-config.local.json</code> (niemals im Repo)."
      ]
    },
    packages: {
      title: "Reiter: Zentraler Paket-Speicher",
      bullets: [
        "<strong>Lokaler Paket-Ordner:</strong> Sofort aktiv im Desktop-Modus zum Sichern und Wiederherstellen gepruefter Staende.",
        "<strong>Google Drive & Outlook/OneDrive:</strong> Ziel-Links/Ordner hinterlegen, um Pakete zentral zu verwalten."
      ]
    },
    admin: {
      title: "Reiter: Coding-Nutzer & Audit (nur Admins)",
      bullets: [
        "<strong>Offene Freischaltungs-Anfragen:</strong> Neue Registrierungen erscheinen oben mit rotem Zaehler und verschwinden sofort nach Akzeptieren oder Sperren.",
        "<strong>Rechte & Isolation:</strong> Coding-Nutzer erhalten nur feingranulare Rechte (<code>only_download</code>, <code>update</code>, <code>upload_packages</code>, <code>admin</code>) und haben null Zugriff auf Kunden-, Ticket- oder Finanzdaten.",
        "<strong>Audit-Protokoll:</strong> Jede Entscheidung und jedes Update wird mit Europe/Berlin-Zeitstempel protokolliert."
      ]
    }
  };

  const FEATURE_LOCATIONS = [
    {
      keys: ["briefkopf", "pdf", "unternehmensadresse"],
      title: "Briefkopf & PDF-Erstellung",
      text: "Der Briefkopf wird zentral in <strong>WebToolFK</strong> (und 1:1 in <strong>WebToolFKWindowsApp</strong>) im Bereich <strong>Inhalte</strong> gepflegt (mit Vorschau) und automatisch fuer alle Ticket-PDFs genutzt."
    },
    {
      keys: ["wiedervorlage", "wiedervorlagen", "erinnerung"],
      title: "Wiedervorlagen",
      text: "Wiedervorlagen liegen im Studiomanager (<strong>WebToolFK</strong> & <strong>WebToolFKWindowsApp</strong>) — anlegbar aus E-Mail, Ticket oder Chat mit Datum/Uhrzeit, Grund, Kunde & Zustaendigem, Liste faellig/heute/spaeter und Live-Zaehler."
    },
    {
      keys: ["system-mail", "systemmail", "dns", "mx", "spf", "dkim", "dmarc", "domain", "kundenservice@"],
      title: "System-Mails & eigene Domain",
      text: "System-Mail-Vorlagen (Willkommen, Passwort, Termin, Rechnung) mit Platzhaltern, Vorschau, Testversand und Domain-DNS-Anleitung (MX/SPF/DKIM/DMARC) befinden sich im Studiomanager (<strong>WebToolFK</strong> & <strong>WebToolFKWindowsApp</strong>)."
    },
    {
      keys: ["ticket", "bot", "umfrage", "whatsapp", "7-tage", "uebernehme"],
      title: "Ticket Management, Unified-Bot & Umfragen",
      text: "Das zentrale Ticket Management ist als EIN Reiter unter <strong>Nutzer verwalten</strong> (<code>app/ticket-bot-hub.js</code>), der einheitliche 9-Punkte-Bot + Umfragen in <code>app/unified-bot.js</code> (Web/Windows) und <code>UnifiedSupportBotManager.kt</code> (Android <strong>FitnessKindV6</strong>)."
    },
    {
      keys: ["bezahlung", "sepa", "iban", "forderung", "mahnung", "kreditkarte"],
      title: "Bezahlung & SEPA",
      text: "Die Bezahlungsverwaltung liegt unter <strong>Studio verwalten</strong> in <code>app/payments-module.js</code> (SEPA-Mandate geschuetzt in <code>payment_sepa_mandates</code>, rohe Kreditkartendaten blockiert, rote Warnung bei offenen Forderungen)."
    },
    {
      keys: ["rfid", "drehkreuz", "chip", "qr", "check-in", "checkin", "zugangskontrolle", "historie"],
      title: "QR-Check-in, RFID-Zugangskontrolle & Drehkreuz",
      text: "Backup-Chip-Kennungen liegen in den Nutzer-Stammdaten (Kunden & Intern), das RFID-Einrichtungs-Tool + Drehkreuz-Online-Status (Heartbeat) und die Check-in-Live-Historie unter <strong>Studio verwalten</strong> — synchron in allen 4 Apps."
    },
    {
      keys: ["kommentar", "kommentare", "community", "experience", "moments", "sticker", "gif"],
      title: "Community Kommentar-Uebersicht",
      text: "Die Kommentar-Uebersicht pro Beitrag (Text, Emoji, Sticker/GIF, Bild, Audio, Antworten, Reaktionen, Melden an Warnungen, 7 Sortierfilter & Live-Likes) ist synchron in <strong>FitnessKindV6</strong>, <strong>WebToolFK</strong>, <strong>WebToolFKWindowsApp</strong> und <strong>WebAppFKWindowsApp</strong>."
    },
    {
      keys: ["map", "karte", "studios map", "home map"],
      title: "Home Studios Map",
      text: "Nutzt dieselbe Karten-Engine wie die Community-Map mit vertikalem Eincheck-Button, unterer Taskleiste und horizontalem Studio-Lister (Tippen zentriert Marker, Marker-Klick scrollt zum Item) in allen 4 Apps."
    },
    {
      keys: ["apk", "android studio", "gradle", "debug apk", "teilen"],
      title: "Android APK bauen & finden (FitnessKindV6)",
      text: "Die teilbare Debug-APK liegt nach dem Build in <code>FitnessKindV6\\app\\build\\outputs\\apk\\debug\\app-debug.apk</code>. In Android Studio: <strong>Build -> Build Bundle(s) / APK(s) -> Build APK(s)</strong> (oder im Terminal <code>.\\gradlew.bat assembleDebug</code>)."
    },
    {
      keys: ["mail-dienst", "mail service", "mailserver", "backup-dienst"],
      title: "Lokaler Mail-Dienst",
      text: "<code>mail-service/server.js</code> laeuft in <strong>WebToolFKWindowsApp</strong> automatisch unsichtbar im Hintergrund. Nach Aenderungen am Mail-Dienst die Studio-Manager-App einmal vollstaendig neu starten."
    },
    {
      keys: ["passwort", "rechte", "anfrage", "freischalt", "coding-nutzer", "sperren"],
      title: "Coding-Nutzer, Passwort-Regel & Rechte",
      text: "Passwoerter brauchen mindestens 6 Zeichen, Gross- und Kleinbuchstaben sowie Zahl oder Sonderzeichen. Offene Anfragen erscheinen im Admin-Reiter oben und verschwinden sofort nach Akzeptieren/Sperren. Coding-Nutzer sind komplett von Kunden-/Finanzdaten isoliert."
    }
  ];

  const agentState = {
    open: false,
    busy: false,
    greeted: false,
    lastTools: [],
    lastDiagnostics: null,
    lastChangeReport: null
  };

  function getBridge() {
    return window.FKTogetherCoding || {};
  }

  function getDesktop() {
    return window.FKTogetherDesktop || null;
  }

  function updateBadges(count, isError) {
    const badges = [$("tcAgentFabBadge"), $("tcAgentTopBadge")];
    badges.forEach((b) => {
      if (!b) return;
      if (count > 0) {
        b.textContent = String(count);
        b.className = "tc-badge " + (isError ? "err" : "warn");
        b.classList.remove("tc-hidden");
      } else {
        b.classList.add("tc-hidden");
      }
    });
  }

  function appendMessage(role, htmlBody, actions) {
    const box = $("tcAgentMessages");
    if (!box) return;
    const div = document.createElement("div");
    div.className = "tc-agent-msg " + (role === "user" ? "user" : "agent");

    const who = role === "user" ? "Du" : "FitnessKind Coding-Agent";
    let actionsHtml = "";
    if (Array.isArray(actions) && actions.length) {
      actionsHtml = `<div class="tc-agent-actions">${actions.map((a) => {
        const cls = a.primary ? "tc-btn primary" : (a.ok ? "tc-btn ok" : "tc-btn");
        return `<button class="${cls}" type="button" data-agent-action="${esc(a.action)}">${esc(a.label)}</button>`;
      }).join("")}</div>`;
    }

    div.innerHTML = `
      <div class="tc-agent-msg-meta">${esc(who)} · ${esc(nowBerlin())}</div>
      <div>${role === "user" ? esc(htmlBody) : htmlBody}</div>
      ${actionsHtml}
    `;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  function openDrawer() {
    const drawer = $("tcAgentDrawer");
    if (!drawer) return;
    agentState.open = true;
    drawer.classList.remove("tc-hidden");
    if (!agentState.greeted) {
      agentState.greeted = true;
      showWelcomeMessage();
    }
    const input = $("tcAgentInput");
    if (input) setTimeout(() => input.focus(), 50);
  }

  function closeDrawer() {
    const drawer = $("tcAgentDrawer");
    if (!drawer) return;
    agentState.open = false;
    drawer.classList.add("tc-hidden");
  }

  function toggleDrawer() {
    if (agentState.open) closeDrawer();
    else openDrawer();
  }

  function showWelcomeMessage() {
    const snap = getBridge().getStateSnapshot ? getBridge().getStateSnapshot() : {};
    const tools = snap.tools || [];
    const outdated = tools.filter((t) => t && t.updateAvailable).length;
    appendMessage(
      "agent",
      `<strong>Hallo${snap.userName ? " " + esc(snap.userName) : ""}! Ich bin dein FitnessKind Coding-Agent.</strong>
       <p style="margin:6px 0;">Ich kenne das gesamte Together Coding sowie alle <strong>5 FitnessKind-Tools</strong> (<code>FitnessKindV6</code>, <code>WebToolFK</code>, <code>WebToolFKWindowsApp</code>, <code>WebAppFKWindowsApp</code>, <code>FitnessKindTogetherCoding</code>), erkenne Aenderungen &amp; Risiken live und kann Aktionen direkt fuer dich ausfuehren.</p>
       <div class="tc-muted">Aktueller Stand: ${outdated} Tool(s) mit Update erkannt · Reiter: <code>${esc(snap.activeTab || "tools")}</code></div>`,
      [
        { label: "Voll-Diagnose starten", action: "run_diagnostics", primary: true },
        { label: "Aenderungen in allen 5 Tools pruefen", action: "inspect_changes" },
        { label: "GitHub-Login (gh auth) einrichten", action: "show_github_help" }
      ]
    );
  }

  function showGitHubLoginHelpInAgent() {
    appendMessage(
      "agent",
      `<strong>So loest du „bitte einmalig gh auth login --web ausfuehren“ in 30 Sekunden:</strong>
       <ol style="margin:6px 0 8px 18px;padding:0;">
         <li>Klicke unten auf <strong>GitHub-Anmeldung starten</strong> — es oeffnet sich automatisch PowerShell mit <code>gh auth login --web</code>.</li>
         <li>Falls dort steht, dass <code>gh</code> fehlt, klicke erst auf <strong>GitHub CLI installieren (winget)</strong> oder oeffne <code>cli.github.com</code>.</li>
         <li>Kopiere den 8-stelligen Einmal-Code, druecke <strong>Enter</strong> (oeffnet <code>https://github.com/login/device</code>) und bestaetige im Browser mit deinem GitHub-Konto.</li>
         <li>Klicke danach auf <strong>Verbindung pruefen &amp; Update fortsetzen</strong> — kein Passwort wird gespeichert!</li>
       </ol>`,
      [
        { label: "GitHub-Anmeldung starten (gh auth login --web)", action: "launch_gh_auth", primary: true },
        { label: "github.com/login/device oeffnen", action: "open_ext:https://github.com/login/device" },
        { label: "GitHub CLI installieren (winget)", action: "launch_gh_install" },
        { label: "cli.github.com oeffnen", action: "open_ext:https://cli.github.com/" },
        { label: "Zum Reiter Verbindungen", action: "switch_tab:connections" },
        { label: "Verbindung pruefen & Update starten", action: "check_gh_and_update", ok: true }
      ]
    );
  }

  async function runDiagnosticsInAgent() {
    const desktop = getDesktop();
    if (!desktop || typeof desktop.agentRunDiagnostics !== "function") {
      appendMessage(
        "agent",
        `<div class="tc-banner warn">Die tiefe System-Diagnose (gh, Git, Node, lokale 5 Repos, Android Studio) laeuft in der Windows-Desktop-App.</div>
         <p>Im Browser-Modus stehen dir dennoch das gesamte FitnessKind-Wissen, Reiter-Hilfe und GitHub-Links zur Verfuegung.</p>`,
        [{ label: "GitHub-Anmeldung erklaeren", action: "show_github_help", primary: true }]
      );
      return;
    }

    appendMessage("agent", `<div class="tc-muted">Starte Live-Voll-Diagnose (GitHub CLI, Auth, Git, Node, Android Studio, Build-Meta, Cloud, alle 5 lokalen Repos)...</div>`);
    const diag = await desktop.agentRunDiagnostics();
    agentState.lastDiagnostics = diag;
    if (!diag || !diag.ok) {
      appendMessage("agent", `<div class="tc-banner err">Diagnose fehlgeschlagen.</div>`);
      return;
    }

    const checks = [
      `<li><strong>GitHub CLI (gh):</strong> ${diag.ghInstalled ? esc(diag.ghVersion) : "<span style='color:#991b1b;'>Nicht installiert</span>"}</li>`,
      `<li><strong>GitHub-Anmeldung:</strong> ${diag.ghAuthenticated ? "<span style='color:#166534;'>Verbunden</span>" : "<span style='color:#991b1b;'>Nicht angemeldet (gh auth login --web noetig)</span>"}</li>`,
      `<li><strong>Git / Node:</strong> ${diag.gitVersion ? esc(diag.gitVersion) : "Git fehlt"} · ${esc(diag.nodeVersion || "-")}</li>`,
      `<li><strong>Together Coding Build-ID:</strong> <code>${esc(diag.buildMeta?.shortCommit || "unbekannt")}</code> (Quelle: ${esc(diag.buildMeta?.source || "-")})</li>`,
      `<li><strong>Android Studio:</strong> ${diag.androidStudioPath ? `<code>${esc(diag.androidStudioPath)}</code>` : "Noch nicht hinterlegt"}</li>`,
      `<li><strong>Firebase Cloud lokal:</strong> ${diag.cloudConnected ? "Verbunden" : "Optional noch nicht eingerichtet"}</li>`,
      `<li><strong>Windows-Benachrichtigungen:</strong> ${diag.notificationsEnabled ? "Aktiv" : "Deaktiviert"}</li>`
    ].join("");

    const issueHtml = diag.issues.length
      ? `<div style="margin-top:8px;"><strong>Gefundene Hinweise (${diag.issues.length}):</strong><ul style="margin:4px 0 0 18px;padding:0;">${diag.issues.map((i) =>
          `<li><span class="tc-badge ${i.severity === "err" ? "err" : "warn"}" style="margin-right:4px;">${i.severity === "err" ? "Wichtig" : "Hinweis"}</span><strong>${esc(i.title)}:</strong> ${esc(i.detail)}</li>`
        ).join("")}</ul></div>`
      : `<div class="tc-banner ok" style="margin-top:8px;margin-bottom:0;">Alles gruen — 0 Probleme gefunden!</div>`;

    const actions = [];
    if (!diag.ghInstalled) actions.push({ label: "GitHub CLI installieren (winget)", action: "launch_gh_install", primary: true });
    else if (!diag.ghAuthenticated) actions.push({ label: "GitHub-Anmeldung starten", action: "launch_gh_auth", primary: true });
    if (!diag.androidStudioPath) actions.push({ label: "Pfade oeffnen", action: "switch_tab:paths" });
    actions.push({ label: "Aenderungen in allen 5 Tools pruefen", action: "inspect_changes" });
    actions.push({ label: "Test-Benachrichtigung senden", action: "test_notification" });

    const errCount = diag.issues.filter((i) => i.severity === "err").length;
    updateBadges(errCount > 0 ? errCount : agentState.lastTools.filter((t) => t.updateAvailable).length, errCount > 0);

    appendMessage(
      "agent",
      `<strong>System-Diagnose abgeschlossen</strong> <span class="tc-muted">(Quelle: Live-Systempruefung · ${esc(diag.checkedAt)})</span>
       <ul style="margin:6px 0 0 18px;padding:0;">${checks}</ul>
       ${issueHtml}`,
      actions
    );
  }

  async function runChangeRadarInAgent() {
    const desktop = getDesktop();
    if (!desktop || typeof desktop.agentInspectAllTools !== "function") {
      appendMessage(
        "agent",
        `<div class="tc-banner warn">Der Live-Aenderungs-Radar mit GitHub-Diffs laeuft in der Windows-Desktop-App.</div>`,
        [{ label: "Alle 5 Tools erklaeren", action: "tools_overview" }]
      );
      return;
    }

    appendMessage("agent", `<div class="tc-muted">Pruefe alle 5 FitnessKind-Repositories auf neue Commits, geaenderte Dateien, lokale Aenderungen &amp; Risiken...</div>`);
    const res = await desktop.agentInspectAllTools();
    agentState.lastChangeReport = res;
    if (!res || !res.ok) {
      appendMessage("agent", `<div class="tc-banner err">Aenderungs-Pruefung fehlgeschlagen.</div>`);
      return;
    }

    const outdated = res.reports.filter((r) => r.updateAvailable);
    const dirtyTools = res.reports.filter((r) => r.dirtyCount > 0);

    const rowsHtml = res.reports.map((r) => {
      const badgeCls = r.updateAvailable ? "warn" : (r.localExists ? "ok" : "neutral");
      const badgeTxt = r.updateAvailable
        ? (r.aheadBy > 0 ? `${r.aheadBy} Commit(s) neuer` : "Update verfuegbar")
        : (r.localExists ? "Aktuell" : "Noch nicht geladen");
      const lastMsg = r.remoteCommits && r.remoteCommits[0]
        ? `${r.remoteCommits[0].sha}: ${r.remoteCommits[0].message}`
        : (r.remoteError || "Kein Commit-Detail");
      const filesHtml = r.changedFiles && r.changedFiles.length
        ? `<div class="tc-muted" style="margin-top:3px;"><strong>Geaenderte Dateien (${r.changedFiles.length}):</strong> ${r.changedFiles.slice(0, 5).map((f) => `<code>${esc(f.filename)}</code> (+${f.additions}/-${f.deletions})`).join(", ")}${r.changedFiles.length > 5 ? " ..." : ""}</div>`
        : "";
      const impactHtml = r.impactHints && r.impactHints.length
        ? `<div style="margin-top:3px;">${r.impactHints.map((h) => `<span class="tc-badge warn" style="margin-right:4px;">${esc(h)}</span>`).join("")}</div>`
        : "";
      const dirtyHtml = r.dirtyCount > 0
        ? `<div class="tc-muted" style="color:#92400e;margin-top:2px;"><strong>Lokal ungesichert (${r.dirtyCount}):</strong> ${r.dirtyFiles.slice(0, 3).map((d) => `<code>${esc(d)}</code>`).join(", ")}</div>`
        : "";
      return `
        <div style="padding:7px 8px;border:1px solid #e2e8f0;border-radius:8px;margin-top:6px;background:#f8fafc;">
          <div class="tc-row" style="justify-content:space-between;">
            <strong>${esc(r.repo)}</strong>
            <span class="tc-badge ${badgeCls}">${esc(badgeTxt)}</span>
          </div>
          <div class="tc-muted">Lokal: <code>${esc(r.localHead || "-")}</code> · GitHub (${esc(r.branch)}): <code>${esc(r.remoteHead || "-")}</code></div>
          <div class="tc-muted">Letzter Commit: ${esc(lastMsg)}</div>
          ${filesHtml}${impactHtml}${dirtyHtml}
        </div>
      `;
    }).join("");

    const actions = [];
    if (!res.ghAuthenticated) {
      actions.push({ label: "GitHub anmelden fuer volle Diffs", action: "show_github_help", primary: true });
    }
    if (outdated.length > 0) {
      actions.push({ label: `Alle aktualisieren (${outdated.length})`, action: "update_all", primary: res.ghAuthenticated });
    }
    outdated.slice(0, 3).forEach((r) => {
      actions.push({ label: `${r.repo} oeffnen (aktualisiert)`, action: "open_tool:" + r.id });
    });
    actions.push({ label: "Ansicht live abgleichen", action: "sync_live" });

    updateBadges(outdated.length, false);
    appendMessage(
      "agent",
      `<strong>Aenderungs-Radar fuer alle 5 Tools</strong> <span class="tc-muted">(Quelle: GitHub API &amp; lokales Git · ${esc(res.checkedAt)})</span>
       <div class="tc-muted" style="margin-top:3px;">${outdated.length} Tool(s) mit Update · ${dirtyTools.length} Tool(s) mit lokalen Aenderungen</div>
       ${rowsHtml}`,
      actions
    );
  }

  async function runCodeSearchInAgent(query, toolId) {
    const desktop = getDesktop();
    if (!desktop || typeof desktop.agentSearchLocalCode !== "function") {
      appendMessage("agent", `<div class="tc-banner warn">Die lokale Code-Suche ueber die 5 Repos ist in der Windows-Desktop-App verfuegbar.</div>`);
      return;
    }
    appendMessage("agent", `<div class="tc-muted">Durchsuche alle lokalen FitnessKind-Projekte nach <code>${esc(query)}</code>...</div>`);
    const res = await desktop.agentSearchLocalCode({ query, toolId: toolId || "" });
    if (!res || !res.ok) {
      appendMessage("agent", `<div class="tc-banner warn">${esc(res?.error || "Suche fehlgeschlagen.")}</div>`);
      return;
    }
    if (!res.matches.length) {
      appendMessage(
        "agent",
        `Keine Treffer fuer <code>${esc(query)}</code> in deinen aktuell heruntergeladenen Repos gefunden (${esc(res.checkedAt)}).
         <div class="tc-muted" style="margin-top:4px;">Pruefe unter <strong>Tools &amp; Updates</strong>, ob alle 5 Repos lokal geladen sind.</div>`,
        [{ label: "Zu Tools & Updates", action: "switch_tab:tools" }]
      );
      return;
    }
    const listHtml = res.matches.slice(0, 15).map((m) =>
      `<li><strong>${esc(m.repo)}</strong> · <code>${esc(m.file)}${m.line ? ":" + m.line : ""}</code><br/><span class="tc-muted">${esc(m.preview)}</span></li>`
    ).join("");
    appendMessage(
      "agent",
      `<strong>Code-Suche nach <code>${esc(query)}</code>: ${res.count} Treffer</strong> <span class="tc-muted">(Quelle: Lokale Repos · ${esc(res.checkedAt)})</span>
       <ul style="margin:6px 0 0 18px;padding:0;">${listHtml}</ul>`
    );
  }

  function showTabContextHelp() {
    const snap = getBridge().getStateSnapshot ? getBridge().getStateSnapshot() : {};
    if (!snap.loggedIn) {
      appendMessage(
        "agent",
        `<strong>Hilfe zum Anmeldebildschirm</strong>
         <ul style="margin:6px 0 0 18px;padding:0;">
           <li><strong>Studio-Admin:</strong> Melde dich rechts mit dem Admin-Zugang an, um alle 5 Tools, Pfade, Verbindungen und Coding-Nutzer-Anfragen zu verwalten.</li>
           <li><strong>Coding-Nutzer:</strong> Registriere dich links (Passwort mindestens 6 Zeichen, Gross-/Kleinbuchstaben + Zahl/Sonderzeichen). Danach schaltet dich der Admin frei.</li>
           <li><strong>App aktualisieren:</strong> Geht schon direkt oben rechts in der Leiste.</li>
         </ul>`,
        [{ label: "GitHub-Anmeldung erklaeren", action: "show_github_help" }]
      );
      return;
    }
    const tab = snap.activeTab || "tools";
    const h = TAB_HELP[tab] || TAB_HELP.tools;
    appendMessage(
      "agent",
      `<strong>${esc(h.title)}</strong>
       <ul style="margin:6px 0 0 18px;padding:0;">${h.bullets.map((b) => `<li>${b}</li>`).join("")}</ul>`,
      [
        { label: "Voll-Diagnose", action: "run_diagnostics", primary: true },
        { label: "Aenderungen (5 Tools)", action: "inspect_changes" }
      ]
    );
  }

  function showToolsOverviewInAgent() {
    const items = Object.values(TOOLS_KNOWLEDGE).map((t) =>
      `<div style="padding:7px 8px;border:1px solid #e2e8f0;border-radius:8px;margin-top:6px;background:#f8fafc;">
        <strong>${esc(t.repo)}</strong> <span class="tc-badge neutral">${esc(t.branch)}</span> · <span class="tc-muted">${esc(t.tech)}</span>
        <div style="margin-top:3px;">${esc(t.summary)}</div>
        <div class="tc-muted" style="margin-top:3px;"><strong>Hinweis:</strong> ${esc(t.tips)}</div>
      </div>`
    ).join("");
    appendMessage(
      "agent",
      `<strong>Ueberblick ueber alle 5 FitnessKind-Programme:</strong>${items}`,
      [
        { label: "Aenderungen jetzt pruefen", action: "inspect_changes", primary: true },
        { label: "Alle aktualisieren", action: "update_all" }
      ]
    );
  }

  function showSpecificToolDetail(toolId) {
    const info = TOOLS_KNOWLEDGE[toolId];
    if (!info) return showToolsOverviewInAgent();
    const snap = getBridge().getStateSnapshot ? getBridge().getStateSnapshot() : {};
    const live = (snap.tools || []).find((x) => x.id === toolId);
    const liveLine = live
      ? `<div class="tc-banner ${live.updateAvailable ? "warn" : "ok"}" style="margin:6px 0;">
           Lokal: <code>${esc(live.localHead || "nicht geladen")}</code> · GitHub (${esc(info.branch)}): <code>${esc(live.remoteHead || "-")}</code> · ${live.updateAvailable ? "Update verfuegbar" : (live.localExists ? "Aktuell" : "Noch nicht geladen")}
         </div>`
      : "";
    appendMessage(
      "agent",
      `<strong>${esc(info.repo)}</strong> <span class="tc-badge neutral">Branch: ${esc(info.branch)}</span>
       <div class="tc-muted">${esc(info.tech)}</div>
       ${liveLine}
       <p style="margin:6px 0;">${esc(info.summary)}</p>
       <div><strong>Wichtige Dateien:</strong><ul style="margin:4px 0 6px 18px;padding:0;">${info.keyPaths.map((p) => `<li><code>${esc(p)}</code></li>`).join("")}</ul></div>
       <div class="tc-muted"><strong>Tipp:</strong> ${esc(info.tips)}</div>`,
      [
        { label: `${info.repo} oeffnen`, action: "open_tool:" + toolId, primary: true },
        { label: `${info.repo} nur aktualisieren`, action: "update_tool:" + toolId },
        { label: "Aenderungen pruefen", action: "inspect_changes" }
      ]
    );
  }

  async function executeAgentAction(actionStr) {
    const bridge = getBridge();
    const desktop = getDesktop();
    const act = String(actionStr || "");

    if (act === "run_diagnostics") return runDiagnosticsInAgent();
    if (act === "inspect_changes") return runChangeRadarInAgent();
    if (act === "show_github_help") return showGitHubLoginHelpInAgent();
    if (act === "tools_overview") return showToolsOverviewInAgent();
    if (act === "context_help") return showTabContextHelp();

    if (act === "launch_gh_auth") {
      const res = bridge.triggerGhAuthLogin ? await bridge.triggerGhAuthLogin(null) : null;
      if (res && res.ok) {
        appendMessage(
          "agent",
          `<div class="tc-banner ok">${esc(res.message)}</div>
           <p class="tc-muted">Sobald du im Browser bestaetigt hast, klicke unten auf <strong>Verbindung pruefen &amp; Update starten</strong>.</p>`,
          [
            { label: "github.com/login/device oeffnen", action: "open_ext:https://github.com/login/device" },
            { label: "Verbindung pruefen & Update starten", action: "check_gh_and_update", primary: true }
          ]
        );
      } else if (res && res.ghInstalled === false) {
        appendMessage(
          "agent",
          `<div class="tc-banner warn">${esc(res.error)}</div>`,
          [
            { label: "GitHub CLI jetzt installieren (winget)", action: "launch_gh_install", primary: true },
            { label: "cli.github.com oeffnen", action: "open_ext:https://cli.github.com/" }
          ]
        );
      } else {
        appendMessage("agent", `<div class="tc-banner err">${esc(res?.error || "Konnte PowerShell nicht starten.")}</div>`);
      }
      return;
    }

    if (act === "launch_gh_install") {
      const res = bridge.triggerGhInstall ? await bridge.triggerGhInstall(null) : null;
      appendMessage(
        "agent",
        `<div class="tc-banner ${res && res.ok ? "ok" : "warn"}">${esc(res?.message || res?.error || "Bitte GitHub CLI ueber cli.github.com installieren.")}</div>`,
        [{ label: "cli.github.com oeffnen", action: "open_ext:https://cli.github.com/" }]
      );
      return;
    }

    if (act === "check_gh_and_update") {
      if (bridge.refreshGitHubStatus) await bridge.refreshGitHubStatus();
      if (bridge.checkSelfUpdate) await bridge.checkSelfUpdate(false);
      return;
    }

    if (act === "open_self_update") {
      if (bridge.checkSelfUpdate) await bridge.checkSelfUpdate(false);
      return;
    }

    if (act === "update_all") {
      if (bridge.switchTab) bridge.switchTab("tools");
      if (bridge.handleUpdateAllTools) bridge.handleUpdateAllTools();
      appendMessage("agent", `<div class="tc-banner ok">Warteschlange fuer <strong>Alle aktualisieren</strong> wurde gestartet! Du siehst den Live-Fortschritt direkt auf der Startseite.</div>`);
      return;
    }

    if (act === "sync_live") {
      if (bridge.syncAllStateLive) await bridge.syncAllStateLive("agent");
      appendMessage("agent", `<div class="tc-banner ok">Alle Staende wurden live ohne Neustart neu abgeglichen (${esc(nowBerlin())}).</div>`);
      return;
    }

    if (act === "test_notification") {
      if (desktop && typeof desktop.sendWindowsNotification === "function") {
        const res = await desktop.sendWindowsNotification({
          title: "FitnessKind Coding-Agent · Test",
          body: "Windows-Benachrichtigungen funktionieren einwandfrei!",
          focusTab: "tools"
        });
        appendMessage("agent", `<div class="tc-banner ${res && res.ok ? "ok" : "warn"}">${res && res.ok ? "Windows-Test-Benachrichtigung wurde gesendet." : esc(res?.error || "Nicht unterstuetzt.")}</div>`);
      }
      return;
    }

    if (act.startsWith("open_ext:")) {
      const url = act.slice("open_ext:".length);
      if (bridge.openExternalUrl) await bridge.openExternalUrl(url);
      return;
    }

    if (act.startsWith("switch_tab:")) {
      const tab = act.slice("switch_tab:".length);
      if (bridge.switchTab) bridge.switchTab(tab);
      return;
    }

    if (act.startsWith("open_tool:")) {
      const tid = act.slice("open_tool:".length);
      if (bridge.switchTab) bridge.switchTab("tools");
      if (bridge.handleUpdateAndOpenTool) bridge.handleUpdateAndOpenTool(tid, false);
      appendMessage("agent", `<div class="tc-banner ok"><strong>${esc(tid)}</strong> wird geprueft/aktualisiert und direkt geoeffnet.</div>`);
      return;
    }

    if (act.startsWith("update_tool:")) {
      const tid = act.slice("update_tool:".length);
      if (bridge.switchTab) bridge.switchTab("tools");
      if (bridge.handleToolDownloadOrUpdate) bridge.handleToolDownloadOrUpdate(tid, false);
      appendMessage("agent", `<div class="tc-banner ok"><strong>${esc(tid)}</strong> wurde in die Update-Warteschlange eingereiht.</div>`);
    }
  }

  async function handleUserPrompt(rawText) {
    const text = String(rawText || "").trim();
    if (!text) return;
    appendMessage("user", text);

    const low = text.toLowerCase();

    // 1. Explizite Code-Suche: "suche <begriff>" / "finde <begriff>"
    const searchMatch = text.match(/^(?:suche|finde|search|code)\s+(.+)$/i);
    if (searchMatch && searchMatch[1].trim().length >= 2) {
      await runCodeSearchInAgent(searchMatch[1].trim(), "");
      return;
    }

    // 2. GitHub / gh auth / Anmeldung / Update-Fehler
    if (/(gh\s*auth|github|anmeld|login|device|cli|token|oauth|update\s*geht\s*nicht|kann\s*nicht\s*updaten)/i.test(low)) {
      showGitHubLoginHelpInAgent();
      return;
    }

    // 3. Voll-Diagnose / Systempruefung / Probleme
    if (/(diagnos|pruef|check|fehler|problem|kaputt|status|gesundheit|warum)/i.test(low) && !/(aenderung|diff|commit|neu)/i.test(low)) {
      await runDiagnosticsInAgent();
      return;
    }

    // 4. Aenderungen / Diffs / Was ist neu ueber alle 5 Tools
    if (/(aenderung|änderung|geaendert|geändert|diff|commit|was\s+ist\s+neu|unterschied|parit|aktuell|update.*verf)/i.test(low)) {
      await runChangeRadarInAgent();
      return;
    }

    // 5. Alle aktualisieren / Warteschlange
    if (/(alle\s+aktualisier|update\s+all|warteschlange|queue|ladebalken|fortschritt)/i.test(low)) {
      appendMessage(
        "agent",
        `<strong>Update-Warteschlange &amp; „Alle aktualisieren“</strong>
         <p style="margin:6px 0;">Mit <strong>Alle aktualisieren</strong> werden alle ausstehenden Programme geordnet nacheinander ueber die FIFO-Warteschlange aktualisiert (inkl. Live-Ladebalken pro App und automatischem Backup). Together Coding wird dabei automatisch als Letztes aktualisiert.</p>`,
        [
          { label: "Alle aktualisieren jetzt starten", action: "update_all", primary: true },
          { label: "Aenderungen vorher ansehen", action: "inspect_changes" }
        ]
      );
      return;
    }

    // 6. Direkter Oeffnen-Wunsch fuer ein konkretes Tool
    if (/(oeffne|öffne|starte)/i.test(low)) {
      if (/(android|v6|fitnesskindv6)/i.test(low)) return executeAgentAction("open_tool:FitnessKindV6");
      if (/(studio\s*manager|webtoolfkwindows)/i.test(low)) return executeAgentAction("open_tool:WebToolFKWindowsApp");
      if (/(member|webappfk)/i.test(low)) return executeAgentAction("open_tool:WebAppFKWindowsApp");
      if (/(webtool|browser|webapp)/i.test(low)) return executeAgentAction("open_tool:WebToolFK");
      if (/(together)/i.test(low)) return executeAgentAction("open_tool:FitnessKindTogetherCoding");
    }

    // 7. Windows-Benachrichtigungen / Neustart
    if (/(benachrichtigung|notification|toast|meldung|neustart|live)/i.test(low)) {
      appendMessage(
        "agent",
        `<strong>Windows-Benachrichtigungen &amp; neustartfreier Live-Abgleich</strong>
         <ul style="margin:6px 0 0 18px;padding:0;">
           <li>Together Coding meldet neue Updates fuer alle 5 Tools automatisch ueber das Windows-Infocenter (duplikatfrei pro Commit-SHA).</li>
           <li>Nach jedem Update aktualisiert Together Coding alle Staende, Commit-SHAs und gruenen <strong>Oeffnen</strong>-Buttons sofort live ohne Neustart.</li>
         </ul>`,
        [
          { label: "Test-Benachrichtigung senden", action: "test_notification", primary: true },
          { label: "Jetzt live abgleichen", action: "sync_live" }
        ]
      );
      return;
    }

    // 8. Spezifisches FitnessKind-Tool erklaeren
    if (/(fitnesskindv6|android\s*app)/i.test(low)) return showSpecificToolDetail("FitnessKindV6");
    if (/(webtoolfkwindows|studio\s*manager\s*windows)/i.test(low)) return showSpecificToolDetail("WebToolFKWindowsApp");
    if (/(webappfkwindows|member\s*app)/i.test(low)) return showSpecificToolDetail("WebAppFKWindowsApp");
    if (/(webtoolfk|studiomanager)/i.test(low)) return showSpecificToolDetail("WebToolFK");
    if (/(togethercoding|together\s*coding)/i.test(low)) return showSpecificToolDetail("FitnessKindTogetherCoding");
    if (/(alle\s*5|alle\s*tools|uebersicht|übersicht|programme)/i.test(low)) return showToolsOverviewInAgent();

    // 9. Hilfe zum aktuellen Reiter
    if (/(reiter|tab|wofuer|wofür|hilfe|erklaer|erklär)/i.test(low) && !/(briefkopf|wiedervorlage|ticket|rfid|sepa|apk|community)/i.test(low)) {
      showTabContextHelp();
      return;
    }

    // 10. FitnessKind-Feature-Wissen (Briefkopf, Wiedervorlagen, Ticket, SEPA, RFID, Community, Map, APK, Mail-Dienst...)
    const matchedFeatures = FEATURE_LOCATIONS.filter((f) => f.keys.some((k) => low.includes(k)));
    if (matchedFeatures.length > 0) {
      const html = matchedFeatures.map((f) => `<div style="margin-bottom:6px;"><strong>${esc(f.title)}:</strong> ${f.text}</div>`).join("");
      const firstKey = matchedFeatures[0].keys[0];
      appendMessage(
        "agent",
        html,
        [
          { label: `Im Code nach "${firstKey}" suchen`, action: "search_code:" + firstKey, primary: true },
          { label: "Aenderungen (5 Tools) pruefen", action: "inspect_changes" }
        ]
      );
      return;
    }

    // 11. Intelligenter Fallback: Suche direkt in allen lokalen FitnessKind-Projekten!
    const desktop = getDesktop();
    if (desktop && typeof desktop.agentSearchLocalCode === "function" && text.length >= 3 && text.length <= 40) {
      await runCodeSearchInAgent(text, "");
      return;
    }

    appendMessage(
      "agent",
      `Ich helfe dir gern im gesamten Together Coding und fuer alle 5 FitnessKind-Tools! Probiere zum Beispiel:
       <ul style="margin:6px 0 0 18px;padding:0;">
         <li><strong>„Voll-Diagnose“</strong> — prueft GitHub, Git, Node, Pfade, Cloud &amp; alle 5 Repos live</li>
         <li><strong>„Was hat sich geaendert?“</strong> — zeigt echte Commits, geaenderte Dateien &amp; Neustart-Risiken</li>
         <li><strong>„GitHub anmelden“</strong> — startet den 1-Klick-Assistenten fuer <code>gh auth login --web</code></li>
         <li><strong>„suche Briefkopf“</strong> oder <strong>„suche RFID“</strong> — durchsucht alle 5 lokalen Repos</li>
         <li><strong>„Oeffne Studiomanager“</strong> oder <strong>„Alle aktualisieren“</strong> — fuehrt Aktionen direkt aus</li>
       </ul>`,
      [
        { label: "Voll-Diagnose", action: "run_diagnostics", primary: true },
        { label: "Aenderungen (5 Tools)", action: "inspect_changes" },
        { label: "Alle 5 Tools erklaeren", action: "tools_overview" }
      ]
    );
  }

  function bindAgentUI() {
    const fab = $("tcAgentFab");
    const topBtn = $("tcBtnOpenAgentTop");
    const closeBtn = $("tcAgentCloseBtn");
    const clearBtn = $("tcAgentClearBtn");
    const quickBar = $("tcAgentQuickBar");
    const form = $("tcAgentForm");
    const input = $("tcAgentInput");
    const messages = $("tcAgentMessages");

    if (fab) fab.addEventListener("click", toggleDrawer);
    if (topBtn) topBtn.addEventListener("click", toggleDrawer);
    if (closeBtn) closeBtn.addEventListener("click", closeDrawer);
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        if (messages) messages.innerHTML = "";
        showWelcomeMessage();
      });
    }

    if (quickBar) {
      quickBar.addEventListener("click", (ev) => {
        const chip = ev.target.closest("[data-agent-quick]");
        if (!chip) return;
        const kind = chip.getAttribute("data-agent-quick");
        if (kind === "diagnose") runDiagnosticsInAgent();
        else if (kind === "changes") runChangeRadarInAgent();
        else if (kind === "github") showGitHubLoginHelpInAgent();
        else if (kind === "update_all") executeAgentAction("update_all");
        else if (kind === "context") showTabContextHelp();
        else if (kind === "tools_overview") showToolsOverviewInAgent();
      });
    }

    if (messages) {
      messages.addEventListener("click", (ev) => {
        const btn = ev.target.closest("[data-agent-action]");
        if (!btn) return;
        const act = btn.getAttribute("data-agent-action");
        if (act && act.startsWith("search_code:")) {
          runCodeSearchInAgent(act.slice("search_code:".length), "");
          return;
        }
        executeAgentAction(act);
      });
    }

    if (form) {
      form.addEventListener("submit", (ev) => {
        ev.preventDefault();
        if (!input) return;
        const val = input.value.trim();
        if (!val) return;
        input.value = "";
        handleUserPrompt(val);
      });
    }

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && agentState.open) closeDrawer();
    });
  }

  window.FKCodingAgent = {
    open: openDrawer,
    close: closeDrawer,
    toggle: toggleDrawer,
    ask: (q) => { openDrawer(); return handleUserPrompt(q); },
    runDiagnostics: () => { openDrawer(); return runDiagnosticsInAgent(); },
    runChangeRadar: () => { openDrawer(); return runChangeRadarInAgent(); },
    showGitHubHelp: () => { openDrawer(); showGitHubLoginHelpInAgent(); },
    onTabChanged: (tabName) => {
      const sub = $("tcAgentSubtitle");
      if (sub && TAB_HELP[tabName]) {
        sub.textContent = `Aktiv: ${TAB_HELP[tabName].title} · Kennt alle 5 FitnessKind-Tools`;
      }
    },
    onToolsUpdated: (tools) => {
      agentState.lastTools = Array.isArray(tools) ? tools : [];
      const outdatedCount = agentState.lastTools.filter((t) => t && t.updateAvailable).length;
      const errCount = agentState.lastDiagnostics
        ? agentState.lastDiagnostics.issues.filter((i) => i.severity === "err").length
        : 0;
      updateBadges(errCount > 0 ? errCount : outdatedCount, errCount > 0);
    },
    TOOLS_KNOWLEDGE,
    FEATURE_LOCATIONS
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindAgentUI);
  } else {
    bindAgentUI();
  }
})();
