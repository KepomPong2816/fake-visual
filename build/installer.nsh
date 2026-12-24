!include "LogicLib.nsh"

!ifndef BUILD_UNINSTALLER

!include "nsDialogs.nsh"
!include "WinMessages.nsh"

Var InstallOBS
Var InstallVBCable
Var DriversDialog
Var ChkOBS
Var ChkVBCable
Var WasCancelled
Var IsOnWelcomePage
Var IsOnDriversPage
Var IsOnFinishPage
Var IsOnCancelledPage
Var CancelledDialog
Var CancelledTitleFont

!define MUI_CUSTOMFUNCTION_ABORT OnUserAbort

!macro customInit
  StrCpy $InstallOBS "0"
  StrCpy $InstallVBCable "0"
  StrCpy $DriversDialog "0"
  StrCpy $WasCancelled "0"
  StrCpy $IsOnWelcomePage "0"
  StrCpy $IsOnDriversPage "0"
  StrCpy $IsOnFinishPage "0"
  StrCpy $IsOnCancelledPage "0"
!macroend

!macro customHeader
  Function OnUserAbort
    ${If} $IsOnCancelledPage == "1"
    ${OrIf} $IsOnFinishPage == "1"
      Return
    ${EndIf}

    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Are you sure you want to cancel the Fake Visual Studio installation?" IDYES DoCancel
    Abort

    DoCancel:
      StrCpy $WasCancelled "1"
      FindWindow $1 "#32770" "" $HWNDPARENT

      ; Check standard built-in dialog control IDs first to prevent stale HWND collisions
      ${If} $IsOnWelcomePage == "1"
        StrCpy $0 6
      ${Else}
        GetDlgItem $2 $1 1004
        ${If} $2 != 0
          StrCpy $0 2
        ${Else}
          GetDlgItem $2 $1 1019
          ${If} $2 != 0
            StrCpy $0 4
          ${Else}
            GetDlgItem $2 $1 1000
            ${If} $2 != 0
              StrCpy $0 5
            ${ElseIf} $IsOnDriversPage == "1"
              StrCpy $0 3
            ${Else}
              StrCpy $0 6
            ${EndIf}
          ${EndIf}
        ${EndIf}
      ${EndIf}

      StrCpy $IsOnDriversPage "0"
      StrCpy $DriversDialog "0"
      SendMessage $HWNDPARENT 0x0408 $0 0
      Abort
  FunctionEnd
!macroend

!macro customWelcomePage
  Function WelcomePagePre
    ${If} ${isUpdated}
      Abort
    ${EndIf}
  FunctionEnd

  Function WelcomePageShow
    StrCpy $IsOnWelcomePage "1"
    StrCpy $IsOnDriversPage "0"
    StrCpy $DriversDialog "0"
  FunctionEnd

  Function WelcomePageLeave
    StrCpy $IsOnWelcomePage "0"
  FunctionEnd

  !define MUI_PAGE_CUSTOMFUNCTION_PRE WelcomePagePre
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW WelcomePageShow
  !define MUI_PAGE_CUSTOMFUNCTION_LEAVE WelcomePageLeave
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customPageAfterChangeDir
  Page custom DriversPageCreate DriversPageLeave

  Function DriversPageCreate
    ${If} ${isUpdated}
      Abort
    ${EndIf}

    StrCpy $IsOnDriversPage "1"
    !insertmacro MUI_HEADER_TEXT "Optional Virtual Drivers" "Choose optional third-party drivers for Virtual Camera and Virtual Mic."

    nsDialogs::Create 1018
    Pop $DriversDialog
    ${If} $DriversDialog == error
      StrCpy $IsOnDriversPage "0"
      Abort
    ${EndIf}

    ${NSD_CreateLabel} 0 0 100% 28u "Both tools below are optional and are NOT bundled with Fake Visual Studio. If selected, their official installers will be downloaded and launched during setup (note: VB-Cable kernel driver requires Windows x64)."
    Pop $0

    ${NSD_CreateCheckbox} 8u 38u 95% 16u "Install OBS Studio (provides OBS Virtual Camera for Discord / Zoom)"
    Pop $ChkOBS
    ${If} $InstallOBS == ${BST_CHECKED}
      ${NSD_Check} $ChkOBS
    ${EndIf}

    ${NSD_CreateCheckbox} 8u 60u 95% 16u "Install VB-Audio Virtual Cable (provides Virtual Mic for Discord / Zoom; x64)"
    Pop $ChkVBCable
    ${If} $InstallVBCable == ${BST_CHECKED}
      ${NSD_Check} $ChkVBCable
    ${EndIf}

    ${NSD_CreateLabel} 0 92u 100% 28u "Tip: You can skip both now and install them later from the Setup Guide inside Fake Visual Studio. An active internet connection is required when downloading."
    Pop $0

    nsDialogs::Show
  FunctionEnd

  Function DriversPageLeave
    ${NSD_GetState} $ChkOBS $InstallOBS
    ${NSD_GetState} $ChkVBCable $InstallVBCable
    StrCpy $IsOnDriversPage "0"
    StrCpy $DriversDialog "0"
  FunctionEnd
!macroend

!macro customInstall
  ${If} $InstallOBS == ${BST_CHECKED}
  ${OrIf} $InstallVBCable == ${BST_CHECKED}
    File /oname=$PLUGINSDIR\install-drivers.ps1 "${BUILD_RESOURCES_DIR}\install-drivers.ps1"
  ${EndIf}

  ${If} $InstallOBS == ${BST_CHECKED}
    SetDetailsPrint textonly
    DetailPrint "Downloading and launching OBS Studio installer..."
    nsExec::Exec '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$PLUGINSDIR\install-drivers.ps1" -Target obs'
    Pop $0
    ${If} $0 != 0
      MessageBox MB_OK|MB_ICONINFORMATION "Could not automatically download or launch OBS Studio (offline or blocked).$\r$\n$\r$\nFake Visual Studio will finish installing. You can download OBS Studio anytime from https://obsproject.com/download"
    ${EndIf}
  ${EndIf}

  ${If} $InstallVBCable == ${BST_CHECKED}
    SetDetailsPrint textonly
    DetailPrint "Downloading and launching VB-Audio Virtual Cable installer..."
    nsExec::Exec '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$PLUGINSDIR\install-drivers.ps1" -Target vbcable'
    Pop $0
    ${If} $0 != 0
      MessageBox MB_OK|MB_ICONINFORMATION "Could not automatically download or launch VB-Audio Virtual Cable (offline or blocked).$\r$\n$\r$\nFake Visual Studio will finish installing. You can download VB-Cable anytime from https://vb-audio.com/Cable/"
    ${EndIf}
  ${EndIf}

  SetDetailsPrint none
!macroend

!macro customFinishPage
  !ifndef HIDE_RUN_AFTER_FINISH
    Function StartApp
      ${If} ${isUpdated}
        StrCpy $1 "--updated"
      ${Else}
        StrCpy $1 ""
      ${EndIf}
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
    FunctionEnd

    !define MUI_FINISHPAGE_RUN
    !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !endif

  Function FinishPagePre
    ${If} $WasCancelled == "1"
      Abort
    ${EndIf}
  FunctionEnd

  Function FinishPageShow
    StrCpy $IsOnFinishPage "1"
    StrCpy $IsOnDriversPage "0"
    StrCpy $DriversDialog "0"
  FunctionEnd

  !define MUI_PAGE_CUSTOMFUNCTION_PRE FinishPagePre
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW FinishPageShow
  !insertmacro MUI_PAGE_FINISH

  Page custom CancelledPageCreate CancelledPageLeave

  Function CancelledPageCreate
    ${If} $WasCancelled != "1"
      Abort
    ${EndIf}

    StrCpy $IsOnCancelledPage "1"
    !insertmacro MUI_HEADER_TEXT "Installation Cancelled" "Fake Visual Studio setup did not complete."

    nsDialogs::Create 1018
    Pop $CancelledDialog
    ${If} $CancelledDialog == error
      Abort
    ${EndIf}

    GetDlgItem $0 $HWNDPARENT 3
    ShowWindow $0 ${SW_HIDE}

    GetDlgItem $0 $HWNDPARENT 2
    ShowWindow $0 ${SW_HIDE}

    GetDlgItem $0 $HWNDPARENT 1
    EnableWindow $0 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:Close"

    ${NSD_CreateLabel} 0 8u 100% 20u "Installation Cancelled"
    Pop $0
    CreateFont $CancelledTitleFont "Segoe UI" 13 700
    SendMessage $0 ${WM_SETFONT} $CancelledTitleFont 0

    ${NSD_CreateLabel} 0 36u 100% 48u "Fake Visual Studio installation was cancelled before completion.$\r$\n$\r$\nNo optional drivers were installed after cancellation. You can run this installer again anytime to complete setup."
    Pop $0

    nsDialogs::Show
  FunctionEnd

  Function CancelledPageLeave
    ; Consistently report non-zero exit code when user clicks Close on cancelled page (BUG-53)
    SetErrorLevel 1
  FunctionEnd
!macroend

!else

!macro customUnInstall
  ; Always stop sidecar before removing files, including during --updated upgrades (BUG-54)
  nsExec::Exec '"$SYSDIR\taskkill.exe" /IM fake-visual-engine.exe /T /F'
  Pop $0

  ${IfNot} ${isUpdated}
    SetShellVarContext current
    RMDir /r "$APPDATA\Fake Visual Studio"
    RMDir /r "$APPDATA\fake-visual-studio"
    RMDir /r "$APPDATA\fake-visual"
    RMDir /r "$LOCALAPPDATA\Fake Visual Studio"
    RMDir /r "$LOCALAPPDATA\fake-visual-studio"
    RMDir /r "$LOCALAPPDATA\fake-visual"
    RMDir /r "$LOCALAPPDATA\fake-visual-updater"
    RMDir /r "$LOCALAPPDATA\fake-visual-studio-updater"
    RMDir /r "$LOCALAPPDATA\Programs\Fake Visual Studio"
    RMDir /r "$LOCALAPPDATA\Programs\fake-visual-studio"
    RMDir /r "$TEMP\fv-obs-setup"
    RMDir /r "$TEMP\fv-vbcable-setup"

    DeleteRegKey HKCU "${INSTALL_REGISTRY_KEY}"
    DeleteRegKey HKCU "${UNINSTALL_REGISTRY_KEY}"

    ${If} $installMode == "all"
      SetShellVarContext all
      RMDir /r "$APPDATA\Fake Visual Studio"
      RMDir /r "$APPDATA\fake-visual-studio"
      RMDir /r "$APPDATA\fake-visual"
    ${EndIf}
  ${EndIf}
!macroend

!endif
