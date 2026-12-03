import { memo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useConnection, useDeskClient, type DeskConnection } from '@/lib/desk-provider';
import { useAction } from '@/lib/use-action';
import { useData, useHistory } from '@/lib/use-data';

// Test screen of the data layer (/hubs/desk): live values of a few keys and one action.
// Replaced by real widgets on the dashboard.

const ROWS: { key: string; label: string; unit?: string }[] = [
  { key: 'cpu.usage', label: 'CPU', unit: '%' },
  { key: 'cpu.temp', label: 'CPU temp', unit: '°C' },
  { key: 'gpu.0.usage', label: 'GPU', unit: '%' },
  { key: 'gpu.0.temp', label: 'GPU temp', unit: '°C' },
  { key: 'ram.usage', label: 'RAM', unit: '%' },
  { key: 'audio.volume', label: 'Volume', unit: '%' },
];

export default function ApiScreen() {
  const connection = useConnection();

  return (
    <ThemedView style={styles.fill}>
      <SafeAreaView style={styles.fill} edges={['top']}>
        <ScrollView contentContainerStyle={styles.container}>
          <ThemedText type="title">Live data</ThemedText>
          <ConnectionLine connection={connection} />
          {connection.status !== 'noServer' && (
            <>
              {ROWS.map(row => (
                <ValueRow key={row.key} dataKey={row.key} label={row.label} unit={row.unit} />
              ))}
              <CpuReadings />
              <MuteButton />
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function ConnectionLine({ connection }: { connection: DeskConnection }) {
  const client = useDeskClient();
  const text = describe(connection);
  const color =
    connection.status === 'connected' ? '#16a34a' : connection.status === 'connecting' ? '#ca8a04' : '#dc2626';

  return (
    <View style={styles.connection}>
      <ThemedText style={{ color }}>● {text}</ThemedText>
      {client && <ThemedText style={styles.muted}>{client.url}</ThemedText>}
      {(connection.status === 'waiting' || connection.status === 'refused') && (
        <Pressable onPress={() => client?.start()}>
          <ThemedText type="link">Try again now</ThemedText>
        </Pressable>
      )}
    </View>
  );
}

function describe(connection: DeskConnection): string {
  switch (connection.status) {
    case 'noServer':
      return 'No server address yet. Set it in the Settings tab.';
    case 'paused':
      return 'Paused';
    case 'connecting':
      return 'Connecting…';
    case 'connected':
      return `Connected (server ${connection.server})`;
    case 'waiting':
      return `Disconnected: ${connection.error}. Next try at ${new Date(connection.retryAt).toLocaleTimeString()}.`;
    case 'refused':
      return `The server refused the app: ${connection.error}`;
  }
}

// memo + one useData per row: a new CPU value re-renders only the CPU row.
const ValueRow = memo(function ValueRow({ dataKey, label, unit }: { dataKey: string; label: string; unit?: string }) {
  const value = useData(dataKey);
  const text =
    value === undefined ? '…' : typeof value.v === 'number' ? `${value.v}${unit ?? ''}` : JSON.stringify(value.v);
  const color = value?.s === 'critical' ? '#dc2626' : value?.s === 'warning' ? '#ca8a04' : undefined;

  return (
    <View style={styles.row}>
      <ThemedText>{label}</ThemedText>
      <ThemedText type="defaultSemiBold" style={color ? { color } : undefined}>
        {text}
        {value?.stale ? ' (stale)' : ''}
      </ThemedText>
    </View>
  );
});

function CpuReadings() {
  const history = useHistory('cpu.usage');
  const values = history.map(p => p.v);
  return (
    <ThemedText style={styles.muted}>
      CPU readings kept: {history.length}
      {values.length > 0 ? `, min ${Math.min(...values)}%, max ${Math.max(...values)}%` : ''}
    </ThemedText>
  );
}

function MuteButton() {
  const colors = Colors[useColorScheme()];
  const muted = useData('audio.muted');
  const setMute = useAction('audio.setMute');
  const [error, setError] = useState<string | null>(null);

  if (typeof muted?.v !== 'boolean') return null;
  const isMuted = muted.v;

  return (
    <View style={styles.connection}>
      <Pressable
        style={[styles.button, { backgroundColor: colors.tint }]}
        onPress={async () => {
          const result = await setMute(!isMuted);
          setError(result.ok ? null : (result.error ?? 'Failed'));
        }}>
        <ThemedText style={styles.buttonText}>{isMuted ? 'Unmute PC' : 'Mute PC'}</ThemedText>
      </Pressable>
      {error && <ThemedText style={{ color: '#dc2626' }}>{error}</ThemedText>}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  container: { padding: 24, gap: 12 },
  connection: { gap: 4, marginBottom: 8 },
  muted: { opacity: 0.6, fontSize: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  button: { borderRadius: 8, paddingVertical: 12, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '600' },
});
