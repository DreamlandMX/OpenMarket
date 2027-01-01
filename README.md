# OpenMarket

**中文** | [English](README.en.md)

免费、开源的看盘软件，看美股合约和加密货币的实时行情，电脑和手机都能用。不用注册，也不用填密钥。电脑版还能看美股正股、期货和外汇，要自己填一个免费密钥。

[介绍页](https://dreamlandmx.github.io/OpenMarket/) · [网页版看图](https://dreamlandmx.github.io/OpenMarket/?app) · [下载](https://github.com/DreamlandMX/OpenMarket/releases)

**现在是 0.2.9，有 Windows、安卓和 iPhone。** 功能还比较新，可能有小问题。发到邮箱、手机、Telegram 和 Discord 的通知是试验功能（没有逐个用真实账号试过），用之前请先点“发一条试试”。发现问题可以到 [Issues](https://github.com/DreamlandMX/OpenMarket/issues) 告诉我们，发截图前请先检查里面有没有个人信息。

**请注意：** 不填密钥时，美股价格来自交易所的永续合约，不是美股交易所的正式报价，两者可能有差别。标着“正股”的来自你自己填的数据源，开盘时的价格只来自一部分交易所。

## 看看样子

![K 线图、指标和自选表](docs/main.zh.webp)

约 40 秒的演示，录的是较早的版本，和现在的样子略有不同。也可以下载[高清视频](docs/demo.zh.mp4)：

![OpenMarket](docs/demo.zh.webp)

| | |
|---|---|
| ![筛选器](docs/screener.zh.webp) | ![一屏四张图](docs/grid.zh.webp) |
| ![BTC 期权链](docs/options.zh.webp) | ![国债收益率曲线](docs/yields.zh.webp) |

手机版：

<img src="docs/phone.zh.webp" width="480" alt="手机版的自选和看图">

## 下载和使用

- **安卓：** 到 [Releases](https://github.com/DreamlandMX/OpenMarket/releases) 下载 `OpenMarket-Android-x.y.z.apk`，点开安装，安卓 8.0 以上。手机会问要不要允许安装，因为它不是从应用商店来的。以后装新版直接盖在旧版上，数据还在。
- **iPhone：** 用 Safari 打开[手机版](https://dreamlandmx.github.io/OpenMarket/?app)，点“分享”，再点“添加到主屏幕”，iOS 16.4 以上。
- **Windows：** 看下面几步。

1. 到 [Releases](https://github.com/DreamlandMX/OpenMarket/releases) 下载 `OpenMarket-Setup-x.y.z.exe`，双击安装。默认装在 C 盘，也可以换成别的盘或文件夹，还能选要不要桌面图标。支持 64 位的 Windows 10 和 11。
2. 打开后左下角会问你要不要在网页上看。软件窗口和网页是同一份内容，用哪个都行：点“打开网页”，或者自己在这台电脑的浏览器里输入提示里的网址，一般是 `http://127.0.0.1:4310`。
3. 关掉窗口后软件留在右下角的托盘里，提醒照常工作。要完全退出，在托盘图标上点右键，选“退出”，或者用左上角主菜单里的“退出软件”。
4. 左上角是主菜单，外观、坐标、提醒音量、开机启动等都在里面的“设置”里。

安装包没有购买代码签名证书，Windows 可能弹出“Windows 已保护你的电脑”。确认是从上面的 Releases 页面下载的，再点“更多信息”，选“仍要运行”。不放心可以核对发布页上的 SHA-256，或者按下面的方法自己从源码生成。

有新版本时，软件里会弹出提示，底栏也会出现更新按钮，点了就下载和安装，设置和画线都会保留。每次改了什么都有说明，在“设置”的“更新”里能翻看，也能选更新渠道、检查间隔，或者打开自动下载。0.1.0 没有这个功能，要手动下载一次新的安装包。

## 有什么

- 实时 K 线，多种图形和周期，多图布局，标签页切换，历史回放
- 电脑版可以看美股正股和 ETF：在“设置”的“数据密钥”里填 Alpaca、Twelve Data、Massive、Financial Modeling Prep 或 Alpha Vantage 的免费密钥，每家都有一步一步的教程。填了几家的话，一家用满会自动换下一家。Massive 还有芝加哥的期货（晚 8 小时），OANDA 的模拟账户可以看外汇、贵金属和股指。这几家还没有用真实密钥完整试过
- 指标、画线工具、指标布局；可以自己写或粘贴 Pine 脚本，由 [PineTS](https://github.com/LuxAlgo/PineTS) 运行
- 策略回测，只在历史 K 线上计算
- 价格、指标、画线和脚本的提醒，有声音、桌面通知和页面弹出；几个条件可以一起用，每个条件看自己的周期，比如 4 小时 RSI 加 15 分钟突破；也可以发到邮箱、手机（ntfy）、Webhook、Telegram 和 Discord，每次发没发成都有记录，默认都是关的
- 组合品种：输入 `BTC/XAU`、`BTC-ETH*20` 这样的算式就能看 K 线，也能放进自选；`BTC.D`、`ETH.D`、`SOL.D` 是市值占比，`TOTAL` 是加密货币总市值，历史部分是估算
- 自选表菜单选择“从链接或文件导入”，粘贴已开启 Share list 的 TradingView 公开链接，无需登录。读取时仅向 TradingView 请求该公开表。确认后新建本地快照，最多 2,000 行（含分组）。未匹配及重复项保留原代码，匹配的合约可能与原品种不同。
- 多张自选表，放大成整页可以看一周、一个月、今年以来的涨跌、RSI 和技术评级；热力图、盘口和成交
- 筛选器可以自己填数值，也可以用自己的 Pine 脚本筛一张自选表，算了多少、漏了多少都写明
- 财报、除息、上市和经济数据日历，图上标出财报、除息、拆股和重要经济数据，公布前可以提醒。美国主要经济数据有公布后的实际值和修正，别的国家只有预测和上次的值；以后的除息日是按去年推算的，都标了“预计”
- 美国、欧元区和日本的国债收益率曲线，可以选以前的日期来比；BTC 和 ETH 的期权链
- 界面有中文和英文，在左上角主菜单里切换
- 快捷键可以搜索和自己改，按 `Ctrl + /` 打开
- 每天自动备份设置，可以换回以前的
- 看过的图马上出来，先画存在本机的，再补最新几根
- 自选里每一行有最近 24 小时的小走势图，美股写明盘前、盘中、盘后和夜盘各涨跌多少
- 今日概览：大盘、自选里涨跌最多的、今天的经济数据、快到的财报和响过的提醒
- 和手机同步以后，手机关着也能收到提醒。电脑要开着，软件要在运行
- 手机和电脑同步：自选、画线、指标、提醒、脚本和标签页，一边改了另一边马上跟着变。扫码配对，不用注册账号，默认是关的。中转可以用朋友的，也可以免费搭一个自己的，步骤在 [relay](relay/README.md)

只用来看盘。没有下单，不连接交易所或券商账户，不碰钱包。

## 你的数据在哪

自选、画线、提醒、脚本和行情缓存都存在自己电脑的 `%LOCALAPPDATA%\OpenMarket`，没有账号，也不收集任何使用数据。用手机版时存在手机里。软件只监听 `127.0.0.1`，同一个网络里的其他电脑打不开。

运行时会直接向下面这些公开来源取行情和资料：Bitget、Hyperliquid、Binance、Bybit、MEXC、Gate、Cboe、OKX、Coinbase、Kraken、Gemini、HTX、CoinGecko、SEC EDGAR、雅虎财经、Deribit、纽约证券交易所、美国财政部、欧洲央行、日本财务省、美联储、美国经济分析局、美国普查局、圣路易斯联储、Forex Factory，以及几个提供品种图标的网站。它们能看到你的 IP 地址，和你平时上网一样。

如果你填了数据密钥，电脑版会用它向对应的数据商取行情，也会向 Twelve Data 取美股名单。密钥只存在本机的 `stocks.json` 里，不会进备份和同步。这些免费额度一般只给个人自己用，每个人要用自己的密钥，并看一下数据商的条款。

如果你打开了外部通知，提醒的品种、价格和内容会发给你选的那个服务商。填的密码和令牌只存在本机的 `outside.json` 里，不会进备份。

如果你打开了同步，要同步的内容会先在本机加密，再送到你自己填的中转。中转看不到内容，但能看到你的 IP 地址，以及什么时候改了多少东西。密钥只存在你的设备上，不会进备份。

如果你在手机上打开了通知，提醒会加密后经过手机浏览器厂商的推送服务（苹果、Google 或 Mozilla）送到手机，它们看不到内容。

卸载软件不会删掉上面这个文件夹，重新安装后设置还在。不想留就手动删掉它。

## 从源码运行

需要 [Node.js](https://nodejs.org) 26。

```
npm ci
npm start            # 只用浏览器看，打开 http://127.0.0.1:4310
npm run app          # 打开软件窗口（Windows）
npm run installer    # 生成安装包，放在 release 文件夹（Windows）
npm test             # 运行测试
npm run typecheck    # 检查类型
```

| 文件夹 | 内容 |
|---|---|
| `apps/web` | 页面 |
| `apps/server` | 本机服务：取行情、存数据、判断提醒 |
| `apps/desktop` | 软件窗口、托盘和安装包 |
| `apps/mobile` | 手机版：网页版和安卓安装包 |
| `apps/site` | 介绍页 |
| `relay` | 同步用的中转，见[说明](relay/README.md) |
| `packages/shared` | 电脑、手机和服务共用的部分 |

## 说明

行情可能延迟、中断或出错。这里的内容只供查看，不是投资建议。OpenMarket 和上面提到的交易所、网站以及 TradingView 都没有关系，相关名称和商标属于各自的所有者。

## 授权

[AGPL-3.0](LICENSE)。用到的开源组件和它们的授权原文在安装目录的 `resources/openmarket/THIRD-PARTY-NOTICES.txt`。

提醒录音：男声 Grendelkhan（CC0 1.0）；女声 Dvortygirl（[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)，剪掉空白、调大音量并放快到 1.1 倍，改过的录音按同样的授权提供）。两段都来自维基共享资源。
