import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { RequestError } from '@/api';
import { color, font } from '@/theme';
import { Icon } from './icon';
import { Screen } from './shell';
import { PageTitle } from './states';
import { Heading, T } from './text';

/** A narrow screen with one job, such as signing in. These never carry ads. */
export function FormScreen({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <Screen>
      <PageTitle>{title}</PageTitle>
      <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: 20 }}>
        <View style={{ gap: 6 }}>
          <Heading level={1}>{title}</Heading>
          {note && <T style={{ color: color.muted }}>{note}</T>}
        </View>
        {children}
      </View>
    </Screen>
  );
}

export function Field({ label, hint, tall, ...props }: TextInputProps & { label: string; hint?: string; tall?: boolean }) {
  return (
    <View style={{ gap: 6 }}>
      <T variant="strong" aria-hidden>{label}</T>
      <TextInput {...props} aria-label={hint ? `${label}. ${hint}` : label} multiline={tall} placeholderTextColor={color.muted} style={[styles.input, tall && styles.tall]} />
      {hint && <T variant="small" aria-hidden>{hint}</T>}
    </View>
  );
}

export function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <Pressable role="checkbox" aria-checked={checked} aria-label={label} onPress={() => onChange(!checked)} style={styles.choice}>
      <View style={[styles.box, checked && styles.on]}>{checked && <Icon name="check" size={16} color={color.paper} />}</View>
      <T style={{ flex: 1 }}>{label}</T>
    </Pressable>
  );
}

export function Radios<V extends string>({ label, options, value, onChange }: { label: string; options: readonly (readonly [V, string])[]; value?: V; onChange: (value: V) => void }) {
  return (
    <View role="radiogroup" aria-label={label}>
      {options.map(([option, name]) => (
        <Pressable key={option} role="radio" aria-checked={value === option} aria-label={name} onPress={() => onChange(option)} style={styles.choice}>
          <View style={[styles.box, { borderRadius: 11 }, value === option && styles.on]}>
            {value === option && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color.paper }} />}
          </View>
          <T style={{ flex: 1 }}>{name}</T>
        </Pressable>
      ))}
    </View>
  );
}

export function Problem({ children }: { children: string | null }) {
  if (!children) return null;
  return <T role="alert" style={{ color: color.danger }}>{children}</T>;
}

export function Notice({ children }: { children: ReactNode }) {
  return <View role="status" style={{ padding: 16, gap: 6, borderRadius: 12, backgroundColor: color.accentSoft }}>{children}</View>;
}

const TOO_MUCH = 'You’ve posted a lot in a short time. Take a break and try again later.';

/** Runs something that can fail, one at a time, keeping the message to show if it does. */
export function useAction(explain: (error: unknown) => string = () => 'That didn’t work. Check your connection and try again.') {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await action();
    } catch (error) {
      console.error(error);
      setProblem(error instanceof RequestError && error.code === 'PT429' ? TOO_MUCH : explain(error));
    }
    setBusy(false);
  }
  return { busy, problem, setProblem, run };
}

const styles = StyleSheet.create({
  input: { minHeight: 46, paddingHorizontal: 12, borderWidth: 1, borderColor: color.line, borderRadius: 10, backgroundColor: color.paper, fontFamily: font.regular, fontSize: 16, color: color.ink },
  tall: { minHeight: 160, paddingVertical: 12, textAlignVertical: 'top' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingVertical: 6 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1, borderColor: color.muted, alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: color.accent, borderColor: color.accent },
});
