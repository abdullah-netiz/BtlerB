import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { color } from './theme';

export type BellMood =
  | 'ringing' // needs the user
  | 'swaying' // at work
  | 'still'; // waiting for a next job

const native = Platform.OS !== 'web';

export function useStillness(): boolean {
  const [still, setStill] = useState(true);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill, () => {});
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => listener.remove();
  }, []);
  return still;
}

/** A servants' bell: it hangs from a coiled spring, so one pull keeps it dancing for a while. */
export function Bell({ mood, size = 84, shine }: { mood: BellMood; size?: number; shine?: boolean }) {
  const swing = useRef(new Animated.Value(0)).current;
  const still = useStillness();

  useEffect(() => {
    if (still || mood === 'still') return;
    const to = (toValue: number, duration: number) =>
      Animated.timing(swing, { toValue, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: native });
    const motion =
      mood === 'ringing'
        ? Animated.loop(
            Animated.sequence([
              to(1, 90), to(-1, 170), to(0.85, 165), to(-0.7, 160), to(0.55, 155), to(-0.4, 150),
              to(0.26, 145), to(-0.15, 140), to(0.07, 135), to(0, 130), Animated.delay(2600),
            ]),
          )
        : Animated.loop(Animated.sequence([to(0.16, 700), to(-0.16, 1400), to(0, 700)]));
    motion.start();
    return () => {
      motion.stop();
      swing.setValue(0);
    };
  }, [mood, still, swing]);

  const rotate = swing.interpolate({ inputRange: [-1, 1], outputRange: ['-22deg', '22deg'] });
  const brass = mood === 'ringing' || shine;
  const body = brass ? color.brass : color.baizeSoft;
  const shade = brass ? color.brassDeep : '#8FAD9F';
  const metal = brass ? '#C9992F' : '#7C9C8D';
  return (
    <Animated.View style={{ width: size, height: size * 1.2, transform: [{ rotate }], transformOrigin: 'top' }} importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size * 1.2} viewBox="0 0 100 120">
        {/* The coil, fixed to the board at the top */}
        <Path
          d="M50 0 V9 C50 15 63 13 66 22 C70 34 55 43 44 37 C34 31 37 18 47 18 C55 18 57 28 50 30"
          fill="none" stroke={metal} strokeWidth={4} strokeLinecap="round"
        />
        <Path d="M66 22 C71 35 58 40 50 47" fill="none" stroke={metal} strokeWidth={4} strokeLinecap="round" />
        <G>
          <Rect x={45} y={45} width={10} height={9} rx={3} fill={shade} />
          <Circle cx={50} cy={106} r={6.5} fill={shade} />
          <Path d="M50 52 C36 52 32 62 30 75 C28.500 86 25 92 17 97 C15 99 16 102 19 102 H81 C84 102 85 99 83 97 C75 92 71.500 86 70 75 C68 62 64 52 50 52 Z" fill={body} />
          <Path d="M58 53.500 C66 57 68.500 65 70 75 C71.500 86 75 92 83 97 C85 99 84 102 81 102 H66 C66 88 65 66 58 53.500 Z" fill={shade} opacity={0.38} />
          <Path d="M41 60 C37.500 66 37 76 35 86" fill="none" stroke={color.white} strokeWidth={3.500} strokeLinecap="round" opacity={0.55} />
          <Ellipse cx={50} cy={98} rx={29} ry={1.600} fill={shade} opacity={0.6} />
        </G>
      </Svg>
    </Animated.View>
  );
}
