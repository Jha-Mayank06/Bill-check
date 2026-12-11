import { ReactNode } from 'react';
import { Image, ImageBackground, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme';

// Shop photos, cropped and compressed (originals are kept with the project's brand files).
export const IMAGES = {
  logo: require('../../assets/brand/logo.jpg'),
  loginShop: require('../../assets/brand/login-shop.jpg'), // real photo of the Jhanjharpur Kajaria Galaxy showroom
  mainShop: require('../../assets/brand/main-shop.jpg'),
  facade: require('../../assets/brand/facade.jpg'),
  showroom: require('../../assets/brand/showroom-bg.jpg'),
};

// Web needs the photo stretched explicitly; on phones this is the default.
export const FILL = { width: '100%', height: '100%' } as const;

/** The Anand Marble badge on a white tile. */
export function Logo({ size = 84 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.24, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(255,255,255,0.7)' }}>
      <Image source={IMAGES.logo} style={{ width: size * 0.92, height: size * 0.88 }} resizeMode="contain" accessibilityLabel="Anand Marble logo" />
    </View>
  );
}

/** A faint showroom photo behind every work screen, washed with stone white. */
export function Backdrop({ children }: { children: ReactNode }) {
  return (
    <ImageBackground source={IMAGES.showroom} style={{ flex: 1, backgroundColor: colors.bg }} imageStyle={FILL} resizeMode="cover">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(245,245,244,0.84)' }]} pointerEvents="none" />
      {children}
    </ImageBackground>
  );
}

/** For a navigator's screenLayout: each screen gets its own opaque backdrop, so screens never show through each other. */
export const withBackdrop = ({ children }: { children: ReactNode }) => <Backdrop>{children}</Backdrop>;

/** A rounded photo banner with a title over a dark fade. */
export function PhotoHeader({ source, title, subtitle, right, height = 150 }: { source: number; title: string; subtitle?: string; right?: ReactNode; height?: number }) {
  return (
    <ImageBackground source={source} style={{ height, borderRadius: 16, overflow: 'hidden', marginBottom: 14, justifyContent: 'flex-end' }} imageStyle={[FILL, { borderRadius: 16 }]} resizeMode="cover">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(22,46,115,0.12)' }]} />
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '50%', backgroundColor: 'rgba(10,20,50,0.5)' }} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', padding: 14, gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#fff', fontSize: 21, fontWeight: '800' }}>{title}</Text>
          {subtitle ? <Text style={{ color: 'rgba(255,255,255,0.88)', fontSize: 14, marginTop: 2 }}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 4, backgroundColor: colors.accent }} />
    </ImageBackground>
  );
}
