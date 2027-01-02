import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppFooter } from '@/components/app-footer';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BROWSER_CLIENT } from '@/constants/browser-client';
import { Colors } from '@/constants/theme';
import { useAppStart } from '@/hooks/use-app-start';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useConnectionAlert } from '@/hooks/use-connection-alert';
import { normalizeServerUrl, useServerUrl } from '@/hooks/use-server-url';
import { useDashboardChoice } from '@/hooks/use-dashboard-choice';
import { useScreenSettings } from '@/hooks/use-screen-settings';
import { usePairing } from '@/hooks/use-pairing';
import { useTheme, useThemePreference, type ThemePreference } from '@/hooks/use-theme-preference';
import { unpairBrowser } from '@/lib/browser';
import { useAuthHeaders, useConnection, useNeedsPairing } from '@/lib/desk-provider';
import { checkCodeOf, unpairSelf } from '@/lib/protocol/pair';
import { notices } from '@/lib/timers/notices-device';
import { useNoticeAccess } from '@/lib/timers/use-timers';
import { assignedDashboard, LOCKED_BY_PC, shownDashboard } from '@/lib/dashboard-switch';
import { useDashboardList } from '@/lib/use-dashboard';

const TEST_TIMEOUT_MS = 5000;

type TestState =
  | { kind: 'idle' }
  | { kind: 'testing' }
  | { kind: 'ok' }
  | { kind: 'error'; message: string };

export default function SettingsScreen() {
  const { loaded } = useServerUrl();
  const colors = Colors[useColorScheme()];

  // Render the form only after the saved address is read, so the field starts with it.
  if (!loaded) {
    return (
      <ThemedView style={[styles.fill, styles.center]}>
        <ActivityIndicator color={colors.tint} />
      </ThemedView>
    );
  }
  return <SettingsForm />;
}

function SettingsForm() {
  return (
    <ThemedView style={styles.fill}>
      {/* The header (with the way back) covers the top. Scrolls: the address form and the keyboard may not fit. */}
      <SafeAreaView style={styles.fill} edges={['bottom', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <ConnectionSection />

          <DashboardChooser />

          <ThemedText type="defaultSemiBold" style={styles.label}>Screen</ThemedText>
          <ScreenSetting />

          <NoticesSetting />

          <ThemedText type="defaultSemiBold" style={styles.label}>Theme</ThemedText>
          <ThemeChooser />

          <ThemedText type="defaultSemiBold" style={styles.label}>Connection alert</ThemedText>
          <ConnectionAlertSetting />

          <View style={styles.footer}>
            <AppFooter protocol />
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const THEME_CHOICES: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** Whether the screen stays on while a dashboard is shown (app/index.tsx). */
function ScreenSetting() {
  const theme = useTheme();
  const { keepScreenOn, setKeepScreenOn, fullScreen, setFullScreen } = useScreenSettings();
  return (
    <>
    <View style={styles.switchRow}>
      <View style={styles.connectionText}>
        <ThemedText>Keep the screen on</ThemedText>
        <ThemedText style={[styles.hint, { color: theme.muted }]}>
          While a dashboard is shown. Off: the screen turns off as the device&apos;s settings say.
        </ThemedText>
      </View>
      <Switch
        value={keepScreenOn}
        onValueChange={setKeepScreenOn}
        trackColor={{ false: theme.track, true: theme.accent }}
        thumbColor={theme.card}
        accessibilityLabel="Keep the screen on while a dashboard is shown"
      />
    </View>
    {Platform.OS !== 'web' && (
      <View style={styles.switchRow}>
        <View style={styles.connectionText}>
          <ThemedText>Full screen</ThemedText>
          <ThemedText style={[styles.hint, { color: theme.muted }]}>
            A dashboard fills the screen, without the status and navigation bars. Swipe from the edge to show them for a moment.
          </ThemedText>
        </View>
        <Switch
          value={fullScreen}
          onValueChange={setFullScreen}
          trackColor={{ false: theme.track, true: theme.accent }}
          thumbColor={theme.card}
          accessibilityLabel="Show a dashboard full screen"
        />
      </View>
    )}
    </>
  );
}

/** The two permissions with which timers and pomodoros come with the app closed (components/timer-notices.tsx); Android only. */
function NoticesSetting() {
  const colors = Colors[useColorScheme()];
  const theme = useTheme();
  const access = useNoticeAccess();
  if (!notices || !access) return null;
  const { askShown, askExact } = notices;
  const open = (ask: () => Promise<void>) => () => void ask().catch(error => console.warn('Could not ask for the permission:', error));
  return (
    <>
      <ThemedText type="defaultSemiBold" style={styles.label}>Notifications</ThemedText>
      <View style={styles.switchRow}>
        <View style={styles.connectionText}>
          <ThemedText>Timers and pomodoros in the background</ThemedText>
          <ThemedText style={[styles.hint, { color: theme.muted }]}>
            They come with the app closed and the screen off too; a timer then rings at the phone&apos;s alarm volume. Off: only while the app is open. Reminders come only while DeskDash is on screen.
          </ThemedText>
        </View>
        {access.shown ? (
          <ThemedText style={{ color: theme.ok }}>On</ThemedText>
        ) : (
          <Button title="Turn on" onPress={open(askShown)} colors={colors} outline />
        )}
      </View>
      {access.shown && (
        <View style={styles.switchRow}>
          <View style={styles.connectionText}>
            <ThemedText>On time</ThemedText>
            <ThemedText style={[styles.hint, { color: theme.muted }]}>
              Android&apos;s &quot;Alarms &amp; reminders&quot;. Off: in the background a timer may ring up to an hour late, or later to save the battery.
            </ThemedText>
          </View>
          {access.exact ? (
            <ThemedText style={{ color: theme.ok }}>On</ThemedText>
          ) : (
            <Button title="Turn on" onPress={open(askExact)} colors={colors} outline />
          )}
        </View>
      )}
    </>
  );
}

function ThemeChooser() {
  const { preference, setPreference } = useThemePreference();
  return <Segments choices={THEME_CHOICES} selected={preference} onSelect={setPreference} />;
}

/** The red frame around the dashboard while the PC is not reached (app/index.tsx); on at the start. */
function ConnectionAlertSetting() {
  const theme = useTheme();
  const { showFrame, setShowFrame } = useConnectionAlert();
  return (
    <View style={styles.switchRow}>
      <View style={styles.connectionText}>
        <ThemedText>Red frame when the connection drops</ThemedText>
        <ThemedText style={[styles.hint, { color: theme.muted }]}>
          The dashboard gets a red frame while the PC is not reached, like the dot. It goes away when the connection comes back.
        </ThemedText>
      </View>
      <Switch
        value={showFrame}
        onValueChange={setShowFrame}
        trackColor={{ false: theme.track, true: theme.accent }}
        thumbColor={theme.card}
        accessibilityLabel="Show a red frame while the connection is down"
      />
    </View>
  );
}

/**
 * The computer this device talks to: the pairing, its address (Change, for a PC with a new IP or a switch to the
 * USB cable, without pairing again), Unpair, and the start screen (pair with another PC, set one up, the demo).
 * Pairing itself is on the start screen only; when that is already under the settings (not paired, or removed by the
 * computer), Back leads there and the button is left out.
 */
function ConnectionSection() {
  const colors = Colors[useColorScheme()];
  const theme = useTheme();
  const connection = useConnection();
  const { pairing, forgetPairing } = usePairing();
  const { serverUrl } = useServerUrl();
  const { demo } = useAppStart();
  const startShown = useNeedsPairing() && !demo;
  const [busy, setBusy] = useState(false);
  // The dashboard's "Change address" (the PC did not answer) opens the address form at once.
  const [changing, setChanging] = useState(useLocalSearchParams<{ change?: string }>().change === 'address');

  /** Asks the computer to remove this device, then forgets the token here, also when the computer can't be asked. */
  async function unpair() {
    if (!pairing) return;
    setBusy(true);
    const outcome = BROWSER_CLIENT
      ? (await unpairBrowser(serverUrl || pairing.server))
        ? 'ok'
        : 'unreachable'
      : await unpairSelf(serverUrl || pairing.server, pairing.token);
    await forgetPairing();
    setBusy(false);
    setChanging(false);
    if (BROWSER_CLIENT) {
      router.replace('/');
    }

    if (outcome === 'unreachable') {
      const message =
        'The computer could not be reached, so it still lists this device under Devices. Remove it there in the admin panel.';
      if (BROWSER_CLIENT) window.alert(`Unpaired on this device only.\n\n${message}`);
      else Alert.alert('Unpaired on this device only', message);
    }
  }

  function confirmUnpair() {
    if (BROWSER_CLIENT) {
      if (window.confirm('Unpair this browser? It stops getting data from the computer until it pairs again.')) {
        void unpair();
      }
      return;
    }

    Alert.alert('Unpair this device?', 'It stops getting data from the computer until it pairs again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unpair', style: 'destructive', onPress: () => void unpair() },
    ]);
  }

  return (
    <>
      <ThemedText type="defaultSemiBold" style={styles.label}>Connection</ThemedText>
      {pairing ? (
        <View style={styles.connection}>
          <View style={styles.connectionText}>
            <ThemedText>Paired as {pairing.name || 'this device'}</ThemedText>
            <ThemedText style={[styles.hint, { color: theme.muted }]}>{displayAddress(serverUrl || pairing.server)}</ThemedText>
            <ThemedText style={[styles.hint, { color: theme.muted }]}>
              {pairing.fingerprint
                ? `Encrypted · check code ${checkCodeOf(pairing.fingerprint)}`
                : BROWSER_CLIENT
                  ? 'Encrypted with HTTPS in the browser'
                  : 'Not encrypted (development)'}
            </ThemedText>
            {!demo && connection.status === 'connected' && (
              <ThemedText style={[styles.hint, { color: theme.muted }]}>PC: DeskDash {connection.server}</ThemedText>
            )}
          </View>
          {!changing && !BROWSER_CLIENT && <Button title="Change" onPress={() => setChanging(true)} colors={colors} outline />}
        </View>
      ) : (
        <ThemedText style={[styles.hint, { color: theme.muted }]}>
          Not paired. Go back to the start screen to pair with your PC.
        </ThemedText>
      )}

      {pairing && changing && !BROWSER_CLIENT && <AddressForm onDone={() => setChanging(false)} />}

      {(pairing || !startShown) && (
        <View style={styles.buttons}>
          {pairing && <Button title="Unpair" onPress={confirmUnpair} disabled={busy} colors={colors} outline />}
          {!startShown && !BROWSER_CLIENT && <Button title="Open start screen" onPress={() => router.push('/start')} colors={colors} outline />}
        </View>
      )}
    </>
  );
}

/** "https://192.168.0.102:5268" as people say it: 192.168.0.102:5268. */
function displayAddress(url: string): string {
  return url.replace(/^https?:\/\//i, '');
}

/** The server's address, to fix by hand: the PC got a new IP, or the device moved to the USB cable and back. */
function AddressForm({ onDone }: { onDone: () => void }) {
  const colors = Colors[useColorScheme()];
  const theme = useTheme();
  const { serverUrl, setServerUrl } = useServerUrl();
  const { pairing } = usePairing();
  const [input, setInput] = useState(serverUrl);
  const [test, setTest] = useState<TestState>({ kind: 'idle' });
  const authHeaders = useAuthHeaders();

  // An encrypted pairing goes on over https:// (only the pinned certificate is trusted there).
  const normalized = normalizeServerUrl(input, pairing?.fingerprint ? 'https' : 'http');
  const invalid = input.trim() !== '' && normalized === null;
  const dirty = normalized !== null && normalized !== serverUrl;

  async function save() {
    if (!normalized) return;
    Keyboard.dismiss();
    await setServerUrl(normalized);
    onDone();
  }

  async function testConnection() {
    if (!normalized) return;
    Keyboard.dismiss();
    setTest({ kind: 'testing' });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TEST_TIMEOUT_MS);
    try {
      const res = await fetch(`${normalized}/api/catalog`, { signal: controller.signal, headers: authHeaders() });
      setTest(
        res.ok
          ? { kind: 'ok' }
          : res.status === 401
            ? { kind: 'error', message: 'a DeskDash server is there, but it does not know this device: it is another PC, or the device was removed. Pair on the start screen.' }
            : { kind: 'error', message: `Server responded with HTTP ${res.status}` },
      );
    } catch (err) {
      const message = controller.signal.aborted
        ? `No response within ${TEST_TIMEOUT_MS / 1000} s`
        : err instanceof Error ? err.message : String(err);
      setTest({ kind: 'error', message });
    } finally {
      clearTimeout(timer);
    }
  }

  return (
    <>
      <TextInput
        value={input}
        onChangeText={text => {
          setInput(text);
          setTest({ kind: 'idle' });
        }}
        onSubmitEditing={save}
        placeholder="192.168.0.102:5268"
        placeholderTextColor={colors.icon}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        keyboardType="url"
        returnKeyType="done"
        accessibilityLabel="Server address"
        style={[styles.input, { color: colors.text, borderColor: invalid ? theme.critical : colors.icon }]}
      />
      <ThemedText style={[styles.hint, { color: invalid ? theme.critical : colors.icon }]}>
        {invalid
          ? 'Enter an address like 192.168.0.102:5268 or https://my-pc:5268'
          : 'The PC running DeskDash, with port: the address the admin panel shows under Devices → Pair a device. On a USB cable (Android; tick "I\'m connecting with a USB cable" there): localhost with the port for devices, e.g. localhost:5268.'}
      </ThemedText>

      <View style={styles.buttons}>
        <Button title="Save" onPress={save} disabled={!dirty} colors={colors} />
        <Button
          title="Test connection"
          onPress={testConnection}
          disabled={!normalized || test.kind === 'testing'}
          colors={colors}
          outline
        />
        <Button title="Cancel" onPress={onDone} colors={colors} outline />
      </View>

      {test.kind === 'testing' && <ActivityIndicator style={styles.status} color={colors.tint} />}
      {test.kind === 'ok' && <ThemedText style={[styles.status, { color: theme.ok }]}>● Server is reachable.</ThemedText>}
      {test.kind === 'error' && (
        <ThemedText style={[styles.status, { color: theme.critical }]}>○ Cannot reach server: {test.message}</ThemedText>
      )}
    </>
  );
}

/**
 * Which of the server's dashboards the phone shows: the one set in the admin panel when there is one, else a choice
 * here (hidden while the server has only one, or none). The button above the dashboard does the same
 * (components/dashboard-button.tsx).
 */
function DashboardChooser() {
  const theme = useTheme();
  const list = useDashboardList();
  const { dashboardId, setDashboardId } = useDashboardChoice();
  if (!list) return null;

  const assigned = assignedDashboard(list);
  if (assigned) {
    return (
      <>
        <ThemedText type="defaultSemiBold" style={styles.label}>Dashboard</ThemedText>
        <ThemedText>{assigned.name}</ThemedText>
        <ThemedText style={[styles.hint, { color: theme.muted }]}>{LOCKED_BY_PC}</ThemedText>
      </>
    );
  }

  if (list.items.length < 2) return null;
  const selected = shownDashboard(list, dashboardId)?.id ?? '';
  // Straight to it, also with a tap on the one already chosen.
  const show = (id: string) => {
    setDashboardId(id);
    if (router.canGoBack()) router.dismissTo('/');
    else router.replace('/');
  };
  return (
    <>
      <ThemedText type="defaultSemiBold" style={styles.label}>Dashboard</ThemedText>
      <Segments
        choices={list.items.map(d => ({ value: d.id, label: d.name }))}
        selected={selected}
        onSelect={show}
        wrap
      />
    </>
  );
}

function Segments<T extends string>({
  choices,
  selected,
  onSelect,
  wrap,
}: {
  choices: { value: T; label: string }[];
  selected: T;
  onSelect: (value: T) => void;
  /** Many choices: wrap to more lines instead of sharing one. */
  wrap?: boolean;
}) {
  const theme = useTheme();

  return (
    <View style={[styles.segments, wrap && styles.wrap, { borderColor: theme.line, backgroundColor: theme.card }]}>
      {choices.map(choice => {
        const isSelected = choice.value === selected;
        return (
          <Pressable
            key={choice.value}
            onPress={() => onSelect(choice.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            style={[styles.segment, wrap && styles.segmentWrapped, isSelected && { backgroundColor: theme.track }]}>
            <ThemedText
              type={isSelected ? 'defaultSemiBold' : 'default'}
              style={!isSelected && { color: theme.muted }}
              numberOfLines={1}>
              {choice.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

function Button({
  title,
  onPress,
  disabled,
  colors,
  outline,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  colors: (typeof Colors)['light'];
  outline?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        outline
          ? { borderWidth: 1, borderColor: colors.tint }
          : { backgroundColor: colors.tint },
        { opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
      ]}>
      <ThemedText
        type="defaultSemiBold"
        style={{ color: outline ? colors.tint : colors.background }}>
        {title}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { justifyContent: 'center', alignItems: 'center' },
  container: { flexGrow: 1, padding: 16, gap: 8 },
  label: { marginTop: 16 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  hint: { fontSize: 13, lineHeight: 18 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8 },
  connection: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  /** At the bottom of the screen, or under the rest when it is longer. */
  footer: { marginTop: 'auto', paddingTop: 24 },
  connectionText: { flex: 1, gap: 2 },
  button: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
  status: { marginTop: 8, alignSelf: 'flex-start' },
  segments: { flexDirection: 'row', borderWidth: 1, borderRadius: 10, padding: 3, gap: 3 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 8 },
  wrap: { flexWrap: 'wrap' },
  segmentWrapped: { flexGrow: 1, flexBasis: '45%', paddingHorizontal: 10 },
});
