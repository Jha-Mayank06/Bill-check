import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api, Role } from '@/api';
import { Button, Card, ErrorBox, Loading, SectionTitle } from '@/components/ui';
import { colors } from '@/theme';

const GROUPS: { role: Role; title: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { role: 'DRIVER', title: 'Drivers', icon: 'car-outline' },
  { role: 'CASHIER', title: 'Cashiers', icon: 'storefront-outline' },
  { role: 'ADMIN', title: 'Admins', icon: 'shield-outline' },
];

export default function Staff() {
  const router = useRouter();
  const q = useQuery({ queryKey: ['users'], queryFn: () => api.listUsers() });
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, maxWidth: 760, width: '100%', alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} />}
    >
      <Button title="Add staff" icon="person-add-outline" onPress={() => router.push('/staff/new')} style={{ marginBottom: 16 }} />
      {q.error ? <ErrorBox message={(q.error as Error).message} onRetry={() => q.refetch()} /> : null}
      {q.isLoading ? <Loading /> : null}
      {GROUPS.map((g) => {
        const list = (q.data ?? []).filter((u) => u.role === g.role);
        if (!list.length) return null;
        return (
          <View key={g.role}>
            <SectionTitle>{g.title}</SectionTitle>
            {list.map((u) => (
              <Card key={u.id} onPress={() => router.push(`/staff/${u.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: u.isActive ? 1 : 0.55 }}>
                <Ionicons name={g.icon} size={24} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>{u.name}</Text>
                  <Text style={{ color: colors.muted }}>
                    {u.empId}
                    {!u.isActive ? ' · deactivated' : u.mustChangePassword ? ' · not logged in yet' : ''}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Card>
            ))}
          </View>
        );
      })}
    </ScrollView>
  );
}
