import { FlatList, RefreshControl, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api, BillStatus } from '@/api';
import { useMe } from '@/auth';
import { BillCard } from '@/components/BillCard';
import { Empty, ErrorBox, Loading } from '@/components/ui';
import { colors } from '@/theme';

const ORDER: Partial<Record<BillStatus, number>> = { LEFT: 0, LOADED: 1, ASSIGNED: 2 };

export default function MyLots() {
  const me = useMe();
  const router = useRouter();
  const q = useQuery({ queryKey: ['bills', 'mine'], queryFn: () => api.listBills({ active: true }), refetchInterval: 30_000 });
  const rows = [...(q.data?.data ?? [])].sort((a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9));
  return (
    <FlatList
      data={rows}
      keyExtractor={(b) => b.id}
      contentContainerStyle={{ padding: 16, maxWidth: 760, width: '100%', alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} />}
      ListHeaderComponent={
        <>
          <Text style={{ fontSize: 15, color: colors.muted, marginBottom: 12 }}>
            Namaste {me.name.split(' ')[0]} · {rows.length ? `${rows.length} lot${rows.length > 1 ? 's' : ''} to deliver` : 'no lots right now'}
          </Text>
          {q.error ? <ErrorBox message={(q.error as Error).message} onRetry={() => q.refetch()} /> : null}
          {q.isLoading ? <Loading /> : null}
        </>
      }
      ListEmptyComponent={q.isLoading ? undefined : <Empty icon="cafe-outline" title="No lots assigned" text="When the counter assigns you a bill, it shows up here. Pull down to refresh." />}
      renderItem={({ item }) => <BillCard bill={item} showDriver={false} onPress={() => router.push(`/bill/${item.id}`)} />}
    />
  );
}
