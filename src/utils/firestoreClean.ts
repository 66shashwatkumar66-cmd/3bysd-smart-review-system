/**
 * Deeply removes all keys with `undefined` or `null` values.
 * Firestore rejects undefined values and strict rules reject null on typed fields.
 *
 * Kept in its own module (no Firebase imports) so public and admin code can
 * share it without pulling the Auth SDK into the customer bundle.
 */
export function cleanForFirestore<T extends Record<string, any>>(obj: T): T {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) =>
      typeof item === 'object' && item !== null ? cleanForFirestore(item) : item
    ) as any;
  }
  const clean: any = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined || val === null) {
      continue;
    }
    if (typeof val === 'object' && !Array.isArray(val)) {
      clean[key] = cleanForFirestore(val);
    } else {
      clean[key] = val;
    }
  }
  return clean;
}
