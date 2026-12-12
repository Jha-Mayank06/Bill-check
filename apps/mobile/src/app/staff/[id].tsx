import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api';
import { useMe } from '@/auth';
import { Button, Card, Dialog, ErrorBox, InfoRow, Loading } from '@/components/ui';
import { fmtPhone } from '@/format';
import { colors } from '@/theme';

export default function StaffDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const qc = useQueryClient();
  const users = useQuery({ queryKey: ['users'], queryFn: () => api.listUsers() });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | 'toggle' | 'reset'>(null);
  const [newPw, setNewPw] = useState<string | null>(null);

  const u = users.data?.find((x) => x.id === id);
  if (users.isLoading) return <Loading />;
  if (!u) return <ErrorBox message="Staff member not found" />;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['drivers'] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
      <Stack.Screen options={{ title: u.name }} />
      {error ? <ErrorBox message={error} /> : null}
      <Card>
        <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>{u.name}</Text>
        <Text style={{ color: u.isActive ? colors.ok : colors.danger, fontWeight: '700', marginTop: 4 }}>{u.isActive ? 'Active' : 'Deactivated'}</Text>
        <InfoRow icon="id-card-outline" label="Emp ID" value={u.empId} />
        <InfoRow icon="briefcase-outline" label="Role" value={u.role === 'DRIVER' ? 'Driver' : u.role === 'CASHIER' ? 'Cashier' : 'Admin'} />
        <InfoRow icon="call-outline" label="Phone" value={fmtPhone(u.phone) ?? '—'} />
        <InfoRow icon="key-outline" label="Password" value={u.mustChangePassword ? 'Temporary (not changed yet)' : 'Set by them'} />
      </Card>
      {newPw ? (
        <Card style={{ borderColor: colors.ok, borderWidth: 2 }}>
          <Text style={{ color: colors.text }}>New temporary password for {u.name}:</Text>
          <Text selectable style={{ fontSize: 24, fontWeight: '800', color: colors.text, marginTop: 6 }}>{newPw}</Text>
        </Card>
      ) : null}
      <Button title="Reset password" icon="refresh" variant="secondary" onPress={() => setConfirm('reset')} style={{ marginBottom: 10 }} />
      {u.id !== me.id ? (
        <Button
          title={u.isActive ? 'Deactivate account' : 'Activate account'}
          icon={u.isActive ? 'ban' : 'checkmark-circle'}
          variant={u.isActive ? 'danger' : 'primary'}
          onPress={() => setConfirm('toggle')}
        />
      ) : null}
      <Dialog
        visible={confirm === 'toggle'}
        title={u.isActive ? `Deactivate ${u.name}?` : `Activate ${u.name}?`}
        message={u.isActive ? 'They are logged out at once and cannot log in. Their past bills stay.' : 'They can log in again.'}
        confirmText={u.isActive ? 'Deactivate' : 'Activate'}
        danger={u.isActive}
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => run(() => api.updateUser(u.id, { isActive: !u.isActive }))}
      />
      <Dialog
        visible={confirm === 'reset'}
        title="Reset password?"
        message="A new temporary password is made. They must set their own on next login."
        confirmText="Reset"
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const pw = `Tile${Math.floor(1000 + Math.random() * 9000)}`;
          run(async () => {
            await api.resetPassword(u.id, pw);
            setNewPw(pw);
          });
        }}
      />
    </ScrollView>
  );
}
