# OpenMarket

[中文](README.md) | **English**

A free, open-source market viewer for your computer and phone. Live charts for US stock perpetuals and crypto. No account and no API keys needed. On a computer you can also add a free key of your own for US stocks, futures and forex.

[Website](https://dreamlandmx.github.io/OpenMarket/home/en/) · [Open the web app](https://dreamlandmx.github.io/OpenMarket/?app) · [Download](https://github.com/DreamlandMX/OpenMarket/releases)

**The current version is 0.2.9.4, for Windows, Android and iPhone.** It is still fairly new and may have small problems. Alerts sent to email, phone, Telegram and Discord are experimental and have not been tested with a real account on each service, so press "Send a test" before you rely on them. Report problems in [Issues](https://github.com/DreamlandMX/OpenMarket/issues), and check screenshots for personal information before you post them.

**Please note:** without a key, US stock prices come from perpetual contracts on crypto exchanges. They are not official quotes from US stock exchanges, and the two can differ. Symbols marked “US stock” come from the data provider whose key you entered, and live prices there cover some exchanges only.

## Screenshots

![Chart, indicators and watchlist](docs/main.en.webp)

A demo of about 40 seconds. It was recorded on an earlier version, so a few details look different now. You can also download the [full-quality video](docs/demo.en.mp4):

![OpenMarket](docs/demo.en.webp)

| | |
|---|---|
| ![Screener](docs/screener.en.webp) | ![Four charts on one screen](docs/grid.en.webp) |
| ![BTC options chain](docs/options.en.webp) | ![Government bond yield curves](docs/yields.en.webp) |

On a phone:

<img src="docs/phone.en.webp" width="480" alt="Watchlist and chart on a phone">

## Download and use

- **Android:** download `OpenMarket-Android-x.y.z.apk` from [Releases](https://github.com/DreamlandMX/OpenMarket/releases) and open it. Needs Android 8.0 or later. Your phone asks you to allow the install because it does not come from an app store. Install new versions over the old one and your data stays.
- **iPhone:** open the [phone version](https://dreamlandmx.github.io/OpenMarket/?app) in Safari, tap Share, then “Add to Home Screen”. Needs iOS 16.4 or later.
- **Windows:** follow the steps below.

1. Download `OpenMarket-Setup-x.y.z.exe` from [Releases](https://github.com/DreamlandMX/OpenMarket/releases) and double-click it. You can keep the default folder or choose another drive, and decide whether to add a desktop shortcut. It needs 64-bit Windows 10 or 11.
2. A tip at the bottom left asks whether you also want to use it in a browser. The app window and the web page show the same thing. Choose to open the web page, or type the address from the tip into a browser on this PC, usually `http://127.0.0.1:4310`.
3. When you close the window, the app stays in the system tray and alerts keep working. To quit, right-click the tray icon and choose "Quit".
4. The main menu is at the top left. Appearance, scales, alert volume and start with Windows are under "Settings". You can switch between Chinese and English there too.

The installer has no paid code-signing certificate, so Windows may say "Windows protected your PC". Check that you downloaded it from the Releases page above, then choose "More info" and "Run anyway". If you prefer, compare the SHA-256 on the release page, or build it from source as described below.

When a new version is out, a pop-up and a button in the bottom bar offer the update. Click to download and install; your settings and drawings are kept. Each update explains what changed, and **Settings → Updates** has the history, the update channel, how often to check, and automatic downloads. Version 0.1.0 does not have this, so download the new installer by hand once.

## Features

- Live candles, many chart types and intervals, several charts on one screen, tabs, and historical replay
- US stocks and ETFs on a computer: enter a free key from Alpaca, Twelve Data, Massive, Financial Modeling Prep or Alpha Vantage under **Settings → Data keys**, with a step-by-step guide for each. With several keys, the next provider takes over when one is used up. Massive also has Chicago futures (8 hours behind), and an OANDA demo account adds forex, metals and indices. These providers have not been fully tested with real keys yet
- Indicators, drawing tools and indicator sets. Write or paste your own Pine scripts, run by [PineTS](https://github.com/LuxAlgo/PineTS)
- Strategy backtests on historical candles only
- Paper trading: buy and sell with virtual money at live prices, with market and limit orders, stop loss and take profit, or let a Pine strategy trade automatically. The account lives on the computer, and a paired phone can view it and place orders. Funding, borrowing fees and order book queues are not included, so real results are usually worse
- Alerts on prices, indicators, drawings and scripts, with sound, desktop notifications and pop-ups. Combine several conditions, each on its own interval, such as a 4h RSI with a 15m breakout. Alerts can also go to email, phone (ntfy), a webhook, Telegram and Discord, with a log of what was delivered. All of these are off by default
- Combined symbols: type `BTC/XAU` or `BTC-ETH*20` to chart them and add them to a watchlist. `BTC.D`, `ETH.D` and `SOL.D` show market dominance, `TOTAL` is the total crypto market cap, and their history is estimated
- Choose **Import from link or file** in the watchlist menu. Paste a public TradingView watchlist link with Share list enabled. This requests the public page directly from TradingView without login. Preview and save a local snapshot of up to 2,000 rows including sections. Unmatched and duplicate entries keep their codes. Matched contracts can differ from the source.
- Several watchlists, with a full-page view that adds 1-week, 1-month and year-to-date performance, RSI and a technical rating. Heatmap, order book and trades
- A screener that takes your own numbers, or runs your own Pine script over a watchlist, and tells you how many symbols were calculated and how many were missed
- Calendars for earnings, ex-dividend dates, IPOs and economic data. Earnings, dividends, splits and major economic releases are marked on the chart, with a reminder before economic releases. Major US figures include the actual value and revisions after a release; other countries show only the forecast and previous value. Future ex-dividend dates are estimated from last year and marked "Est."
- Government bond yield curves for the US, the euro area and Japan, with past dates to compare. Options chains for BTC and ETH
- Shortcuts you can search and change, with `Ctrl + /`
- Settings are backed up every day, and you can restore an earlier copy
- Charts you have seen appear at once: stored bars first, then the latest ones
- Each watchlist row has a small trend line for the last 24 hours, and US stocks show how much they moved in pre-market, regular, after-hours and overnight trading
- A Today page with the market, top movers in your list, economic data, upcoming earnings and triggered alerts
- Once synced with a phone, alerts reach it even when the phone app is closed. The computer must be on, with the app running
- Sync between phone and computer: watchlists, drawings, indicators, alerts, scripts and tabs follow each other right away. Pair by scanning a code, with no account. It is off by default and needs a relay: use a friend's, or set up your own for free, see [relay](relay/README.md) (in Chinese)

It places no real orders. Paper trading uses virtual money, and the app connects to no exchange or broker account, and touches no wallet.

## Where your data is kept

Watchlists, drawings, alerts, scripts and cached prices stay on your PC in `%LOCALAPPDATA%\OpenMarket`. There is no account, and no usage data is collected. On a phone, it is kept on the phone. The app listens only on `127.0.0.1`, so other computers on your network cannot open it.

While running, it gets data directly from these public sources: Bitget, Hyperliquid, Binance, Bybit, MEXC, Gate, Cboe, OKX, Coinbase, Kraken, Gemini, HTX, CoinGecko, SEC EDGAR, Yahoo Finance, Deribit, the New York Stock Exchange, the US Treasury, the European Central Bank, Japan's Ministry of Finance, the Federal Reserve, the Bureau of Economic Analysis, the Census Bureau, the St. Louis Fed, Forex Factory, and a few sites that provide symbol icons. They can see your IP address, as with any website you visit.

If you enter a data key, the computer version uses it to get prices from that provider, and gets the list of US stocks from Twelve Data. Keys are kept in `stocks.json` on your PC and are never included in backups. If you turn on Sync to my phone under Data keys, they are encrypted and sent to the phone you paired, which then gets the prices itself. This is off by default. These free plans are generally for personal use, so each person needs their own key and should read the provider's terms.

If you turn on outside alerts, the symbol, price and text of each alert go to the service you chose. The passwords and tokens you enter are kept only in `outside.json` on your PC and are never included in backups.

If you turn on sync, content is encrypted on your device before it goes to the relay you entered. The relay cannot read it, but it can see your IP address and when and how much you change. The key stays on your devices and is never included in backups.

If you turn on notifications on your phone, alerts are encrypted and delivered through your phone browser’s push service (Apple, Google or Mozilla), which cannot read them.

Uninstalling does not delete this folder, so your settings are still there if you install again. Delete it by hand if you do not want it.

## Run from source

You need [Node.js](https://nodejs.org) 26.

```
npm ci
npm start            # browser only, open http://127.0.0.1:4310
npm run app          # app window (Windows)
npm run installer    # build the installer into the release folder (Windows)
npm test             # run the tests
npm run typecheck    # check types
```

| Folder | What is in it |
|---|---|
| `apps/web` | The page |
| `apps/server` | The local service: gets prices, stores data, checks alerts |
| `apps/desktop` | The app window, tray and installer |
| `apps/mobile` | The phone version: web app and Android package |
| `apps/site` | The website |
| `relay` | The relay used for sync, see its [notes](relay/README.md) (in Chinese) |
| `packages/shared` | Code shared by the computer, phone and service |

## Disclaimer

Prices may be late, interrupted or wrong. Everything here is for information only and is not investment advice. OpenMarket is not affiliated with the exchanges and websites named above or with TradingView. Names and trademarks belong to their owners.

## License

[AGPL-3.0](LICENSE). The open-source components used and their license texts are in `resources/openmarket/THIRD-PARTY-NOTICES.txt` in the install folder.

Alert recordings: male voice by Grendelkhan (CC0 1.0); female voice by Dvortygirl ([CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)), trimmed, made louder and sped up 1.1 times, with the changed recording under the same license. Both are from Wikimedia Commons.
