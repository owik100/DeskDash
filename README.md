# DeskDash

Serwer .NET na PC zbiera dane (CPU, RAM, GPU, temperatury, audio) i wykonuje akcje (głośność, źródło dźwięku). Aplikacja na telefonie pokazuje je jako konfigurowalne widgety.

## Struktura

| Katalog | Zawartość |
|---|---|
| `src/DeskDash.Core` | Rdzeń niezależny od systemu: modele i interfejsy |
| `src/DeskDash.Platform.Windows` | Implementacje dla Windows (NAudio, LibreHardwareMonitor, liczniki wydajności) |
| `src/DeskDash.Server` | Serwer ASP.NET Core (.NET 10), REST + SignalR (`/hubs/system`) |
| `tests/DeskDash.Platform.Windows.Tests` | Testy implementacji Windows, w tym testy na prawdziwym sprzęcie |
| `tests/DeskDash.Server.Tests` | Testy serwera (kontrolery, mapowanie) |
| `mobile/` | Aplikacja Expo (SDK 57, React Native) |

## Uruchomienie

**Serwer** (Windows; temperatury wymagają uprawnień administratora):

```
dotnet run --project src/DeskDash.Server --launch-profile http
```

Nasłuchuje na `http://0.0.0.0:5267`. Przykładowe zapytania: `src/DeskDash.Server/DeskDash.Server.http`.

**Testy** (xunit.v3, Microsoft.Testing.Platform):

```
dotnet test
```

Testy oznaczone `Category=Hardware` czytają prawdziwe czujniki i urządzenia audio (niczego nie zmieniają). Na CI, gdy ustawiona jest zmienna `CI`, są pomijane. Tylko one:

```
dotnet test --project tests/DeskDash.Platform.Windows.Tests --filter-trait "Category=Hardware"
```

**Aplikacja mobilna** (Expo Go w wersji SDK 57 na telefonie, ta sama sieć co PC):

```
cd mobile
npm install
npx expo start
```

Adres serwera (np. `192.168.0.102:5267`) wpisz w zakładce Settings.

## Pakiety

Wersje pakietów NuGet są w jednym miejscu: `Directory.Packages.props`. `nuget.config` ogranicza źródła do nuget.org.
