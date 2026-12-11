import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { withBackdrop } from '@/components/brand';
import { colors } from '@/theme';

export default function DriverTabs() {
  return (
    <Tabs
      screenLayout={withBackdrop}
      screenOptions={{
        headerStyle: { backgroundColor: colors.primary },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '700' },
        tabBarActiveTintColor: colors.primary,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        sceneStyle: { backgroundColor: 'transparent' },
        tabBarStyle: { backgroundColor: 'rgba(255,255,255,0.97)' },
      }}
    >
      <Tabs.Screen name="lots" options={{ title: 'My lots', tabBarIcon: ({ color, size }) => <Ionicons name="cube" color={color as string} size={size} /> }} />
      <Tabs.Screen name="history" options={{ title: 'Delivered', tabBarIcon: ({ color, size }) => <Ionicons name="checkmark-done" color={color as string} size={size} /> }} />
      <Tabs.Screen name="me" options={{ title: 'Me', tabBarIcon: ({ color, size }) => <Ionicons name="person-circle" color={color as string} size={size} /> }} />
    </Tabs>
  );
}
