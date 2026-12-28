export function validateFlagValue(
  raw: string | undefined,
  flag: string,
  description: string
): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const value = raw.trim();
  if (!value || value.startsWith("--")) {
    throw new Error(`${flag} requires ${description}.`);
  }
  return value;
}
