import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePathname, router } from 'expo-router';
import { BlurView } from 'expo-blur';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { CHROME } from '../theme/chrome';
import { useScale } from '../theme/layout';
import { FONT_MED, FONT_SEMI } from '../theme/fonts';

type IconName = 'home' | 'explore' | 'radio' | 'library' | 'search';

const TABS: { route: string; label: string; icon: IconName }[] = [
  { route: '/', label: 'Home', icon: 'home' },
  { route: '/explore', label: 'Explore', icon: 'explore' },
  { route: '/radio', label: 'Radio', icon: 'radio' },
  { route: '/library', label: 'Library', icon: 'library' },
  { route: '/search', label: 'Search', icon: 'search' },
];

/** SVG tab icons (outline style) — no text glyphs. */
function TabIcon({
  name,
  size,
  color,
  strokeWidth,
}: {
  name: IconName;
  size: number;
  color: string;
  strokeWidth: number;
}) {
  const p = { stroke: color, strokeWidth, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'home' && <Path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" {...p} />}
      {name === 'explore' && (
        <>
          <Circle cx="12" cy="12" r="9" {...p} />
          <Path d="M15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5z" {...p} />
        </>
      )}
      {name === 'radio' && (
        <>
          <Circle cx="12" cy="12" r="2" {...p} />
          <Path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2" {...p} />
        </>
      )}
      {name === 'library' && (
        <>
          <Rect x="3" y="4" width="5" height="16" rx="1" {...p} />
          <Rect x="10" y="4" width="5" height="16" rx="1" {...p} />
          <Path d="M17.5 5.2l3.8 1-3.5 12.9-3.8-1z" {...p} />
        </>
      )}
      {name === 'search' && (
        <>
          <Circle cx="11" cy="11" r="7" {...p} />
          <Path d="M20 20l-4-4" {...p} />
        </>
      )}
    </Svg>
  );
}

/** Floating pill tab bar with a translucent dark glass surface and an active oval fill. */
export function NavDock() {
  const pathname = usePathname();
  const k = useScale();
  return (
    <View
      style={[s.wrap, { bottom: CHROME.navBottom * k, left: CHROME.side * k, right: CHROME.side * k }]}
      pointerEvents="box-none"
    >
      <View
        testID="nav-dock"
        style={[
          s.dock,
          { height: CHROME.navHeight * k, maxWidth: 560 * k, borderRadius: CHROME.navRadius * k },
        ]}
      >
        <BlurView intensity={55} tint="dark" style={StyleSheet.absoluteFill} pointerEvents="none" />
        <View style={[StyleSheet.absoluteFill, s.dockTint]} pointerEvents="none" />
        <View style={[s.row, { padding: 6 * k }]}>
          {TABS.map((t) => {
            const active = pathname === t.route || (t.route === '/search' && pathname.startsWith('/search'));
            return (
              <Pressable
                key={t.route}
                testID={`nav-tab-${t.label.toLowerCase()}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t.label}
                hitSlop={4}
                onPress={() => router.push(t.route as never)}
                style={[s.tab, { borderRadius: 999 }, active && s.tabActive]}
              >
                <TabIcon
                  name={t.icon}
                  size={21 * k}
                  color={active ? '#FFFFFF' : '#8E8E93'}
                  strokeWidth={active ? 2.1 : 1.7}
                />
                <Text
                  style={{
                    fontFamily: active ? FONT_SEMI : FONT_MED,
                    fontSize: 10 * k,
                    color: active ? '#FFFFFF' : '#8E8E93',
                    marginTop: 2 * k,
                    letterSpacing: 0.1,
                  }}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', alignItems: 'center' },
  dock: {
    width: '100%',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(20,20,22,0.86)',
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  dockTint: { backgroundColor: 'rgba(20,20,22,0.84)' },
  row: { flex: 1, flexDirection: 'row' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: 'rgba(255,255,255,0.12)' },
});
