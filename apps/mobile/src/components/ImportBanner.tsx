import { Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api } from '@/api';
import { colors } from '@/theme';

/** Tells staff whether bills are still arriving from BUSY on the main PC. */
export function ImportBanner() {
  const q = useQuery({ queryKey: ['import-status'], queryFn: () => api.importStatus(), refetchInterval: 60_000 });
  if (!q.data) return null;
  const { stale, minutesAgo, lastImportAt } = q.data;
  const text = !lastImportAt
    ? 'No bills received from BUSY yet. Check the main PC.'
    : stale
      ? `No update from BUSY for ${minutesAgo} min. Check the main PC and its internet.`
      : `Bills up to date with BUSY · checked ${minutesAgo === 0 ? 'just now' : `${minutesAgo} min ago`}`;
  const bad = stale || !lastImportAt;
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', padding: 10, borderRadius: 10, marginBottom: 12, backgroundColor: bad ? colors.dangerSoft : colors.okSoft }}>
      <Ionicons name={bad ? 'warning' : 'sync-circle'} size={18} color={bad ? colors.danger : colors.ok} />
      <Text style={{ flex: 1, fontSize: 13, color: bad ? colors.danger : colors.ok, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}
