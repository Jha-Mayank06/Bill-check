import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Bill } from '@/api';
import { driverName, fmtMoney, itemsSummary, sinceText } from '@/format';
import { colors } from '@/theme';
import { Card, StatusChip } from './ui';

export function BillCard({ bill, onPress, showDriver = true }: { bill: Bill; onPress: () => void; showDriver?: boolean }) {
  return (
    <Card onPress={onPress}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }} numberOfLines={1}>
            {bill.partyName}
          </Text>
          <Text style={{ fontSize: 13, color: colors.muted, marginTop: 2 }}>
            {bill.billNo} · {sinceText(bill.billedAt)}
          </Text>
        </View>
        <StatusChip status={bill.status} />
      </View>
      {bill.address ? (
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}>
          <Ionicons name="location-outline" size={16} color={colors.muted} />
          <Text style={{ flex: 1, color: colors.text }} numberOfLines={1}>{bill.address}</Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
        <Ionicons name="cube-outline" size={16} color={colors.muted} />
        <Text style={{ flex: 1, color: colors.text }} numberOfLines={1}>{itemsSummary(bill.items)}</Text>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
        <Text style={{ color: colors.muted, fontSize: 13 }}>
          {showDriver ? (driverName(bill) ? `Driver: ${driverName(bill)} · ${bill.vehicleNo}` : 'No driver yet') : `Vehicle ${bill.vehicleNo}`}
        </Text>
        {bill.grandTotal != null ? <Text style={{ fontWeight: '700', color: colors.text }}>{fmtMoney(bill.grandTotal)}</Text> : null}
      </View>
    </Card>
  );
}
