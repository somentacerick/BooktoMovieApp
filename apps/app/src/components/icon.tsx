import Svg, { Path } from 'react-native-svg';
import { color as palette } from '@/theme';

const PATHS = {
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3',
  close: 'M18 6 6 18M6 6l12 12',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  home: 'M3 11 12 4l9 7v9h-6v-6H9v6H3z',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0',
  check: 'M5 13l4 4L19 7',
  chat: 'M4 5h16v11H9l-5 4z',
  browse: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
};

export function Icon({ name, size = 20, color = palette.ink }: { name: keyof typeof PATHS; size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <Path d={PATHS[name]} />
    </Svg>
  );
}
