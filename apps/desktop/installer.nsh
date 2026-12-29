!define RUN_KEY "Software\Microsoft\Windows\CurrentVersion\Run"
!define RUN_NAME "app.openmarket.desktop"

; 只给当前用户装，不问“给谁安装”，也不用管理员权限
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!ifndef BUILD_UNINSTALLER
!include LogicLib.nsh
!include nsDialogs.nsh
!include FileFunc.nsh

Var omLinkBox
Var omLink ; 要不要桌面图标：1 要，0 不要，空的是静默安装，不管

!macro customPageAfterChangeDir
  Page custom omOptions omOptionsLeave
!macroend

; 用命令行静默安装时不经过上面那一页，也要守同样的规矩
!macro customInit
  ${If} ${Silent}
    Call omSafeDir
  ${EndIf}
!macroend

!macro customInstall
  ${If} $omLink == 0
    WinShell::UninstShortcut "$newDesktopLink"
    Delete "$newDesktopLink"
  ${ElseIf} $omLink == 1
    CreateShortCut "$newDesktopLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
  ${EndIf}
  System::Call 'shell32::SHChangeNotify(i, i, i, i) v (0x08000000, 0, 0, 0)'
  ; 换了文件夹，开机自动启动也跟着指过去
  ReadRegStr $0 HKCU "${RUN_KEY}" "${RUN_NAME}"
  ${If} $0 != ""
    WriteRegStr HKCU "${RUN_KEY}" "${RUN_NAME}" '"$appExe" --hidden'
  ${EndIf}
  ClearErrors
!macroend

; 下面这些要等安装界面的组件都载入以后才能用
!macro customHeader
AllowRootDirInstall true ; 只选了盘符（D 盘根目录）也能往下走，omSafeDir 会在里面建文件夹

; 选文件夹是第一页，前面没有页了：不藏掉“上一步”的话，点了会直接退出安装。
; 这个函数在显示那一页和每次改路径时都会调用
Function .onVerifyInstDir
  GetDlgItem $0 $HWNDPARENT 3
  ShowWindow $0 ${SW_HIDE}
FunctionEnd

; 卸载时会删掉整个安装文件夹，所以只装进自己的文件夹：空的、还没有的，或者原来就装着 OpenMarket 的。
; 选了放着别的东西的文件夹，就在里面另建一个。自选和设置的文件夹也不能拿来装
Function omSafeDir
  Push $0
  Push $1
  ; 不是完整的路径（没有盘符，也不是网络位置），就用默认的
  StrCpy $0 $INSTDIR 1 1
  StrCpy $1 $INSTDIR 2
  ${If} $0 != ":"
  ${AndIf} $1 != "\\"
    StrCpy $INSTDIR "$LOCALAPPDATA\Programs\OpenMarket"
  ${EndIf}
  StrCpy $1 0
  ${Do}
    StrCpy $0 $INSTDIR 1 -1
    ${If} $0 == "\"
      StrCpy $INSTDIR $INSTDIR -1
    ${EndIf}
    ${If} $INSTDIR == "$LOCALAPPDATA\OpenMarket"
      StrCpy $INSTDIR "$LOCALAPPDATA\Programs\OpenMarket"
    ${EndIf}
    ${If} ${FileExists} "$INSTDIR\OpenMarket.exe"
    ${AndIf} ${FileExists} "$INSTDIR\resources\openmarket\server.js"
      ${ExitDo}
    ${EndIf}
    ${GetFileName} $INSTDIR $0
    ${If} $0 == "OpenMarket"
      ${DirState} $INSTDIR $0
      ${If} $0 != 1
        ${ExitDo}
      ${EndIf}
    ${EndIf}
    StrCpy $INSTDIR "$INSTDIR\OpenMarket"
    IntOp $1 $1 + 1
  ${LoopUntil} $1 > 8
  Pop $1
  Pop $0
FunctionEnd

Function omOptions
  Call omSafeDir
  ${If} $omLink == ""
    StrCpy $omLink 1
    ${If} ${FileExists} "$INSTDIR\OpenMarket.exe"
    ${AndIfNot} ${FileExists} "$DESKTOP\${SHORTCUT_NAME}.lnk"
      StrCpy $omLink 0
    ${EndIf}
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "$(omTitle)" "$(omSub)"
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateLabel} 0 0 100% 12u "$(omWhere)"
  Pop $0
  ${NSD_CreateText} 0 14u 100% 13u "$INSTDIR"
  Pop $0
  SendMessage $0 ${EM_SETREADONLY} 1 0
  ${NSD_CreateCheckbox} 0 42u 100% 12u "$(omDesktop)"
  Pop $omLinkBox
  ${NSD_SetState} $omLinkBox $omLink
  GetDlgItem $0 $HWNDPARENT 3
  ShowWindow $0 ${SW_SHOW}
  EnableWindow $0 1
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 "STR:$(^InstallBtn)"
  nsDialogs::Show
FunctionEnd

Function omOptionsLeave
  ${NSD_GetState} $omLinkBox $omLink
  ; 先试着写一下，写不进去就留在这一页，不要装到一半才出错
  ClearErrors
  CreateDirectory "$INSTDIR"
  FileOpen $0 "$INSTDIR\.om-test" w
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(omDenied)"
    Abort
  ${EndIf}
  FileClose $0
  Delete "$INSTDIR\.om-test"
FunctionEnd

  LangString omTitle 2052 "确认安装"
  LangString omTitle 1033 "Ready to install"
  LangString omSub 2052 "看一下安装位置，选择要不要桌面图标。"
  LangString omSub 1033 "Check the folder and choose whether to add a desktop shortcut."
  LangString omWhere 2052 "会装到这个文件夹，要换就点“上一步”："
  LangString omWhere 1033 "OpenMarket will be installed here. Click Back to change it:"
  LangString omDesktop 2052 "创建桌面快捷方式"
  LangString omDesktop 1033 "Create a desktop shortcut"
  LangString omDenied 2052 "这个文件夹不能写入。请点“上一步”，换一个文件夹。"
  LangString omDenied 1033 "This folder cannot be written to. Click Back and choose another folder."
!macroend
!endif

; 真的卸载时，把开机自动启动也去掉。更新时留着
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "${RUN_KEY}" "${RUN_NAME}"
    ; 更新时下载的安装包
    RMDir /r "$LOCALAPPDATA\openmarket-desktop-updater"
  ${endIf}
!macroend
