import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';
import { color } from '@/theme';
import { T } from './text';

interface CoverProps {
  width: number;
  title: string;
  /** Set when the title is already written next to the picture, so screen readers skip it. */
  decorative?: boolean;
}

/** A 2:3 picture. Titles without one, or whose picture fails, get their name on a plain cover. */
function Picture({ width, title, decorative, uri, kind, book }: CoverProps & { uri: string | null; kind: string; book?: boolean }) {
  const [broken, setBroken] = useState<string | null>(null);
  const height = Math.round(width * 1.5);
  const label = `${kind} for ${title}`;
  const frame = { width, height, borderRadius: Math.min(6, Math.max(3, width / 20)), backgroundColor: book ? color.cover : color.ink, overflow: 'hidden' } as const;

  if (uri && broken !== uri) {
    return (
      <Image source={{ uri }} style={{ ...frame, backgroundColor: color.cover }} contentFit="cover" transition={150}
        accessible={!decorative} alt={decorative ? '' : label} onError={() => setBroken(uri)} />
    );
  }
  // Small enough that the longest word fits on one line.
  const longest = Math.max(...title.split(/\s+/).map((word) => word.length));
  const size = Math.max(8, Math.min(20, width / 8, (width * 0.8) / (longest * 0.62)));
  return (
    <View style={[frame, { padding: width / 12, justifyContent: 'center' }]} role={decorative ? undefined : 'img'} aria-label={decorative ? undefined : label} aria-hidden={decorative}>
      {width >= 56 && (
        <T book={book} numberOfLines={5} style={{ fontSize: size, lineHeight: size * 1.25, textAlign: 'center', color: book ? color.ink : color.paper }} variant="strong">
          {title}
        </T>
      )}
    </View>
  );
}

export function BookCover({ coverId, ...props }: CoverProps & { coverId: number | null }) {
  // default=false makes Open Library answer 404 instead of sending a blank picture.
  const size = props.width > 120 ? 'L' : 'M';
  const uri = coverId ? `https://covers.openlibrary.org/b/id/${coverId}-${size}.jpg?default=false` : null;
  return <Picture {...props} uri={uri} kind="Book cover" book />;
}

export function Poster({ path, ...props }: CoverProps & { path: string | null }) {
  const size = props.width > 160 ? 'w500' : props.width > 80 ? 'w342' : 'w185';
  return <Picture {...props} uri={path && `https://image.tmdb.org/t/p/${size}${path}`} kind="Poster" />;
}
