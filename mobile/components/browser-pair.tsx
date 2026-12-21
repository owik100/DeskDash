import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppFooter } from '@/components/app-footer';
import { BrandMark } from '@/components/brand-mark';
import { MARK_BG } from '@/constants/brand-mark';
import { usePairing } from '@/hooks/use-pairing';
import { useServerUrl } from '@/hooks/use-server-url';
import { useTheme } from '@/hooks/use-theme-preference';
import { browserOrigin, formatBrowserCodeInput, pairBrowser } from '@/lib/browser';

/**
 * What an unpaired browser shows instead of a dashboard: the short code from Devices → Pair a browser on the
 * computer. Pairing sets the HttpOnly session cookie; after that the dashboard loads by itself.
 */
export function BrowserPair() {
  const theme = useTheme();
  const { savePairing } = usePairing();
  const { serverUrl } = useServerUrl();
  const [name, setName] = useState('Browser');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (busy) return;
    const typed = code.trim();
    if (!typed) {
      setError('Type the 8-character code from Devices → Pair a browser on the computer.');
      return;
    }

    setBusy(true);
    setError(null);
    const server = serverUrl || browserOrigin();
    const result = await pairBrowser(server, typed, name.trim() || 'Browser');
    if (!result.ok) {
      setError(result.error);
      setBusy(false);
      return;
    }

    await savePairing({ token: '', deviceId: result.deviceId, name: result.name, server, browser: true });
    setBusy(false);
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.main}>
        <View style={styles.tile}>
          <BrandMark size={72} />
        </View>
        <Text style={[styles.title, { color: theme.text }]}>Connect this browser</Text>
        <Text style={[styles.lead, { color: theme.muted }]}>
          On the computer, open Devices → Pair a browser and type the code shown there.
        </Text>

        <Text style={[styles.label, { color: theme.muted }]}>Name on the computer</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          maxLength={64}
          autoCapitalize="words"
          autoCorrect={false}
          placeholder="Safari on iPhone"
          placeholderTextColor={theme.muted}
          style={[styles.input, { color: theme.text, borderColor: theme.line, backgroundColor: theme.card }]}
          accessibilityLabel="Browser name"
        />

        <Text style={[styles.label, { color: theme.muted }]}>Pairing code</Text>
        <TextInput
          value={code}
          onChangeText={text => setCode(formatBrowserCodeInput(text))}
          maxLength={9}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="ABCD-EFGH"
          placeholderTextColor={theme.muted}
          onSubmitEditing={() => void submit()}
          style={[styles.input, styles.code, { color: theme.text, borderColor: error ? theme.critical : theme.line, backgroundColor: theme.card }]}
          accessibilityLabel="Pairing code"
        />

        {error && (
          <Text style={[styles.error, { color: theme.critical }]} accessibilityRole="alert">
            {error}
          </Text>
        )}

        <Pressable
          onPress={() => void submit()}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.primary, { backgroundColor: theme.accent, opacity: busy ? 0.5 : pressed ? 0.75 : 1 }]}>
          <Text style={[styles.primaryText, { color: theme.bg }]}>{busy ? 'Pairing…' : 'Pair this browser'}</Text>
        </Pressable>
        <Text style={[styles.note, { color: theme.muted }]}>
          The browser gets the light actions only: audio, microphone and media. It can be removed at any time under
          Devices on the computer.
        </Text>
      </View>
      <AppFooter />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: 24, paddingBottom: 8, gap: 16 },
  main: { flex: 1, justifyContent: 'center', gap: 10, maxWidth: 460, width: '100%', alignSelf: 'center' },
  tile: { alignSelf: 'center', width: 104, height: 104, borderRadius: 24, backgroundColor: MARK_BG, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  title: { fontSize: 26, fontWeight: '700', textAlign: 'center' },
  lead: { fontSize: 15, lineHeight: 22, textAlign: 'center', marginBottom: 10 },
  label: { fontSize: 12, fontWeight: '600', marginTop: 6 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  code: { fontSize: 24, fontWeight: '700', letterSpacing: 3, textAlign: 'center' },
  error: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  primary: { alignItems: 'center', justifyContent: 'center', borderRadius: 14, paddingVertical: 15, marginTop: 8 },
  primaryText: { fontSize: 17, fontWeight: '700' },
  note: { fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 6 },
});
