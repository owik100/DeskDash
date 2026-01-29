import { Tabs } from 'expo-router';
import React from 'react';
// import PagerView from 'react-native-pager-view';

import { HapticTab } from '@/components/haptic-tab';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { View, Text } from 'react-native';

export default function TabLayout() {
  const colorScheme = useColorScheme();

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: Colors[colorScheme ?? 'light'].tint,
        headerShown: false,
        tabBarButton: HapticTab,
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => <IconSymbol size={28} name="house.fill" color={color} />,
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: 'Explore c',
          tabBarIcon: ({ color }) => <IconSymbol size={28} name="paperplane.fill" color={color} />,
        }}
      />
      <Tabs.Screen
        name="api"
        options={{
          title: 'API',
          tabBarIcon: ({ color }) => <IconSymbol size={28} name="globe.fill" color={color} />,
        }}
      />
    </Tabs>

    // <PagerView style={{ flex: 1 }} initialPage={0}>
    //   <View key="1">
    //     <Text style={{ color: 'red' }}>First page</Text>
    //   </View>
    //   <View key="2">
    //     <Text style={{ color: 'blue' }}>Second page</Text>
    //   </View>
    // </PagerView>
  );
}
