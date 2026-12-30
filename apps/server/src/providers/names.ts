import { assetName } from '@om/shared';

/** 常见标的的中文名，用来显示和搜索。没有收录的显示代码本身。 */
const parse = (s: string) => new Map(s.trim().split(/\s+/).map(x => x.split(':') as [string, string]));

const CRYPTO = parse(`BTC:比特币 ETH:以太坊 SOL:索拉纳 BTCD:比特币市值占比合约 TOTAL2:山寨币总市值 OTHERS:小币总市值 BNB:币安币 XRP:瑞波币 DOGE:狗狗币 ADA:艾达币 LTC:莱特币 BCH:比特币现金 LINK:链环 DOT:波卡
AVAX:雪崩 TRX:波场 UNI:优尼 SHIB:柴犬币 kSHIB:柴犬币 PEPE:佩佩 kPEPE:佩佩 TON:TON GRAM:原TON ATOM:阿童木 FIL:文件币 ETC:以太经典 XMR:门罗币 ZEC:大零币 AAVE:AAVE SUI:SUI HYPE:Hyperliquid`);

const TRADFI = parse(`NVDA:英伟达 AAPL:苹果 TSLA:特斯拉 GOOGL:谷歌 META:Meta AMZN:亚马逊 MSFT:微软 AMD:超威半导体 INTC:英特尔 PLTR:Palantir COIN:Coinbase HOOD:Robinhood
ORCL:甲骨文 NFLX:奈飞 MU:美光 SNDK:闪迪 MSTR:Strategy CRCL:Circle COST:好市多 LLY:礼来 TSM:台积电 BABA:阿里巴巴 RIVN:Rivian ASML:阿斯麦 ARM:ARM AVGO:博通 DELL:戴尔 IBM:IBM
QCOM:高通 AMAT:应用材料 MRVL:美满电子 TENCENT:腾讯 CATL:宁德时代 HYUNDAI:现代汽车 SOFTBANK:软银 SMSN:三星电子 SKHX:SK海力士 KIOXIA:铠侠 GME:游戏驿站 EBAY:易贝 ZM:Zoom
SNAP:Snap RDDT:Reddit SNOW:Snowflake CRWD:CrowdStrike PANW:PaloAlto NOW:ServiceNow CVX:雪佛龙 MRNA:莫德纳 SMCI:超微电脑 RBLX:Roblox APP:AppLovin DKNG:DraftKings
SP500:标普500 XYZ100:美国科技100 JP225:日经225 KR200:韩国200 VIX:恐慌指数 DXY:美元指数 NIFTY:印度Nifty IBOV:巴西指数
XAU:黄金 XAG:白银 XPT:铂金 XPD:钯金 PAXG:黄金代币 XAUT:黄金代币 BZ:布伦特原油 NDX100:纳斯达克100 HSI:恒生指数 EURUSD:欧元美元 USDJPY:美元日元 GBPUSD:英镑美元 USDBRL:美元雷亚尔
LRCX:泛林集团 KLAC:科磊 TXN:德州仪器 ADI:亚德诺 GLW:康宁 WDC:西部数据 STX:希捷 CSCO:思科 ADBE:奥多比 CRM:赛富时 UBER:优步 PYPL:贝宝 SHOP:Shopify DIS:迪士尼 BA:波音 GE:通用电气 KO:可口可乐 PEP:百事 WMT:沃尔玛 MCD:麦当劳 SBUX:星巴克 NKE:耐克 JPM:摩根大通 BAC:美国银行 GS:高盛 MS:摩根士丹利 V:维萨 MA:万事达 XOM:埃克森美孚 UNH:联合健康 LMT:洛克希德马丁 CAT:卡特彼勒 BRKB:伯克希尔 JD:京东 PDD:拼多多 BIDU:百度 NIO:蔚来 FUTU:富途 SKHYNIX:SK海力士 SAMSUNG:三星电子 XIAOMI:小米 MEITUAN:美团 QQQ:纳指100ETF SPY:标普500ETF VOO:标普500ETF IWM:罗素2000ETF GDX:金矿ETF
GOLD:黄金 SILVER:白银 CL:美国原油 BRENTOIL:布伦特原油 COPPER:铜 NATGAS:天然气 URANIUM:铀 ALUMINIUM:铝 PLATINUM:铂金 PALLADIUM:钯金 CORN:玉米 WHEAT:小麦 TTF:欧洲天然气 HO:取暖油
JPY:日元 EUR:欧元 GBP:英镑 KRW:韩元 TQQQ:三倍做多纳指 SOXL:三倍做多半导体 SOXS:三倍做空半导体 SMH:半导体ETF TLT:长期美债ETF EWY:韩国ETF EWJ:日本ETF EWZ:巴西ETF EWT:台湾ETF
VZ:威瑞森 AXP:美国运通 WFC:富国银行 CB:安达保险 SYK:史赛克 BSX:波士顿科学 UPS:联合包裹 F:福特 GM:通用汽车 TGT:塔吉特 LOW:劳氏 PM:菲利普莫里斯 TMUS:T-Mobile UNP:联合太平洋 EL:雅诗兰黛 MMM:3M SCHW:嘉信理财 NEE:新纪元能源 REGN:再生元 VRTX:福泰制药 BIIB:渤健 DAL:达美航空 UAL:联合航空 CMG:墨式烧烤 KHC:卡夫亨氏
US30:道琼斯30 KOSPI:韩国综合指数 US2000:罗素2000 GER40:德国DAX40 UK100:英国富时100 AUS200:澳洲200 VOLX:VIX期货 GVZ:黄金波动率 BVOL:比特币波动率 EVOL:以太坊波动率 HSCHKD:恒生中国企业指数 UVXY:VIX期货ETF VXX:VIX期货ETF DIA:道指ETF
NICKEL:镍 LEAD:铅 ZINC:锌 ALUMINUM:铝 AUD:澳元 CHF:瑞士法郎 TRY:土耳其里拉 BRL:巴西雷亚尔 GLD:黄金ETF USO:原油ETF SLV:白银ETF IAU:黄金ETF EEM:新兴市场ETF ARKK:ARK创新ETF
10Y:美债10年收益率 2Y:美债2年收益率 30Y:美债30年收益率 TOYOTA:丰田 NINTENDO:任天堂 HITACHI:日立 PANASONIC:松下 MITSUBISHI:三菱 KEYENCE:基恩士 FANUC:发那科 TAKEDA:武田制药 LENOVO:联想 FOXCONN:鸿海 MOUTAI:贵州茅台 MIDEA:美的 GEELY:吉利 ANTA:安踏`);

export const cnName = (code: string, tradfi: boolean) => (tradfi ? TRADFI : CRYPTO).get(code) ?? assetName(code, !tradfi)?.zh ?? code;
