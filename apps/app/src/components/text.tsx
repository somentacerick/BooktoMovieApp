import { Linking, Platform, Text, type TextProps } from 'react-native';
import { color, font } from '@/theme';

type Variant = 'body' | 'strong' | 'small' | 'tiny' | 'heading' | 'title';

const STYLES = {
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 23, color: color.ink },
  strong: { fontFamily: font.semibold, fontSize: 14, lineHeight: 19, color: color.ink },
  small: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: color.muted },
  tiny: { fontFamily: font.semibold, fontSize: 11, lineHeight: 15, color: color.ink },
  heading: { fontFamily: font.bold, fontSize: 19, lineHeight: 25, color: color.ink },
  title: { fontFamily: font.bold, fontSize: 26, lineHeight: 32, color: color.ink },
} as const;

/** `book` sets the text in the serif used for book titles. */
export function T({ variant = 'body', book, style, ...props }: TextProps & { variant?: Variant; book?: boolean }) {
  return <Text {...props} style={[STYLES[variant], book && { fontFamily: font.book }, style]} />;
}

export function Heading({ level = 2, ...props }: TextProps & { level?: 1 | 2 | 3; variant?: Variant; book?: boolean }) {
  return <T variant={level === 1 ? 'title' : 'heading'} {...props} role="heading" aria-level={level} />;
}

/** A link to another site. It is a real link on the web and opens the browser in the apps. */
export function ExternalLink({ href, children }: { href: string; children: string }) {
  return <T variant="small" role="link" style={{ color: color.accent }} {...(Platform.OS === 'web' ? { href, hrefAttrs: { rel: 'noopener', target: '_blank' } } : { onPress: () => Linking.openURL(href) })}>{children}</T>;
}
