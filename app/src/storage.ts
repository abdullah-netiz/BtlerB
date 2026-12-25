import type { Credentials } from '@butler/shared';
import * as SecureStore from 'expo-secure-store';

export type Computer = Credentials & { computer: string };

const NAME = 'computer';

/** Kept in the phone's encrypted storage. */
export async function load(): Promise<Computer | null> {
  const text = await SecureStore.getItemAsync(NAME);
  return text ? JSON.parse(text) : null;
}

export const save = (computer: Computer) => SecureStore.setItemAsync(NAME, JSON.stringify(computer));
export const clear = () => SecureStore.deleteItemAsync(NAME);
