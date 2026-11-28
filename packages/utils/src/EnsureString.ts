/**
 * Asserts that the value is a non-empty string and returns it.
 * Throws when the value is null, undefined, empty, or not a string.
 */
export function ensureString(value: unknown, label = 'value'): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${label} must be a non-empty string`)
  }
  return value
}
