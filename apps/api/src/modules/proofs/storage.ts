import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../../config';
import { badRequest } from '../../lib/errors';

type Kind = 'jpg' | 'png';

/** Checks the real file type from its first bytes; the phone's mimetype is not trusted. */
export function detectImage(buf: Buffer): Kind | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'png';
  }
  return null;
}

export function uploadRoot() {
  return path.resolve(config().UPLOAD_DIR);
}

/** Saves an image under UPLOAD_DIR/proofs/YYYY/MM/ and returns its path relative to UPLOAD_DIR. */
export async function saveProofImage(billId: string, label: 'photo' | 'signature', buf: Buffer) {
  const kind = detectImage(buf);
  if (!kind) throw badRequest('INVALID_IMAGE', `The ${label} must be a JPEG or PNG image`);
  const now = new Date();
  const rel = path.join(
    'proofs',
    String(now.getUTCFullYear()),
    String(now.getUTCMonth() + 1).padStart(2, '0'),
    `${billId}-${label}-${crypto.randomBytes(4).toString('hex')}.${kind}`,
  );
  const abs = path.join(uploadRoot(), rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, buf, { flag: 'wx' });
  return rel;
}

export async function removeQuietly(rel: string | null | undefined) {
  if (!rel) return;
  await fs.rm(path.join(uploadRoot(), rel), { force: true }).catch(() => undefined);
}

/** Absolute path for a stored relative path, refusing anything outside UPLOAD_DIR. */
export function resolveStored(rel: string) {
  const root = uploadRoot();
  const abs = path.resolve(root, rel);
  if (!abs.startsWith(root + path.sep)) throw badRequest('INVALID_PATH', 'Invalid file');
  return abs;
}
