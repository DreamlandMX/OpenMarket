# OpenMarket

[中文](README.md) | **English**

A free, open-source market viewer that runs on your own PC. Live charts for US stock perpetuals and crypto. No account and no API keys needed.

**This is 0.1.0, a beta.** It is fine for everyday viewing, but it is new and may have small problems. Alerts sent to email, phone, Telegram and Discord are experimental and have not been tested with a real account on each service, so press "Send a test" before you rely on them. Report problems in [Issues](https://github.com/DreamlandMX/OpenMarket/issues), and check screenshots for personal information before you post them.

**Please note:** US stock prices here come from perpetual contracts on crypto exchanges. They are not official quotes from US stock exchanges, and the two can differ.

## Screenshots

![Chart, indicators and watchlist](docs/main.en.webp)

A demo of about 40 seconds. You can also download the [full-quality video](docs/demo.en.mp4):

![OpenMarket](docs/demo.en.webp)

| | |
|---|---|
| ![Screener and economic calendar](docs/screener.en.webp) | ![Four charts on one screen](docs/grid.en.webp) |
| ![BTC options chain](docs/options.en.webp) | ![US, euro area and Japanese government bond yield curves](docs/yields.en.webp) |

## Download and use

1. Download `OpenMarket-Setup-x.y.z.exe` from [Releases](https://github.com/DreamlandMX/OpenMarket/releases) and double-click it. You can keep the default folder or choose another drive, and decide whether to add a desktop shortcut. It needs 64-bit Windows 10 or 11.
2. A tip at the bottom left asks whether you also want to use it in a browser. The app window and the web page show the same thing. Choose to open the web page, or type the address from the tip into a browser on this PC, usually `http://127.0.0.1:4310`.
3. When you close the window, the app stays in the system tray and alerts keep working. To quit, right-click the tray icon and choose "Quit".
4. The main menu is at the top left. Appearance, scales, alert volume and start with Windows are under "Settings". You can switch between Chinese and English there too.

The installer has no paid code-signing certificate, so Windows may say "Windows protected your PC". Check that you downloaded it from the Releases page above, then choose "More info" and "Run anyway". If you prefer, compare the SHA-256 on the release page, or build it from source as described below.

The app does not update itself. To update, download the new installer and run it. Your settings and drawings are kept.

## Features

- Live candles, many chart types and intervals, several charts on one screen, and historical replay
- Indicators, drawing tools and indicator templates. Write or paste your own Pine scripts, run by [PineTS](https://github.com/LuxAlgo/PineTS)
- Strategy backtests on historical candles only
- Alerts on prices, indicators, drawings and scripts, with sound, desktop notifications and pop-ups. Combine several conditions, each on its own interval, such as a 4h RSI with a 15m breakout. Alerts can also go to email, phone (ntfy), a webhook, Telegram and Discord, with a log of what was delivered. All of these are off by default
- Combined symbols: type `BTC/XAU` or `BTC-ETH*20` to chart them and add them to a watchlist. `BTC.D` and `ETH.D` show market dominance, and their history is estimated
- Several watchlists, with a full-page view that adds 1-week, 1-month and year-to-date performance, RSI and a technical rating. Heatmap, order book and trades
- A screener that takes your own numbers, or runs your own Pine script over a watchlist, and tells you how many symbols were calculated and how many were missed
- Calendars for earnings, ex-dividend dates, IPOs and economic data. Earnings, dividends, splits and major economic releases are marked on the chart, with a reminder before economic releases. Major US figures include the actual value and revisions after a release; other countries show only the forecast and previous value. Future ex-dividend dates are estimated from last year and marked "Est."
- Government bond yield curves for the US, the euro area and Japan, with past dates to compare. Options chains for BTC and ETH
- Shortcuts you can search and change, with `Ctrl + /`
- Settings are backed up every day, and you can restore an earlier copy

It is for viewing only. It places no orders, connects to no exchange or broker account, and touches no wallet.

## Where your data is kept

Watchlists, drawings, alerts, scripts and cached prices stay on your PC in `%LOCALAPPDATA%\OpenMarket`. There is no account, and no usage data is collected. The app listens only on `127.0.0.1`, so other computers on your network cannot open it.

While running, it gets data directly from these public sources: Bitget, Hyperliquid, Binance, OKX, CoinGecko, SEC EDGAR, Yahoo Finance, Deribit, the New York Stock Exchange, the US Treasury, the European Central Bank, Japan's Ministry of Finance, the Federal Reserve, the Bureau of Economic Analysis, the Census Bureau, the St. Louis Fed, Forex Factory, and a few sites that provide symbol icons. They can see your IP address, as with any website you visit.

If you turn on outside alerts, the symbol, price and text of each alert go to the service you chose. The passwords and tokens you enter are kept only in `outside.json` on your PC and are never included in backups.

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
| `packages/shared` | Code used by both the page and the service |

## Disclaimer

Prices may be late, interrupted or wrong. Everything here is for information only and is not investment advice. OpenMarket is not affiliated with the exchanges and websites named above or with TradingView. Names and trademarks belong to their owners.

## License

[AGPL-3.0](LICENSE). The open-source components used and their license texts are in `resources/openmarket/THIRD-PARTY-NOTICES.txt` in the install folder.

Alert recordings: male voice by Grendelkhan (CC0 1.0); female voice by Dvortygirl ([CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)), trimmed, made louder and sped up 1.1 times, with the changed recording under the same license. Both are from Wikimedia Commons.
