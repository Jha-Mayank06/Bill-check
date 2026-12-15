import { Image, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, Bill } from '@/api';
import { driverName, fmtDateTime, fmtDuration } from '@/format';
import { colors } from '@/theme';

/** The locked summary of a delivered bill. */
export function StampCard({ bill }: { bill: Bill }) {
  const rows: [string, string][] = [
    ['Bill no.', bill.billNo],
    ['Bill Check ID', bill.uniqueCode],
    ['Billed', fmtDateTime(bill.billedAt)],
    ['Driver assigned', fmtDateTime(bill.assignedAt)],
    ['Loaded', fmtDateTime(bill.loadedAt)],
    ['Left', fmtDateTime(bill.leftAt)],
    ['Delivered', fmtDateTime(bill.deliveredAt)],
    ['Total time', fmtDuration(bill.totalMinutes)],
    ['Travel time', fmtDuration(bill.travelMinutes)],
    ['Assigned by', bill.assignedBy?.name ?? '—'],
    ['Driver', driverName(bill) ?? '—'],
    ['Vehicle', bill.vehicleNo],
  ];
  const noProof = !bill.proof;
  return (
    <View style={{ borderWidth: 2, borderColor: noProof ? colors.warn : colors.ok, borderRadius: 16, padding: 16, backgroundColor: '#fff', marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <Ionicons name={noProof ? 'alert-circle' : 'shield-checkmark'} size={26} color={noProof ? colors.warn : colors.ok} />
        <Text style={{ fontSize: 18, fontWeight: '800', color: noProof ? colors.warn : colors.ok, flex: 1 }}>
          {noProof ? 'Closed without proof' : 'Delivered · photo + signature'}
        </Text>
      </View>
      {bill.closedWithoutProofReason ? <Text style={{ color: colors.warn, marginBottom: 10 }}>Reason: {bill.closedWithoutProofReason}</Text> : null}
      {rows.map(([k, v]) => (
        <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: '#F5F5F4' }}>
          <Text style={{ color: colors.muted }}>{k}</Text>
          <Text style={{ color: colors.text, fontWeight: '600', flexShrink: 1, textAlign: 'right' }}>{v}</Text>
        </View>
      ))}
      {bill.proof ? (
        <View style={{ marginTop: 14, gap: 10 }}>
          <Text style={{ fontWeight: '700', color: colors.text }}>Delivery photo</Text>
          <Image source={api.proofSource(bill.proof.photoUrl)} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 10, backgroundColor: '#E7E5E4' }} resizeMode="cover" />
          <Text style={{ fontWeight: '700', color: colors.text }}>
            Customer signature{bill.proof.receivedByName ? ` · ${bill.proof.receivedByName}` : ''}
          </Text>
          <Image source={api.proofSource(bill.proof.signatureUrl)} style={{ width: '100%', aspectRatio: 5 / 2, borderRadius: 10, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border }} resizeMode="contain" />
        </View>
      ) : null}
    </View>
  );
}
