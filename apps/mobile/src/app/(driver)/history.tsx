import { FlatList, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import { BillCard } from '@/components/BillCard';
import { Empty, ErrorBox, Loading } from '@/components/ui';

export default function DriverHistory() {
  const router = useRouter();
  const q = useQuery({ queryKey: ['bills', 'mine', 'DELIVERED'], queryFn: () => api.listBills({ status: 'DELIVERED' }) });
  return (
    <FlatList
      data={q.data?.data ?? []}
      keyExtractor={(b) => b.id}
      contentContainerStyle={{ padding: 16, maxWidth: 760, width: '100%', alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} />}
      ListHeaderComponent={<>{q.error ? <ErrorBox message={(q.error as Error).message} /> : null}{q.isLoading ? <Loading /> : null}</>}
      ListEmptyComponent={q.isLoading ? undefined : <Empty icon="file-tray-outline" title="No deliveries yet" />}
      renderItem={({ item }) => <BillCard bill={item} showDriver={false} onPress={() => router.push(`/bill/${item.id}`)} />}
    />
  );
}
