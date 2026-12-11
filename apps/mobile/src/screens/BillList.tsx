import { useState } from 'react';
import { FlatList, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api, Bill, BillStatus } from '@/api';
import { BillCard } from '@/components/BillCard';
import { ImportBanner } from '@/components/ImportBanner';
import { Empty, ErrorBox, Loading, Pill, s as ui } from '@/components/ui';
import { colors } from '@/theme';

type Tab = { key: string; label: string; statuses?: BillStatus[]; done?: BillStatus };

const TABS: Tab[] = [
  { key: 'new', label: 'To assign', statuses: ['CREATED'] },
  { key: 'assigned', label: 'With driver', statuses: ['ASSIGNED', 'LOADED'] },
  { key: 'road', label: 'On the way', statuses: ['LEFT'] },
  { key: 'delivered', label: 'Delivered', done: 'DELIVERED' },
  { key: 'cancelled', label: 'Cancelled', done: 'CANCELLED' },
];

/** Cashier and Admin: every delivery bill from BUSY, grouped by where it is. */
export function BillListScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(TABS[0]);
  const [search, setSearch] = useState('');
  const q = search.trim() || undefined;

  const active = useQuery({ queryKey: ['bills', 'active', q], queryFn: () => api.listBills({ active: true, q }), refetchInterval: 30_000 });
  const done = useQuery({
    queryKey: ['bills', tab.done, q],
    queryFn: () => api.listBills({ status: tab.done, q }),
    enabled: !!tab.done,
    refetchInterval: 60_000,
  });

  const activeBills = active.data?.data ?? [];
  const count = (t: Tab) => (t.statuses ? activeBills.filter((b) => t.statuses!.includes(b.status)).length : undefined);
  const rows: Bill[] = tab.statuses ? activeBills.filter((b) => tab.statuses!.includes(b.status)) : done.data?.data ?? [];
  const query = tab.statuses ? active : done;

  return (
    <FlatList
      data={rows}
      keyExtractor={(b) => b.id}
      contentContainerStyle={{ padding: 16, maxWidth: 760, width: '100%', alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => { active.refetch(); done.refetch(); }} />}
      ListHeaderComponent={
        <View>
          <ImportBanner />
          <View style={{ marginBottom: 12 }}>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search bill no., party, phone, vehicle"
              placeholderTextColor="#A8A29E"
              style={[ui.input, { paddingLeft: 40 }]}
            />
            <Ionicons name="search" size={18} color={colors.muted} style={{ position: 'absolute', left: 14, top: 15 }} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
            {TABS.map((t) => (
              <Pill key={t.key} label={t.label} count={count(t)} active={t.key === tab.key} onPress={() => setTab(t)} />
            ))}
          </ScrollView>
          {query.error ? <ErrorBox message={(query.error as Error).message} onRetry={() => query.refetch()} /> : null}
          {query.isLoading ? <Loading /> : null}
        </View>
      }
      ListEmptyComponent={
        query.isLoading ? undefined : (
          <Empty
            icon={tab.key === 'new' ? 'checkmark-done-outline' : 'file-tray-outline'}
            title={tab.key === 'new' ? 'All bills have a driver' : 'Nothing here'}
            text={tab.key === 'new' ? 'New delivery bills from BUSY show up here within a few minutes.' : undefined}
          />
        )
      }
      renderItem={({ item }) => <BillCard bill={item} onPress={() => router.push(`/bill/${item.id}`)} />}
    />
  );
}
