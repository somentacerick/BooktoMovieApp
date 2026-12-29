import { Link, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import type { MediaType, Status } from '@/api';
import { STATUS_LABEL } from '@/format';
import { color } from '@/theme';
import { T } from './text';

/** A choice that is part of the address, so it can be shared and the back button undoes it. */
export function Chip({ label, href, selected }: { label: string; href: Href; selected?: boolean }) {
  return (
    <Link href={href} replace={selected !== undefined} asChild>
      <Pressable aria-current={selected ? 'true' : undefined} style={StyleSheet.flatten([styles.chip, selected && styles.chipOn])}>
        <T variant="strong" style={{ fontSize: 13, color: selected ? color.paper : color.ink }}>{label}</T>
      </Pressable>
    </Link>
  );
}

const MEDIA = [['All', undefined], ['Movies', 'movie'], ['TV', 'tv']] as const;

export function MediaSwitch({ value, onChange, style }: { value?: MediaType; onChange: (value?: MediaType) => void; style?: ViewStyle }) {
  return (
    <View role="group" aria-label="Show movies, TV or both" style={[styles.switch, style]}>
      {MEDIA.map(([label, media], i) => {
        const on = value === media;
        return (
          <Pressable key={label} role="button" aria-pressed={on} onPress={() => onChange(media)}
            style={[styles.switchItem, i > 0 && { borderLeftWidth: 1, borderLeftColor: color.line }, on && { backgroundColor: color.ink }]}>
            <T variant="strong" style={{ fontSize: 13, color: on ? color.paper : color.ink }}>{label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function StatusBadge({ status }: { status: Status }) {
  const quiet = status === 'rumored' || status === 'canceled';
  return <Badge quiet={quiet}>{STATUS_LABEL[status]}</Badge>;
}

export function Badge({ children, quiet = true }: { children: ReactNode; quiet?: boolean }) {
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: quiet ? color.soft : color.accentSoft }}>
      <T variant="tiny" style={{ color: quiet ? color.ink : color.accentInk }}>{children}</T>
    </View>
  );
}

const TONES = {
  plain: { backgroundColor: color.paper, borderColor: color.line, text: color.ink },
  primary: { backgroundColor: color.accent, borderColor: color.accent, text: color.paper },
  danger: { backgroundColor: color.paper, borderColor: color.danger, text: color.danger },
};

export function Button({ label, onPress, disabled, tone = 'plain', style }: { label: string; onPress: () => void; disabled?: boolean; tone?: keyof typeof TONES; style?: ViewStyle }) {
  const { text, ...colors } = TONES[tone];
  return (
    <Pressable role="button" onPress={onPress} disabled={disabled} style={[styles.button, colors, disabled && { opacity: 0.6 }, style]}>
      <T variant="strong" style={{ color: text }}>{label}</T>
    </Pressable>
  );
}

/** A button that only acts on the second press, for what can't be undone. */
export function ConfirmButton({ label, question, confirm, onConfirm, disabled }: { label: string; question: string; confirm: string; onConfirm: () => void; disabled?: boolean }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button label={label} onPress={() => setAsking(true)} disabled={disabled} style={{ alignSelf: 'flex-start' }} />;
  return (
    <View role="alert" style={{ maxWidth: '100%', gap: 10, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: color.danger }}>
      <T>{question}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Button label={confirm} tone="danger" onPress={onConfirm} disabled={disabled} />
        <Button label="Cancel" onPress={() => setAsking(false)} disabled={disabled} />
      </View>
    </View>
  );
}

export function ShowMore({ state, onPress }: { state: 'idle' | 'loading' | 'failed'; onPress: () => void }) {
  return (
    <View style={{ paddingTop: 20, gap: 10 }}>
      {state === 'failed' && <T variant="small" role="alert" style={{ textAlign: 'center' }}>The next page didn’t load. Try again.</T>}
      <Button label={state === 'loading' ? 'Loading…' : 'Show more'} onPress={onPress} disabled={state === 'loading'} />
    </View>
  );
}

/** Where an ad will go. Always in the same place, never on top of anything. */
export function AdSlot({ height = 90, style }: { height?: number; style?: ViewStyle }) {
  return (
    <View role="complementary" aria-label="Reserved for an ad" style={[styles.ad, { height }, style]}>
      <T variant="tiny" style={{ color: color.adInk }}>Ad space</T>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: color.line, backgroundColor: color.paper },
  chipOn: { backgroundColor: color.accent, borderColor: color.accent },
  switch: { flexDirection: 'row', borderWidth: 1, borderColor: color.line, borderRadius: 10, overflow: 'hidden' },
  switchItem: { flex: 1, minWidth: 72, height: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: color.paper },
  button: { minHeight: 44, paddingHorizontal: 20, borderRadius: 10, borderWidth: 1, borderColor: color.line, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  ad: { borderWidth: 2, borderStyle: 'dashed', borderColor: color.adLine, backgroundColor: color.adFill, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
