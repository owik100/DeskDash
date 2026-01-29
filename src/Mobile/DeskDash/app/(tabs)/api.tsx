import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View, Text } from 'react-native';

interface SystemStatus {
    gpuTemperature: number;
    cpuUsage: number;
}

export default function ApiScreen() {
    const [data, setData] = useState<SystemStatus | null>(null);

    const getPCInfo = async () => {
        try {
            const response = await fetch('http://192.168.0.101:5267/system/status');
            const json = await response.json();
            setData(json);
            console.log(json);
        } catch (error) {
            console.error(error);
        }
    };

    useFocusEffect(
        useCallback(() => {
            getPCInfo();
        }, [])
    );

    return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <Text style={{ fontSize: 20, color: 'red' }}>Welcome to API Screen</Text>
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