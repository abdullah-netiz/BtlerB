import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import semver from 'semver';

const shared = new URL('../../node_modules/', import.meta.url);
const own = new URL('../node_modules/', import.meta.url);
const read = (url: URL) => JSON.parse(readFileSync(url, 'utf8'));

// Expo Go contains one fixed version of each native package. Another version crashes on the phone,
// even when it was only installed because some other package wanted it.
test('native packages match the ones inside Expo Go', () => {
  const wanted = Object.entries(read(new URL('expo/bundledNativeModules.json', shared)) as Record<string, string>);
  const wrong = wanted.flatMap(([name, range]) => {
    const copies = [shared, own].map((folder) => new URL(`${name}/package.json`, folder)).filter((url) => existsSync(url));
    const versions = copies.map((url) => read(url).version as string);
    const fine = versions.length <= 1 && versions.every((version) => semver.satisfies(version, range));
    return fine ? [] : [{ name, range, versions }];
  });
  assert.deepEqual(wrong, []);
});
