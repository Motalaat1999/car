const SENSITIVE_KEYS = new Set(['nationalId', 'phone', 'mobile', 'email', 'taxId', 'driverLicense']);

export function maskValue(value: string, keepStart = 2, keepEnd = 2): string {
  const s = value.trim();
  if (s.length <= keepStart + keepEnd) return '*'.repeat(s.length);
  return `${s.slice(0, keepStart)}${'*'.repeat(Math.max(2, s.length - keepStart - keepEnd))}${s.slice(-keepEnd)}`;
}

/**
 * PDPL compliance helper: partially masks national IDs, phones, emails, and licenses
 * when exporting logs/reports for unauthorized roles.
 */
export function maskSensitiveFields<T>(input: T, allowRaw = false): T {
  if (allowRaw || input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input.map((item) => maskSensitiveFields(item, false)) as unknown as T;
  }
  if (typeof input !== 'object' || input instanceof Date) return input;

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(key) && typeof val === 'string' && val.trim().length > 0) {
      if (key === 'email' && val.includes('@')) {
        const [local, domain] = val.split('@');
        out[key] = `${maskValue(local, 1, 1)}@${domain}`;
      } else {
        out[key] = maskValue(val, 2, 2);
      }
    } else if (typeof val === 'object' && val !== null) {
      out[key] = maskSensitiveFields(val, false);
    } else {
      out[key] = val;
    }
  }
  return out as T;
}
