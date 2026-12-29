import { Link, usePathname } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_NAME } from '@/config';
import { useSession } from '@/session';
import { color, MAX_WIDTH, useLayout } from '@/theme';
import { Icon } from './icon';
import { SearchBox } from './search-box';
import { T } from './text';
import { TmdbLogo } from './tmdb-logo';

const TABS = [
  { href: '/', label: 'Home', icon: 'home' },
  { href: '/browse', label: 'Browse', icon: 'browse' },
  { href: '/discuss', label: 'Discuss', icon: 'chat' },
  { href: '/profile', label: 'Profile', icon: 'person' },
] as const;

function useActiveTab() {
  const path = usePathname();
  const { me } = useSession();
  if (path === '/') return '/';
  if (/^\/(browse|search|movie|show|book|review|report)(\/|$)/.test(path)) return '/browse';
  if (/^\/(discuss|thread|new-thread)(\/|$)/.test(path)) return '/discuss';
  if (path.startsWith('/user/') && path !== `/user/${me?.username}`) return '/browse';
  if (/^\/(privacy|rules)$/.test(path)) return null;
  return '/profile';
}

export function Header() {
  const { wide, gutter } = useLayout();
  const active = useActiveTab();
  const insets = useSafeAreaInsets();
  const { user, me } = useSession();
  const profile = active === '/profile';
  return (
    <View role="banner" style={[styles.header, { paddingTop: insets.top }]}>
      <View style={[styles.headerRow, { paddingHorizontal: gutter }]}>
        <Link href="/" aria-label={`${APP_NAME}, home`}><T style={styles.brand}>{APP_NAME}</T></Link>
        {wide && (
          <>
            <View role="navigation" aria-label="Main" style={{ flexDirection: 'row', gap: 4 }}>
              {TABS.filter((tab) => tab.href !== '/profile').map((tab) => (
                <Link key={tab.href} href={tab.href} aria-current={active === tab.href ? 'page' : undefined} style={{ paddingVertical: 12, paddingHorizontal: 10 }}>
                  <T variant="strong" style={{ color: active === tab.href ? color.accent : color.ink }}>{tab.label}</T>
                </Link>
              ))}
            </View>
            <View style={{ flex: 1 }}><SearchBox staysOpen /></View>
            {user !== undefined && (
              <Link href={user ? '/profile' : '/sign-in'} aria-current={profile ? 'page' : undefined} style={{ paddingVertical: 12, paddingHorizontal: 10 }}>
                <T variant="strong" style={{ color: profile ? color.accent : color.ink }}>{user ? (me?.username ?? 'Profile') : 'Sign in'}</T>
              </Link>
            )}
          </>
        )}
      </View>
    </View>
  );
}

/** Phones only. Wider screens have these links in the header. */
export function BottomTabs() {
  const { wide } = useLayout();
  const active = useActiveTab();
  const insets = useSafeAreaInsets();
  if (wide) return null;
  return (
    <View role="navigation" aria-label="Main" style={[styles.tabs, { paddingBottom: insets.bottom }]}>
      {TABS.map((tab) => {
        const tint = active === tab.href ? color.accent : color.muted;
        return (
          <Link key={tab.href} href={tab.href} aria-current={active === tab.href ? 'page' : undefined} style={styles.tab} asChild>
            <View>
              <Icon name={tab.icon} color={tint} />
              <T variant="tiny" style={{ color: tint }}>{tab.label}</T>
            </View>
          </Link>
        );
      })}
    </View>
  );
}

function Footer() {
  return (
    <View role="contentinfo" style={styles.footer}>
      <View style={{ flexDirection: 'row', gap: 20 }}>
        <Link href="/rules" style={{ paddingVertical: 4 }}><T variant="small" style={{ color: color.accent }}>Community rules</T></Link>
        <Link href="/privacy" style={{ paddingVertical: 4 }}><T variant="small" style={{ color: color.accent }}>Privacy policy</T></Link>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <TmdbLogo />
        <T variant="small" style={{ flex: 1 }}>
          This product uses the TMDB API but is not endorsed or certified by TMDB. Movie and TV details and posters come from TMDB. Book details and covers come from Wikidata and Open Library.
        </T>
      </View>
    </View>
  );
}

/** The scrolling part of every screen. `aside` sits on the right when there is room, and is left out when there isn't. */
export function Screen({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  const { wide, sidebar, sidebarWidth, gutter } = useLayout();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: color.paper }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center' }}>
      <View style={{ width: '100%', maxWidth: MAX_WIDTH, padding: gutter, paddingTop: wide ? 28 : 16, flexGrow: 1, gap: 40 }}>
        <View style={{ flexDirection: 'row', gap: 32, flexGrow: 1 }}>
          <View role="main" style={{ flex: 1, minWidth: 0, gap: wide ? 36 : 28 }}>{children}</View>
          {sidebar && aside && <View style={{ width: sidebarWidth, gap: 16 }}>{aside}</View>}
        </View>
        <Footer />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { borderBottomWidth: 1, borderBottomColor: color.line, alignItems: 'center', backgroundColor: color.paper },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 20, width: '100%', maxWidth: MAX_WIDTH, minHeight: 60 },
  brand: { fontFamily: 'Inter_700Bold', fontSize: 18 },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: color.line, backgroundColor: color.paper },
  tab: { flex: 1, height: 58, alignItems: 'center', justifyContent: 'center', gap: 3 },
  footer: { gap: 12, borderTopWidth: 1, borderTopColor: color.line, paddingTop: 16 },
});
