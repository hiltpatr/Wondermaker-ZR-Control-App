import React, { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleProp,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TextInputProps,
  TextProps,
  View,
  ViewStyle,
} from 'react-native';

export const c = {
  bg: '#0d1117',
  card: '#161b22',
  raised: '#1f2630',
  border: '#2a323d',
  text: '#e6edf3',
  dim: '#8b949e',
  accent: '#4cc2ff',
  good: '#3fb950',
  warn: '#d29922',
  bad: '#f85149',
};

export function Screen({
  children,
  onRefresh,
  refreshing,
  scroll = true,
}: {
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  scroll?: boolean;
}) {
  if (!scroll) return <View style={[s.screen, { padding: 12 }]}>{children}</View>;
  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 48 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.accent} /> : undefined}
    >
      {children}
    </ScrollView>
  );
}

export function Card({ title, right, children, style }: { title?: string; right?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.card, style]}>
      {(title || right) && (
        <View style={s.cardHead}>
          <Text style={s.cardTitle}>{title}</Text>
          {right}
        </View>
      )}
      {children}
    </View>
  );
}

export function Btn({
  label,
  onPress,
  kind = 'default',
  disabled,
  busy,
  small,
  style,
}: {
  label: string;
  onPress?: () => void;
  kind?: 'default' | 'primary' | 'danger' | 'ghost';
  disabled?: boolean;
  busy?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const bg = kind === 'primary' ? c.accent : kind === 'danger' ? c.bad : kind === 'ghost' ? 'transparent' : c.raised;
  const fg = kind === 'primary' ? '#06121a' : kind === 'danger' ? '#fff' : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        small && { paddingVertical: 7, paddingHorizontal: 12 },
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.7 : 1, borderColor: kind === 'ghost' ? c.border : bg },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }, small && { fontSize: 13 }]}>{label}</Text>}
    </Pressable>
  );
}

export function Chip({ label, active, onPress, color }: { label: string; active?: boolean; onPress?: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, active && { borderColor: c.accent, backgroundColor: '#12303f' }]}>
      {color ? <View style={[s.dot, { backgroundColor: color }]} /> : null}
      <Text style={{ color: active ? c.accent : c.text, fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

export function Pill({ label, tone = 'dim' }: { label: string; tone?: 'dim' | 'good' | 'warn' | 'bad' | 'accent' }) {
  const col = tone === 'dim' ? c.dim : c[tone];
  return (
    <View style={[s.pill, { borderColor: col }]}>
      <Text style={{ color: col, fontSize: 12, fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

export function Bar({ value, color = c.accent }: { value: number; color?: string }) {
  return (
    <View style={s.barTrack}>
      <View style={[s.barFill, { width: `${Math.max(0, Math.min(1, value)) * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

export function Field({ label, hint, ...rest }: { label: string; hint?: string } & TextInputProps) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        placeholderTextColor="#586069"
        autoCapitalize="none"
        autoCorrect={false}
        {...rest}
        style={[s.input, rest.multiline && { minHeight: 120, textAlignVertical: 'top' }, rest.style]}
      />
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

export function ToggleRow({ label, sub, value, onValueChange, disabled }: { label: string; sub?: string; value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View style={s.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.text, fontSize: 16 }}>{label}</Text>
        {sub ? <Text style={s.hint}>{sub}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onValueChange} disabled={disabled} trackColor={{ true: c.accent, false: c.border }} />
    </View>
  );
}

export const Row = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }, style]}>{children}</View>
);

export const Dim = ({ children }: { children: ReactNode }) => <Text style={{ color: c.dim, fontSize: 13 }}>{children}</Text>;
export const Txt = ({ children, style, ...rest }: TextProps) => (
  <Text {...rest} style={[{ color: c.text, fontSize: 15 }, style]}>
    {children}
  </Text>
);

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  card: { backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.border, padding: 14, gap: 10 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { color: c.dim, fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
  btn: { paddingVertical: 11, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, minHeight: 40 },
  btnText: { fontSize: 15, fontWeight: '600' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: c.border, backgroundColor: c.raised },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: '#0006' },
  pill: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: 10, borderWidth: 1 },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: c.raised, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  label: { color: c.dim, fontSize: 12, fontWeight: '600' },
  hint: { color: c.dim, fontSize: 12 },
  input: { backgroundColor: c.raised, borderColor: c.border, borderWidth: 1, borderRadius: 10, color: c.text, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
