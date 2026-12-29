import type { ReactNode } from 'react';
import { View } from 'react-native';
import { color } from '@/theme';
import { Screen } from './shell';
import { PageTitle } from './states';
import { Heading, T } from './text';

/** A page that is only there to be read. */
export function TextPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <Screen>
      <PageTitle>{title}</PageTitle>
      <View style={{ maxWidth: 680, gap: 28 }}>
        <View style={{ gap: 4 }}>
          <Heading level={1}>{title}</Heading>
          <T variant="small">Last updated {updated}</T>
        </View>
        {children}
      </View>
    </Screen>
  );
}

export function Section({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <Heading>{heading}</Heading>
      {children}
    </View>
  );
}

export function Points({ children }: { children: ReactNode[] }) {
  return (
    <View role="list" style={{ gap: 8 }}>
      {children.map((point, i) => (
        <View key={i} role="listitem" style={{ flexDirection: 'row', gap: 10 }}>
          <T aria-hidden style={{ color: color.muted }}>•</T>
          <T style={{ flex: 1 }}>{point}</T>
        </View>
      ))}
    </View>
  );
}
