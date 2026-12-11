import os from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL || 'postgresql://bill:bill@localhost:5432/billcheck_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-0123456789';
process.env.IMPORT_API_KEY = 'test-import-key-0123456789abcdef';
process.env.IMPORT_BRANCHES = 'PRS';
process.env.UPLOAD_DIR = path.join(os.tmpdir(), 'bill-check-test-uploads');
