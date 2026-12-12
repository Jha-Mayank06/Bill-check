import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { DefaultTheme, Stack, ThemeProvider, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/auth';
import { withBackdrop } from '@/components/brand';
import { homeFor } from '@/nav';
import { colors } from '@/theme';

const navTheme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: 'transparent', primary: colors.primary, card: '#fff' } };

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 10_000 } },
});

function Gate() {
  const { user, ready } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!ready) return;
    const first = segments[0] as string | undefined;
    if (!user) {
      if (first !== 'login') router.replace('/login');
    } else if (user.mustChangePassword) {
      if (first !== 'change-password') router.replace('/change-password');
    } else if (!first || first === 'login' || first === 'change-password') {
      router.replace(homeFor(user.role));
    }
  }, [user, ready, segments, router]);

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <Stack
      screenLayout={withBackdrop}
      screenOptions={{
        headerStyle: { backgroundColor: colors.primary },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: 'transparent' },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="change-password" options={{ title: 'Set your password', headerBackVisible: false }} />
      <Stack.Screen name="(driver)" options={{ headerShown: false }} />
      <Stack.Screen name="(office)" options={{ headerShown: false }} />
      <Stack.Screen name="bill/[id]" options={{ title: 'Bill' }} />
      <Stack.Screen name="deliver/[id]" options={{ title: 'Proof of delivery' }} />
      <Stack.Screen name="staff/new" options={{ title: 'Add staff' }} />
      <Stack.Screen name="staff/[id]" options={{ title: 'Staff' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ThemeProvider value={navTheme}>
            <StatusBar style="light" />
            <Gate />
          </ThemeProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
