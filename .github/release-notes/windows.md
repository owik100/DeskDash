## Install on Windows

Open PowerShell (Start, type `PowerShell`, Enter), paste this line and press Enter:

```powershell
irm https://raw.githubusercontent.com/owik100/DeskDash/master/scripts/install.ps1 | iex
```

It installs DeskDash {version} for your Windows user (no admin rights, no .NET needed), adds it to the Start menu and to the programs started at login, and starts it: the DeskDash icon appears in the tray, and the first time the admin panel opens in your browser. Run the same line again to update; your settings, paired devices and dashboards stay.

DeskDash isn't signed yet, so Windows SmartScreen or an antivirus may ask about it the first time.

**Then** install the app on your Android device ([DeskDash for Android](https://github.com/owik100/DeskDash/releases?q=Android&expanded=true)) and pair it: in the admin panel (or tray icon → Open admin panel) → Devices → Pair a device.

The zip below is the program itself; the command downloads it and checks it against the `.sha256` file. To remove DeskDash: `& ([scriptblock]::Create((irm https://raw.githubusercontent.com/owik100/DeskDash/master/scripts/install.ps1))) -Uninstall`.
