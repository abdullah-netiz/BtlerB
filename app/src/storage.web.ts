import type { Computer } from './storage';

// The web version is only for development. Browsers have no storage safe enough for these keys,
// so they last until the tab is closed.
const NAME = 'computer';

export async function load(): Promise<Computer | null> {
  const text = sessionStorage.getItem(NAME);
  return text ? JSON.parse(text) : null;
}

export const save = async (computer: Computer) => sessionStorage.setItem(NAME, JSON.stringify(computer));
export const clear = async () => sessionStorage.removeItem(NAME);
