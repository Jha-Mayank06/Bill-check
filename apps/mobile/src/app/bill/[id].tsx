import { useState } from 'react';
import { Linking, Platform, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api, Bill } from '@/api';
import { useMe } from '@/auth';
import { DriverPicker } from '@/components/DriverPicker';
import { StampCard } from '@/components/StampCard';
import { Timeline } from '@/components/Timeline';
import { Button, Card, Dialog, ErrorBox, InfoRow, Loading, SectionTitle, StatusChip } from '@/components/ui';
import { fmtMoney, fmtPhone } from '@/format';
import { colors } from '@/theme';

type Pending = null | 'left' | 'cancel' | 'close';

export default function BillDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const router = useRouter();
  const qc = useQueryClient();
  const [picker, setPicker] = useState(false);
  const [dialog, setDialog] = useState<Pending>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const q = useQuery({ queryKey: ['bill', id], queryFn: () => api.getBill(id), refetchInterval: 30_000 });

  const act = useMutation({
    mutationFn: (fn: () => Promise<Bill>) => fn(),
    onMutate: () => setActionError(null),
    onSuccess: (bill) => {
      qc.setQueryData(['bill', id], bill);
      qc.invalidateQueries({ queryKey: ['bills'] });
      setPicker(false);
      setDialog(null);
    },
    onError: (e) => {
      setActionError((e as Error).message);
      setDialog(null);
      setPicker(false);
      qc.invalidateQueries({ queryKey: ['bill', id] });
    },
  });

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) {
    return (
      <View style={{ padding: 16 }}>
        <ErrorBox message={(q.error as Error)?.message ?? 'Bill not found'} onRetry={() => q.refetch()} />
      </View>
    );
  }
  const b = q.data;
  const driver = me.role === 'DRIVER';
  const office = !driver;
  const open = b.status !== 'DELIVERED' && b.status !== 'CANCELLED';
  const canCancel = office && open && (me.role === 'ADMIN' ? true : b.status === 'CREATED' || b.status === 'ASSIGNED');
  const canAssign = office && ['CREATED', 'ASSIGNED', 'LOADED'].includes(b.status);
  const canClose = me.role === 'ADMIN' && ['ASSIGNED', 'LOADED', 'LEFT'].includes(b.status);
  const mapUrl = b.address
    ? Platform.select({
        android: `geo:0,0?q=${encodeURIComponent(b.address)}`,
        default: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.address)}`,
      })!
    : null;

  return (
    <>
      <Stack.Screen options={{ title: b.billNo }} />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40, maxWidth: 760, width: '100%', alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} />}
      >
        {actionError ? <ErrorBox message={actionError} /> : null}

        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text, flex: 1 }}>{b.partyName}</Text>
            <StatusChip status={b.status} />
          </View>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            {b.billNo} · {b.uniqueCode}
          </Text>
          {b.partyPhone ? (
            <InfoRow icon="call-outline" label="Customer phone (tap to call)" value={fmtPhone(b.partyPhone)!} onPress={() => Linking.openURL(`tel:${b.partyPhone}`)} />
          ) : (
            <InfoRow icon="call-outline" label="Customer phone" value="Not in BUSY" />
          )}
          <InfoRow icon="location-outline" label={mapUrl ? 'Address (tap for map)' : 'Address'} value={b.address ?? '—'} onPress={mapUrl ? () => Linking.openURL(mapUrl) : undefined} />
          <InfoRow icon="bus-outline" label="Vehicle" value={b.vehicleNo} />
          {office ? <InfoRow icon="person-outline" label="Driver" value={b.driver ? `${b.driver.name} (${b.driver.empId})` : 'Not assigned yet'} /> : null}
          {b.grandTotal != null ? <InfoRow icon="cash-outline" label="Bill amount" value={fmtMoney(b.grandTotal)} /> : null}
        </Card>

        {/* ---- the one next step ---- */}
        {driver && b.status === 'ASSIGNED' ? (
          <Button big icon="cube" title="Goods loaded on vehicle" loading={act.isPending} onPress={() => act.mutate(() => api.loaded(b.id))} style={{ marginBottom: 12 }} />
        ) : null}
        {driver && b.status === 'LOADED' ? (
          <Button big icon="navigate" title="Leaving for delivery" onPress={() => setDialog('left')} style={{ marginBottom: 12 }} />
        ) : null}
        {driver && b.status === 'LEFT' ? (
          <Button big icon="camera" title="Deliver: photo + signature" onPress={() => router.push(`/deliver/${b.id}`)} style={{ marginBottom: 12 }} />
        ) : null}
        {canAssign ? (
          <Button
            big={b.status === 'CREATED'}
            icon="car"
            variant={b.status === 'CREATED' ? 'primary' : 'secondary'}
            title={b.driver ? 'Change driver' : 'Assign driver'}
            onPress={() => setPicker(true)}
            style={{ marginBottom: 12 }}
          />
        ) : null}

        {b.status === 'DELIVERED' ? <StampCard bill={b} /> : null}

        <SectionTitle>Items</SectionTitle>
        <Card>
          {b.items.length ? (
            b.items.map((it, i) => (
              <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: i < b.items.length - 1 ? 1 : 0, borderBottomColor: '#F5F5F4' }}>
                <Text style={{ flex: 1, color: colors.text }}>{it.name}</Text>
                <Text style={{ fontWeight: '700', color: colors.text }}>
                  {it.qty} {it.unit ?? ''}
                </Text>
              </View>
            ))
          ) : (
            <Text style={{ color: colors.muted }}>No item lines came from BUSY.</Text>
          )}
        </Card>

        {b.status !== 'DELIVERED' ? (
          <>
            <SectionTitle>Progress</SectionTitle>
            <Card>
              <Timeline bill={b} />
            </Card>
          </>
        ) : null}

        {canClose ? (
          <Button variant="secondary" icon="document-text-outline" title="Close without proof" onPress={() => setDialog('close')} style={{ marginBottom: 10 }} />
        ) : null}
        {canCancel ? <Button variant="danger" icon="close-circle-outline" title="Cancel this bill" onPress={() => setDialog('cancel')} /> : null}
        {b.status === 'CANCELLED' ? (
          <Card style={{ backgroundColor: '#F5F5F4' }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Ionicons name="close-circle" size={20} color={colors.muted} />
              <Text style={{ flex: 1, color: colors.text }}>Cancelled: {b.cancelReason}</Text>
            </View>
          </Card>
        ) : null}
      </ScrollView>

      <DriverPicker
        visible={picker}
        currentDriverId={b.driver?.id}
        busy={act.isPending}
        onClose={() => setPicker(false)}
        onPick={(driverId) => act.mutate(() => api.assign(b.id, driverId))}
      />
      <Dialog
        visible={dialog === 'left'}
        title="Leaving now?"
        message="Travel time starts counting now."
        confirmText="Yes, leaving"
        busy={act.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => act.mutate(() => api.left(b.id))}
      />
      <Dialog
        visible={dialog === 'cancel'}
        title="Cancel this bill?"
        message="It will be removed from the delivery list. This can't be undone."
        reasonLabel="Reason"
        confirmText="Cancel bill"
        danger
        busy={act.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={(reason) => act.mutate(() => api.cancel(b.id, reason))}
      />
      <Dialog
        visible={dialog === 'close'}
        title="Close without proof?"
        message="Use this only when the driver can't take a photo and signature, for example if the phone died. It is marked as closed without proof."
        reasonLabel="What happened?"
        confirmText="Close as delivered"
        busy={act.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={(reason) => act.mutate(() => api.closeWithoutProof(b.id, reason))}
      />
    </>
  );
}
