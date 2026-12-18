!include "FileFunc.nsh"

!macro customInstall
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/NO_DESKTOP=" $R1
  ${If} $R1 == "1"
    Delete "$DESKTOP\FitnessKind Together Coding.lnk"
  ${Else}
    CreateShortCut "$DESKTOP\FitnessKind Together Coding.lnk" "$INSTDIR\FitnessKind Together Coding.exe" "" "$INSTDIR\resources\icon.ico" 0
  ${EndIf}

  CreateDirectory "$SMPROGRAMS\FitnessKind"
  CreateShortCut "$SMPROGRAMS\FitnessKind\FitnessKind Together Coding.lnk" "$INSTDIR\FitnessKind Together Coding.exe" "" "$INSTDIR\resources\icon.ico" 0

  ClearErrors
  ${GetOptions} $R0 "/PIN_TASKBAR=" $R2
  ${If} $R2 == "1"
    nsExec::ExecToLog 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "try { $$p = Join-Path ([Environment]::GetFolderPath(\"Programs\")) \"FitnessKind\"; $$sh = New-Object -ComObject Shell.Application; $$f = $$sh.Namespace($$p); $$it = $$f.ParseName(\"FitnessKind Together Coding.lnk\"); if ($$it) { foreach ($$v in $$it.Verbs()) { if (($$v.Name -replace \"&\",\"\") -match \"Taskleiste anheften|Pin to taskbar|Startleiste\") { $$v.DoIt(); break } } } } catch {}"'
  ${EndIf}

  ; Windows Icon-Cache sofort aktualisieren, damit das offizielle FitnessKind-Logo unmittelbar sichtbar ist
  nsExec::ExecToLog 'ie4uinit.exe -show'
!macroend
