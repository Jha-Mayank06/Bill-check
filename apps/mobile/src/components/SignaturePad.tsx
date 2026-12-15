import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { GestureResponderEvent, Platform, Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';
import { LocalFile } from '@/api';
import { colors } from '@/theme';

export interface SignaturePadHandle {
  capture(): Promise<LocalFile | null>;
}

const HEIGHT = 200;

/** Customer signs with a finger. Exported as a PNG for upload. */
export const SignaturePad = forwardRef<SignaturePadHandle, { onChange?: (hasInk: boolean) => void }>(function SignaturePad(
  { onChange },
  ref,
) {
  const [paths, setPaths] = useState<string[]>([]);
  const current = useRef<string>('');
  const [live, setLive] = useState('');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const box = useRef<any>(null);
  const size = useRef({ w: 320, h: HEIGHT });

  const point = (e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    return `${Math.round(locationX)},${Math.round(locationY)}`;
  };

  useImperativeHandle(ref, () => ({
    async capture() {
      if (!paths.length || !box.current) return null;
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" width="${size.current.w}" height="${size.current.h}">` +
        `<rect width="100%" height="100%" fill="#fff"/>` +
        paths.map((d) => `<path d="${d}" stroke="#111" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`).join('') +
        `</svg>`;
      const previewUri = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
      try {
        const uri = await captureRef(box, { format: 'png', quality: 1, result: Platform.OS === 'web' ? 'data-uri' : 'tmpfile' });
        return { uri, previewUri };
      } catch {
        // Web preview without canvas support: keep the drawing for the demo.
        return { uri: previewUri, previewUri };
      }
    },
  }));

  const clear = () => {
    setPaths([]);
    setLive('');
    onChange?.(false);
  };

  return (
    <View>
      <View
        ref={box}
        collapsable={false}
        onLayout={(e) => (size.current = { w: Math.round(e.nativeEvent.layout.width), h: HEIGHT })}
        style={{ height: HEIGHT, backgroundColor: '#fff', borderRadius: 12, borderWidth: 1.5, borderColor: '#D6D3D1', borderStyle: 'dashed', overflow: 'hidden' }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => {
          current.current = `M${point(e)}`;
          setLive(current.current);
        }}
        onResponderMove={(e) => {
          current.current += ` L${point(e)}`;
          setLive(current.current);
        }}
        onResponderRelease={() => {
          if (current.current.includes('L')) {
            setPaths((p) => [...p, current.current]);
            onChange?.(true);
          }
          current.current = '';
          setLive('');
        }}
      >
        <Svg width="100%" height="100%" pointerEvents="none">
          {paths.map((d, i) => (
            <Path key={i} d={d} stroke="#111" strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          ))}
          {live ? <Path d={live} stroke="#111" strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
        </Svg>
        {!paths.length && !live ? (
          <Text pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', top: HEIGHT / 2 - 10, color: '#A8A29E' }}>
            Customer signs here
          </Text>
        ) : null}
      </View>
      <Pressable onPress={clear} style={{ alignSelf: 'flex-end', padding: 8 }}>
        <Text style={{ color: colors.primary, fontWeight: '700' }}>Clear</Text>
      </Pressable>
    </View>
  );
});
