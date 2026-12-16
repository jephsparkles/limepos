export type PhoneResult = { ok: true; value: string | undefined } | { ok: false; reason: string };
/** Accepts "024 555 0142", "0245550142", "233245550142", "+233 24 555 0142", "245550142". Empty is fine (phone is optional). */
export function normalizePhone(input: string): PhoneResult {
  const raw = input.trim(); if (!raw) return { ok: true, value: undefined };
  let d = raw.replace(/[\s\-().]/g, '');
  if (d.startsWith('00')) d = '+' + d.slice(2);
  if (d.startsWith('+')) { /* international already */ }
  else if (/^0\d{9}$/.test(d)) d = '+233' + d.slice(1);
  else if (/^233\d{9}$/.test(d)) d = '+' + d;
  else if (/^\d{9}$/.test(d)) d = '+233' + d;
  return /^\+\d{9,15}$/.test(d) ? { ok: true, value: d } : { ok: false, reason: 'Enter a phone number like 024 555 0142.' };
}
