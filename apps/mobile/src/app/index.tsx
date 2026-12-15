import { ActivityIndicator, View } from 'react-native';
import { colors } from '@/theme';

// The root layout sends each user to their home screen.
export default function Index() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}
