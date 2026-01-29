import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { View, Text } from 'react-native';
import * as signalR from '@microsoft/signalr';

const API_URL = 'http://192.168.0.101:5267';

interface SystemStatus {
    gpuTemperature: number;
    cpuUsage: number;
}

export default function ApiScreen() {
    const [data, setData] = useState<SystemStatus | null>(null);
    const [connected, setConnected] = useState(false);
    const connectionRef = useRef<signalR.HubConnection | null>(null);

    useFocusEffect(
        useCallback(() => {
            const connection = new signalR.HubConnectionBuilder()
                .withUrl(`${API_URL}/hubs/system`)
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
        }, [])
    );

    return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <Text style={{ fontSize: 20, color: 'red' }}>Welcome to API Screen</Text>
            <Text style={{ fontSize: 14, color: connected ? 'green' : 'gray', marginVertical: 5 }}>
                {connected ? '● Connected' : '○ Disconnected'}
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