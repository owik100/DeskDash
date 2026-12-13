# DeskDash

Serwer .NET na PC zbiera dane (CPU, RAM, GPU, temperatury, audio) i wykonuje akcje (głośność, źródło dźwięku). Aplikacja na telefonie pokazuje je jako konfigurowalne widgety.

## Struktura

| Katalog | Zawartość |
|---|---|
| `src/DeskDash.Core` | Rdzeń niezależny od systemu: klucze danych, magazyn wartości, dostawcy, katalog, interfejsy platformy |
| `src/DeskDash.Platform.Fake` | Fałszywa platforma: wymyślone dane, bez sprzętu i bez administratora |
| `src/DeskDash.Platform.Windows` | Implementacje dla Windows (NAudio, LibreHardwareMonitor, liczniki wydajności) |
| `src/DeskDash.Server` | Serwer ASP.NET Core (.NET 10): `/api/catalog`, `/api/data`, `/api/actions/{id}`, `/api/dashboards`, SignalR `/hubs/desk` |
| `src/DeskDash.Tray` | Ikona w zasobniku (Avalonia): uruchamia serwer w tle, pokazuje jego stan, otwiera panel |
| `tests/DeskDash.Core.Tests` | Testy rdzenia (działają też na Linuksie) |
| `tests/DeskDash.Platform.Windows.Tests` | Testy implementacji Windows, w tym testy na prawdziwym sprzęcie |
| `tests/DeskDash.Server.Tests` | Testy serwera, w tym integracyjne HTTP na fałszywej platformie |
| `tests/DeskDash.Tray.Tests` | Testy logiki traya na zamiennikach (bez okien, procesów i rejestru) |
| `mobile/` | Aplikacja Expo (SDK 58, React Native) |
| `web/admin` | Panel admina (React + Vite + TypeScript), serwowany pod `/admin` |
| `scripts/` | `publish.ps1` (paczka dla Windows) i `install.ps1` (instalacja jedną komendą) |
| `.github/workflows` | `ci.yml` (testy i buildy każdej zmiany) i `release.yml` (szkic wydania po tagu) |

## Instalacja (Windows)

Jedna komenda w PowerShellu, bez uprawnień administratora i bez instalowania .NET:

```powershell
irm https://raw.githubusercontent.com/owik100/DeskDash/master/scripts/install.ps1 | iex
```

Komenda:

- pobiera najnowsze wydanie z GitHuba (`DeskDash-<wersja>-win-x64.zip`) i sprawdza jego SHA-256;
- kopiuje program do `%LOCALAPPDATA%\Programs\DeskDash`;
- dodaje go do menu Start i do autostartu (startuje tray, a tray uruchamia serwer);
- uruchamia go. Ikona pojawia się obok zegara.

Ta sama komenda aktualizuje program. Najpierw zamyka zainstalowaną kopię, czyli tray i jego serwer; serwer z Visual Studio działa dalej. Ustawienia, sparowane telefony, dashboardy i logi zostają w `%APPDATA%\DeskDash`.

Opcje podaje się tak: `& ([scriptblock]::Create((irm <ten sam adres>))) -Opcja` albo `.\install.ps1 -Opcja`.

- `-Source <plik.zip albo link>`: inna paczka, np. zbudowana lokalnie;
- `-Destination <folder>`, `-NoAutostart`, `-NoShortcut`, `-NoStart`;
- `-Uninstall`: usuwa program oraz jego wpisy w menu Start i w autostarcie, ale tylko te, które wskazują tę instalację;
- `-RemoveData` (razem z `-Uninstall`): usuwa też `%APPDATA%\DeskDash`.

Program nie jest podpisany. Antywirus (np. Avast) może go sprawdzać przy pierwszym uruchomieniu, a dla pobranej paczki Windows może pokazać ostrzeżenie SmartScreen.

**Budowanie paczki** (potrzebne .NET 10 SDK i Node.js):

```powershell
.\scripts\publish.ps1
```

Skrypt:

- buduje panel admina i podgląd;
- publikuje serwer i tray jako pojedyncze pliki `.exe` z .NET w środku (`win-x64`, skompresowane, bez plików debugowania) do folderu `artifacts\publish\DeskDash`;
- pakuje ten folder do `DeskDash-<wersja>-win-x64.zip` z plikiem `.sha256`;
- kopiuje obok `install.ps1`.

Wersja pochodzi z `<Version>` w `Directory.Build.props`. DeskDash na PC i aplikacja mają osobne wersje: serwer, tray i panel `Directory.Build.props` (oraz `web/admin/package.json`), aplikacja `mobile/app.json` (oraz `mobile/package.json` i `android.versionCode`). Zgodność obu wersji sprawdza test `web/admin/src/version.test.ts`, a to, czy aplikacja dogada się z serwerem, zależy od wersji protokołu (niżej). Aplikacja pokazuje w Settings swoją wersję z protokołem („DeskDash 0.1.0 (protocol 1)”) i, gdy jest połączona, wersję DeskDash na PC. Instalacja z lokalnej paczki: `.\artifacts\publish\install.ps1 -Source .\artifacts\publish\DeskDash-<wersja>-win-x64.zip`.

**CI i wydanie na GitHubie.** `ci.yml` sprawdza każdy push na `master` i każdy pull request: build i testy .NET na Windows (testy prawdziwego sprzętu pomijają się przy `CI=true`), a na Linuksie typy, lint i testy aplikacji oraz testy i build panelu. DeskDash na PC i aplikacja wychodzą osobno, każde z własnym tagiem i szkicem wydania (`release.yml`, najpierw te same sprawdzenia co CI):

- `server-v<wersja>` (wersja z `Directory.Build.props`, np. `git tag server-v0.1.0 && git push origin server-v0.1.0`): `publish.ps1` i wydanie „DeskDash for Windows <wersja>” z zipem, jego `.sha256` i `install.ps1`;
- `android-v<wersja>` (wersja z `mobile/app.json`): APK podpisane kluczem wydania i wydanie „DeskDash for Android <wersja>” z `.apk` i jego `.sha256`;
- oba naraz: dwa tagi w jednym pushu (`git push origin server-v0.2.0 android-v0.2.0`).

Tag musi zgadzać się z wersją, inaczej wydanie się nie zrobi. Tag z dopiskiem (`server-v0.1.0-test`) daje szkic oznaczony jako pre-release, na próbę. Lista zmian w wydaniu liczy się od poprzedniego wydania tego samego rodzaju (`.github/scripts/draft-release.ps1`). Szkic publikuje się ręcznie. `install.ps1` bierze najnowsze opublikowane wydanie `server-v*` (bez szkiców i pre-release), a panel linkuje do wydań „Android”, więc żadne z nich nie zależy od tego, które wydanie GitHub oznaczy jako „Latest”. Akcje są przypięte do commitów (komentarz podaje tag).

**Aplikacja na Androida (.apk)** (potrzebne Node.js, Android SDK i Java 17+, np. z Android Studio). W `mobile`:

```powershell
npx expo prebuild --platform android --clean
cd android
.\gradlew.bat assembleRelease
```

`prebuild` generuje projekt Androida z `mobile/app.json` do `mobile/android` (nie ma go w repozytorium), Gradle buduje wersję release (JavaScript w środku, bez Expo Go) w `android\app\build\outputs\apk\release\app-release.apk`, podpisaną kluczem debug. Do wydania podpisz ją własnym kluczem: `apksigner sign --ks <klucz>.jks --ks-key-alias <alias> --out DeskDash-<wersja>.apk <app-release.apk>` (`apksigner` jest w `build-tools` Android SDK), albo otwórz `mobile/android` w Android Studio i wybierz Build → Generate Signed App Bundle / APK. Klucz tworzy się raz i trzyma poza repozytorium (`*.jks` i `*.keystore` są w `.gitignore`): Android instaluje aktualizację tylko z tym samym kluczem. Identyfikator aplikacji: `io.github.owik100.deskdash`. `versionCode` w `app.json` wynika z wersji (`major * 10000 + minor * 100 + patch`, 0.1.0 → 100; pilnuje tego test wersji w panelu). Aplikacja łączy się z serwerem zwykłym `http://` w sieci lokalnej, więc `app.json` włącza go w Androidzie (`expo-build-properties`, `usesCleartextTraffic`); release Androida bez tego odrzuca `http://`.

**APK w `release.yml`.** Job `android` (tag `android-v*`) robi to samo na Linuksie i podpisuje APK kluczem wydania. Klucz i hasło są sekretami środowiska `release` (Settings → Environments → `release`): `ANDROID_KEYSTORE_BASE64` (plik `.jks` w base64, alias `deskdash`) i `ANDROID_KEYSTORE_PASSWORD`. Po upublicznieniu repozytorium środowisko dostaje wymaganego zatwierdzającego: job czeka wtedy na „Approve” i dopiero potem dostaje sekrety (w prywatnym repozytorium na darmowym planie GitHub tej opcji nie ma). Tego samego klucza trzeba później użyć w Google Play (jako klucza podpisu aplikacji), żeby APK z GitHuba i aplikacja ze Sklepu Play aktualizowały się nawzajem.

**Wydanie na GitHubie**, z którego korzysta komenda instalacyjna:

1. Wersja podniesiona i zacommitowana, tag `server-v<wersja>` i/lub `android-v<wersja>` wypchnięty na GitHuba; `release.yml` robi szkic.
2. Releases → szkic → Publish release.

Repozytorium musi być publiczne, a `scripts/install.ps1` wypchnięty na `master`.

## Uruchomienie

**Serwer** (Windows, bez uprawnień administratora):

```
dotnet run --project src/DeskDash.Server --launch-profile http
```

Nasłuchuje na `http://0.0.0.0:5267`, czyli na wszystkich kartach sieciowych, więc telefon w tej samej sieci łączy się od razu (port: niżej, `settings.json`). Działa jako zwykły użytkownik. Temperaturę CPU bierze wtedy z programu [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor): uruchom go i włącz `Options → Remote Web Server → Run` (port 8085). Adres jest w ustawieniach (`LibreHardwareMonitor:DataUrl`; pusty wyłącza tę drogę). Bez tego programu `cpu.temp` ma stan `needsSetup`. Serwer uruchomiony jako administrator odczytuje temperaturę sam.

Bez sprzętu (np. do pracy nad aplikacją mobilną):

```
dotnet run --project src/DeskDash.Server --launch-profile http -- --platform fake
```

API urządzeń odpowiada tylko sparowanym urządzeniom (nagłówek `Authorization: Bearer <token>`, inaczej 401 `notPaired`) i panelowi admina; token daje parowanie (niżej). Co jest dostępne: `GET /api/catalog`. Bieżące wartości: `GET /api/data?keys=cpu.usage,audio.*`. Akcje: `POST /api/actions/audio.setVolume` z treścią `{ "value": 30 }`. Dashboardy: `GET /api/dashboards` i `GET /api/dashboards/pc-monitoring`. Wartość liczbowa, która przekracza poziom ustawiony w widgecie, ma pole `w` ze stanem każdego takiego widgetu, np. `{ "v": 91, "w": { "pc-monitoring/cpu": "critical" } }` (klucz to `dashboard/widget`); serwer liczy go z dashboardów, telefon tylko pokazuje. Przykładowe zapytania: `src/DeskDash.Server/DeskDash.Server.http`.

**Tray** (ikona w zasobniku, serwer w tle):

```
dotnet run --project src/DeskDash.Tray
```

Po starcie uruchamia serwer bez okna konsoli, chyba że jakiś już działa (wie to z `running.json` w folderze danych). Kropka na ikonie: zielona, gdy serwer działa i odpowiada; żółta, gdy startuje, zatrzymuje się albo nie odpowiada; czerwona, gdy jest zatrzymany. Menu:

- pierwsza linia: stan, np. `DeskDash: running on port 5267 · 1 device`; pod nią powód, gdy serwer się zatrzymał albo nie odpowiada (szczegóły w logu);
- **Open admin panel** (też kliknięcie ikony): przeglądarka z linkiem z kluczem admina;
- **Open logs folder**;
- **Start / Stop / Restart server**: Stop i Restart tylko dla serwera, który tray sam uruchomił. Serwer z Visual Studio jest tylko pokazywany (`(started elsewhere)`), tray go nie zatrzymuje. Stop prosi serwer przez `POST /api/admin/server/stop`, po 10 s go kończy;
- **Run at login** (Windows): wpis `DeskDash` w `HKCUSoftwareMicrosoftWindowsCurrentVersionRun`, bez uprawnień administratora;
- **Quit**: zamyka tray i serwer, który uruchomił.

Tray przekazuje serwerowi swój numer procesu (`--ParentProcessId`): serwer sam się zatrzymuje, gdy traya nie ma, także po zabiciu go albo zatrzymaniu debugowania w Visual Studio.

Serwer szuka obok siebie (`DeskDash.Server.exe`), a przy uruchomieniu z repozytorium bierze build serwera z `src/DeskDash.Server/bin/<Debug|Release>` (zbuduj go wcześniej) i uruchamia go z folderu projektu, jak Visual Studio. Inny: `--server C:olderDeskDash.Server.exe`; inny folder danych: `--datadir` (przekazywany serwerowi). Serwer z traya bierze port z `settings.json` (`Server:Port`), nie z `launchSettings.json`. Jeden tray na folder danych: drugie uruchomienie od razu się kończy.

**Folder danych** użytkownika: `%APPDATA%\DeskDash` (Linux: `~/.config/deskdash`, macOS: `~/Library/Application Support/DeskDash`; inny: `--datadir C:\folder`). W nim:

- `settings.json`: ustawienia użytkownika. Nadpisują pole po polu domyślne z `appsettings.json`; zmienne środowiskowe i argumenty wygrywają z obydwoma. Np. port: `{ "Server": { "Port": 5267 } }`. Adres LibreHardwareMonitor i `Demand:HttpLeaseSeconds` działają od razu po zapisaniu pliku (także ręcznym); port po restarcie. Plik z błędem składni nie zatrzymuje serwera: zostają dotychczasowe ustawienia, a błąd jest w logu i w panelu. `--urls` i `ASPNETCORE_URLS` mają pierwszeństwo przed `Server`. Uwaga: `dotnet run` i Visual Studio ustawiają `ASPNETCORE_URLS` z `applicationUrl` w `Properties/launchSettings.json` (`http://0.0.0.0:5267`), więc przy pracy nad kodem adres jest stamtąd, a `settings.json` decyduje przy uruchomieniu samego programu.
- `logs/`: log serwera, jeden plik na dzień (`deskdash-2026-12-10.log`), trzymany 7 dni. Te same wpisy co w konsoli (poziomy z `Logging:LogLevel`), więc serwer działający w tle też mówi, co się stało. Wyłączenie: `"Logs": { "WriteToFile": false }` albo przełącznik w zakładce Logs panelu (działa od razu). Ostatnie 2000 wpisów serwer trzyma też w pamięci dla zakładki Logs, niezależnie od pliku.
- `running.json`: zapisywany, gdy serwer działa (numer procesu, port, adresy, wersja), usuwany przy zatrzymaniu. Z niego tray wie, że serwer już działa, także uruchomiony z Visual Studio.
- `admin.key`: klucz admina (niżej), potrzebny tylko przy telefonach na USB. Powstaje przy pierwszym starcie; nowy klucz: usuń plik i zrestartuj serwer.
- `devices.json`: sparowane urządzenia (id, nazwa, przypisany dashboard i skrót SHA-256 tokenu, nie sam token). Serwer czyta go przy starcie; zepsuty plik oznacza, że żadne urządzenie nie jest sparowane, i nigdy nie jest nadpisywany.
- `dashboards/`: dashboardy. Przy pierwszym uruchomieniu, gdy folderu nie ma, serwer kopiuje do niego domyślne z folderu `Dashboards` obok programu serwera (w repozytorium `src/DeskDash.Server/Dashboards`, w paczce dla Windows folder `Dashboards` obok `DeskDash.Server.exe`). Plik dashboardu może być zapisany w UTF-8 z BOM albo bez. Potem już niczego nie nadpisuje, więc zmiany w repo nie trafiają do działającego serwera (usuń folder, żeby skopiował je od nowa).

**Admin API** (`/api/admin/*`) jest dla panelu admina i działa tylko na komputerze z serwerem: połączenie z `localhost`, nagłówek `Host` równy `localhost`/`127.0.0.1`/`[::1]`, nagłówek `X-DeskDash-Admin` (dowolna wartość), a przy telefonach na USB także ciasteczko z kluczem admina; inaczej 403 `{ error, code }` (`notLocal`, `noHeader`, `adminKey`). `GET /api/admin/status` (wersja, adresy: `listening` tak, jak je zgłasza serwer, `local` dla tego komputera i `network` dla urządzeń w sieci, podłączone urządzenia, stan funkcji, pliki dashboardów z błędami), `GET`/`PUT /api/admin/settings` (ustawienia w użyciu, adres, pod którym serwer działa, `restartRequired`, błąd pliku i wartości, których serwer nie może użyć; `PUT` przyjmuje `{ server, libreHardwareMonitor, demand, usb, logs }`, każda sekcja opcjonalna, sprawdza je, wpisuje do `settings.json` z zachowaniem innych pól i stosuje od razu), `GET /api/admin/dashboards` (także `folder`, folder z plikami), `POST /api/admin/dashboards/folder/open`, `POST /api/admin/data-folder/open` i `POST /api/admin/logs/folder/open` (otwierają folder dashboardów, folder danych albo folder logów w Eksploratorze na komputerze z serwerem; nigdy innej ścieżki), `PUT`/`DELETE /api/admin/dashboards/{id}` (409 z opisem, gdy plik trzyma inny program, np. antywirus, także po ponownej próbie), parowanie: `POST`/`DELETE /api/admin/pairing` (jednorazowy kod na 5 minut i adresy dla kodu QR), `GET /api/admin/devices`, `PUT`/`DELETE /api/admin/devices/{id}` (nazwa, dashboard, odparowanie; po zmianie nazwy lub dashboardu podłączone urządzenie dostaje `DashboardsChanged` i pobiera je z `GET /api/devices/me`), `POST /api/admin/viewer-token` (token tylko do odczytu dla panelu i podglądu), `POST /api/admin/server/stop` (zatrzymuje serwer po wysłaniu odpowiedzi 202; dla traya), `GET /api/admin/logs?after=<id>` (wpisy logu z pamięci po danym id, najwyżej 500, najstarsze pierwsze; `last`, `missed`, `writeToFile`, folder i dzisiejszy plik). Po zmianie dashboardu (przez API albo ręcznie w pliku) serwer wysyła klientom SignalR `DashboardsChanged`, a telefon sam pobiera nowy układ.

**Dashboardy** to pliki JSON w `dashboards/` folderu danych (inny katalog: ustawienie `Dashboards:Path`, względem folderu danych). Dashboard ma do 15 kart po 10 widgetów; widget wskazuje dane i akcję, np. `"kind": "slider", "bind": { "value": "audio.volume", "set": "audio.setVolume" }`. `profile` mówi, w jakiej orientacji telefon pokazuje dashboard: `phone-portrait` (siatka 4 kolumny × 8 wierszy) albo `phone-landscape` (8 × 4). Każda karta to dokładnie jeden ekran, bez przewijania: siatka dzieli cały ekran, a `position` (`row`, `column`, `rowSpan`, `columnSpan`) wskazuje komórki widgetu; `columns` i `rows` w pliku zastępują siatkę profilu. Widget bez `position` zajmuje pierwszą wolną komórkę, a gdy żadnej nie ma, plik jest odrzucony. Zmieniony plik serwer widzi bez restartu; plik z błędami pomija i opisuje w logu, co jest nie tak.

Rodzaje widgetów w aplikacji (opis każdego rodzaju, z danymi, rozmiarem minimalnym i opcjami, jest w `mobile/lib/protocol/widget-kinds.ts`; z niego telefon bierze wartości domyślne, a edytor w panelu zbuduje formularz):

| `kind` | `bind` | `config` | rozmiar min. (kolumny × wiersze) |
|---|---|---|---|
| `gauge` | `value` (liczba), `detail1`/`detail2` | `accent`, `min` (0: pusty pierścień), `max` (100: pełny), `unit` (z katalogu), `chart` (true), poziomy | | 1 × 2 |
| `chart` | `value` (liczba), `detail1`/`detail2` | `accent`, `unit` (z katalogu), `min`/`max` (0–100 dla % i °C, inaczej wokół odczytów), `current` (true: najnowszy odczyt nad wykresem), `thresholds` (false; true: przerywane linie poziomów, a zakres automatyczny obejmuje poziomy, żeby linie zawsze było widać), poziomy | 2 × 1 |
| `value` | `value`, `detail1`/`detail2` | `accent`, `unit` (z katalogu), `chart` (false; zakres 0–100 dla % i °C, inaczej wokół odczytów), poziomy | 1 × 1 |
| `slider` | `value`, `set` | `accent`, `step` (1), `min`/`max` (z katalogu akcji), `unit` | 2 × 2 |
| `toggle` | `value` (bool), `set` | `accent`, `onLabel` (`On`), `offLabel` (`Off`) | 1 × 1 |
| `select` | `options` (lista `{ id, name }`), `value`, `set` | `accent` | 2 × 1 |

`accent` to nazwa z palety aplikacji (`iris`, `rose`, `violet`, `teal`, `sky`, `lime`, `orchid`, `jade`) albo kolor `#hex`; bez niego kolor wynika z danych (CPU, GPU, RAM, audio, temperatury). Wartość, która nie pasuje do opcji (np. `"step": 0`), aplikacja pomija i bierze domyślną. Wykres widget pokazuje tylko wtedy, gdy jest na niego miejsce; w gauge pierścień jest tak duży, jak pozwala karta (do 200 px), a wykres idzie pod nim; obok tylko w szerokiej karcie, gdy pierścień jest wtedy większy (np. 4×2); znika tylko wtedy, gdy pierścień byłby mniejszy niż 48 px. Pod wykresem jest najniższy i najwyższy odczyt, gdy się mieści (np. od 3 wierszy wysokości; w 2×2 nie). Nieznany `kind` aplikacja pokazuje jako zaślepkę.

`detail1` i `detail2` (opcjonalne) to dodatkowe dane pokazane małym tekstem u dołu karty, gdy jest miejsce, np. `"bind": { "value": "cpu.usage", "detail1": "cpu.temp" }` daje „TEMP 54°C” pod pierścieniem. Etykieta to klucz bez części wspólnej z `value` (`cpu.temp` przy `cpu.usage` → TEMP), bajty są pokazane jako KB…TB. W gauge linia idzie pod wykres obok pierścienia albo na dół karty, gdy pierścień zachowuje większość rozmiaru (np. od 3 wierszy wysokości; w 2×2 jej nie ma). Gotowe pozycje w edytorze mają je od razu: użycie CPU i GPU z temperaturą, RAM z użytą i całkowitą pamięcią.

Poziomy to opcje `warning` i `critical` (liczby, każda opcjonalna, `warning` nie wyżej niż `critical`) oraz `blink` (domyślnie `true`), `sound` (domyślnie `false`) i `soundAfter` (sekundy, domyślnie 15, 0–3600), np. `"config": { "warning": 80, "critical": 95, "sound": true }`. Każdy widget ma własne. Serwer porównuje z nimi wartość (od `critical` w górę: critical, od `warning`: warning) i wysyła stan w polu `w`; karta przyjmuje wtedy kolor warning albo critical motywu, a przy critical z `blink` miga dwa razy na sekundę (warning bez migania). Przy systemowym „ogranicz ruch” zostaje sama ramka, a nieaktualna wartość nie miga. Z `sound` telefon gra krótki dźwięk (`mobile/assets/sounds/critical.wav`, własny), gdy widget jest critical dłużej niż `soundAfter` sekund, i powtarza go co ok. 3 s przerwy, dopóki critical trwa; także dla widgetów na innych kartach dashboardu, także przy wyciszonym dzwonku; kilka widgetów naraz daje jeden dźwięk. Czas liczy telefon od chwili, gdy zobaczył stan; aplikacja musi być otwarta.

**Klucz admina.** Gdy serwer ustawia przekierowanie dla telefonów na USB (`"Usb": { "AutoForward": true }`), panel i Admin API wymagają klucza, który ma tylko Twoja przeglądarka: przez kabel (`adb reverse`) każda aplikacja na telefonie łączy się z `localhost`, więc sam adres nie wystarcza. Bez tego ustawienia nic się nie zmienia: panel otwiera się jak zwykle, a przeglądarka dostaje przy okazji ciasteczko z kluczem (HttpOnly, SameSite=Strict, na 400 dni), więc włączenie USB jej nie zablokuje. Nowa przeglądarka przy włączonym USB: serwer przy starcie pokazuje w konsoli link `http://localhost:5267/admin/?key=…` (tylko w konsoli, nie w plikach logu ani w zakładce Logs, bo logi dołącza się do zgłoszeń; klucz jest też w `admin.key` w folderze danych, a tray otwiera panel z kluczem sam); otwórz go raz. Ciasteczko należy do nazwy `localhost` (nie `127.0.0.1`) i działa też w `npm run dev` na porcie 5173. Przekierowanie `adb reverse` portu serwera ustawione ręcznie, bez tego ustawienia, omija klucz: wtedy włącz ustawienie.

**Panel admina** (`http://localhost:5267/admin`, tylko na komputerze z serwerem): stan serwera, lista dashboardów, edytor i ustawienia serwera (port, źródło temperatury CPU). W edytorze dashboard ma ramkę telefonu w swojej orientacji (pion albo poziom), a każda karta to jeden ekran. Widgety dodaje się z listy danych pogrupowanych według obszaru (CPU, „GPU 0 · RTX 4060”, Memory, Audio, Other) w kształcie, który zwykle do nich pasuje (pierścień dla procentów i temperatur, suwak dla głośności), przesuwa i powiększa na siatce, a opcje ustawia z boku (klawisz Delete usuwa zaznaczony widget, gdy nie piszesz w polu); pole Kind zmienia sposób pokazania tych samych danych (np. Gauge → Chart) z zachowaniem tytułu, danych i kolorów. Wszystkie opcje, także poziomy warning i critical, należą do widgetu i zapisują się w dashboardzie; nowy widget CPU, RAM i GPU dostaje poziomy na start (np. 80/95 dla użycia CPU); „Reset widget” przywraca tytuł i opcje takie jak po dodaniu z listy (rodzaj, dane i miejsce zostają). Kafelki pokazują wartości na żywo, a prawdziwy wygląd widać na telefonie po zapisie. Zbudowany trafia do `src/DeskDash.Server/wwwroot/admin` (poza repo), a serwer podaje go od razu, bez restartu:

```
cd web/admin
npm install
npm run build
```

Testy logiki panelu (formularz ustawień, operacje edytora, gotowe widgety): `npm test`. Siatkę edytora rysuje `react-grid-layout`. Przy pracy nad panelem: `npm run dev` (`http://localhost:5173/admin/`, przeładowanie na żywo; `/api` i `/hubs` idą do serwera na 5267, inny adres: zmienna `DESKDASH_URL`). Typy protokołu, `DeskClient` i paleta kolorów pochodzą z aplikacji mobilnej przez aliasy `@protocol` i `@theme` (`vite.config.ts`, `tsconfig.json`), więc jest jedno źródło. Gdy dojdzie kolejny klient (np. ekran ESP32), ten wspólny kod trzeba będzie wydzielić: do pakietu npm dla klientów w TypeScript albo do opisu protokołu (np. JSON Schema) dla klientów w C/C++.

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

Aplikacja to sam dashboard na cały ekran: w lewym górnym rogu zębatka (ustawienia) i kropka stanu połączenia, obok nazwy kart.

**Parowanie.** Telefon dostaje dane dopiero po sparowaniu. W panelu admina: Devices → Pair a device (kod QR i sześć cyfr, ważne 5 minut, jednorazowe). W aplikacji: na ekranie startowym Scan pairing code, albo Enter the code by hand (adres serwera i sześć cyfr); sparowane urządzenie otwiera ekran startowy w Settings → Open start screen. Token zostaje w bezpiecznym magazynie telefonu, adres w ustawieniach. Odparowanie: Unpair w ustawieniach telefonu albo w panelu (urządzenie od razu traci dostęp). Dashboard przypisany telefonowi w panelu wygrywa z wyborem w telefonie.

**Telefon na kablu USB (Android).** Telefon może łączyć się kablem, także bez Wi-Fi: `adb reverse` sprawia, że `localhost:5267` w telefonie prowadzi do serwera. Potrzebne: debugowanie USB w telefonie (Opcje programisty) i `adb` (Android platform-tools) na komputerze. Włącza się to w oknie parowania (Devices → Pair a device → „I'm connecting with a USB cable”): zaznaczenie ustawia `"Usb": { "AutoForward": true }` (domyślnie wyłączone) i zostaje włączone, bo telefon na kablu potrzebuje przekierowania przy każdym połączeniu; odznaczenie zmienia tylko adres w kodzie. Wyłącza się to w Settings → Phones on USB → „Set up USB phones automatically”. Serwer szuka `adb` w PATH, `ANDROID_HOME`, `ANDROID_SDK_ROOT` i folderze SDK Android Studio (inny: `Usb:AdbPath`, plik albo folder), w razie potrzeby uruchamia serwer adb (`adb start-server`; nigdy go nie zatrzymuje, bo dzielą go Android Studio i Expo), śledzi telefony przez jego gniazdo (`host:track-devices`) i po każdym podłączeniu wykonuje `adb reverse tcp:<port> tcp:<port>`. Okno parowania i Settings pokazują na bieżąco, czego brakuje (brak `adb`, brak telefonu na kablu, zgoda na debugowanie USB na ekranie telefonu) i kiedy telefon jest gotowy. Wyłączenie usuwa przekierowania podłączonych telefonów. Przy włączonym USB panel wymaga klucza admina (niżej).

Krok po kroku (sprawdzone 2026-12-10 z wyłączonym Wi-Fi w telefonie):

1. W telefonie: Opcje programisty → Debugowanie USB, podłącz kabel i zezwól temu komputerowi na ekranie telefonu. Panel pokaże telefon jako „Connected”.
2. Parowanie: w panelu Devices → Pair a device, zaznacz „I'm connecting with a USB cable” i zaczekaj na „Ready”. Kod QR i adres pod nim mają wtedy tylko `localhost:<port serwera>` (np. `localhost:5267`), jedyny adres, który idzie kablem; adres Wi-Fi (`192.168…`) bez Wi-Fi nie działa. Zeskanuj kod w aplikacji albo wpisz ręcznie ten adres i sześć cyfr. Bez zaznaczenia kod ma tylko adresy sieciowe.
3. Zmiana adresu bez ponownego parowania: w aplikacji Settings → Connection → Change (token nie zależy od adresu), np. `localhost:<port>` na kablu albo adres Wi-Fi po odłączeniu kabla.
4. Sprawdzenie: `http://localhost:5267/app` w przeglądarce telefonu pokazuje stronę DeskDash; `adb reverse --list` na komputerze pokazuje `tcp:5267 tcp:5267`.
5. Expo Go bez Wi-Fi pobiera samą aplikację też kablem: `npx expo start --localhost` w `mobile`, potem klawisz `a` (Expo ustawia `adb reverse` dla portu 8081 i otwiera aplikację). Bez tej opcji panel pokazuje polecenie do wpisania ręcznie po każdym podłączeniu. iPhone: tylko udostępnianie internetu przez USB (sieć z telefonu), bez osobnej obsługi.

**Telefon nie łączy się z komputerem?**

1. Telefon i komputer muszą być w tej samej sieci (nie w sieci dla gości).
2. Otwórz w przeglądarce telefonu `http://<adres komputera>:5267/app`. Strona „Scan this code in the DeskDash app” oznacza, że sieć działa.
3. Jeśli strona się nie otwiera, zapora Windows blokuje port. Dodaj regułę raz, w terminalu uruchomionym jako administrator (port z `settings.json`, domyślnie 5267):

   ```
   netsh advfirewall firewall add rule name="DeskDash" dir=in action=allow protocol=TCP localport=5267 profile=private
   ```

   Reguła działa w sieci prywatnej: w Windows ustaw sieć domową jako prywatną (Ustawienia → Sieć i Internet → Wi-Fi albo Ethernet → Typ profilu sieci → Prywatna). Gdy Windows przy pierwszym starcie serwera zapytał o dostęp do sieci, wystarczy też zgoda dla sieci prywatnych. Jeśli wtedy wybrano **Anuluj**, Windows dodał reguły blokujące `DeskDash.Server.exe`, a reguła blokująca wygrywa z zezwalającą: w „Zapora Windows Defender z zabezpieczeniami zaawansowanymi” (`wf.msc`) → Reguły przychodzące usuń reguły „DeskDash.Server” z akcją Blokuj.

**Serwer nie startuje, bo port jest zajęty?** Serwer pisze w logu i konsoli, że nie może słuchać na porcie (używa go inny program albo inny DeskDash, albo Windows zarezerwował go dla siebie), a tray pokazuje to w menu. Wybierz inny port w `settings.json` w folderze danych, np. `"Server": { "Port": 5268 }`, i uruchom serwer ponownie (urządzenia potrzebują wtedy nowego adresu: Settings → Connection → Change).

**Wersja protokołu.** Serwer i aplikacja wychodzą osobno, więc o tym, czy się dogadają, decyduje wersja protokołu (wiadomości huba i API urządzeń pod `/api`), a nie wersje programów. Serwer przyjmuje zakres `DeskProtocol.MinVersion`…`DeskProtocol.Version` (`src/DeskDash.Server/Transports/SignalR/DeskMessages.cs`), aplikacja wysyła w Hello swój `PROTOCOL_VERSION` (`mobile/lib/protocol/client.ts`). Aplikacja spoza zakresu dostaje odmowę z informacją, co zaktualizować („Update the app” albo „Update DeskDash on the PC”), i pokazuje ją na ekranie dashboardu. Nowe pola, endpointy i rodzaje widgetów nie podnoszą protokołu (starsza aplikacja je pomija). Zmiana, której starsza aplikacja nie zniesie: najpierw serwer (`Version` w górę, stara wersja dalej obsługiwana), potem aplikacja. Test panelu (`web/admin/src/protocol-version.test.ts`) pilnuje, żeby protokół aplikacji mieścił się w zakresie serwera. Panel pokazuje zakres w karcie Server na stronie Status („DeskDash 0.1.0 · protocol 1”, pola `protocol` i `minProtocol` w `GET /api/admin/status`), a przy każdym połączonym urządzeniu wersję jego aplikacji i protokół połączenia („App 0.1.0 · protocol 1”; aplikacja wysyła swoją wersję w opcjonalnym polu `app` w Hello).

Testy klienta protokołu (`mobile/lib/protocol`, wbudowany `node --test`, potrzebny Node 24):

```
cd mobile
npm test
```

Test na prawdziwym serwerze (np. z `--platform fake`) nie wchodzi do `npm test`: uruchamia go `npm run test:live` ze zmienną `DESKDASH_URL=http://localhost:5267` (przy telefonach na USB także `DESKDASH_ADMIN_KEY`, klucz z `admin.key`; test akcji potrzebuje `DESKDASH_TOKEN`, tokenu sparowanego urządzenia); tylko czyta dane i sprawdza, że serwer odrzuca błędne akcje.

## Bezpieczeństwo

DeskDash jest pomyślany do domowej sieci. Co chroni:

- **Parowanie:** kod tworzy tylko panel na tym komputerze; jeden kod naraz, ważny 5 minut, jednorazowy, po 5 błędnych próbach przestaje działać.
- **Urządzenia:** każde ma własny losowy token, który wysyła przy każdym połączeniu (`Hello` w SignalR, `Authorization: Bearer` w HTTP). Serwer trzyma tylko jego skrót SHA-256, telefon trzyma token w szyfrowanym magazynie. Bez tokenu serwer nie daje danych ani akcji; usunięcie urządzenia w panelu od razu odcina mu dostęp.
- **Panel admina:** tylko z tego komputera (`localhost`, nagłówek `Host` i `X-DeskDash-Admin` przeciw DNS rebinding i obcym stronom), a przy telefonach na USB także klucz admina w ciasteczku (wyżej).
- Nic nie wychodzi do internetu.

Czego nie chroni: **przez Wi-Fi ruch idzie zwykłym HTTP, bez szyfrowania.** Ktoś, kto podsłuchuje tę samą sieć, może zobaczyć odczyty i przechwycić token urządzenia, a z nim czytać dane i uruchamiać akcje dostępne w aplikacji, dopóki nie usuniesz urządzenia w panelu. W sieci, której nie ufasz (publiczna, firmowa, dla gości), używaj kabla USB: wtedy ruch nie wychodzi do sieci. Szyfrowanie (HTTPS z certyfikatem przypiętym przy parowaniu) jest w planach.

## Pakiety

Wersje pakietów NuGet są w jednym miejscu: `Directory.Packages.props`. `nuget.config` ogranicza źródła do nuget.org.

## Licencja

[MIT](LICENSE). Paczka dla Windows zawiera też biblioteki innych autorów, każdą na jej licencji: LibreHardwareMonitorLib (MPL-2.0, [źródła](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor)), Avalonia, SkiaSharp, HarfBuzzSharp, NAudio i .NET (MIT).
