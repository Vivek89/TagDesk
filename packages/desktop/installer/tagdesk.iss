; Inno Setup script. Build after PyInstaller:  iscc /DAppVersion=0.1.0 packages\desktop\installer\tagdesk.iss
#ifndef AppVersion
  #define AppVersion "0.1.0"
#endif

[Setup]
; Keep AppId fixed forever: it is how upgrades find the existing install.
AppId={{AE1DCBBA-14B2-4013-9FB9-04EA7433694E}
AppName=TagDesk
AppVersion={#AppVersion}
AppPublisher=TagDesk
DefaultDirName={autopf}\TagDesk
DefaultGroupName=TagDesk
; Per-user install by default (no admin); IT can choose per-machine.
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog commandline
OutputDir=..\..\..\dist
OutputBaseFilename=TagDesk-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
; Settings and templates in %APPDATA%\TagDesk are never touched by uninstall.

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; Flags: unchecked

[Files]
Source: "..\..\..\dist\TagDesk\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\TagDesk"; Filename: "{app}\TagDesk.exe"
Name: "{autodesktop}\TagDesk"; Filename: "{app}\TagDesk.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\TagDesk.exe"; Description: "Start TagDesk"; Flags: nowait postinstall skipifsilent
