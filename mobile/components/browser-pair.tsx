import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppFooter } from '@/components/app-footer';
import { BrandMark } from '@/components/brand-mark';
import { MARK_BG } from '@/constants/brand-mark';
import { usePairing } from '@/hooks/use-pairing';
import { useServerUrl } from '@/hooks/use-server-url';
import { useTheme } from '@/hooks/use-theme-preference';
import { browserOrigin, pairBrowser } from '@/lib/browser';
import { checkCodeOf, isManualCode, normalizeManualCode } from '@/lib/protocol/pair';
import { formatManualCode, parsePairingLink, type PairingLink } from '@/lib/protocol/pairing-link';

/** The pairing link after "#" or "?" in this page's address, when the page was opened from the QR code's "Open in this browser". */
function addressPairingLink(): PairingLink | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  return parsePairingLink(window.location.href);
}

/** Drops the pairing data from the address, so a reload doesn't show the old link again. */
function clearAddressPairing() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  window.history.replaceState(null, '', window.location.pathname);
}

/**
 * What an unpaired browser shows instead of a dashboard: opened from the pairing page's "Open in this browser"
 * (confirm the check code and pair with one tap), or the 12-character code from Devices → Pair a device typed by
 * hand. The same one-time code as the phone app's; pairing sets the HttpOnly session cookie and the dashboard loads
 * by itself.
 */
export function BrowserPair() {
  const theme = useTheme();
  const { savePairing } = usePairing();
  const { serverUrl } = useServerUrl();
  const [link, setLink] = useState<PairingLink | null>(addressPairingLink);
  const [name, setName] = useState('Browser');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(codeToUse: string) {
    if (busy) return;
    const typed = normalizeManualCode(codeToUse);
    if (!typed) {
      setError('Type the 12-character code from Devices → Pair a device on the computer.');
      return;
    }
    if (!link && !isManualCode(typed)) {
      setError('The code has 12 characters and no 0, O, 1, I or L: check what the panel shows.');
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

    clearAddressPairing();
    await savePairing({ token: '', deviceId: result.deviceId, name: result.name, server, browser: true });
    setBusy(false);
  }

  function enterCodeInstead() {
    clearAddressPairing();
    setLink(null);
    setError(null);
  }

  const nameField = (
    <>
      <Text style={[styles.label, { color: theme.muted }]}>Name of the client</Text>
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
    </>
  );

  const note = (
    <Text style={[styles.note, { color: theme.muted }]}>
      It can be removed at any time under Devices on the computer.
    </Text>
  );

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.main}>
        <View style={styles.tile}>
          <BrandMark size={72} />
        </View>
        <Text style={[styles.title, { color: theme.text }]}>Connect this browser</Text>

        {link ? (
          <>
            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.line }]}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Pair with this computer?</Text>
              <Text style={[styles.host, { color: theme.muted }]}>
                {link.servers.map(s => s.replace(/^https?:\/\//, '')).join(', ')}
              </Text>
              {link.fingerprint && (
                <>
                  <Text style={[styles.label, { color: theme.muted }]}>Check code</Text>
                  <Text style={[styles.checkCode, { color: theme.text }]}>{checkCodeOf(link.fingerprint)}</Text>
                  <Text style={[styles.hint, { color: theme.muted }]}>
                    The same as on the pairing page under the QR code on your computer? Then pair.
                  </Text>
                </>
              )}
              {nameField}
              {error && (
                <Text style={[styles.error, { color: theme.critical }]} accessibilityRole="alert">
                  {error}
                </Text>
              )}
              <Pressable
                onPress={() => void submit(link.code)}
                disabled={busy}
                accessibilityRole="button"
                style={({ pressed }) => [styles.primary, { backgroundColor: theme.accent, opacity: busy ? 0.5 : pressed ? 0.75 : 1 }]}>
                <Text style={[styles.primaryText, { color: theme.bg }]}>{busy ? 'Pairing…' : 'Pair this browser'}</Text>
              </Pressable>
              <Pressable
                onPress={enterCodeInstead}
                disabled={busy}
                accessibilityRole="button"
                style={({ pressed }) => [styles.secondary, { borderColor: theme.accent, opacity: pressed ? 0.7 : 1 }]}>
                <Text style={[styles.secondaryText, { color: theme.accent }]}>Enter the code instead</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <Text style={[styles.lead, { color: theme.muted }]}>
              On the server, open Devices → Pair a device and type the 12-character code shown there.
            </Text>
            {nameField}
            <Text style={[styles.label, { color: theme.muted }]}>Pairing code</Text>
            <TextInput
              value={formatManualCode(code)}
              onChangeText={text => setCode(normalizeManualCode(text).slice(0, 12))}
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="off"
              placeholder="K7QM-4XPA-9TRD"
              placeholderTextColor={theme.muted}
              onSubmitEditing={() => void submit(code)}
              style={[styles.input, styles.code, { color: theme.text, borderColor: error ? theme.critical : theme.line, backgroundColor: theme.card }]}
              accessibilityLabel="Pairing code"
            />
            {error && (
              <Text style={[styles.error, { color: theme.critical }]} accessibilityRole="alert">
                {error}
              </Text>
            )}
            <Pressable
              onPress={() => void submit(code)}
              disabled={busy}
              accessibilityRole="button"
              style={({ pressed }) => [styles.primary, { backgroundColor: theme.accent, opacity: busy ? 0.5 : pressed ? 0.75 : 1 }]}>
              <Text style={[styles.primaryText, { color: theme.bg }]}>{busy ? 'Pairing…' : 'Pair this browser'}</Text>
            </Pressable>
          </>
        )}
        {note}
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
  code: { fontSize: 22, fontWeight: '700', letterSpacing: 2, textAlign: 'center' },
  error: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  primary: { alignItems: 'center', justifyContent: 'center', borderRadius: 14, paddingVertical: 15, marginTop: 8 },
  primaryText: { fontSize: 17, fontWeight: '700' },
  secondary: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 14, paddingVertical: 13 },
  secondaryText: { fontSize: 15, fontWeight: '600' },
  note: { fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 6 },
  card: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 8 },
  cardTitle: { fontSize: 19, fontWeight: '700' },
  host: { fontSize: 14, lineHeight: 20 },
  checkCode: { fontSize: 22, fontWeight: '600', letterSpacing: 1, fontVariant: ['tabular-nums'] },
  hint: { fontSize: 13, lineHeight: 18 },
});
