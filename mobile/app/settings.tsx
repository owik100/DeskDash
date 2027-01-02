import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppFooter } from '@/components/app-footer';
import { DashboardSheet, useDashboardSwitch } from '@/components/dashboard-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { IconSymbol } from '@/components/ui/icon-symbol';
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
import { connectionText, type ConnectionText } from '@/lib/connection-text';
import { useAuthHeaders, useConnection, useNeedsPairing } from '@/lib/desk-provider';
import { checkCodeOf, unpairSelf } from '@/lib/protocol/pair';
import { notices } from '@/lib/timers/notices-device';
import { useNoticeAccess } from '@/lib/timers/use-timers';
import { assignedDashboard, shownDashboard } from '@/lib/dashboard-switch';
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

          <DashboardSection />

          <ScreenSection />

          <NoticesSection />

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

/** A part of the settings: its name over a card with a row for each setting. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <>
      <ThemedText type="defaultSemiBold" style={styles.label}>{title}</ThemedText>
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.line }]}>{children}</View>
    </>
  );
}

/** A setting with what it does under it, and its switch or state at the right. first: no line over it. */
function SettingRow({ title, hint, first = false, children }: { title: string; hint: string; first?: boolean; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.cardRow, first ? styles.first : { borderTopColor: theme.line }]}>
      <View style={styles.connectionText}>
        <ThemedText>{title}</ThemedText>
        <ThemedText style={[styles.hint, { color: theme.muted }]}>{hint}</ThemedText>
      </View>
      {children}
    </View>
  );
}

function SettingSwitch({ value, onChange, label }: { value: boolean; onChange: (on: boolean) => void; label: string }) {
  const theme = useTheme();
  return (
    <Switch
      value={value}
      onValueChange={onChange}
      trackColor={{ false: theme.track, true: theme.accent }}
      thumbColor={theme.card}
      accessibilityLabel={label}
    />
  );
}

/** How the app looks on this device, and what the screen does while a dashboard is shown (app/index.tsx). */
function ScreenSection() {
  const { preference, setPreference } = useThemePreference();
  const { keepScreenOn, setKeepScreenOn, fullScreen, setFullScreen } = useScreenSettings();
  const { showFrame, setShowFrame } = useConnectionAlert();
  return (
    <Section title="Screen">
      <View style={[styles.cardRow, styles.first]}>
        <ThemedText>Theme</ThemedText>
        <Segments choices={THEME_CHOICES} selected={preference} onSelect={setPreference} />
      </View>
      <SettingRow title="Keep the screen on" hint="While a dashboard is shown. Off: the screen turns off as the device's settings say.">
        <SettingSwitch value={keepScreenOn} onChange={setKeepScreenOn} label="Keep the screen on while a dashboard is shown" />
      </SettingRow>
      {Platform.OS !== 'web' && (
        <SettingRow
          title="Full screen"
          hint="A dashboard fills the screen, without the status and navigation bars. Swipe from the edge to show them for a moment.">
          <SettingSwitch value={fullScreen} onChange={setFullScreen} label="Show a dashboard full screen" />
        </SettingRow>
      )}
      <SettingRow
        title="Red frame when the connection drops"
        hint="The dashboard gets a red frame while the PC is not reached, like the dot. It goes away when the connection comes back.">
        <SettingSwitch value={showFrame} onChange={setShowFrame} label="Show a red frame while the connection is down" />
      </SettingRow>
    </Section>
  );
}

/** The two permissions with which timers and pomodoros come with the app closed (components/timer-notices.tsx); Android only. */
function NoticesSection() {
  const access = useNoticeAccess();
  if (!notices || !access) return null;
  const { askShown, askExact } = notices;
  return (
    <Section title="Notifications">
      <SettingRow
        first
        title="Timers and pomodoros in the background"
        hint="They come with the app closed and the screen off too; a timer then rings at the phone's alarm volume. Off: only while the app is open. Reminders come only while DeskDash is on screen.">
        <Permission on={access.shown} ask={askShown} />
      </SettingRow>
      {access.shown && (
        <SettingRow
          title="On time"
          hint={'Android\'s "Alarms & reminders". Off: in the background a timer may ring up to an hour late, or later to save the battery.'}>
          <Permission on={access.exact} ask={askExact} />
        </SettingRow>
      )}
    </Section>
  );
}

function Permission({ on, ask }: { on: boolean; ask: () => Promise<void> }) {
  const colors = Colors[useColorScheme()];
  const theme = useTheme();
  if (on) return <ThemedText style={{ color: theme.ok }}>On</ThemedText>;
  return (
    <Button
      title="Turn on"
      onPress={() => void ask().catch(error => console.warn('Could not ask for the permission:', error))}
      colors={colors}
      outline
    />
  );
}

/**
 * The computer this device talks to, in one card: whether it is connected, the pairing with its address (a tap changes it,
 * for a PC with a new IP or a switch to the USB cable, without pairing again), then the start screen (pair with another
 * PC, set one up, the demo) and Unpair.
 * Pairing itself is on the start screen only; when that is already under the settings (not paired, or removed by the
 * computer), Back leads there and that row is left out.
 */
function ConnectionSection() {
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

  const state: ConnectionText = demo ? { text: 'Showing the demo', tone: 'none' } : connectionText(connection);
  const facts = [
    pairing && (pairing.fingerprint ? 'Encrypted' : BROWSER_CLIENT ? 'Encrypted with HTTPS' : 'Not encrypted (development)'),
    !demo && connection.status === 'connected' && `DeskDash ${connection.server} on the PC`,
  ].filter(Boolean);
  const note = state.note ?? facts.join(' · ');
  const address = pairing ? displayAddress(serverUrl || pairing.server) : '';
  const canChange = pairing !== null && !BROWSER_CLIENT;
  const line = { borderTopColor: theme.line };

  return (
    <Section title="Connection">
      <View style={styles.cardHead}>
        <View style={[styles.dot, { backgroundColor: { ok: theme.ok, bad: theme.critical, none: theme.muted }[state.tone] }]} />
        <View style={styles.connectionText}>
          <ThemedText type="defaultSemiBold">{state.text}</ThemedText>
          {note !== '' && <ThemedText style={[styles.hint, { color: theme.muted }]}>{note}</ThemedText>}
        </View>
      </View>

      {pairing && (
        <>
          <View style={[styles.cardRow, line]}>
            <ThemedText style={{ color: theme.muted }}>This device</ThemedText>
            <ThemedText style={styles.value}>{pairing.name || 'No name'}</ThemedText>
          </View>
          {pairing.fingerprint && (
            <View style={[styles.cardRow, line]}>
              <ThemedText style={{ color: theme.muted }}>Check code</ThemedText>
              <ThemedText style={styles.value}>{checkCodeOf(pairing.fingerprint)}</ThemedText>
            </View>
          )}
          <Pressable
            onPress={() => setChanging(!changing)}
            disabled={!canChange}
            accessibilityRole={canChange ? 'button' : undefined}
            accessibilityLabel={canChange ? (changing ? 'Cancel changing the address' : `Address ${address}, change`) : undefined}
            style={({ pressed }) => [styles.cardRow, line, pressed && { backgroundColor: theme.track }]}>
            <ThemedText style={{ color: theme.muted }}>Address</ThemedText>
            {canChange && changing ? (
              <ThemedText type="defaultSemiBold" style={styles.value}>Cancel</ThemedText>
            ) : (
              <ThemedText style={styles.value}>{address}</ThemedText>
            )}
            {canChange && !changing && <IconSymbol name="chevron.right" size={20} color={theme.muted} />}
          </Pressable>
          {canChange && changing && (
            <View style={styles.cardForm}>
              <AddressForm onDone={() => setChanging(false)} />
            </View>
          )}
        </>
      )}

      {!startShown && !BROWSER_CLIENT && (
        <Pressable
          onPress={() => router.push('/start')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.cardRow, line, pressed && { backgroundColor: theme.track }]}>
          <View style={styles.connectionText}>
            <ThemedText>Open start screen</ThemedText>
            <ThemedText style={[styles.hint, { color: theme.muted }]}>
              {demo ? 'Pair with your PC, set one up or leave the demo' : 'Pair with another PC, set one up or try the demo'}
            </ThemedText>
          </View>
          <IconSymbol name="chevron.right" size={20} color={theme.muted} />
        </Pressable>
      )}
      {pairing && (
        <Pressable
          onPress={confirmUnpair}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.cardRow, line, pressed && { backgroundColor: theme.track }, busy && { opacity: 0.4 }]}>
          <ThemedText style={[styles.action, { color: theme.critical }]}>{BROWSER_CLIENT ? 'Unpair this browser' : 'Unpair this device'}</ThemedText>
        </Pressable>
      )}
    </Section>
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
 * Which of the server's dashboards the phone shows: the same list as the button above the dashboard opens
 * (components/dashboard-button.tsx). Hidden while there is only one, unless the admin panel set it.
 */
function DashboardSection() {
  const theme = useTheme();
  const list = useDashboardList();
  const { dashboardId } = useDashboardChoice();
  const choice = useDashboardSwitch(list);
  const [open, setOpen] = useState(false);
  const assigned = list ? assignedDashboard(list) : undefined;
  if (!list || (!choice && !assigned)) return null;

  const name = shownDashboard(list, dashboardId)?.name ?? '';
  return (
    <Section title="Dashboard">
      <Pressable
        onPress={() => setOpen(true)}
        disabled={!choice}
        accessibilityRole={choice ? 'button' : undefined}
        accessibilityLabel={choice ? `Dashboard ${name}, change` : undefined}
        style={({ pressed }) => [styles.cardRow, styles.first, pressed && { backgroundColor: theme.track }]}>
        <View style={styles.connectionText}>
          <ThemedText>{name}</ThemedText>
          <ThemedText style={[styles.hint, { color: theme.muted }]}>
            {assigned ? 'Set on the PC, in the admin panel under Devices' : 'Shown on this device'}
          </ThemedText>
        </View>
        {choice && <IconSymbol name="chevron.right" size={20} color={theme.muted} />}
      </Pressable>
      {open && choice && (
        <DashboardSheet
          choice={choice}
          // Straight to it, also with a tap on the one already chosen.
          onChosen={() => (router.canGoBack() ? router.dismissTo('/') : router.replace('/'))}
          onClose={() => setOpen(false)}
        />
      )}
    </Section>
  );
}

function Segments<T extends string>({
  choices,
  selected,
  onSelect,
}: {
  choices: { value: T; label: string }[];
  selected: T;
  onSelect: (value: T) => void;
}) {
  const theme = useTheme();

  return (
    <View style={[styles.segments, { borderColor: theme.line }]}>
      {choices.map(choice => {
        const isSelected = choice.value === selected;
        return (
          <Pressable
            key={choice.value}
            onPress={() => onSelect(choice.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            style={[styles.segment, isSelected && { backgroundColor: theme.track }]}>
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
  card: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  /** In the middle of the first line beside it. */
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 7 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  first: { borderTopWidth: 0 },
  value: { flex: 1, textAlign: 'right' },
  action: { flex: 1 },
  cardForm: { gap: 8, paddingHorizontal: 16, paddingBottom: 16 },
  /** At the bottom of the screen, or under the rest when it is longer. */
  footer: { marginTop: 'auto', paddingTop: 24 },
  connectionText: { flex: 1, gap: 2 },
  button: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
  status: { marginTop: 8, alignSelf: 'flex-start' },
  segments: { flex: 1, maxWidth: 320, marginLeft: 'auto', flexDirection: 'row', borderWidth: 1, borderRadius: 10, padding: 3, gap: 3 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 8 },
});
