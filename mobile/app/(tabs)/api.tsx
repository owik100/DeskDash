import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { View, Text } from 'react-native';
import * as signalR from '@microsoft/signalr';

import { useServerUrl } from '@/hooks/use-server-url';

interface SystemStatus {
    gpuTemperature: number;
    cpuUsage: number;
}

export default function ApiScreen() {
    const [data, setData] = useState<SystemStatus | null>(null);
    const [connected, setConnected] = useState(false);
    const connectionRef = useRef<signalR.HubConnection | null>(null);
    const { serverUrl, loaded } = useServerUrl();

    useFocusEffect(
        useCallback(() => {
            if (!serverUrl) return;

            const connection = new signalR.HubConnectionBuilder()
                .withUrl(`${serverUrl}/hubs/system`)
                .withAutomaticReconnect()
                .build();

            connectionRef.current = connection;

            connection.on('ReceiveSystemStatus', (status: SystemStatus) => {
                setData(status);
            });

            connection.onclose(() => setConnected(false));
            connection.onreconnected(() => setConnected(true));

            connection.start()
                .then(() => {
                    setConnected(true);
                    console.log('SignalR connected');
                })
                .catch(err => console.error('SignalR connection error:', err));

            return () => {
                connection.stop();
                setConnected(false);
                console.log('SignalR disconnected');
            };
        }, [serverUrl])
    );

    if (loaded && !serverUrl) {
        return (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
                <Text style={{ fontSize: 16, color: 'gray', textAlign: 'center' }}>
                    No server address yet. Set it in the Settings tab.
                </Text>
            </View>
        );
    }

    return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <Text style={{ fontSize: 20, color: 'red' }}>Welcome to API Screen</Text>
            <Text style={{ fontSize: 14, color: connected ? 'green' : 'gray', marginVertical: 5 }}>
                {connected ? '● Connected' : '○ Disconnected'} {serverUrl}
            </Text>
            {data?.gpuTemperature !== undefined && data.gpuTemperature > 0 && (
                <Text style={{ fontSize: 16, marginVertical: 10, color: 'orange' }}>
                    GPU Temperature: {data.gpuTemperature.toFixed(1)}°C
                </Text>
            )}
            {data?.cpuUsage !== undefined && data.cpuUsage > 0 && (
                <Text style={{ fontSize: 16, marginVertical: 10, color: 'green' }}>
                    CPU Usage: {data.cpuUsage.toFixed(1)}%
                </Text>
            )}
        </View>
    );
}