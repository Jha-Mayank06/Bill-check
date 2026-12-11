import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, Role } from '@/api';
import { Button, Card, ErrorBox, Field, Pill } from '@/components/ui';
import { colors } from '@/theme';

const PREFIX: Record<Role, string> = { DRIVER: 'DRV', CASHIER: 'CSH', ADMIN: 'ADM' };

function suggestId(role: Role, taken: string[]) {
  for (let n = 1; n < 1000; n++) {
    const id = `${PREFIX[role]}${String(n).padStart(3, '0')}`;
    if (!taken.includes(id)) return id;
  }
  return PREFIX[role];
}

function tempPassword() {
  const words = ['Tile', 'Marble', 'Stone', 'Slab', 'Granite'];
  return `${words[Math.floor(Math.random() * words.length)]}${Math.floor(1000 + Math.random() * 9000)}`;
}

export default function NewStaff() {
  const router = useRouter();
  const qc = useQueryClient();
  const users = useQuery({ queryKey: ['users'], queryFn: () => api.listUsers() });
  const taken = (users.data ?? []).map((u) => u.empId);
  const [role, setRole] = useState<Role>('DRIVER');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [empId, setEmpId] = useState<string | null>(null);
  const [pw] = useState(tempPassword);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ empId: string; name: string } | null>(null);

  const id = empId ?? suggestId(role, taken);

  const save = async () => {
    if (!name.trim()) return setError('Enter the name');
    setBusy(true);
    setError(null);
    try {
      const u = await api.createUser({ name: name.trim(), phone: phone.trim() || undefined, role, empId: id, tempPassword: pw });
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['drivers'] });
      setCreated({ empId: u.empId, name: u.name });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <ScrollView contentContainerStyle={{ padding: 16, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
        <Card style={{ borderColor: colors.ok, borderWidth: 2 }}>
          <Text style={{ fontSize: 20, fontWeight: '800', color: colors.ok, marginBottom: 10 }}>Account created</Text>
          <Text style={{ color: colors.text, marginBottom: 14 }}>Tell {created.name} these login details. They will set their own password on first login.</Text>
          <Text style={{ color: colors.muted }}>Emp ID</Text>
          <Text selectable style={{ fontSize: 24, fontWeight: '800', color: colors.text, marginBottom: 10 }}>{created.empId}</Text>
          <Text style={{ color: colors.muted }}>Temporary password</Text>
          <Text selectable style={{ fontSize: 24, fontWeight: '800', color: colors.text }}>{pw}</Text>
        </Card>
        <Button title="Done" onPress={() => router.back()} />
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, maxWidth: 560, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
      {error ? <ErrorBox message={error} /> : null}
      <Card>
        <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: 8 }}>Role</Text>
        <View style={{ flexDirection: 'row', marginBottom: 16 }}>
          {(['DRIVER', 'CASHIER', 'ADMIN'] as Role[]).map((r) => (
            <Pill key={r} label={r === 'DRIVER' ? 'Driver' : r === 'CASHIER' ? 'Cashier' : 'Admin'} active={role === r} onPress={() => { setRole(r); setEmpId(null); }} />
          ))}
        </View>
        <Field label="Name" value={name} onChangeText={setName} placeholder="Full name" />
        <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="10-digit mobile" />
        <Field label="Emp ID (login ID)" value={id} onChangeText={(t) => setEmpId(t.toUpperCase())} autoCapitalize="characters" hint="Suggested automatically. You can change it." />
        <Text style={{ color: colors.muted, marginBottom: 14 }}>
          A temporary password is made for them: <Text style={{ fontWeight: '800', color: colors.text }}>{pw}</Text>
        </Text>
        <Button title="Create account" icon="person-add" onPress={save} loading={busy} />
      </Card>
    </ScrollView>
  );
}
