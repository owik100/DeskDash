import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { normalizeServerUrl, useServerUrl } from '@/hooks/use-server-url';
import { useDashboardChoice } from '@/hooks/use-dashboard-choice';
import { usePairing } from '@/hooks/use-pairing';
import { useTheme, useThemePreference, type ThemePreference } from '@/hooks/use-theme-preference';
import { useAuthHeaders } from '@/lib/desk-provider';
import { unpairSelf } from '@/lib/protocol/pair';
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
  const colors = Colors[useColorScheme()];
  const { serverUrl, setServerUrl } = useServerUrl();
  const [input, setInput] = useState(serverUrl);
  const [test, setTest] = useState<TestState>({ kind: 'idle' });
  const [saved, setSaved] = useState(false);
  const authHeaders = useAuthHeaders();

  const normalized = normalizeServerUrl(input);
  const invalid = input.trim() !== '' && normalized === null;
  const dirty = normalized !== null && normalized !== serverUrl;

  async function save() {
    if (!normalized) return;
    Keyboard.dismiss();
    await setServerUrl(normalized);
    setInput(normalized);
    setSaved(true);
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
            ? { kind: 'error', message: 'the server is there, but this phone is not paired with it. Pair it above.' }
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
    <ThemedView style={styles.fill}>
      {/* The header (with the way back) covers the top. */}
      <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
        <PairingSection colors={colors} />

        <ThemedText type="defaultSemiBold" style={styles.label}>Server address</ThemedText>
        <TextInput
          value={input}
          onChangeText={text => {
            setInput(text);
            setSaved(false);
            setTest({ kind: 'idle' });
          }}
          onSubmitEditing={save}
          placeholder="http://192.168.0.102:5267"
          placeholderTextColor={colors.icon}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="done"
          style={[styles.input, { color: colors.text, borderColor: invalid ? '#d33' : colors.icon }]}
        />
        <ThemedText style={[styles.hint, { color: invalid ? '#d33' : colors.icon }]}>
          {invalid
            ? 'Enter an address like 192.168.0.102:5267 or http://my-pc:5267'
            : 'IP address of the PC running DeskDash, with port. The phone must be on the same network. On a USB cable (Android, set up in the admin panel): localhost:5267.'}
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

        {saved && !dirty && <ThemedText style={styles.ok}>Saved.</ThemedText>}
        {test.kind === 'testing' && <ActivityIndicator style={styles.status} color={colors.tint} />}
        {test.kind === 'ok' && <ThemedText style={styles.ok}>● Server is reachable.</ThemedText>}
        {test.kind === 'error' && (
          <ThemedText style={styles.error}>○ Cannot reach server: {test.message}</ThemedText>
        )}

        <DashboardChooser />

        <ThemedText type="defaultSemiBold" style={styles.label}>Theme</ThemedText>
        <ThemeChooser />
      </SafeAreaView>
    </ThemedView>
  );
}

const THEME_CHOICES: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

function ThemeChooser() {
  const { preference, setPreference } = useThemePreference();
  return <Segments choices={THEME_CHOICES} selected={preference} onSelect={setPreference} />;
}

/** Whether the phone is paired, and the way to pair (again) or forget the pairing. */
function PairingSection({ colors }: { colors: (typeof Colors)['light'] }) {
  const theme = useTheme();
  const { pairing, forgetPairing } = usePairing();
  const { serverUrl } = useServerUrl();
  const [busy, setBusy] = useState(false);

  /** Asks the computer to remove this phone, then forgets the token here, also when the computer can't be asked. */
  async function unpair() {
    if (!pairing) return;
    setBusy(true);
    const outcome = await unpairSelf(serverUrl || pairing.server, pairing.token);
    await forgetPairing();
    setBusy(false);
    if (outcome === 'unreachable') {
      Alert.alert(
        'Unpaired on this phone only',
        'The computer could not be reached, so it still lists this phone under Devices. Remove it there in the admin panel.',
      );
    }
  }

  function confirmUnpair() {
    Alert.alert('Unpair this phone?', 'It stops getting data from the computer until it pairs again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unpair', style: 'destructive', onPress: () => void unpair() },
    ]);
  }

  return (
    <>
      <ThemedText type="defaultSemiBold" style={styles.label}>Pairing</ThemedText>
      <ThemedText style={[styles.hint, { color: theme.muted }]}>
        {pairing
          ? `Paired as ${pairing.name || 'this phone'}. The key is kept in the phone's secure storage.`
          : 'Not paired. Pair with the computer to see its dashboards.'}
      </ThemedText>
      <View style={styles.buttons}>
        <Button title={pairing ? 'Pair again' : 'Pair'} onPress={() => router.push('/pair')} colors={colors} outline={!!pairing} />
        {pairing && <Button title="Unpair" onPress={confirmUnpair} disabled={busy} colors={colors} outline />}
      </View>
    </>
  );
}

/**
 * Which of the server's dashboards the phone shows: the one set in the admin panel when there is one, else a choice
 * here (hidden while the server has only one, or none).
 */
function DashboardChooser() {
  const theme = useTheme();
  const list = useDashboardList();
  const { dashboardId, setDashboardId } = useDashboardChoice();
  if (!list) return null;

  const assigned = list.assigned ? list.items.find(d => d.id === list.assigned) : undefined;
  if (assigned) {
    return (
      <>
        <ThemedText type="defaultSemiBold" style={styles.label}>Dashboard</ThemedText>
        <ThemedText>{assigned.name}</ThemedText>
        <ThemedText style={[styles.hint, { color: theme.muted }]}>Set for this phone in the admin panel, under Devices.</ThemedText>
      </>
    );
  }

  if (list.items.length < 2) return null;
  const selected = list.items.some(d => d.id === dashboardId) ? dashboardId : list.items[0].id;
  return (
    <>
      <ThemedText type="defaultSemiBold" style={styles.label}>Dashboard</ThemedText>
      <Segments
        choices={list.items.map(d => ({ value: d.id, label: d.name }))}
        selected={selected}
        onSelect={setDashboardId}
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
  container: { flex: 1, padding: 16, gap: 8 },
  label: { marginTop: 16 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  hint: { fontSize: 13, lineHeight: 18 },
  buttons: { flexDirection: 'row', gap: 12, marginTop: 8 },
  button: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
  status: { marginTop: 8, alignSelf: 'flex-start' },
  ok: { color: '#2a2', marginTop: 4 },
  error: { color: '#d33', marginTop: 4 },
  segments: { flexDirection: 'row', borderWidth: 1, borderRadius: 10, padding: 3, gap: 3 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 8 },
  wrap: { flexWrap: 'wrap' },
  segmentWrapped: { flexGrow: 1, flexBasis: '45%', paddingHorizontal: 10 },
});
