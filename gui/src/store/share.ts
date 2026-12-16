// Live data comes as a whole new copy many times a second, although most of it (names, body parts, battery,
// trackers that are off) is the same as before. share() puts the previous objects back wherever nothing
// changed, so "did it change?" is one `===` everywhere else and React can skip what stayed the same.

type Fields = Record<string, unknown>;

const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null;

/**
 * The previous value when `next` equals it, else `next` with its unchanged parts taken from the previous
 * value. Only for plain data (decoded messages): `next` is changed in place.
 */
export function share<T>(previous: T, next: T): T {
  if (Object.is(previous, next)) return previous;
  if (!isObject(previous) || !isObject(next)) return next;
  if (previous.constructor !== next.constructor) return next;

  const before: Fields = previous;
  const after: Fields = next;
  const keys = Object.keys(after);
  let same = keys.length === Object.keys(before).length;
  for (const key of keys) {
    const value = share(before[key], after[key]);
    after[key] = value;
    if (!Object.is(value, before[key])) same = false;
  }
  return same ? previous : next;
}

/** Are all fields of two shared objects the same, apart from the ignored ones? */
export function sameExcept<T extends object>(
  a: T | null | undefined,
  b: T | null | undefined,
  ignored: ReadonlySet<string>
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return Object.keys(a).every(
    (key) => ignored.has(key) || Object.is((a as Fields)[key], (b as Fields)[key])
  );
}
