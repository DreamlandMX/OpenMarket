/** 提醒能发到的地方 */
export const CHANNELS = { mail: '邮件', push: '手机推送', hook: 'Webhook', telegram: 'Telegram', discord: 'Discord' } as const;
export type Channel = keyof typeof CHANNELS;
/** 发到一个地方的结果。wait 在排队，retry 没发成、会再试，ok 对方收下了，bad 不再试，off 没发就关掉了 */
export type SentState = 'wait' | 'retry' | 'ok' | 'bad' | 'off';
export const SENT_LABEL: Record<SentState, string> = { wait: '等待', retry: '重试中', ok: '已提交', bad: '失败', off: '没发' };
/** 一次触发发到了哪些地方。不记网址、邮箱和密码 */
export interface SentLog { id: number; /** 对应提醒记录里的哪一条 */ event?: number; time: number; title: string; to: Partial<Record<Channel, { state: SentState; tries: number; at: number; error?: string }>> }
export const isChannelName = (v: unknown): v is Channel => typeof v === 'string' && Object.hasOwn(CHANNELS, v);
/** 每个地方要填什么。secret 的不会再发给页面，只告诉页面填过了 */
export interface OutsideField { name: string; secret?: true; optional?: true; options?: Record<string, string>; usual?: string }
export const OUTSIDE_FIELDS: Record<Channel, Record<string, OutsideField>> = {
  mail: { host: { name: '发信服务器' }, port: { name: '端口', usual: '465' }, user: { name: '发信邮箱' }, pass: { name: '授权码', secret: true }, to: { name: '收件邮箱', optional: true } },
  push: { server: { name: '服务器', usual: 'https://ntfy.sh' }, topic: { name: '主题名' }, token: { name: '访问令牌', secret: true, optional: true } },
  hook: { url: { name: '网址', secret: true }, format: { name: '内容格式', usual: 'json', options: { json: '通用 JSON', feishu: '飞书机器人', wecom: '企业微信、钉钉机器人' } }, key: { name: '签名密钥', secret: true, optional: true } },
  telegram: { token: { name: '机器人令牌', secret: true }, chat: { name: '聊天编号' } },
  discord: { url: { name: 'Webhook 网址', secret: true } },
};
export interface OutsideChannel { on: boolean; /** 不是秘密的几项 */ values: Record<string, string>; /** 填过的秘密 */ filled: string[]; /** 上次发成的时间 */ sent?: number; /** 正在重试或者没发成的原因 */ error?: string; /** 还在排队等着发的 */ waiting: number }
export interface OutsideState { /** 全部提醒都发，不用一条条勾 */ all: boolean; channels: Record<Channel, OutsideChannel> }
