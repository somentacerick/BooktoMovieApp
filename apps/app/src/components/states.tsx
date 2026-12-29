import Head from 'expo-router/head';
import { ActivityIndicator, View } from 'react-native';
import { APP_NAME } from '@/config';
import { color } from '@/theme';
import { Button } from './controls';
import { T } from './text';

export function PageTitle({ children }: { children?: string }) {
  return <Head><title>{children ? `${children} · ${APP_NAME}` : APP_NAME}</title></Head>;
}

export function Loading() {
  return <View style={{ padding: 60 }}><ActivityIndicator color={color.muted} aria-label="Loading" /></View>;
}

export function LoadFailed({ retry }: { retry: () => void }) {
  return (
    <View role="alert" style={{ padding: 24, gap: 12, alignItems: 'center', borderRadius: 12, backgroundColor: color.soft }}>
      <T style={{ textAlign: 'center' }}>This part didn’t load. Check your connection and try again.</T>
      <Button label="Try again" onPress={retry} />
    </View>
  );
}

export function Empty({ title, children }: { title: string; children: string }) {
  return (
    <View style={{ paddingVertical: 48, gap: 6, alignItems: 'center' }}>
      <T variant="heading" style={{ textAlign: 'center' }}>{title}</T>
      <T variant="small" style={{ textAlign: 'center', maxWidth: 420 }}>{children}</T>
    </View>
  );
}
