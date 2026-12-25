import { Platform } from 'react-native';

/** Colours of a servants' bell board: painted green, white enamel, brass bells. */
export const color = {
  baize: '#1D4A3A',
  baizeSoft: '#C3D6CC',
  enamel: '#F4F8F5',
  rule: '#D5E0D9',
  ink: '#13251D',
  muted: '#52665B',
  /** Only for something that needs the user. */
  brass: '#E0AE3F',
  brassSoft: '#FAEFD0',
  danger: '#A32E2A',
  white: '#FFFFFF',
};

export const font = {
  regular: 'AlegreyaSans_400Regular',
  medium: 'AlegreyaSans_500Medium',
  bold: 'AlegreyaSans_700Bold',
  terminal: Platform.select({ android: 'monospace', default: 'monospace' }),
};
