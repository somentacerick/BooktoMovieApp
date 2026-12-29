import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { color } from '@/theme';

const STAR = 'M12 2.6l2.9 5.9 6.5.95-4.7 4.6 1.1 6.45L12 17.45 6.2 20.5l1.1-6.45-4.7-4.6 6.5-.95z';
const FIVE = [1, 2, 3, 4, 5];

function Star({ size, on }: { size: number; on: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={on ? color.star : 'none'} stroke={color.star} strokeWidth={1.6} strokeLinejoin="round" aria-hidden>
      <Path d={STAR} />
    </Svg>
  );
}

const Row = ({ size, on }: { size: number; on: boolean }) => (
  <View style={{ flexDirection: 'row', width: size * 5 }}>{FIVE.map((n) => <Star key={n} size={size} on={on} />)}</View>
);

/** Shows a rating. An average fills part of a star. */
export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <View role="img" aria-label={`${value} out of 5 stars`} style={{ width: size * 5, height: size }}>
      <Row size={size} on={false} />
      <View style={{ position: 'absolute', overflow: 'hidden', width: size * value }}><Row size={size} on /></View>
    </View>
  );
}

export function StarPicker({ value, onChange, size = 32, disabled }: { value: number; onChange: (stars: number) => void; size?: number; disabled?: boolean }) {
  return (
    <View role="radiogroup" aria-label="Your rating" style={{ flexDirection: 'row', marginLeft: -6 }}>
      {FIVE.map((n) => (
        <Pressable key={n} role="radio" aria-checked={value === n} aria-label={n === 1 ? '1 star' : `${n} stars`} onPress={() => onChange(n)} disabled={disabled} style={{ padding: 6 }}>
          <Star size={size} on={n <= value} />
        </Pressable>
      ))}
    </View>
  );
}
