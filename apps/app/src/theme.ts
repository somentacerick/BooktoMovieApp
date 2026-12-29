import { useWindowDimensions } from 'react-native';

export const color = {
  ink: '#1C1C1E',
  muted: '#5F5F66',
  line: '#DEDBD4',
  paper: '#FFFFFF',
  soft: '#F1EFEA',
  cover: '#E6E3DC',
  accent: '#2F5BD3',
  accentSoft: '#EEF2FC',
  accentInk: '#24459E',
  star: '#C28A0F',
  danger: '#B42318',
  adLine: '#B7791F',
  adFill: '#FFF4D6',
  adInk: '#6B430A',
};

/** Books are set in a serif and everything on screen in a sans, so the two are easy to tell apart. */
export const font = {
  regular: 'Inter_400Regular',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  book: 'SourceSerif4_600SemiBold',
};

export const MAX_WIDTH = 1240;
const SIDEBAR = 300;

export function useLayout() {
  const { width } = useWindowDimensions();
  const wide = width >= 760;
  const sidebar = width >= 1040;
  const gutter = wide ? 24 : 16;
  const content = Math.min(width, MAX_WIDTH) - gutter * 2;
  return { width, wide, sidebar, sidebarWidth: SIDEBAR, gutter, content, main: sidebar ? content - SIDEBAR - 32 : content };
}
