import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DEMO_MODE } from '@/api';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '@/api/demo';
import { useAuth } from '@/auth';
import { IMAGES, Logo } from '@/components/brand';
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

  const { width, height } = useWindowDimensions();
  const heroH = Math.round(Math.min(width / SHOP_RATIO, height * 0.42));

  return (
    <View style={{ flex: 1, backgroundColor: colors.primaryDark }}>
    <SafeAreaView style={{ flex: 1 }} edges={['bottom', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
          {/* The real showroom photo, shown whole on a phone and fading into brand blue. */}
          <View style={{ height: heroH }}>
            <Image source={IMAGES.loginShop} style={{ width: '100%', height: heroH }} resizeMode="cover" accessibilityLabel="Anand Marble showroom" />
            {FADE.map((o, i) => (
              <View key={i} style={{ position: 'absolute', left: 0, right: 0, bottom: (FADE.length - 1 - i) * 4, height: 4, backgroundColor: `rgba(22,46,115,${o})` }} />
            ))}
          </View>
          <View style={{ alignItems: 'center', marginTop: -56, marginBottom: 22, paddingHorizontal: 24 }}>
            <Logo size={96} />
            <Text style={shadow({ color: '#fff', fontSize: 30, fontWeight: '800', marginTop: 12 })}>Bill Check</Text>
            <Text style={shadow({ color: '#fff', fontSize: 15, marginTop: 4, opacity: 0.92 })}>Anand Marble · delivery tracking</Text>
          </View>
          <View style={{ paddingHorizontal: 24 }}>
          <View style={{ backgroundColor: 'rgba(255,255,255,0.96)', borderRadius: 20, padding: 20, borderTopWidth: 4, borderTopColor: colors.accent, maxWidth: 440, width: '100%', alignSelf: 'center' }}>
            {error ? <ErrorBox message={error} /> : null}
            <Field label="Emp ID" value={empId} onChangeText={setEmpId} autoCapitalize="characters" autoCorrect={false} placeholder="e.g. DRV001" />
            <PasswordField label="Password" value={password} onChangeText={setPassword} onSubmitEditing={() => submit()} />
            <Button title="Log in" big onPress={() => submit()} loading={busy} />
            <Text style={{ textAlign: 'center', color: colors.muted, marginTop: 14 }}>No account? Ask your admin.</Text>
          </View>

          {DEMO_MODE ? (
            <View style={{ maxWidth: 440, width: '100%', alignSelf: 'center', marginTop: 18 }}>
              <Text style={{ color: '#fff', textAlign: 'center', marginBottom: 10 }}>Demo mode · sample data, nothing is saved. Tap a role to try it:</Text>
              <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                {DEMO_ACCOUNTS.map((a) => (
                  <Pressable
                    key={a.empId}
                    accessibilityRole="button"
                    onPress={() => { setEmpId(a.empId); setPassword(DEMO_PASSWORD); submit(a.empId, DEMO_PASSWORD); }}
                    style={({ pressed }) => ({ backgroundColor: pressed ? colors.primaryDark : 'rgba(31,63,154,0.85)', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)' })}
                  >
                    <Text style={{ color: '#fff', fontWeight: '700' }}>{a.label}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={{ color: '#fff', textAlign: 'center', marginTop: 10, fontSize: 13 }}>
                Or type ADM001, CSH001 or DRV001 with password {DEMO_PASSWORD}. Log out from the Me tab to switch.
              </Text>
            </View>
          ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
    </View>
  );
}

// Photo is 447×288; the fade blends its bottom edge into the blue.
const SHOP_RATIO = 447 / 288;
const FADE = Array.from({ length: 16 }, (_, i) => +((i + 1) / 16).toFixed(3));

const shadow = (style: object) => ({ ...style, textShadowColor: 'rgba(0,0,0,0.5)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 });
