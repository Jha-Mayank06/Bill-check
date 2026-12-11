import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { api } from '@/api';
import { useAuth } from '@/auth';
import { Button, Card, ErrorBox, PasswordField } from '@/components/ui';
import { colors } from '@/theme';

export default function ChangePassword() {
  const { user, setUser, logout } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async () => {
    setError(null);
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) return setError('Use at least 8 characters, with letters and a number');
    if (next !== again) return setError('The two new passwords do not match');
    setBusy(true);
    try {
      const u = await api.changePassword(current, next);
      setDone(true);
      setUser(u);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, maxWidth: 520, width: '100%', alignSelf: 'center' }}>
      <Card>
        <Text style={{ fontSize: 15, color: colors.muted, marginBottom: 16, lineHeight: 21 }}>
          {user?.mustChangePassword
            ? `Welcome ${user.name}. Your admin gave you a temporary password. Choose your own before you start.`
            : 'Choose a new password.'}
        </Text>
        {error ? <ErrorBox message={error} /> : null}
        {done ? <Text style={{ color: colors.ok, marginBottom: 12, fontWeight: '700' }}>Password changed.</Text> : null}
        <PasswordField label={user?.mustChangePassword ? 'Temporary password' : 'Current password'} value={current} onChangeText={setCurrent} />
        <PasswordField label="New password" value={next} onChangeText={setNext} />
        <PasswordField label="New password again" value={again} onChangeText={setAgain} onSubmitEditing={submit} />
        <Button title="Save password" onPress={submit} loading={busy} />
        {user?.mustChangePassword ? <Button title="Log out" variant="ghost" onPress={logout} style={{ marginTop: 8 }} /> : null}
      </Card>
    </ScrollView>
  );
}
