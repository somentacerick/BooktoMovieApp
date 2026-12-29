import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { color, font } from '@/theme';
import { Icon } from './icon';

/**
 * Searches as you type. A box that belongs to one screen waits for Enter when it
 * would open the results, because moving there would close the keyboard.
 */
export function SearchBox({ staysOpen }: { staysOpen?: boolean }) {
  const onResults = usePathname() === '/search';
  const params = useGlobalSearchParams<{ q?: string }>();
  const current = onResults ? (params.q ?? '') : '';
  const [text, setText] = useState(current);
  const sent = useRef(current);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The address changed some other way, such as the back button.
  useEffect(() => {
    if (current !== sent.current) {
      sent.current = current;
      setText(current);
    }
  }, [current]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function submit(value: string) {
    clearTimeout(timer.current);
    const q = value.trim();
    if (q === sent.current) return;
    sent.current = q;
    if (onResults) router.setParams({ q: q || undefined });
    else if (q) router.push({ pathname: '/search', params: { q } });
  }

  function change(value: string) {
    setText(value);
    clearTimeout(timer.current);
    if (onResults || staysOpen) timer.current = setTimeout(() => submit(value), 350);
  }

  return (
    <View {...({ role: "search" } as object)} style={styles.box}>
      <Icon name="search" size={18} color={color.muted} />
      <TextInput value={text} onChangeText={change} onSubmitEditing={() => submit(text)} inputMode="search" enterKeyHint="search"
        autoCorrect={false} autoCapitalize="none" aria-label="Search books, movies, TV or authors" placeholder="Search books, movies, TV or authors"
        placeholderTextColor={color.muted} style={styles.input} />
      {text !== '' && (
        <Pressable role="button" aria-label="Clear search" onPress={() => { setText(''); submit(''); }} style={styles.clear}>
          <Icon name="close" size={16} color={color.muted} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingLeft: 12, borderWidth: 1, borderColor: color.line, borderRadius: 10, backgroundColor: color.paper },
  input: { flex: 1, height: 42, minWidth: 0, fontFamily: font.regular, fontSize: 16, color: color.ink },
  clear: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
});
