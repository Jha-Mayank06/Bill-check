import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DEMO_MODE } from '@/api';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '@/api/demo';
import { useAuth } from '@/auth';
import { Button, ErrorBox, Field, PasswordField } from '@/components/ui';
import { colors } from '@/theme';

export default function Login() {
  const { login } = useAuth();
  const [empId, setEmpId] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (id = empId, pw = password) => {
    if (!id.trim() || !pw) return setError('Enter your Emp ID and password');
    setBusy(true);
    setError(null);
    try {
      await login(id, pw);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.primary }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: 'center', marginBottom: 28 }}>
            <View style={{ width: 76, height: 76, borderRadius: 22, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 30, fontWeight: '900', color: colors.primary }}>AM</Text>
            </View>
            <Text style={{ color: '#fff', fontSize: 28, fontWeight: '800', marginTop: 14 }}>Bill Check</Text>
            <Text style={{ color: '#CCFBF1', fontSize: 15, marginTop: 4 }}>Anand Marbles · delivery tracking</Text>
          </View>

          <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 20, maxWidth: 440, width: '100%', alignSelf: 'center' }}>
            {error ? <ErrorBox message={error} /> : null}
            <Field label="Emp ID" value={empId} onChangeText={setEmpId} autoCapitalize="characters" autoCorrect={false} placeholder="e.g. DRV001" />
            <PasswordField label="Password" value={password} onChangeText={setPassword} onSubmitEditing={() => submit()} />
            <Button title="Log in" big onPress={() => submit()} loading={busy} />
            <Text style={{ textAlign: 'center', color: colors.muted, marginTop: 14 }}>No account? Ask your admin.</Text>
          </View>

          {DEMO_MODE ? (
            <View style={{ maxWidth: 440, width: '100%', alignSelf: 'center', marginTop: 18 }}>
              <Text style={{ color: '#CCFBF1', textAlign: 'center', marginBottom: 10 }}>Demo mode · sample data, nothing is saved. Tap a role to try it:</Text>
              <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                {DEMO_ACCOUNTS.map((a) => (
                  <Pressable
                    key={a.empId}
                    accessibilityRole="button"
                    onPress={() => { setEmpId(a.empId); setPassword(DEMO_PASSWORD); submit(a.empId, DEMO_PASSWORD); }}
                    style={({ pressed }) => ({ backgroundColor: pressed ? '#134E4A' : '#115E59', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: '#5EEAD4' })}
                  >
                    <Text style={{ color: '#fff', fontWeight: '700' }}>{a.label}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={{ color: '#CCFBF1', textAlign: 'center', marginTop: 10, fontSize: 13 }}>
                Or type ADM001, CSH001 or DRV001 with password {DEMO_PASSWORD}. Log out from the Me tab to switch.
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
