import { ReactNode, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BillStatus } from '@/api';
import { STATUS_LABEL } from '@/format';
import { colors, statusColors } from '@/theme';

export type IconName = keyof typeof Ionicons.glyphMap;

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  if (onPress) {
    return (
      <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }, style]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[s.card, style]}>{children}</View>;
}

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

export function Button({
  title, onPress, variant = 'primary', icon, loading, disabled, big, style,
}: {
  title: string; onPress?: () => void; variant?: Variant; icon?: IconName; loading?: boolean;
  disabled?: boolean; big?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const v = {
    primary: { bg: colors.primary, fg: '#fff', border: colors.primary },
    secondary: { bg: '#fff', fg: colors.primary, border: colors.primary },
    danger: { bg: '#fff', fg: colors.danger, border: colors.danger },
    ghost: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
  }[variant];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={off ? undefined : onPress}
      style={({ pressed }) => [
        s.btn,
        big && s.btnBig,
        { backgroundColor: v.bg, borderColor: v.border, opacity: off ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={big ? 24 : 20} color={v.fg} />}
          <Text style={[s.btnText, big && { fontSize: 18 }, { color: v.fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor="#A8A29E" style={s.input} {...props} />
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

export function PasswordField(props: TextInputProps & { label: string }) {
  const [show, setShow] = useState(false);
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={s.label}>{props.label}</Text>
      <View>
        <TextInput placeholderTextColor="#A8A29E" style={[s.input, { paddingRight: 48 }]} secureTextEntry={!show} autoCapitalize="none" {...props} />
        <Pressable onPress={() => setShow(!show)} style={s.eye} accessibilityLabel={show ? 'Hide password' : 'Show password'}>
          <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.muted} />
        </Pressable>
      </View>
    </View>
  );
}

export function StatusChip({ status }: { status: BillStatus }) {
  const c = statusColors[status];
  return (
    <View style={[s.chip, { backgroundColor: c.bg }]}>
      <Text style={[s.chipText, { color: c.fg }]}>{STATUS_LABEL[status]}</Text>
    </View>
  );
}

export function Pill({ label, active, onPress, count }: { label: string; active?: boolean; onPress?: () => void; count?: number }) {
  return (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: !!active }} onPress={onPress} style={[s.pill, active && s.pillActive]}>
      <Text style={[s.pillText, active && { color: '#fff' }]}>
        {label}
        {count != null ? `  ${count}` : ''}
      </Text>
    </Pressable>
  );
}

export function InfoRow({ icon, label, value, onPress }: { icon: IconName; label: string; value: ReactNode; onPress?: () => void }) {
  const body = (
    <View style={s.infoRow}>
      <Ionicons name={icon} size={20} color={colors.muted} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>
        <Text style={s.infoLabel}>{label}</Text>
        {typeof value === 'string' ? <Text style={[s.infoValue, onPress && { color: colors.primary }]}>{value}</Text> : value}
      </View>
      {onPress ? <Ionicons name="chevron-forward" size={18} color={colors.muted} /> : null}
    </View>
  );
  return onPress ? <Pressable accessibilityRole="button" onPress={onPress}>{body}</Pressable> : body;
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={s.sectionRow}>
      <Text style={s.section}>{children}</Text>
      {right}
    </View>
  );
}

export function Empty({ icon = 'checkmark-done-outline', title, text }: { icon?: IconName; title: string; text?: string }) {
  return (
    <View style={s.empty}>
      <Ionicons name={icon} size={44} color="#A8A29E" />
      <Text style={s.emptyTitle}>{title}</Text>
      {text ? <Text style={s.emptyText}>{text}</Text> : null}
    </View>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={s.error}>
      <Ionicons name="alert-circle" size={20} color={colors.danger} />
      <Text style={{ flex: 1, color: colors.danger }}>{message}</Text>
      {onRetry ? <Button title="Retry" variant="ghost" onPress={onRetry} /> : null}
    </View>
  );
}

export function Loading() {
  return (
    <View style={{ padding: 40, alignItems: 'center' }}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

/** Confirm dialog, with an optional reason box. Works the same on phone and web. */
export function Dialog({
  visible, title, message, confirmText = 'Confirm', danger, reasonLabel, onCancel, onConfirm, busy, children,
}: {
  visible: boolean; title: string; message?: string; confirmText?: string; danger?: boolean;
  reasonLabel?: string; onCancel: () => void; onConfirm: (reason: string) => void; busy?: boolean; children?: ReactNode;
}) {
  const [reason, setReason] = useState('');
  const needReason = !!reasonLabel;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={s.backdrop}>
        <View style={s.dialog}>
          <Text style={s.dialogTitle}>{title}</Text>
          {message ? <Text style={s.dialogText}>{message}</Text> : null}
          {children ? <ScrollView style={{ maxHeight: 360 }}>{children}</ScrollView> : null}
          {needReason ? (
            <Field label={reasonLabel} value={reason} onChangeText={setReason} multiline style={[s.input, { minHeight: 70, textAlignVertical: 'top' }]} />
          ) : null}
          <View style={s.dialogButtons}>
            <Button title="Back" variant="ghost" onPress={() => { setReason(''); onCancel(); }} />
            {confirmText ? (
              <Button
                title={confirmText}
                variant={danger ? 'danger' : 'primary'}
                loading={busy}
                disabled={needReason && reason.trim().length < 3}
                onPress={() => { onConfirm(reason.trim()); setReason(''); }}
              />
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

export const s = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: 'rgba(231,229,228,0.9)', marginBottom: 12, boxShadow: '0 2px 10px rgba(28,25,23,0.07)' },
  btn: { minHeight: 48, borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnBig: { minHeight: 60, borderRadius: 14 },
  btnText: { fontSize: 16, fontWeight: '700' },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: 6 },
  hint: { fontSize: 13, color: colors.muted, marginTop: 4 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#D6D3D1', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: colors.text },
  eye: { position: 'absolute', right: 6, top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 8 },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, alignSelf: 'flex-start' },
  chipText: { fontSize: 13, fontWeight: '700' },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, marginRight: 8 },
  pillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillText: { fontSize: 14, fontWeight: '600', color: colors.text },
  infoRow: { flexDirection: 'row', gap: 12, paddingVertical: 10 },
  infoLabel: { fontSize: 13, color: colors.muted },
  infoValue: { fontSize: 16, color: colors.text, marginTop: 2 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, marginBottom: 8 },
  section: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  empty: { alignItems: 'center', padding: 40, gap: 8 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  emptyText: { fontSize: 14, color: colors.muted, textAlign: 'center' },
  error: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: colors.dangerSoft, padding: 12, borderRadius: 10, marginBottom: 12 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  dialog: { backgroundColor: '#fff', borderRadius: 16, padding: 20, maxWidth: 480, width: '100%', alignSelf: 'center' },
  dialogTitle: { fontSize: 19, fontWeight: '800', color: colors.text, marginBottom: 8 },
  dialogText: { fontSize: 15, color: colors.muted, marginBottom: 14, lineHeight: 21 },
  dialogButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 6 },
});
