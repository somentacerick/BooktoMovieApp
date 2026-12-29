import { router, useFocusEffect, usePathname, type Href } from 'expo-router';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getMe, useLoad, type Me } from './api';
import { auth } from './auth';

interface Session {
  /** Undefined until we know, null for a guest. */
  user: { id: string; email: string } | null | undefined;
  /** Undefined until we know, null for a guest or someone who hasn't picked a username. */
  me: Me | null | undefined;
  failed: boolean;
  retry: () => void;
}

const Context = createContext<Session>({ user: undefined, me: undefined, failed: false, retry: () => {} });
export const useSession = () => use(Context);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Session['user']>();
  useEffect(() => {
    const { data } = auth.onAuthStateChange((_event, session) => {
      const next = session && { id: session.user.id, email: session.user.email ?? '' };
      setUser((old) => (old && next && old.id === next.id && old.email === next.email ? old : next));
    });
    return () => data.subscription.unsubscribe();
  }, []);
  const { data: me, failed, retry } = useLoad(user === undefined ? null : `me:${user?.id}`, async (signal) => (user ? getMe(signal) : null));
  const value = useMemo(() => ({ user, me, failed, retry }), [user, me, failed, retry]);
  return <Context value={value}>{children}</Context>;
}

/** Only addresses inside the app, since "next" comes from the address bar. */
export const safeNext = (next: string | undefined) => (next && /^\/(?![/\\])/.test(next) ? next : '/profile') as Href;

/**
 * For what needs an account. Returns a function that says whether to go ahead,
 * and otherwise sends the visitor to sign in and back, or on to `then`.
 */
export function useNeedsAccount(then?: string) {
  const { user, me } = useSession();
  const here = usePathname();
  const next = then ?? here;
  return () => {
    if (me) return true;
    if (user === null) router.push({ pathname: '/sign-in', params: { next } });
    else if (me === null) router.push({ pathname: '/welcome', params: { next } });
    return false;
  };
}

/** Leaves this screen for one that may already be open underneath. */
export function GoTo({ href }: { href: Href }) {
  useFocusEffect(useCallback(() => router.dismissTo(href), [href]));
  return null;
}
