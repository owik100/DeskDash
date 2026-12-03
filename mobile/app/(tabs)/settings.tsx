import { useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { normalizeServerUrl, useServerUrl } from '@/hooks/use-server-url';
import { useTheme, useThemePreference, type ThemePreference } from '@/hooks/use-theme-preference';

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
      const res = await fetch(`${normalized}/api/catalog`, { signal: controller.signal });
      setTest(res.ok ? { kind: 'ok' } : { kind: 'error', message: `Server responded with HTTP ${res.status}` });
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
      <SafeAreaView style={styles.container} edges={['top']}>
        <ThemedText type="title">Settings</ThemedText>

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
            : 'IP address of the PC running DeskDash, with port. The phone must be on the same network.'}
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
  const theme = useTheme();

  return (
    <View style={[styles.segments, { borderColor: theme.line, backgroundColor: theme.card }]}>
      {THEME_CHOICES.map(choice => {
        const selected = choice.value === preference;
        return (
          <Pressable
            key={choice.value}
            onPress={() => setPreference(choice.value)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            style={[styles.segment, selected && { backgroundColor: theme.track }]}>
            <ThemedText type={selected ? 'defaultSemiBold' : 'default'} style={!selected && { color: theme.muted }}>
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
});
