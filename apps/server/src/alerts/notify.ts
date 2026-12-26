import { spawn } from 'node:child_process';

export interface Note { title: string; text: string; sound: boolean }
/** 成功返回空字符串，失败返回原因 */
export type Notify = (n: Note) => Promise<string>;

// 借用 PowerShell 的身份发通知，不需要安装或改注册表。文字走环境变量，不拼进命令里
const SCRIPT = `$ErrorActionPreference='Stop'
[void][Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]
[void][Windows.Data.Xml.Dom.XmlDocument,Windows.Data.Xml.Dom.XmlDocument,ContentType=WindowsRuntime]
$x=New-Object Windows.Data.Xml.Dom.XmlDocument
$x.LoadXml('<toast><visual><binding template="ToastGeneric"><text/><text/></binding></visual><audio/></toast>')
$t=$x.GetElementsByTagName('text')
[void]$t.Item(0).AppendChild($x.CreateTextNode($env:OM_TITLE))
[void]$t.Item(1).AppendChild($x.CreateTextNode($env:OM_TEXT))
if($env:OM_SILENT){$x.GetElementsByTagName('audio').Item(0).SetAttribute('silent','true')}
$n=[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe')
# 从没发过通知时读不到状态，只有明确关闭才算
$s='';try{$s="$($n.Setting)"}catch{}
if($s -like 'Disabled*'){[Console]::Error.Write("OFF $s");exit 3}
$n.Show([Windows.UI.Notifications.ToastNotification]::new($x))`;

const clean = (s: string, n: number) => s.replace(/[\u0000-\u0008\u000b-\u001f\ufffe\uffff]/g, ' ').slice(0, n);
const show: Notify = n => new Promise(done => {
  if (process.platform !== 'win32') return done('桌面通知目前只支持 Windows');
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')],
    { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], timeout: 15_000, env: { ...process.env, OM_TITLE: clean(n.title, 200), OM_TEXT: clean(n.text, 500), OM_SILENT: n.sound ? '' : '1' } });
  let err = ''; p.stderr.on('data', d => { err += d; });
  p.on('error', e => done(`桌面通知没有发出：${e.message}`));
  p.on('close', code => done(code === 0 ? '' : err.includes('OFF') ? 'Windows 关闭了通知。请在“设置 → 系统 → 通知”里打开通知，并允许 Windows PowerShell' : '桌面通知没有发出，历史里仍有记录'));
});

/** 排队一条一条发。积压太多时只留历史，不刷屏 */
export function desktop(send: Notify = show): Notify {
  let last: Promise<unknown> = Promise.resolve(), waiting = 0;
  return n => {
    if (waiting >= 10) return Promise.resolve('同时触发的提醒太多，部分只记在历史里');
    waiting++;
    const next = last.then(() => send(n)).finally(() => { waiting--; });
    last = next.catch(() => {}); return next;
  };
}
