import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef } from 'react';
import RawMaskedView from '@react-native-masked-view/masked-view';

// newer RN types vs masked-view class typing mismatch — cast once
const MaskedView = RawMaskedView as unknown as React.ComponentType<{
  style?: StyleProp<ViewStyle>;
  maskElement: React.ReactNode;
  children?: React.ReactNode;
}>;

/**
 * Gradient mask — the foggy bottom fade. Visible 0–55%, half at 65%, gone at 75%.
 * Native: MaskedView + LinearGradient. Web: CSS mask-image on the host node.
 */
const CSS_MASK =
  'linear-gradient(to bottom, #000 0%, #000 55%, rgba(0,0,0,0.5) 65%, transparent 75%)';

/** Artwork fade: fully visible to 45%, invisible at 85%. */
const ARTWORK_CSS_MASK = 'linear-gradient(to bottom, #000 0%, #000 45%, transparent 85%)';
const ARTWORK_COLORS = ['#000', '#000', 'transparent'] as const;
const ARTWORK_LOCATIONS = [0, 0.45, 0.85] as const;
const DEFAULT_COLORS = ['#000', '#000', 'rgba(0,0,0,0.5)', 'transparent'] as const;
const DEFAULT_LOCATIONS = [0, 0.55, 0.65, 0.75] as const;

const FILL: ViewStyle = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 };

export function MaskFade({
  children,
  style,
  artwork = false,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  artwork?: boolean;
}) {
  const ref = useRef<any>(null);
  const css = artwork ? ARTWORK_CSS_MASK : CSS_MASK;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const el: HTMLElement | null = ref.current;
    if (el && el.style) {
      el.style.setProperty('-webkit-mask-image', css);
      el.style.setProperty('mask-image', css);
    }
  }, [css]);

  if (Platform.OS === 'web') {
    return (
      <View ref={ref} style={style} pointerEvents="none">
        {children}
      </View>
    );
  }

  return (
    <MaskedView
      style={style}
      maskElement={
        <LinearGradient
          colors={artwork ? [...ARTWORK_COLORS] : [...DEFAULT_COLORS]}
          locations={artwork ? [...ARTWORK_LOCATIONS] : [...DEFAULT_LOCATIONS]}
          style={{ flex: 1 }}
        />
      }
    >
      {children}
    </MaskedView>
  );
}
