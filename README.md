<p align="center">
  <img src=".github/readme/logo.svg" width="112" alt="DeskDash logo">
</p>

<h1 align="center">DeskDash</h1>

<p align="center">
  <strong>Your PC's vitals and controls, live on an Android phone or tablet, or in a web browser.</strong><br>
  CPU, GPU, memory, temperatures, sound, weather, timers and AI limits, as widgets you lay out yourself.
</p>

<p align="center">
  <a href="https://owik100.github.io/DeskDash/demo/#/editor"><strong>Try the demo</strong></a> ·
  <a href="#install"><strong>Install</strong></a> ·
  <a href="#first-steps"><strong>First steps</strong></a> ·
  <a href="#whats-coming"><strong>What's coming</strong></a>
</p>

<p align="center">
  <a href="https://github.com/owik100/DeskDash/actions/workflows/ci.yml"><img src="https://github.com/owik100/DeskDash/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011-3f3f46" alt="Windows 10 and 11">
  <img src="https://img.shields.io/badge/Android-phone%20%7C%20tablet-3f3f46" alt="Android phone or tablet">
  <img src="https://img.shields.io/badge/Browser-iPhone%20%7C%20computer-3f3f46" alt="Web browser on an iPhone or a computer">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3f3f46" alt="MIT license"></a>
</p>

<p align="center">
  <img src=".github/readme/dashboard.png" width="880" alt="DeskDash on three phones. Upright: the weather, the plans of the day from a calendar, news headlines and a reminder to drink water. Sideways: CPU with a warning, GPU, the music that plays, buttons that open apps, and OBS; and AI sessions, the price of Bitcoin, the limits of Claude and OpenCode, the air quality and a pomodoro">
</p>

---

## What DeskDash is for

Put a spare Android phone or tablet next to your monitor and keep an eye on your PC without leaving what you're doing: how hot the CPU and GPU run while you play, how much memory a build eats, which speakers the sound goes to. Switch the output or change the volume with a tap instead of hunting through Windows settings.

DeskDash has two parts: a small program on your Windows PC that collects the readings, and the app on your device that shows them. You decide what goes on the screen, and where.

<p align="center">
  <img src=".github/readme/desk.jpg" width="760" alt="A phone in a wooden stand on a desk, turned sideways, shows a DeskDash dashboard: a news headline, CPU usage, the music that plays, the sound output with the weather, a reminder to drink water, the volume, the limits of Claude, and buttons to record and stream with OBS">
</p>

> **DeskDash is under active development.** Today it covers PC monitoring, sound and media controls, opening apps on the PC, keyboard shortcuts, a touchpad, OBS, clocks, timers and reminders, the weather and air quality, exchange rates and crypto prices, news, your calendar, your sessions of Claude Code, Codex and OpenCode, and the limits of your Claude, Codex and OpenCode Go plans. New widgets, data sources and features land with every release: see [What's coming](#whats-coming).

## Features

| | |
|---|---|
| **See your PC at a glance** | CPU and GPU usage, temperatures, power and fans, memory and video memory, network speed and ping, disk space and activity, uptime and a laptop's battery, live, as rings, charts with the last minute of history, or plain numbers. |
| **Control the sound** | Change the volume, mute, and switch the output device (speakers, headphones, monitor) from the device; mute the microphone during a call, change its volume or switch to another one. |
| **Control what plays** | Play or pause, skip and go back in Spotify, a browser or any app in Windows' media controls, over the cover of the track and in its color, with its title, how far it is and the app's own volume as the widget grows; choose the app when several play. |
| **Open apps on the PC** | Buttons with the icons of the programs, files and web pages you choose, from one on a small card to twelve on a bigger one; any of them can have a picture of your own instead. A dot marks a program that runs, and a tap brings it to the front. You can turn it off for a device in the panel; in a web browser it is off until you turn it on. |
| **Press keyboard shortcuts** | Buttons for cut, copy and paste, undo, a screenshot, the next tab, the next and the previous slide in PowerPoint, mute in a Teams, Zoom or Google Meet call, or any keys you choose, each with a name and an icon. The window in front on the PC gets them. Windows lets DeskDash press no keys in a program that runs as administrator. |
| **Touchpad** | The PC's mouse under your finger: one finger moves the pointer, two scroll, a tap clicks, a tap with two fingers is the right button and with three the middle one. Tap and then drag to drag, or hold one of the three buttons under the pad while another finger moves. You turn it on for each device first. Windows may keep it from programs that run as administrator. |
| **Control OBS** | See whether [OBS Studio](https://obsproject.com/) records or streams and for how long, start and stop both, pause the recording, change the scene, and mute the microphone or any other sound. The stream starts and stops only when you hold its button. Needs OBS 28 or newer on the PC, with its WebSocket server turned on and its password entered in the panel. |
| **Build your own dashboard** | Lay out widgets on a device-shaped grid in your browser, resize them, pick colours, add pages in portrait or landscape, and put a clock or the device's battery in the top bar. |
| **Reminders** | To drink water, to stretch or of anything you type, every so many minutes in the hours you choose, with a cheerful picture and a count for the day. They come up on any page, with the PC on or off, while DeskDash is on screen; in the background their time stands. |
| **Clock, stopwatch, timer and pomodoro** | A digital or analog clock, also for another city, a stopwatch with laps, a timer and a pomodoro that ring on any page. They work with the PC off too: the device keeps your last dashboard. On Android they ring with the app closed too, once you allow notifications. |
| **Weather** | The weather now, the next hours and up to seven days, for any city you choose, with pictures that change with the sky, day and night. It needs an internet connection on the PC. |
| **Air quality** | How clean the air is in any city, by the European index, from good to extremely poor, with fine and coarser dust (PM2.5 and PM10) and the next 24 hours. It needs an internet connection on the PC. |
| **Exchange rates and crypto** | What a currency or a cryptocurrency costs in another currency, a chart from a week (24 hours for crypto) up to a year, and how much it changed in that time or since the day before. Choose from 30 currencies and the 250 biggest cryptocurrencies; the best known ones have their icons. It needs an internet connection on the PC. |
| **News** | The newest headlines of a news site, a blog or any other RSS or Atom feed, also of a YouTube channel or a Mastodon profile. Type the address of the site and DeskDash finds its feed, if it has one. A tap opens the article on the device or, if you choose so, on the PC. One widget can hold up to five feeds, changed by a tap or by themselves. It needs an internet connection on the PC. |
| **YouTube channel** | How many people subscribe to a channel, yours or any other, with its views and videos on a bigger card. One widget can hold up to five channels, changed by a tap or by themselves, and a tap on the YouTube icon opens the channel. Over 1,000 subscribers YouTube gives only the first three digits, also of your own channel. It needs your own API key, which is free: **Settings → Data sources → YouTube** in the panel says how to get it. It needs an internet connection on the PC. |
| **Twitch channel** | How many people follow a channel, yours or any other: type its name. One widget can hold up to five channels, changed by a tap or by themselves, and a tap on the Twitch logo opens the channel. Connect your Twitch account first, with a click under **Settings → Data sources → Twitch** and a confirmation on Twitch. It needs an internet connection on the PC. |
| **Calendar** | What is planned today and in the next weeks, from Google, Outlook, iCloud or any other calendar with an iCal (ICS) address: the next event on a small card, a list by days, the month or the week on a bigger one. Up to five calendars in one list, each in its color. A tap on a day of the month or the week shows its plans, and arrows go to other months and weeks (with plans from last month to three months ahead). Without any calendar it is a plain page of the month or the week. Only to look at: events are added and changed in the calendar itself. It needs an internet connection on the PC. |
| **AI sessions** | Which sessions of Claude Code, Codex and OpenCode on your PC wait for you, which work and which are done, and for how long, with a message and a sound on the device if you like. When one asks you to choose an answer, or to allow a command or a change of files, you can do it on the device. Needs [Claude Code](https://code.claude.com/docs/en/overview), [Codex](https://github.com/openai/codex) or [OpenCode](https://opencode.ai) 2 on the PC. |
| **Claude, Codex and OpenCode limits** | How much of the limits of your plan is used (5 hours and 7 days; 30 days on the free Codex plan; 5 hours, 7 days and a month on OpenCode Go) and when each starts again, as bars or rings, with a message and a sound at the level you choose if you like. Claude needs [Claude Code](https://code.claude.com/docs/en/overview) on the PC, signed in to a plan; Codex needs the [Codex CLI](https://github.com/openai/codex), signed in with ChatGPT; OpenCode needs [OpenCode](https://opencode.ai/) 2.2 or newer, signed in to OpenCode Go. |
| **Get warned** | Set a warning and a critical level, for example 80 °C and 95 °C: the widget changes colour, can blink, and can play a sound. |
| **Connect your way** | Pair once by scanning a QR code, over an encrypted connection. Use Wi-Fi, or a USB cable with Wi-Fi off. |
| **No app? Use the browser** | Show the same dashboards in a web browser, for example Safari on an iPhone or iPad, or on another computer. Off until you turn it on. |
| **Forget about it** | DeskDash starts with Windows and sits in the tray. The screen of the device stays on while it shows a dashboard. |

## What you need

- **A PC with Windows 10 or 11** (64-bit). No .NET and no admin rights needed.
- **An Android phone or tablet** on the same network as the PC, or on a USB cable. An iPhone, an iPad or another computer can [show dashboards in its browser](#in-a-web-browser-iphone-ipad-another-computer).

## Install

### 1. DeskDash on your PC

Open **PowerShell** (Start, type `PowerShell`, Enter), paste this line and press Enter:

```powershell
irm https://raw.githubusercontent.com/owik100/DeskDash/master/scripts/install.ps1 | iex
```

The command downloads the newest [DeskDash for Windows](https://github.com/owik100/DeskDash/releases?q=Windows&expanded=true), checks that the download is intact, installs it for your Windows user, adds it to the Start menu and to the programs started at login, and starts it. The first time, it also opens the admin panel in your browser; it shows the panel's address (`http://localhost:5267/admin/`) every time. Look for the DeskDash icon next to the clock (it may hide under the `^` arrow).

To **update**, run the same line again. Your settings, paired devices and dashboards stay.

> **Windows may warn you.** DeskDash isn't code-signed yet, so SmartScreen can say "Windows protected your PC" (click **More info → Run anyway**), and your antivirus may scan it the first time.

### 2. The app on your Android device

Download `DeskDash-<version>.apk` from the newest [DeskDash for Android](https://github.com/owik100/DeskDash/releases?q=Android&expanded=true) release on the device and open it. Android asks once to allow installs from your browser. To update, install a newer `.apk` the same way: the app keeps its pairing.

No PC at hand? Open the app and tap **Try the demo**: it shows a dashboard with made-up readings.

## First steps

### Pair your device

1. On the PC, open the admin panel: click the DeskDash tray icon (or right-click it → **Open admin panel**). It opens in your browser and works only on this PC.
2. Go to **Devices → Pair a device**. You get a QR code and a 12-character code, valid for 5 minutes.
3. In the app, tap **Scan pairing code** and scan it, or **Enter the code by hand**: the PC's address and the code. Before the code leaves the device, the PC proves it is the one showing it. The phone's own camera works too: the code opens a page that opens the app, which asks before it pairs.

A device pairs once and stays paired through restarts and updates.

**Coming from DeskDash 0.2.0 or older?** Version 0.3.0 encrypts the connection: update both DeskDash on the PC and the app, then pair each device once more. The app shows **Pair again** until you do.

| Over Wi-Fi | Over a USB cable |
|---|---|
| The device and the PC are on the same network (not a guest network). Pair as above. | Turn on **USB debugging** on the device and plug it in. In **Pair a device**, tick **I'm connecting with a USB cable**: DeskDash sets up the cable and shows what's missing, if anything. Needs Android's `adb` on the PC. |

### In a web browser (iPhone, iPad, another computer)

DeskDash has no iPhone app, but any device on your network with a modern browser can show your dashboards and control the sound and what plays. To open apps, press keyboard shortcuts and control OBS from it too, turn on **Apps, shortcuts and OBS** for it in **Devices → Permissions**.

1. In the admin panel, turn on **Settings → Browser access** and save. It is off by default.
2. Go to **Devices → Pair a device**. Scan the QR code with the device's camera and tap **Open in this browser**, or open the address shown there (`https://<PC's address>:5268/app`) and type the 12-character code.
3. The browser warns that the connection isn't private. That is expected: your PC made its own certificate, which browsers don't know. To go on:
   - **Safari:** **Show Details → visit this website**.
   - **Chrome, Edge:** **Advanced → Proceed** (or **Continue**).
4. Name the browser and tap **Pair this browser**.

**Is it really your PC?** The app checks the certificate by itself, but a browser leaves that to you. Before you pair, open the certificate's details in the browser: its SHA-256 fingerprint must start with the check code shown in **Pair a device**. If it doesn't, don't pair.

The browser stays paired until you remove it in **Devices**, choose **Unpair** in its settings, or clear its cookies. If your PC's address changes, open the new address and pair again.

### Customization

In the admin panel, open **Editor**. Pick a widget from the list, drag it onto the grid (onto another widget to change places with it), pull its corner to resize it, and set its title, colour and warning levels on the right. Click **Save**, and the device updates by itself. With more than one dashboard, change them on the device with the button next to the gear, or set the one a device shows in **Devices**; the device then cannot change it.

<p align="center">
  <img src=".github/readme/editor.png" width="760" alt="The DeskDash dashboard editor: a phone-shaped preview with the weather, a calendar, news headlines and a reminder to drink water, and next to it the data options of the selected calendar widget with its three calendars">
</p>

### CPU temperature, power and fan

Windows lets only admin programs read the CPU temperature, power and fan speed, and DeskDash runs without admin rights. So it reads them from [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor): run it and turn on **Options → Remote Web Server → Run**. The panel's **Status** page walks you through it.

## The tray icon

| Dot | Meaning |
|---|---|
| Green | Running: devices can connect. |
| Yellow | Starting or stopping, or not answering. |
| Red | Stopped. Right-click the icon to see why. |

Right-click it for the admin panel, the logs folder, starting, stopping or restarting DeskDash, **Run at login**, and **Quit**.

## Troubleshooting

**The device can't connect over Wi-Fi.** Make sure both are on the same network, and that your home network is set to **Private** in Windows (Settings → Network & internet → your network → Network profile type). If it still doesn't work, Windows Firewall is likely blocking DeskDash: the **Pair a device** window in the panel has "The phone can't connect?" with a one-line fix.

**The dashboard is there, but its readings are empty and the dot at the top is red.** The device can't reach your PC and shows the last dashboard it had. Turn on the PC or start DeskDash, and the readings come back by themselves. If the PC has a new address, change it in the app under **Settings → Address**.

**The browser says "Browser access is off".** Turn on **Settings → Browser access** in the admin panel, then reload the page.

**The tray dot is red.** Right-click the icon: the menu says why DeskDash stopped, and **Open logs folder** has the details.

**The app says it doesn't fit your PC.** The app and DeskDash on the PC are too far apart in version: the message says which one to update.

## Your data and security

Everything DeskDash keeps stays on your PC, in `%APPDATA%\DeskDash`: settings, paired devices, dashboards, the apps devices may open with the icons you gave them, the keyboard shortcuts they may press, the addresses of your news feeds and calendars, the YouTube and Twitch channels you added with your key and your connection for them, the certificate of the connection with your devices and logs (kept for 7 days). DeskDash has no account and no tracking, and it contacts the internet only for eleven widgets, only while a device or the editor shows them (the weather, the air quality, the rates, the news, the channels, the calendars and the limits also while another page of their dashboard is open, so they are there at once):

- **Weather** and **air quality** come from [Open-Meteo](https://open-meteo.com/). Your PC sends it the coordinates of the city, rounded to about a kilometre, every 15 minutes for the weather and every 30 minutes for the air, and the name you type when you look for a city in the editor.
- **Exchange rates** are those of the European Central Bank, from [Frankfurter](https://frankfurter.dev/), and **crypto prices** come from [CoinGecko](https://www.coingecko.com/). Your PC sends them only which currencies and cryptocurrencies you chose: every hour for currencies, every 5 minutes for crypto prices, and every 6 hours for a crypto chart longer than a week. The editor gets the list of cryptocurrencies from CoinGecko once a day; what you type to search it stays on your PC.
- **News** comes from the sites whose feeds you added: your PC reads each one every 15 minutes and sends the site nothing but the request. Devices get the headlines and the links to the articles, never the address of the feed, which can hold a password. An article you tap is opened by the browser of the device, from its site; or by the browser of the PC, when you set the widget so. A device can open on the PC only the articles your feeds have at that moment, no other page.
- **YouTube channels:** your PC asks YouTube every 15 minutes, with your own API key and the ids of the channels you added. The key is kept encrypted for your Windows user and goes only to YouTube. Devices never get it, and the panel never shows it again. The [YouTube Terms of Service](https://www.youtube.com/t/terms) and the [Google Privacy Policy](https://policies.google.com/privacy) apply.
- **Twitch channels:** your PC asks Twitch every 15 minutes, as the account you connected, for the channels you added. You confirm the connection on Twitch, so DeskDash never sees your password, and it asks for no permission: it can read only what is public. What keeps it connected is encrypted for your Windows user and goes only to Twitch. **Disconnect** in the panel forgets it, and you can also remove DeskDash in your Twitch settings, under **Connections**. After 30 days in which no Twitch channel was shown, Twitch ends the connection and you connect again.
- **Calendars** come from the sites that publish them (Google, Microsoft, Apple or another): your PC reads each one every 15 minutes and sends the site nothing but the request. Whoever has the private address of a calendar can read all of it, so your PC keeps it encrypted for your Windows user, and shows it neither to devices nor in the panel. Devices get the titles, the times and the places of the events, never their descriptions or guests; turn the place off with **Look → Place** if a screen others see should not show it.
- **AI sessions** come from Claude Code, Codex and OpenCode on your PC, which list their own sessions: no message is sent to any AI for it, and nothing goes to the internet for it. Codex and OpenCode tell them through the server each keeps running in the background, which DeskDash joins but never starts. A Codex that runs without that server isn't seen: one started with `-c`, `--profile` or `--no-daemon`, or as administrator. For OpenCode it reads the address and the password of that server from the file OpenCode keeps for programs on your PC; the password only goes to that server and is not saved. OpenCode doesn't say which sessions are open, so the ones used in the last hour are shown while it is open. No conversation is kept or sent to a device; in Codex and OpenCode, DeskDash only looks for a question to you and for what they want to be allowed. Devices get the name of each session, the name of its folder without the path, and what it is doing. Questions and their answers go only to the devices you allow with **AI questions** in **Devices → Permissions**. What a program wants to do, such as the whole command or the change to a file, goes only to those you allow with **AI permissions**, a switch of its own, because such a device can have commands run on your PC. Both are off until you turn them on. For Codex and OpenCode that is all: an answer goes to them through the same server. For Claude Code also turn it on in **Settings → Data sources → Claude Code**: DeskDash then adds one entry (a hook) to Claude Code's own settings, and takes it out when you turn it off. Allow counts once, and Deny is the same as No on the PC: the program stops and waits for you. What a device can't show whole, the plans of Claude Code and answers in your own words stay on the PC.
- **Claude limits** come from Claude Code on your PC: DeskDash starts it in the background every 5 minutes and asks it for the plan's usage, and Claude Code asks Anthropic with its own sign-in. DeskDash never reads that sign-in, and no message is sent to Claude, so it uses up nothing of the limits.
- **Codex limits** come from the Codex CLI on your PC in the same way: every 5 minutes, and Codex asks OpenAI with its own sign-in, which DeskDash never reads.
- **OpenCode limits** come from OpenCode on your PC, also every 5 minutes: OpenCode asks its own service with its own sign-in, which DeskDash never reads, and no model is called.
- **Ping** goes to the address in **Settings → Data sources** (1.1.1.1 until you change it).

They see your internet address, as any website does. And on your own network:

- **The connection** between a device and your PC is encrypted (HTTPS, on port 5268). Your PC makes its own certificate and keeps it encrypted for your Windows user. The app trusts only that certificate: the QR code carries its fingerprint, and for a typed code the PC proves it knows the code. Scanned with the phone's camera, the QR code opens a page on GitHub (owik100.github.io/DeskDash/pair): the pairing data is after the `#` in its address, which the browser sends to no server, and the page hands it to the app, or to the DeskDash page on your PC when you choose **Open in this browser**. **Settings → Encryption** in the panel shows its check code (the app shows the same in its settings) and makes a new certificate if you ever need one; every device then pairs again.
- **Pairing** codes come only from the admin panel on your PC: one at a time, valid for 5 minutes, used once.
- **Each device** has its own random token. The PC keeps only a hash of it, the device keeps it in encrypted storage, and removing a device in the panel cuts it off at once.
- **Opening apps, pressing keyboard shortcuts and controlling OBS** is on for the DeskDash app and off for web browsers, which are protected less; **Apps, shortcuts and OBS** in the panel, under **Devices → Permissions**, changes it for each device. A device can open and press only what you put on the lists in the editor, on your PC, and nothing else: it sends which one, never a path, a command or a key, and gets only the names, the icons, the keys of the shortcuts and which of the apps run. It cannot type text.
- **Moving the mouse** is off for every device, the DeskDash app too, until you turn on **Mouse** for it under **Devices → Permissions**: a device with it can click anything on the screen of your PC.
- **The password of OBS** is kept encrypted for your Windows user and goes only to OBS on the same PC. Devices never get it, and the panel never shows it again.
- **A web browser** can connect only while **Browser access** is on. Its key is in a cookie that scripts can't read and that only DeskDash's own page on your PC can use. Browsers don't check your PC's certificate against the code, so [compare the check code yourself](#in-a-web-browser-iphone-ipad-another-computer). Turning Browser access off disconnects every browser at once.
- **The admin panel** opens only on your PC (port 5267, closed to the network).
- **What you listen to** is read only while a device shows the Now playing widget. Covers are kept in memory, never on disk.

## What's coming

DeskDash gets new widgets and features with every release. Planned, roughly in this order:

- **More online data:** followers on more services, next to YouTube and Twitch.
- **Your own widgets** in HTML.
- **DeskDash on Google Play**, and a code-signed Windows program.
- **More screens:** Linux, small ESP32 displays and e-ink.

Ideas and bug reports are welcome in [Issues](https://github.com/owik100/DeskDash/issues).

## Uninstall

If you turned on **Settings → Data sources → Claude Code** in the panel, turn it off first: it takes DeskDash's entry out of Claude Code's settings.

```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/owik100/DeskDash/master/scripts/install.ps1))) -Uninstall
```

Your data in `%APPDATA%\DeskDash` stays; add `-RemoveData` after `-Uninstall` to remove it too. On the device, uninstall the app as any other.

## License

[MIT](LICENSE). The Windows package also includes other people's libraries under their own licenses: LibreHardwareMonitorLib (MPL-2.0, [source](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor)), NodaTime (Apache-2.0), and Avalonia, SkiaSharp, HarfBuzzSharp, NAudio, Ical.Net and .NET (MIT).

Weather data by [Open-Meteo.com](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), rounded for display. Its air quality is based on information of the [Copernicus Atmosphere Monitoring Service](https://atmosphere.copernicus.eu/), and its city search uses [GeoNames](https://www.geonames.org/).

Exchange rates of the [European Central Bank](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) from [Frankfurter](https://frankfurter.dev/), for information only. Crypto data provided by [CoinGecko](https://www.coingecko.com/). The icons of cryptocurrencies are from [cryptocurrency-icons](https://github.com/spothq/cryptocurrency-icons) (CC0); the logos can be trademarks of their projects, which DeskDash has no ties with.

Claude and Claude Code are trademarks of Anthropic, PBC. Codex and ChatGPT are trademarks of OpenAI. OpenCode is a trademark of Anomaly. YouTube and its icon, which is not under the license of DeskDash, are trademarks of Google LLC. Twitch and the Glitch logo, which is not under the license of DeskDash either, are trademarks of Twitch Interactive, Inc. DeskDash is an independent project, not affiliated with or endorsed by Anthropic, OpenAI, Anomaly, Google or Twitch.
