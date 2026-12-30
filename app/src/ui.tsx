import type { Status, TaskState } from '@butler/shared';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, font } from './theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
export const Icon = MaterialCommunityIcons;

export const stateText: Record<TaskState, string> = {
  starting: 'Starting',
  working: 'Working',
  needs_input: 'Needs you',
  idle: 'Done, ready for more',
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
  label: string; onPress: () => void; busy?: boolean; disabled?: boolean; kind?: 'primary' | 'brass' | 'quiet' | 'danger';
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
      <Text style={[styles.buttonText, kind === 'quiet' && { color: color.baize }, kind === 'brass' && { color: color.ink }]}>{label}</Text>
    </Pressable>
  );
}

export const ErrorText = ({ children }: { children: string | null }) =>
  children ? <Text style={styles.error} accessibilityLiveRegion="polite">{children}</Text> : null;

/** How long ago, in the words people use. */
export function ago(time: number, now = Date.now()): string {
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

const styles = StyleSheet.create({
  header: { backgroundColor: color.baize, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 16 },
  headerText: { flex: 1 },
  title: { fontFamily: font.sign, fontSize: 24, lineHeight: 29, color: color.white },
  subtitle: { fontFamily: font.regular, fontSize: 17, lineHeight: 22, color: color.baizeSoft, marginTop: 2 },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginLeft: -8 },
  pressed: { opacity: 0.65 },
  button: { minHeight: 50, borderRadius: 6, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: color.baize },
  brass: { backgroundColor: color.brass },
  quiet: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: color.baize },
  danger: { backgroundColor: color.danger },
  off: { opacity: 0.45 },
  buttonText: { fontFamily: font.bold, fontSize: 18, color: color.white },
  error: { fontFamily: font.medium, fontSize: 16, lineHeight: 21, color: color.danger },
});
