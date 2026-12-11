import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api } from '@/api';
import { colors } from '@/theme';
import { Button, ErrorBox, Loading, s } from './ui';

export function DriverPicker({
  visible, currentDriverId, onPick, onClose, busy,
}: { visible: boolean; currentDriverId?: string | null; onPick: (id: string) => void; onClose: () => void; busy?: boolean }) {
  const q = useQuery({ queryKey: ['drivers'], queryFn: () => api.drivers(), enabled: visible });
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.dialog}>
          <Text style={s.dialogTitle}>Choose a driver</Text>
          {q.isLoading || busy ? <Loading /> : null}
          {q.error ? <ErrorBox message={(q.error as Error).message} onRetry={() => q.refetch()} /> : null}
          <ScrollView style={{ maxHeight: 380 }}>
            {!busy &&
              q.data?.map((d) => {
                const cur = d.id === currentDriverId;
                return (
                  <Pressable
                    key={d.id}
                    accessibilityRole="button"
                    disabled={cur}
                    onPress={() => onPick(d.id)}
                    style={({ pressed }) => ({
                      flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, marginBottom: 8,
                      borderWidth: 1, borderColor: cur ? colors.primary : colors.border, backgroundColor: pressed ? colors.primarySoft : '#fff',
                    })}
                  >
                    <Ionicons name="car-outline" size={24} color={colors.primary} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>{d.name}</Text>
                      <Text style={{ color: colors.muted }}>{d.empId}{cur ? ' · current driver' : ''}</Text>
                    </View>
                  </Pressable>
                );
              })}
            {q.data && !q.data.length ? <Text style={{ color: colors.muted }}>No active drivers. Admin can add them under Staff.</Text> : null}
          </ScrollView>
          <View style={s.dialogButtons}>
            <Button title="Close" variant="ghost" onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
