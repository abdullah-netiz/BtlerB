import type { Status, TaskState } from '@butler/shared';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, font } from './theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
export const Icon = MaterialCommunityIcons;

export const stateText: Record<TaskState, string> = {
  starting: 'Starting',
  working: 'Working',
  needs_input: 'Needs you',
  idle: 'Finished, ready for more',
  exited: 'Ended',
  stopped: 'Stopped',
};

export const statusText: Record<Status, string> = {
  connecting: 'Connecting',
  online: 'Connected',
  'computer-offline': 'Your computer is offline. Is it awake, with Butler running?',
  'relay-offline': 'Cannot reach the relay. Check your internet connection.',
  rejected: 'This phone was removed from your computer. Pair it again.',
};

export const folderName = (path: string) => path.split('/').filter(Boolean).pop() ?? '/';

export function Header({ title, subtitle, onBack, right }: { title: string; subtitle?: string; onBack?: () => void; right?: ReactNode }) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: top + 12 }]}>
      {onBack && <IconButton icon="arrow-left" label="Back" onPress={onBack} />}
      <View style={styles.headerText}>
        <Text style={styles.title} numberOfLines={onBack ? 2 : 1} accessibilityRole="header">{title}</Text>
        {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
      </View>
      {right}
    </View>
  );
}

export function IconButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
      <Icon name={icon} size={26} color={color.white} />
    </Pressable>
  );
}

export function Button({ label, onPress, busy, disabled, kind = 'primary' }: {
  label: string; onPress: () => void; busy?: boolean; disabled?: boolean; kind?: 'primary' | 'quiet' | 'danger';
}) {
  const off = busy || disabled;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      style={({ pressed }) => [styles.button, styles[kind], pressed && styles.pressed, off && styles.off]}
    >
      <Text style={[styles.buttonText, kind === 'quiet' && { color: color.baize }]}>{label}</Text>
    </Pressable>
  );
}

export const ErrorText = ({ children }: { children: string | null }) =>
  children ? <Text style={styles.error} accessibilityLiveRegion="polite">{children}</Text> : null;

/** Swings a few times when a task starts to need the user, then hangs still. */
export function Bell({ ringing }: { ringing: boolean }) {
  const swing = useRef(new Animated.Value(0)).current;
  const [still, setStill] = useState(true);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill, () => {});
  }, []);
  useEffect(() => {
    if (!ringing || still) return;
    const to = (toValue: number, duration: number) =>
      Animated.timing(swing, { toValue, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: Platform.OS !== 'web' });
    const ring = Animated.sequence([to(1, 90), to(-1, 180), to(0.8, 170), to(-0.6, 160), to(0.35, 150), to(-0.15, 140), to(0, 120)]);
    ring.start();
    return () => {
      ring.stop();
      swing.setValue(0);
    };
  }, [ringing, still, swing]);
  const rotate = swing.interpolate({ inputRange: [-1, 1], outputRange: ['-24deg', '24deg'] });
  return (
    <Animated.View style={{ transform: [{ rotate }], transformOrigin: 'top' }}>
      <Icon name={ringing ? 'bell' : 'bell-outline'} size={30} color={ringing ? color.brass : color.baizeSoft} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: color.baize, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 16 },
  headerText: { flex: 1 },
  title: { fontFamily: font.bold, fontSize: 25, lineHeight: 29, color: color.white },
  subtitle: { fontFamily: font.regular, fontSize: 17, lineHeight: 22, color: color.baizeSoft, marginTop: 2 },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginLeft: -8 },
  pressed: { opacity: 0.65 },
  button: { minHeight: 50, borderRadius: 6, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: color.baize },
  quiet: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: color.baize },
  danger: { backgroundColor: color.danger },
  off: { opacity: 0.45 },
  buttonText: { fontFamily: font.bold, fontSize: 18, color: color.white },
  error: { fontFamily: font.medium, fontSize: 16, lineHeight: 21, color: color.danger },
});
