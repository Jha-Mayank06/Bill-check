import { ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { DEMO_MODE } from '@/api';
import { useMe, useAuth } from '@/auth';
import { Button, Card, InfoRow } from '@/components/ui';
import { fmtPhone } from '@/format';
import { colors } from '@/theme';

const ROLE: Record<string, string> = { ADMIN: 'Owner / Admin', CASHIER: 'Cashier', DRIVER: 'Driver' };

export function ProfileScreen() {
  const me = useMe();
  const { logout } = useAuth();
  const router = useRouter();
  return (
    <ScrollView contentContainerStyle={{ padding: 16, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
      <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 28, fontWeight: '800', color: colors.primary }}>{me.name.slice(0, 1)}</Text>
        </View>
        <Text style={{ fontSize: 20, fontWeight: '800', marginTop: 10, color: colors.text }}>{me.name}</Text>
        <Text style={{ color: colors.muted }}>{ROLE[me.role]}</Text>
      </Card>
      <Card>
        <InfoRow icon="id-card-outline" label="Emp ID" value={me.empId} />
        <InfoRow icon="call-outline" label="Phone" value={fmtPhone(me.phone) ?? '—'} />
      </Card>
      <Button title="Change password" variant="secondary" icon="key-outline" onPress={() => router.push('/change-password')} />
      <Button title="Log out" variant="danger" icon="log-out-outline" onPress={logout} style={{ marginTop: 12 }} />
      {DEMO_MODE ? <Text style={{ textAlign: 'center', color: colors.muted, marginTop: 20 }}>Demo mode · sample data</Text> : null}
    </ScrollView>
  );
}
