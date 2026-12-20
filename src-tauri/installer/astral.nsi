; ASTRAL Launcher | Tauri 2 NSIS template
Unicode true
ManifestDPIAware true
!include "LogicLib.nsh"
!include "nsDialogs.nsh"
!include "WinMessages.nsh"
!include "FileFunc.nsh"
!include "x64.nsh"
!define MULTIUSER_EXECUTIONLEVEL Highest
!define MULTIUSER_INSTALLMODE_DEFAULT_CURRENTUSER
!define MULTIUSER_INSTALLMODE_COMMANDLINE
!define MULTIUSER_INSTALLMODE_INSTDIR "ASTRAL Launcher"
!define MULTIUSER_USE_PROGRAMFILES64
!include "MultiUser.nsh"
!define APP "ASTRAL Launcher"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\app.astral.launcher"
!define BG 0A0A0D
!define FG F2F2F5
!define ACCENT A497FF
!define PANEL 1C1C24
Name "ASTRAL Launcher"
Caption "ASTRAL Launcher Setup"
OutFile "{{out_file}}"
Icon "{{installer_icon}}"
UninstallIcon "{{installer_icon}}"
BrandingText "ASTRAL   /   {{version}}"
SetCompressor /SOLID lzma
!searchreplace BINDIR "{{main_binary_path}}" "astral.exe" ""
!if /FileExists "${BINDIR}WebView2Loader.dll"
 !define DYNAMIC_WEBVIEW
!endif
ShowInstDetails nevershow
InstallColors F2F2F5 0A0A0D
InstallDir "$LOCALAPPDATA\Programs\ASTRAL Launcher"
XPStyle off
Var screen
Var logo
Var image
Var font
Var normal
Var path
Var shortcut
Var all
Var personal
Var run
Var createIcon
Page custom Welcome
Page custom Options LeaveOptions
Page custom DirectoryPage LeaveDirectory
Page instfiles "" Progress
Page custom Finish LeaveFinish
UninstPage uninstConfirm
UninstPage instfiles
LoadLanguageFile "${NSISDIR}\Contrib\Language files\English.nlf"
LoadLanguageFile "${NSISDIR}\Contrib\Language files\Russian.nlf"
!macro text id en ru
 LangString ${id} ${LANG_ENGLISH} "${en}"
 LangString ${id} ${LANG_RUSSIAN} "${ru}"
!macroend
!insertmacro text welcome "Welcome to ASTRAL Launcher" "Установка ASTRAL Launcher"
!insertmacro text intro "This will install ASTRAL Launcher on your computer." "Мастер установит ASTRAL Launcher на ваш компьютер."
!insertmacro text options "Installation options" "Параметры установки"
!insertmacro text desktop "Create a desktop shortcut" "Создать ярлык на рабочем столе"
!insertmacro text scope "Installation scope" "Доступ к приложению"
!insertmacro text all "Install for all users" "Для всех пользователей"
!insertmacro text me "Install for me only" "Только для меня"
!insertmacro text location "Destination directory" "Папка установки"
!insertmacro text browse "Browse..." "Обзор..."
!insertmacro text invalid "Choose an absolute path in a dedicated folder." "Укажите полный путь к отдельной папке."
!insertmacro text wrongArch "ASTRAL Launcher requires 64-bit Windows." "Для ASTRAL Launcher нужна 64-разрядная версия Windows."
!insertmacro text occupied "Select an empty folder or the original ASTRAL Launcher folder." "Выберите пустую папку или папку установленного ASTRAL Launcher."
!insertmacro text installing "Installing ASTRAL Launcher" "Идёт установка ASTRAL Launcher"
!insertmacro text finish "Installation complete" "Установка завершена"
!insertmacro text done "ASTRAL Launcher has been successfully installed." "ASTRAL Launcher успешно установлен."
!insertmacro text launch "Launch ASTRAL Launcher" "Запустить ASTRAL Launcher"
!insertmacro text web "Install Microsoft Edge WebView2 Runtime before continuing. Open the Microsoft download page?" "Установите Microsoft Edge WebView2 Runtime. Открыть страницу загрузки Microsoft?"
!insertmacro text locked "Close ASTRAL Launcher before continuing." "Закройте ASTRAL Launcher перед продолжением."
!insertmacro text install "Install" "Установить"
!insertmacro text end "Finish" "Готово"
Function .onInit
 ${IfNot} ${RunningX64}
 MessageBox MB_ICONSTOP "$(wrongArch)" /SD IDOK
 Abort
 ${EndIf}
 !insertmacro MULTIUSER_INIT
 InitPluginsDir
 File /oname=$PLUGINSDIR\astral.ico "{{installer_icon}}"
 CreateFont $font "Segoe UI" 15 700
 CreateFont $normal "Segoe UI" 10 400
 StrCpy $createIcon 1
 SetRegView 32
 ReadRegStr $0 HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
 ${If} $0 == ""
 ReadRegStr $0 HKCU "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
 ${EndIf}
 ${If} $0 == ""
 MessageBox MB_YESNO|MB_ICONEXCLAMATION "$(web)" /SD IDNO IDNO +2
 ExecShell "open" "https://developer.microsoft.com/microsoft-edge/webview2/"
 Abort
 ${EndIf}
 SetRegView 64
FunctionEnd
Function un.onInit
 !insertmacro MULTIUSER_UNINIT
 SetRegView 64
FunctionEnd
Function Base
 nsDialogs::Create 1018
 Pop $screen
 SetCtlColors $HWNDPARENT F2F2F5 1C1C24
 SetCtlColors $screen F2F2F5 0A0A0D
 GetDlgItem $0 $HWNDPARENT 1
 SetCtlColors $0 0A0A0D A497FF
 SendMessage $0 ${WM_SETFONT} $normal 1
 GetDlgItem $0 $HWNDPARENT 3
 SetCtlColors $0 F2F2F5 1C1C24
FunctionEnd
!macro label y h msg face
 ${NSD_CreateLabel} 0 ${y} 100% ${h} "${msg}"
 Pop $0
 SetCtlColors $0 F2F2F5 0A0A0D
 SendMessage $0 ${WM_SETFONT} ${face} 1
 ${NSD_AddStyle} $0 ${SS_CENTER}
!macroend
Function Mark
 ${NSD_CreateIcon} 0 2u 100% 52u ""
 Pop $logo
 ${NSD_AddStyle} $logo 0x00000200
 SetCtlColors $logo F2F2F5 0A0A0D
 System::Call 'user32::LoadImageW(p 0, w "$PLUGINSDIR\astral.ico", i 1, i 76, i 76, i 16) p.r0'
 StrCpy $image $0
 SendMessage $logo ${STM_SETICON} $image 0
FunctionEnd
Function Welcome
 Call Base
 Call Mark
 !insertmacro label 62u 24u "$(welcome)" $font
 !insertmacro label 94u 28u "$(intro)" $normal
 nsDialogs::Show
 ${NSD_FreeIcon} $image
FunctionEnd
Function Options
 Call Base
 !insertmacro label 5u 23u "$(options)" $font
 ${NSD_CreateCheckbox} 12u 37u 92% 17u "$(desktop)"
 Pop $shortcut
 ${NSD_SetState} $shortcut $createIcon
 ${NSD_CreateLabel} 12u 65u 90% 15u "$(scope)"
 Pop $0
 SetCtlColors $0 A497FF 0A0A0D
 ${NSD_CreateRadioButton} 12u 83u 90% 16u "$(me)"
 Pop $personal
 ${NSD_CreateRadioButton} 12u 102u 90% 16u "$(all)"
 Pop $all
 SetCtlColors $shortcut F2F2F5 0A0A0D
 SetCtlColors $personal F2F2F5 0A0A0D
 SetCtlColors $all F2F2F5 0A0A0D
 ${If} $MultiUser.Privileges != "Admin"
 EnableWindow $all 0
 ${EndIf}
 ${If} $MultiUser.InstallMode == "AllUsers"
 ${NSD_Check} $all
 ${Else}
 ${NSD_Check} $personal
 ${EndIf}
 nsDialogs::Show
FunctionEnd
Function LeaveOptions
 ${NSD_GetState} $shortcut $createIcon
 ${NSD_GetState} $all $0
 ${If} $0 == 1
 Call MultiUser.InstallMode.AllUsers
 ${Else}
 Call MultiUser.InstallMode.CurrentUser
 ${EndIf}
FunctionEnd
Function DirectoryPage
 Call Base
 !insertmacro label 14u 25u "$(location)" $font
 ${NSD_CreateDirRequest} 8u 58u 73% 18u "$INSTDIR"
 Pop $path
 SetCtlColors $path F2F2F5 1C1C24
 ${NSD_CreateBrowseButton} 77% 58u 20% 18u "$(browse)"
 Pop $0
 ${NSD_OnClick} $0 Browse
 GetDlgItem $0 $HWNDPARENT 1
 SendMessage $0 ${WM_SETTEXT} 0 "STR:$(install)"
 nsDialogs::Show
FunctionEnd
Function Browse
 Pop $0
 nsDialogs::SelectFolderDialog "$(location)" "$INSTDIR"
 Pop $0
 ${If} $0 != error
 ${NSD_SetText} $path $0
 ${EndIf}
FunctionEnd
Function LeaveDirectory
 ${NSD_GetText} $path $INSTDIR
 GetFullPathName $1 "$INSTDIR"
 ${If} $1 != $INSTDIR
 MessageBox MB_ICONSTOP "$(invalid)" /SD IDOK
 Abort
 ${EndIf}
 ${GetRoot} "$INSTDIR" $0
 ${If} $0 == ""
 ${OrIf} $INSTDIR == "$0\"
 ${OrIf} $INSTDIR == "$0"
 ${OrIf} $INSTDIR == "$WINDIR"
 ${OrIf} $INSTDIR == "$SYSDIR"
 MessageBox MB_ICONSTOP "$(invalid)"
 Abort
 ${EndIf}
 ; Never mix the installer's own files with other applications.
 ReadRegStr $0 SHCTX "${KEY}" "InstallLocation"
 ${If} $0 != $INSTDIR
 FindFirst $1 $2 "$INSTDIR\*"
 ${DoWhile} $2 != ""
 ${If} $2 != "."
 ${AndIf} $2 != ".."
 FindClose $1
 MessageBox MB_ICONSTOP "$(occupied)" /SD IDOK
 Abort
 ${EndIf}
 FindNext $1 $2
 ${Loop}
 FindClose $1
 ${EndIf}
FunctionEnd
Function Progress
 FindWindow $0 "#32770" "" $HWNDPARENT
 SetCtlColors $0 F2F2F5 0A0A0D
 GetDlgItem $1 $0 1004
 SendMessage $1 0x409 0 0xFF97A4
 SendMessage $1 0x2001 0 0x241C1C
 GetDlgItem $1 $0 1006
 SetCtlColors $1 F2F2F5 0A0A0D
 SendMessage $HWNDPARENT ${WM_SETTEXT} 0 "STR:$(installing)"
FunctionEnd
Section
 SetOutPath "$INSTDIR"
 SetOverwrite on
 File /oname=astral.exe "{{main_binary_path}}"
 !ifdef DYNAMIC_WEBVIEW
 File "/oname=WebView2Loader.dll" "${BINDIR}WebView2Loader.dll"
 !endif
 {{#each resources}}
 File /a "/oname={{this.[1]}}" "{{no-escape @key}}"
 {{/each}}
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 WriteRegStr SHCTX "${KEY}" "DisplayName" "ASTRAL Launcher"
 WriteRegStr SHCTX "${KEY}" "DisplayVersion" "{{version}}"
 WriteRegStr SHCTX "${KEY}" "DisplayIcon" "$INSTDIR\astral.exe"
 WriteRegStr SHCTX "${KEY}" "InstallLocation" "$INSTDIR"
 WriteRegStr SHCTX "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe" /$MultiUser.InstallMode'
 CreateShortcut "$SMPROGRAMS\ASTRAL Launcher.lnk" "$INSTDIR\astral.exe"
 ${If} $createIcon == 1
 CreateShortcut "$DESKTOP\ASTRAL Launcher.lnk" "$INSTDIR\astral.exe"
 ${EndIf}
SectionEnd
Function Finish
 SendMessage $HWNDPARENT ${WM_SETTEXT} 0 "STR:ASTRAL Launcher Setup"
 Call Base
 Call Mark
 !insertmacro label 56u 23u "$(finish)" $font
 !insertmacro label 83u 20u "$(done)" $normal
 ${NSD_CreateCheckbox} 22% 109u 76% 18u "$(launch)"
 Pop $run
 SetCtlColors $run F2F2F5 0A0A0D
 ${NSD_Check} $run
 GetDlgItem $0 $HWNDPARENT 1
 SendMessage $0 ${WM_SETTEXT} 0 "STR:$(end)"
 GetDlgItem $0 $HWNDPARENT 2
 EnableWindow $0 0
 nsDialogs::Show
 ${NSD_FreeIcon} $image
FunctionEnd
Function LeaveFinish
 ${NSD_GetState} $run $0
 ${If} $0 == 1
 Exec '"$WINDIR\explorer.exe" "$INSTDIR\astral.exe"'
 ${EndIf}
FunctionEnd
Section "Uninstall"
 Delete "$INSTDIR\astral.exe"
 IfFileExists "$INSTDIR\astral.exe" 0 +3
 MessageBox MB_ICONSTOP "$(locked)" /SD IDOK
 Abort
 {{#each resources}}
 Delete "$INSTDIR\\{{this.[1]}}"
 {{/each}}
 !ifdef DYNAMIC_WEBVIEW
 Delete "$INSTDIR\WebView2Loader.dll"
 !endif
 Delete "$SMPROGRAMS\ASTRAL Launcher.lnk"
 Delete "$DESKTOP\ASTRAL Launcher.lnk"
 DeleteRegKey SHCTX "${KEY}"
 Delete "$INSTDIR\Uninstall.exe"
 RMDir "$INSTDIR"
SectionEnd
