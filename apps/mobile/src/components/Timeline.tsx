import { Text, View } from 'react-native';
import { Bill } from '@/api';
import { driverName, fmtDateTime } from '@/format';
import { colors } from '@/theme';

export function Timeline({ bill }: { bill: Bill }) {
  const steps: { label: string; at: string | null; who?: string | null }[] = [
    { label: 'Billed in BUSY', at: bill.billedAt, who: bill.salesman ? `Salesman ${bill.salesman}` : null },
    { label: 'Driver assigned', at: bill.assignedAt, who: driverName(bill) ? `${driverName(bill)} · ${bill.vehicleNo}${bill.assignedBy ? ` · by ${bill.assignedBy.name}` : ''}` : null },
    { label: 'Loaded', at: bill.loadedAt },
    { label: 'Left the shop', at: bill.leftAt },
    { label: 'Delivered', at: bill.deliveredAt },
  ];
  if (bill.status === 'CANCELLED') steps.push({ label: 'Cancelled', at: bill.cancelledAt, who: bill.cancelReason });
  return (
    <View>
      {steps.map((st, i) => {
        const done = !!st.at;
        const last = i === steps.length - 1;
        return (
          <View key={st.label} style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ alignItems: 'center', width: 18 }}>
              <View style={{ width: 14, height: 14, borderRadius: 7, marginTop: 3, backgroundColor: done ? colors.primary : '#fff', borderWidth: 2, borderColor: done ? colors.primary : '#D6D3D1' }} />
              {!last ? <View style={{ flex: 1, width: 2, backgroundColor: done ? colors.primary : '#E7E5E4', minHeight: 22 }} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: last ? 0 : 12 }}>
              <Text style={{ fontWeight: '700', color: done ? colors.text : '#A8A29E' }}>{st.label}</Text>
              <Text style={{ color: colors.muted, fontSize: 13 }}>{done ? fmtDateTime(st.at) : 'Pending'}</Text>
              {done && st.who ? <Text style={{ color: colors.muted, fontSize: 13 }}>{st.who}</Text> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}
