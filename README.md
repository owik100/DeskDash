# DeskDash

Serwer .NET na PC zbiera dane (CPU, RAM, GPU, temperatury, audio) i wykonuje akcje (głośność, źródło dźwięku). Aplikacja na telefonie pokazuje je jako konfigurowalne widgety.

## Struktura

| Katalog | Zawartość |
|---|---|
| `src/DeskDash.Core` | Rdzeń niezależny od systemu: klucze danych, magazyn wartości, dostawcy, katalog, interfejsy platformy |
| `src/DeskDash.Platform.Fake` | Fałszywa platforma: wymyślone dane, bez sprzętu i bez administratora |
| `src/DeskDash.Platform.Windows` | Implementacje dla Windows (NAudio, LibreHardwareMonitor, liczniki wydajności) |
| `src/DeskDash.Server` | Serwer ASP.NET Core (.NET 10): `/api/catalog`, `/api/data`, `/api/actions/{id}`, `/api/dashboards`, SignalR `/hubs/desk` (stary `/hubs/system` do usunięcia w fazie 2) |
| `tests/DeskDash.Core.Tests` | Testy rdzenia (działają też na Linuksie) |
| `tests/DeskDash.Platform.Windows.Tests` | Testy implementacji Windows, w tym testy na prawdziwym sprzęcie |
| `tests/DeskDash.Server.Tests` | Testy serwera, w tym integracyjne HTTP na fałszywej platformie |
| `mobile/` | Aplikacja Expo (SDK 58, React Native) |

## Uruchomienie

**Serwer** (Windows, bez uprawnień administratora):

```
dotnet run --project src/DeskDash.Server --launch-profile http
```

Nasłuchuje na `http://0.0.0.0:5267`. Działa jako zwykły użytkownik. Temperaturę CPU bierze wtedy z programu [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor): uruchom go i włącz `Options → Remote Web Server → Run` (port 8085). Adres jest w `appsettings.json` (`LibreHardwareMonitor:DataUrl`; pusty wyłącza tę drogę). Bez tego programu `cpu.temp` ma stan `needsSetup`. Serwer uruchomiony jako administrator odczytuje temperaturę sam.

Bez sprzętu (np. do pracy nad aplikacją mobilną):

```
dotnet run --project src/DeskDash.Server --launch-profile http -- --platform fake
```

Co jest dostępne: `GET /api/catalog`. Bieżące wartości: `GET /api/data?keys=cpu.usage,audio.*`. Akcje: `POST /api/actions/audio.setVolume` z treścią `{ "value": 30 }`. Dashboardy: `GET /api/dashboards` i `GET /api/dashboards/pc-monitoring`. Przykładowe zapytania: `src/DeskDash.Server/DeskDash.Server.http`.

**Dashboardy** to pliki JSON w `src/DeskDash.Server/Dashboards` (inny katalog: ustawienie `Dashboards:Path`). Dashboard ma do 15 kart po 10 widgetów; widget wskazuje dane i akcję, np. `"kind": "slider", "bind": { "value": "audio.volume", "set": "audio.setVolume" }`. Zmieniony plik serwer widzi bez restartu; plik z błędami pomija i opisuje w logu, co jest nie tak.

Rodzaje widgetów w aplikacji:

| `kind` | `bind` | `config` |
|---|---|---|
| `gauge` | `value` (liczba) | `accent`, `min` (0), `max` (100), `unit` (`%`) |
| `value` | `value` | `accent`, `unit` (z katalogu), `min`/`max` wykresu |
| `slider` | `value`, `set` | `accent`, `step` (1), `min`/`max` (z katalogu akcji), `unit` |
| `toggle` | `value` (bool), `set` | `accent`, `onLabel` (`On`), `offLabel` (`Off`) |
| `select` | `options` (lista `{ id, name }`), `value`, `set` | `accent` |

`accent` to nazwa z palety aplikacji (`iris`, `rose`, `violet`, `teal`, `sky`, `lime`, `orchid`, `jade`) albo kolor `#hex`; bez niego kolor wynika z danych (CPU, GPU, RAM, audio, temperatury). Nieznany `kind` aplikacja pokazuje jako zaślepkę.

**Testy** (xunit.v3, Microsoft.Testing.Platform):

```
dotnet test
```

Testy oznaczone `Category=Hardware` czytają prawdziwe czujniki i urządzenia audio (niczego nie zmieniają). Na CI, gdy ustawiona jest zmienna `CI`, są pomijane. Tylko one:

```
dotnet test --project tests/DeskDash.Platform.Windows.Tests --filter-trait "Category=Hardware"
```

**Aplikacja mobilna** (Expo Go w wersji SDK 58 na telefonie, ta sama sieć co PC):

```
cd mobile
npm install
npx expo start
```

Adres serwera (np. `192.168.0.102:5267`) wpisz w zakładce Settings.

Testy klienta protokołu (`mobile/lib/protocol`, wbudowany `node --test`, potrzebny Node 24):

```
cd mobile
npm test
```

Test na prawdziwym serwerze (np. z `--platform fake`) włącza zmienna `DESKDASH_URL=http://localhost:5267`; tylko czyta dane i sprawdza, że serwer odrzuca błędne akcje.

## Pakiety

Wersje pakietów NuGet są w jednym miejscu: `Directory.Packages.props`. `nuget.config` ogranicza źródła do nuget.org.
