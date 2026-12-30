import { Platform } from 'react-native';

/** Colours of a servants' bell board: painted green, white enamel, brass bells. */
export const color = {
  baize: '#1D4A3A',
  baizeDeep: '#143629',
  baizeLight: '#2C5F4C',
  baizeSoft: '#C3D6CC',
  enamel: '#F4F8F5',
  rule: '#D5E0D9',
  ink: '#13251D',
  muted: '#52665B',
  /** Only for something that needs the user. */
  brass: '#E0AE3F',
  brassDeep: '#A87A1C',
  brassSoft: '#FAEFD0',
  danger: '#A32E2A',
  white: '#FFFFFF',
};

export const font = {
  /** Lettering on the board, for titles. */
  sign: 'Alegreya_700Bold',
  regular: 'AlegreyaSans_400Regular',
  italic: 'AlegreyaSans_400Regular_Italic',
  medium: 'AlegreyaSans_500Medium',
  bold: 'AlegreyaSans_700Bold',
  terminal: Platform.select({ android: 'monospace', default: 'monospace' }),
};
