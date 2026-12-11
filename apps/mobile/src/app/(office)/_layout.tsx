import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/auth';
import { withBackdrop } from '@/components/brand';
import { colors } from '@/theme';

export default function OfficeTabs() {
  const { user } = useAuth();
  const admin = user?.role === 'ADMIN';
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
      <Tabs.Screen
        name="dashboard"
        options={{ title: 'Today', href: admin ? undefined : null, tabBarIcon: ({ color, size }) => <Ionicons name="speedometer" color={color as string} size={size} /> }}
      />
      <Tabs.Screen name="bills" options={{ title: 'Bills', tabBarIcon: ({ color, size }) => <Ionicons name="receipt" color={color as string} size={size} /> }} />
      <Tabs.Screen
        name="staff"
        options={{ title: 'Staff', href: admin ? undefined : null, tabBarIcon: ({ color, size }) => <Ionicons name="people" color={color as string} size={size} /> }}
      />
      <Tabs.Screen name="profile" options={{ title: 'Me', tabBarIcon: ({ color, size }) => <Ionicons name="person-circle" color={color as string} size={size} /> }} />
    </Tabs>
  );
}
