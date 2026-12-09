const SINGLE_EMAIL_PATTERN = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;

/**
 * Normalize one account email for Firebase Auth.
 * Firebase member accounts must use exactly one address, not a notification list.
 */
export function normalizeFirebaseEmail(value) {
  const email = String(value ?? "").trim();
  if (!email || /[,;\\s]/.test(email) || !SINGLE_EMAIL_PATTERN.test(email)) return null;
  return email.toLowerCase();
}
