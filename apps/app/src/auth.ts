import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthClient, isAuthError } from '@supabase/auth-js';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import { SUPABASE_KEY, SUPABASE_URL } from './config';

/** Signing up and in, and remembering who is signed in on this device. */
export const auth = new AuthClient({
  url: `${SUPABASE_URL}/auth/v1`,
  headers: { apikey: SUPABASE_KEY },
  storageKey: 'session',
  // Links in emails carry the sign-in after the "#", so they also work in another browser.
  flowType: 'implicit',
  detectSessionInUrl: Platform.OS === 'web',
  ...(Platform.OS !== 'web' && { storage: AsyncStorage }),
});

/** Where a link in an email should open. Supabase only allows addresses on its Redirect URLs list. */
export const emailLink = (path: string) =>
  // createURL leaves out the folder the website is served from.
  Platform.OS === 'web' ? `${window.location.origin}${process.env.EXPO_BASE_URL ?? ''}${path}` : Linking.createURL(path);

export const MIN_PASSWORD = 8;

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'That email and password don’t match. Check both and try again.',
  email_not_confirmed: 'Open the link in the email we sent you first, then sign in.',
  user_already_exists: 'There is already an account with that email. Sign in instead.',
  email_exists: 'There is already an account with that email. Sign in instead.',
  email_address_invalid: 'That email address doesn’t look right. Check it and try again.',
  validation_failed: 'That email address doesn’t look right. Check it and try again.',
  email_address_not_authorized: 'We can’t send email to that address yet. Please try again later.',
  over_email_send_rate_limit: 'We’ve sent too many emails just now. Try again in an hour.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes, then try again.',
  same_password: 'That is already your password. Choose a new one.',
  weak_password: 'That password is too easy to guess. Try a longer one.',
  user_banned: 'This account has been suspended.',
};

/** What to tell someone when one of the calls above fails. */
export function authMessage(error: unknown) {
  return (isAuthError(error) && error.code && MESSAGES[error.code]) || 'That didn’t work. Check your connection and try again.';
}
