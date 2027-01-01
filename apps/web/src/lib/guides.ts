import type { KeyId } from '@om/shared';

/** 网页上要填的一格：英文原文、中文意思、该填什么 */
export type Field = [raw: string, zh: string, put: string];
/** 那个网页大概的样子。按钮的英文照原样写，好认 */
export interface Sketch { url: string; title: string; fields?: Field[]; /** 有“等它打勾”的验证 */ check?: boolean; /** 先点这个，密钥才出来 */ make?: string; /** 密钥显示在哪 */ keys?: [raw: string, zh: string][]; /** 可以选的几个按钮，here 是要点的 */ ways?: string[]; here?: string; tell: string }
export interface Step { title: string; todo: string[]; go?: { url: string; name: string }; tip?: string; sketch?: Sketch }
export interface Guide { id: KeyId; tag: string; gives: string; steps: Step[] }

const REG = '打开注册网页', KEYS = '打开密钥网页', MAIL = '你常用的邮箱', OWN = '自己想一个，记下来', LAST = '最后点这里', WHOLE = '复制这一整串', FIRST = '打开它的注册网页';
const visit = (url: string, tip = '网页是英文的。不用看懂，照着后面的图填就行。'): Step => ({ title: FIRST, todo: ['点下面的“打开注册网页”，浏览器会跳出来', '这个窗口不要关，等一下还要回来'], go: { url, name: REG }, tip });
const FORM = ['照着图，一格一格填', '等验证的小方块自己转完，出现打勾。它让你点，就点一下'];
/** 次序就是推荐的次序。最后一步“粘贴”每家都一样，不写在这里 */
export const GUIDES: Guide[] = [
  { id: 'alpaca', tag: '更新最快', gives: '美股和 ETF，从 2016 年开始。每分钟 200 次', steps: [
    visit('https://app.alpaca.markets/signup', 'Alpaca 是一家美国券商。这里只用它看行情，不用存钱进去。'),
    { title: '填表，注册账号', todo: [...FORM, '点 Sign up（注册）'], tip: '遇到要你存钱、开真实账户的页面，不用理它。', sketch: { url: 'app.alpaca.markets/signup', title: 'Create your Trading API account', fields: [['First Name', '名字', '你的名，用拼音'], ['Last Name', '姓', '你的姓，用拼音'], ['Country of Tax Residence', '你在哪个国家报税', '点开，选你住的国家'], ['Email', '邮箱', MAIL], ['Password', '密码', OWN], ['How did you hear about us?', '从哪里知道我们的', '随便选一个']], check: true, ways: ['Sign up'], here: 'Sign up', tell: LAST } },
    { title: '去邮箱，点确认', todo: ['打开你刚才填的邮箱', '找到 Alpaca 发来的信，点里面的确认按钮', '回到 Alpaca 网页，用刚才的邮箱和密码登录'], tip: '没看到信，去“垃圾邮件”里找找，或者等两三分钟。' },
    { title: '生成密钥', todo: ['看左上角，确认写着 Paper（模拟账户）。不是的话，点它换成 Paper', '在首页找到 API Keys，点 Generate New Keys（生成新密钥）', '会出来两串字：Key 和 Secret，两串都要复制'], tip: 'Secret 只显示这一次。先别关网页，等粘贴好了再关。关掉了就再生成一次。', sketch: { url: 'app.alpaca.markets', title: 'Paper', make: 'Generate New Keys', keys: [['Key', '第一串'], ['Secret', '第二串']], tell: '先点生成，再把两串都复制下来' } } ] },
  { id: 'twelve', tag: '最容易，先弄这家', gives: '美股和 ETF，日线从 1980 年开始。每天 800 次', steps: [
    visit('https://twelvedata.com/register'),
    { title: '填表，注册账号', todo: [...FORM, '点 Create account（创建账号）'], tip: '有 Google 账号的话更省事：直接点 Sign up with Google，就不用填表了。', sketch: { url: 'twelvedata.com/register', title: 'Create your account', fields: [['Full name', '名字', '你的名字'], ['Email', '邮箱', MAIL], ['Password', '密码', '自己想一个，至少 8 位'], ['Confirm password', '再输一次密码', '和上面一样']], check: true, ways: ['Create account', 'Sign up with Google'], here: 'Create account', tell: '最后点黄框这个' } },
    { title: '去邮箱，点确认', todo: ['打开你刚才填的邮箱', '找到 Twelve Data 发来的信，点里面的确认按钮'], tip: '没收到信，网页又已经能进去，就跳过这一步。用 Google 注册的也跳过。' },
    { title: '复制密钥', todo: ['点下面的“打开密钥网页”', '找到那一长串字母和数字，点旁边的复制'], go: { url: 'https://twelvedata.com/account/api-keys', name: KEYS }, tip: '没看到复制按钮的话，用鼠标把整串选中，按 Ctrl 加 C。', sketch: { url: 'twelvedata.com/account/api-keys', title: 'API Keys', keys: [['API key', '密钥']], tell: WHOLE } } ] },
  { id: 'massive', tag: '有期货', gives: '美股近 2 年，还有标普、原油、黄金期货。收盘后才更新', steps: [
    visit('https://massive.com/dashboard/signup'),
    { title: '选一种方式注册', todo: ['有 Google 账号，点 Sign up with Google', '没有就点 Sign up with Email，用邮箱注册，再去邮箱点确认'], tip: '选套餐时，选写着 Basic、0 美元的。不要点要付钱的。', sketch: { url: 'massive.com/dashboard/signup', title: 'Create your Massive account', ways: ['Sign up with GitHub', 'Sign up with Google', 'Sign up with Email'], here: 'Sign up with Google', tell: '最省事的是点这个' } },
    { title: '复制密钥', todo: ['点下面的“打开密钥网页”', '里面已经有一个现成的密钥，点旁边的复制'], go: { url: 'https://massive.com/dashboard/keys', name: KEYS }, tip: '想看期货，还要在它的网站上加一个叫 Futures Basic 的套餐，也是 0 美元。', sketch: { url: 'massive.com/dashboard/keys', title: 'API Keys', keys: [['Default', '现成的密钥']], tell: WHOLE } } ] },
  { id: 'oanda', tag: '外汇和黄金', gives: '欧元、日元、黄金、白银和股指。用免费的模拟账户', steps: [
    visit('https://www.oanda.com/demo-account/', 'OANDA 是一家外汇券商。这里只用它的模拟账户看行情，不用存钱。有的国家开不了，开不了就跳过，不影响看股票。'),
    { title: '注册模拟账户', todo: ['点 Sign up（注册）', '按网页要求填邮箱、密码和所在国家', '选 Demo（模拟账户），不要选 Live（真实账户）'], tip: '要你传身份证或者存钱，就是走到真实账户去了，退回来重选。', sketch: { url: 'hub.oanda.com', title: 'Welcome', fields: [['Email address', '邮箱', '先不用填']], ways: ['Continue', 'Sign up'], here: 'Sign up', tell: '还没有账号，点这里' } },
    { title: '生成密钥', todo: ['登录后，找到 My Services（我的服务）', '点 Manage API Access（管理密钥）', '看完说明后点同意，再点 Generate（生成）', '把出来的那一长串复制下来'], tip: '菜单的位置可能和图上不完全一样，认准 Manage API Access 这几个字。', sketch: { url: 'oanda.com', title: 'Manage API Access', make: 'Generate', keys: [['Personal Access Token', '密钥']], tell: '先点生成，再复制这一整串' } } ] },
  { id: 'fmp', tag: '备用', gives: '主要美股的日线，大约 5 年。每天 250 次', steps: [
    visit('https://site.financialmodelingprep.com/register'),
    { title: '填表，注册账号', todo: ['填邮箱和密码', '点 Create Account（创建账号）', '去邮箱，点确认信里的按钮'], tip: '不用绑银行卡。也可以直接点 Sign up with Google。', sketch: { url: 'site.financialmodelingprep.com/register', title: 'Create your account', fields: [['Email', '邮箱', MAIL], ['Password', '密码', OWN]], ways: ['Create Account', 'Sign up with Google'], here: 'Create Account', tell: '最后点黄框这个' } },
    { title: '复制密钥', todo: ['点下面的“打开密钥网页”', '密钥在网页最上面，点旁边的复制'], go: { url: 'https://site.financialmodelingprep.com/developer/docs/dashboard', name: KEYS }, sketch: { url: 'site.financialmodelingprep.com', title: 'Dashboard', keys: [['API KEY', '密钥']], tell: WHOLE } } ] },
  { id: 'alpha', tag: '备用', gives: '美股最近 100 天的日线。每天 25 次。不用设密码', steps: [
    visit('https://www.alphavantage.co/support/#api-key', '这一家不用注册账号，填三格就给密钥。'),
    { title: '填三格，拿密钥', todo: ['照着图填好三格', '点 GET FREE API KEY（拿免费密钥）', '密钥会直接出现在按钮附近，把那一串复制下来'], sketch: { url: 'alphavantage.co/support', title: 'Claim your Free API Key', fields: [['Which of the following best describes you?', '你是哪种人', '选 Investor（投资的人）'], ['Organization', '单位', '写你的名字就行'], ['Email', '邮箱', MAIL]], ways: ['GET FREE API KEY'], here: 'GET FREE API KEY', tell: LAST } } ] }];
