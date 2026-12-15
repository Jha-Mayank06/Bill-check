import crypto from 'node:crypto';
import { config } from '../../config';

/**
 * Signed, expiring public address for a delivery photo, so the WhatsApp bot can attach it to the
 * "Delivered" message without a login. Signed with a key derived from JWT_ACCESS_SECRET.
 */
const DAYS = 7;

function sign(billId: string, exp: number) {
  return crypto
    .createHmac('sha256', `proof-url:${config().JWT_ACCESS_SECRET}`)
    .update(`${billId}.${exp}`)
    .digest('base64url');
}

export function signedProofPhotoUrl(billId: string, photoPath: string) {
  const base = config().PUBLIC_URL?.replace(/\/$/, '');
  if (!base) return null;
  const exp = Math.floor(Date.now() / 1000) + DAYS * 86400;
  // Plain https address ending in the image type, which Meta fetches itself for the WhatsApp header.
  const ext = photoPath.endsWith('.png') ? 'png' : 'jpg';
  return `${base}/api/v1/public/proof/${billId}/photo.${ext}?exp=${exp}&sig=${sign(billId, exp)}`;
}

export function checkProofSignature(billId: string, exp: number, sig: string) {
  if (!Number.isFinite(exp) || exp < Date.now() / 1000) return false;
  const want = Buffer.from(sign(billId, exp));
  const got = Buffer.from(sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
