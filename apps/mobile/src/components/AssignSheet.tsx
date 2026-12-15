import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api, AssignInput, Bill } from '@/api';
import { colors } from '@/theme';
import { Button, ErrorBox, Field, Loading, s } from './ui';

type Mode = 'own' | 'hired';

/**
 * Assign a bill: one of our drivers, or a hired / outside driver (name + phone, no account).
 * Drivers and vehicles are not fixed, so the vehicle is picked here for each trip;
 * it starts with the Vehicle No. typed in BUSY.
 */
export function AssignSheet({
  visible, bill, onAssign, onClose, busy, error,
}: { visible: boolean; bill: Bill; onAssign: (input: AssignInput) => void; onClose: () => void; busy?: boolean; error?: string | null }) {
  const q = useQuery({ queryKey: ['drivers'], queryFn: () => api.drivers(), enabled: visible });
  const [mode, setMode] = useState<Mode>('own');
  const [driverId, setDriverId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [rented, setRented] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setMode(bill.hiredDriver ? 'hired' : 'own');
    setDriverId(bill.driver?.id ?? null);
    setName(bill.hiredDriver?.name ?? '');
    setPhone(bill.hiredDriver?.phone?.replace(/^\+91/, '') ?? '');
    setVehicle(bill.vehicleNo);
    setRented(bill.vehicleHired);
  }, [visible, bill]);

  const ready = mode === 'own' ? !!driverId : name.trim().length >= 2 && phone.replace(/\D/g, '').length >= 10;
  const submit = () =>
    onAssign({
      ...(mode === 'own' ? { driverId: driverId! } : { hiredDriver: { name: name.trim(), phone: phone.trim() } }),
      vehicleNo: vehicle.trim() || undefined,
      vehicleHired: rented,
    });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={[s.dialog, { maxHeight: '92%' }]}>
          <Text style={s.dialogTitle}>{bill.driver || bill.hiredDriver ? 'Change driver' : 'Assign driver'}</Text>
          <ScrollView keyboardShouldPersistTaps="handled">
            {error ? <ErrorBox message={error} /> : null}
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
              <Seg label="Our driver" icon="people" on={mode === 'own'} onPress={() => setMode('own')} />
              <Seg label="Hired / outside" icon="person-add" on={mode === 'hired'} onPress={() => setMode('hired')} />
            </View>

            {mode === 'own' ? (
              <>
                {q.isLoading ? <Loading /> : null}
                {q.error ? <ErrorBox message={(q.error as Error).message} onRetry={() => q.refetch()} /> : null}
                {q.data?.map((d) => {
                  const on = d.id === driverId;
                  return (
                    <Pressable
                      key={d.id}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      onPress={() => setDriverId(d.id)}
                      style={{
                        flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, marginBottom: 8,
                        borderWidth: on ? 2 : 1, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primarySoft : '#fff',
                      }}
                    >
                      <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={colors.primary} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>{d.name}</Text>
                        <Text style={{ color: colors.muted }}>{d.empId}{d.id === bill.driver?.id ? ' · current driver' : ''}</Text>
                      </View>
                    </Pressable>
                  );
                })}
                {q.data && !q.data.length ? (
                  <Text style={{ color: colors.muted, marginBottom: 8 }}>No active drivers. Use "Hired / outside", or Admin can add drivers under Staff.</Text>
                ) : null}
              </>
            ) : (
              <>
                <Text style={{ color: colors.muted, marginBottom: 10 }}>
                  For a driver from outside who has no Bill Check account. The counter marks loading, and the driver gets a WhatsApp link to send the photo and signature.
                </Text>
                <Field label="Driver's name" value={name} onChangeText={setName} placeholder="e.g. Sonu (Raju Transport)" />
                <Field label="Driver's mobile" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="10-digit number" maxLength={14} />
              </>
            )}

            <View style={{ borderTopWidth: 1, borderTopColor: colors.border, marginTop: 6, paddingTop: 12 }}>
              <Field
                label="Vehicle no. for this trip"
                value={vehicle}
                onChangeText={(v) => setVehicle(v.toUpperCase())}
                autoCapitalize="characters"
                autoCorrect={false}
                hint={`From BUSY: ${bill.busyVehicleNo}. Change it if another vehicle goes.`}
              />
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: rented }}
                onPress={() => setRented(!rented)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}
              >
                <Ionicons name={rented ? 'checkbox' : 'square-outline'} size={24} color={colors.primary} />
                <Text style={{ fontSize: 15, color: colors.text }}>Rented vehicle (not ours)</Text>
              </Pressable>
            </View>
          </ScrollView>
          <View style={s.dialogButtons}>
            <Button title="Back" variant="ghost" onPress={onClose} />
            <Button title={mode === 'own' ? 'Assign' : 'Assign hired driver'} icon="checkmark" disabled={!ready} loading={busy} onPress={submit} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Seg({ label, icon, on, onPress }: { label: string; icon: 'people' | 'person-add'; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 10,
        borderWidth: 1.5, borderColor: colors.primary, backgroundColor: on ? colors.primary : '#fff',
      }}
    >
      <Ionicons name={icon} size={18} color={on ? '#fff' : colors.primary} />
      <Text style={{ fontWeight: '700', color: on ? '#fff' : colors.primary }}>{label}</Text>
    </Pressable>
  );
}
