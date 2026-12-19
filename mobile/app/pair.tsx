import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { pinnedFingerprints, usePairing, type Pairing } from '@/hooks/use-pairing';
import { normalizeServerUrl, useServerUrl } from '@/hooks/use-server-url';
import { useTheme } from '@/hooks/use-theme-preference';
import { deviceName } from '@/lib/desk-provider';
import { checkCodeOf, isManualCode, normalizeManualCode, pairByHand, pairWithLink, type SecurePairOutcome } from '@/lib/protocol/pair';
import { formatManualCode, fromParams, maskManualCode, parsePairingLink, type PairingLink } from '@/lib/protocol/pairing-link';
import { tls } from '@/modules/deskdash-tls';

type Status = { kind: 'idle' } | { kind: 'pairing' } | { kind: 'error'; message: string };

/** After a code that is not ours, the camera waits this long before reading again, so the message can be read. */
const SCAN_PAUSE_MS = 2500;

/**
 * Pairing with the computer: scan the QR code from the admin panel (Devices → Pair a device), or type its 12-character
 * code with the server's address. The connection is encrypted with the computer's own certificate: the QR code
 * carries its fingerprint, and for a typed code the server first proves it knows the code (lib/protocol/pair.ts).
 * The code goes to POST /api/pair; the token that comes back is kept in secure storage with the fingerprint, and the
 * address becomes the server address. Two ways, one at a time: the camera, with a link to typing for when
 * scanning fails or the camera is not allowed; and with ?mode=manual (that link, or the start screen's "Enter the
 * code by hand") the typed code, without the camera. A third way comes from outside: the pairing page on GitHub
 * Pages (a QR code scanned with the phone's own camera) opens deskdash://pair?pair=…&fp=…&a=…, and the screen asks
 * before it pairs: a link can come from anywhere, so the user checks the check code against the panel.
 */
export default function PairScreen() {
  const theme = useTheme();
  const { serverUrl, setServerUrl } = useServerUrl();
  const { pairing, savePairing } = usePairing();
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  // An address from before DeskDash encrypted the connection (http://) would only fail; in development it is fine.
  const [address, setAddress] = useState(__DEV__ || serverUrl.startsWith('https:') ? serverUrl : '');
  const [code, setCode] = useState('');
  const pausedUntil = useRef(0);
  const { mode, pair: pairCode, fp, a, dev } = useLocalSearchParams<{ mode?: string; pair?: string; fp?: string; a?: string; dev?: string }>();
  const manual = mode === 'manual';
  // Opened by the pairing page: the same data as the QR code, waiting for the user's yes.
  const opened = useMemo(() => {
    const values: Record<string, string | undefined> = { pair: pairCode, fp, a, dev };
    return pairCode ? fromParams(name => values[name], null) : null;
  }, [pairCode, fp, a, dev]);

  async function run(attempt: (pinned: string[]) => Promise<SecurePairOutcome>) {
    setStatus({ kind: 'pairing' });
    const outcome = await attempt(pinnedFingerprints(pairing));
    if (!outcome.ok) {
      setStatus({ kind: 'error', message: outcome.error });
      pausedUntil.current = Date.now() + SCAN_PAUSE_MS;
      return;
    }
    const next: Pairing = { token: outcome.token, deviceId: outcome.deviceId, name: outcome.name, server: outcome.server };
    if (outcome.fingerprint) next.fingerprint = outcome.fingerprint;
    await savePairing(next);
    await setServerUrl(outcome.server);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  function scanned(result: BarcodeScanningResult) {
    if (status.kind === 'pairing' || Date.now() < pausedUntil.current) return;
    const link = parsePairingLink(result.data);
    if (!link) {
      setStatus({ kind: 'error', message: 'This is not a DeskDash pairing code. Scan the one in the admin panel under Devices.' });
      pausedUntil.current = Date.now() + SCAN_PAUSE_MS;
      return;
    }
    void run(pinned => pairWithLink(link, deviceName(), tls, pinned, __DEV__));
  }

  const server = normalizeServerUrl(address, 'https');
  const typed = normalizeManualCode(code);
  const canType = server !== null && isManualCode(typed) && status.kind !== 'pairing';
  // A character the code never has (0, O, 1, I, L or another sign): said at once, not after the server refuses.
  const misfit = /[^ABCDEFGHJKMNPQRSTUVWXYZ2-9]/.test(typed);

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.fill, styles.padded, { backgroundColor: theme.bg }]}>
        <Text style={{ color: theme.muted }}>Pairing is done in the DeskDash app on the phone or tablet.</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.bg }]} edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ title: manual ? 'Type the pairing code' : 'Pair with the computer' }} />
      <ScrollView contentContainerStyle={styles.padded} keyboardShouldPersistTaps="handled">
        <Text style={[styles.lead, { color: theme.text }]}>
          {manual
            ? 'On the computer, open the DeskDash admin panel, go to Devices and choose Pair a device. Type the address and the 12-character code it shows.'
            : 'On the computer, open the DeskDash admin panel, go to Devices and choose Pair a device. Then scan its code.'}
        </Text>

        {opened && !manual ? (
          <OpenedLink
            link={opened}
            busy={status.kind === 'pairing'}
            onPair={() => void run(pinned => pairWithLink(opened, deviceName(), tls, pinned, __DEV__))}
            onCancel={() => {
              setStatus({ kind: 'idle' });
              router.setParams({ pair: undefined, fp: undefined, a: undefined, dev: undefined });
            }}
          />
        ) : (
          !manual && <Scanner onScanned={scanned} />
        )}

        {status.kind === 'pairing' && (
          <View style={styles.row}>
            <ActivityIndicator color={theme.accent} />
            <Text style={{ color: theme.muted }}>Pairing…</Text>
          </View>
        )}
        {status.kind === 'error' && <Text style={[styles.error, { color: theme.critical }]}>{status.message}</Text>}

        {!manual ? (
          <Pressable
            onPress={() => {
              setStatus({ kind: 'idle' });
              router.setParams({ mode: 'manual' });
            }}
            hitSlop={8}
            accessibilityRole="button"
            style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}>
            <Text style={[styles.linkText, { color: theme.accent }]}>Can&apos;t scan? Type the code</Text>
          </Pressable>
        ) : (
          manualForm()
        )}
      </ScrollView>
    </SafeAreaView>
  );

  // A plain call, not a component: a component made here would be new on every render and drop the keyboard.
  function manualForm() {
    return (
      <>
        <TextInput
          value={address}
          onChangeText={setAddress}
          placeholder="https://192.168.0.102:5268"
          placeholderTextColor={theme.muted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          accessibilityLabel="Server address"
          style={[styles.input, { color: theme.text, borderColor: theme.line, backgroundColor: theme.card }]}
        />
        <Text style={[styles.hint, { color: theme.muted }]}>
          The address shown under the code in the panel. On a USB cable (Android; tick &quot;I&apos;m connecting with
          a USB cable&quot; there): localhost with the port for devices, e.g. localhost:5268.
        </Text>
        <View style={[styles.fieldBox, { borderColor: theme.line, backgroundColor: theme.card }]}>
          <TextInput
            value={code}
            // Capitals, grouped in fours as the panel shows them; a pasted "k7qm 4xpa 9trd" keeps all twelve (a
            // maxLength would cut it before this). The text is transparent: the mask below shows it in its slots.
            onChangeText={text => setCode(formatManualCode(normalizeManualCode(text).slice(0, 12)))}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            selectionColor={theme.accent}
            cursorColor={theme.accent}
            accessibilityLabel="Pairing code"
            style={[styles.fieldText, styles.code, { color: 'transparent' }]}
          />
          <View
            pointerEvents="none"
            style={styles.codeMask}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants">
            <Text numberOfLines={1} style={[styles.code, { color: theme.muted }]}>
              {maskManualCode(typed).split('').map((ch, i) => (
                <Text key={i} style={ch === '_' || ch === '-' ? undefined : { color: theme.text }}>
                  {ch}
                </Text>
              ))}
            </Text>
          </View>
        </View>
        <Text style={[styles.hint, { color: misfit ? theme.critical : theme.muted }]}>
          {misfit
            ? 'The code has no 0, O, 1, I or L, and only letters and digits: check what the panel shows.'
            : 'Before the code is sent, the computer proves it is the one showing it.'}
        </Text>
        <Pressable
          onPress={() => {
            Keyboard.dismiss();
            if (server) void run(pinned => pairByHand(server, typed, deviceName(), tls, pinned, __DEV__));
          }}
          disabled={!canType}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: theme.accent, opacity: !canType ? 0.4 : pressed ? 0.7 : 1 },
          ]}>
          <Text style={[styles.buttonText, { color: theme.bg }]}>Pair</Text>
        </Pressable>
      </>
    );
  }
}

/** The pairing page's link, for the user to check and accept: where it leads and the certificate's check code. */
function OpenedLink({ link, busy, onPair, onCancel }: { link: PairingLink; busy: boolean; onPair: () => void; onCancel: () => void }) {
  const theme = useTheme();
  const hosts = link.servers.map(s => s.replace(/^https?:\/\//, '')).join(', ');

  return (
    <View style={[styles.opened, { backgroundColor: theme.card, borderColor: theme.line }]}>
      <Text style={[styles.openedTitle, { color: theme.text }]}>Pair with this computer?</Text>
      <Text style={[styles.hint, { color: theme.muted }]}>{hosts}</Text>
      {link.fingerprint && (
        <>
          <Text style={[styles.hint, { color: theme.muted }]}>Check code</Text>
          <Text style={[styles.checkCode, { color: theme.text }]}>{checkCodeOf(link.fingerprint)}</Text>
          <Text style={[styles.hint, { color: theme.muted }]}>
            The same as under the QR code in the admin panel on your computer? Then pair.
          </Text>
        </>
      )}
      <View style={styles.row}>
        <Pressable
          onPress={onPair}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, { backgroundColor: theme.accent, opacity: busy ? 0.4 : pressed ? 0.7 : 1 }]}>
          <Text style={[styles.buttonText, { color: theme.bg }]}>Pair</Text>
        </Pressable>
        <Pressable
          onPress={onCancel}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, { borderWidth: 1, borderColor: theme.accent, opacity: pressed ? 0.7 : 1 }]}>
          <Text style={[styles.buttonText, { color: theme.accent }]}>Scan instead</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** The camera reading QR codes, once the phone allows it; how to allow it otherwise. */
function Scanner({ onScanned }: { onScanned: (result: BarcodeScanningResult) => void }) {
  const theme = useTheme();
  const [permission, requestPermission] = useCameraPermissions();

  if (!permission) {
    return <View style={[styles.camera, { backgroundColor: theme.card }]} />;
  }

  if (!permission.granted) {
    return (
      <View style={[styles.camera, styles.cameraOff, { backgroundColor: theme.card, borderColor: theme.line }]}>
        <Text style={[styles.center, { color: theme.muted }]}>
          {permission.canAskAgain
            ? 'The camera reads the QR code; nothing is recorded.'
            : "The camera is not allowed. Allow it in the device's settings, or type the code (the link below)."}
        </Text>
        {permission.canAskAgain && (
          <Pressable
            onPress={() => void requestPermission()}
            accessibilityRole="button"
            style={({ pressed }) => [styles.button, styles.centered, { borderWidth: 1, borderColor: theme.accent, opacity: pressed ? 0.7 : 1 }]}>
            <Text style={[styles.buttonText, { color: theme.accent }]}>Allow the camera</Text>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <View style={[styles.camera, { borderColor: theme.line }]}>
      <CameraView style={styles.fill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={onScanned} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  padded: { padding: 16, gap: 10 },
  lead: { fontSize: 15, lineHeight: 21 },
  camera: { width: '100%', aspectRatio: 1, maxHeight: 360, borderRadius: 14, overflow: 'hidden', borderWidth: 1 },
  cameraOff: { justifyContent: 'center', alignItems: 'center', gap: 14, padding: 20 },
  center: { textAlign: 'center', fontSize: 14, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  error: { fontSize: 14, lineHeight: 20 },
  label: { marginTop: 14, fontSize: 15, fontWeight: '600' },
  link: { alignSelf: 'center', paddingVertical: 10 },
  linkText: { fontSize: 15, fontWeight: '600' },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  fieldBox: { borderWidth: 1, borderRadius: 8 },
  fieldText: { paddingHorizontal: 12, paddingVertical: 10 },
  codeMask: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, paddingHorizontal: 12, paddingVertical: 10 },
  code: {
    fontSize: 22,
    letterSpacing: 4,
    fontFamily: Platform.select({ android: 'monospace', ios: 'Menlo', default: 'monospace' }),
  },
  hint: { fontSize: 13, lineHeight: 18 },
  button: { alignSelf: 'flex-start', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, marginTop: 4 },
  buttonText: { fontSize: 15, fontWeight: '600' },
  centered: { alignSelf: 'center' },
  opened: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 6 },
  openedTitle: { fontSize: 18, fontWeight: '600' },
  checkCode: { fontSize: 22, fontWeight: '600', letterSpacing: 1, fontVariant: ['tabular-nums'] },
});
