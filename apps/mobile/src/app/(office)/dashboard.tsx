import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api } from '@/api';
import { BillCard } from '@/components/BillCard';
import { ImportBanner } from '@/components/ImportBanner';
import { IMAGES, Logo, PhotoHeader } from '@/components/brand';
import { Card, Empty, ErrorBox, IconName, SectionTitle } from '@/components/ui';
import { fmtDuration, startOfTodayIST } from '@/format';

const todayLabel = () => new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
import { colors } from '@/theme';

function Tile({ icon, label, value, tint }: { icon: IconName; label: string; value: string | number; tint: string }) {
  return (
    <Card style={{ flexBasis: '47%', flexGrow: 1, marginBottom: 0 }}>
      <Ionicons name={icon} size={22} color={tint} />
      <Text style={{ fontSize: 28, fontWeight: '800', color: colors.text, marginTop: 6 }}>{value}</Text>
      <Text style={{ color: colors.muted }}>{label}</Text>
    </Card>
  );
}

export default function Dashboard() {
  const router = useRouter();
  const from = startOfTodayIST();
  const today = useQuery({ queryKey: ['bills', 'today', from], queryFn: () => api.listBills({ from }), refetchInterval: 60_000 });
  const active = useQuery({ queryKey: ['bills', 'active', undefined], queryFn: () => api.listBills({ active: true }), refetchInterval: 30_000 });

  const t = today.data?.data ?? [];
  const a = active.data?.data ?? [];
  const delivered = t.filter((b) => b.status === 'DELIVERED');
  const times = delivered.map((b) => b.totalMinutes).filter((m): m is number => m != null);
  const avg = times.length ? Math.round(times.reduce((x, y) => x + y, 0) / times.length) : null;
  const onRoad = a.filter((b) => b.status === 'LEFT');
  const waiting = a.filter((b) => b.status === 'CREATED');

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, maxWidth: 760, width: '100%', alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={today.isRefetching} onRefresh={() => { today.refetch(); active.refetch(); }} />}
    >
      <PhotoHeader
        source={IMAGES.mainShop}
        height={170}
        title="Anand Marble · Main branch"
        subtitle={`${todayLabel()} · ${delivered.length} of ${t.length} delivered`}
        right={<Logo size={52} />}
      />
      <ImportBanner />
      {today.error ? <ErrorBox message={(today.error as Error).message} onRetry={() => today.refetch()} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <Tile icon="receipt-outline" label="Delivery bills today" value={t.length} tint="#1D4ED8" />
        <Tile icon="hourglass-outline" label="Waiting for a driver" value={waiting.length} tint="#7C3AED" />
        <Tile icon="car-outline" label="On the way now" value={onRoad.length} tint="#C2410C" />
        <Tile icon="checkmark-circle-outline" label="Delivered today" value={delivered.length} tint={colors.ok} />
        <Tile icon="time-outline" label="Avg. billing → delivery" value={fmtDuration(avg)} tint={colors.primary} />
      </View>
      <SectionTitle>On the way</SectionTitle>
      {onRoad.length ? (
        onRoad.map((b) => <BillCard key={b.id} bill={b} onPress={() => router.push(`/bill/${b.id}`)} />)
      ) : (
        <Empty icon="car-outline" title="No loads on the road" />
      )}
      {waiting.length ? (
        <>
          <SectionTitle>Waiting for a driver</SectionTitle>
          {waiting.map((b) => <BillCard key={b.id} bill={b} onPress={() => router.push(`/bill/${b.id}`)} />)}
        </>
      ) : null}
    </ScrollView>
  );
}
