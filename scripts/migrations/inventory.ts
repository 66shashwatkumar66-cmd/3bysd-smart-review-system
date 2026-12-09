import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { runMigrations, type MigrationCheckpoint, type MigrationStep } from '../../server/migrations/runner';

/**
 * Read-only data inventory + embedded-logo extraction planner.
 *
 * Usage:
 *   npx tsx scripts/migrations/inventory.ts            # plan only, no writes
 *   npx tsx scripts/migrations/inventory.ts --apply    # extract logo files + plan
 *
 * Safety:
 *   - never connects to Firestore;
 *   - never overwrites data/cards.json;
 *   - writes extracted images to public/uploads/logos/extracted/ and a review
 *     file at data/migration_backup/logo-extraction-plan.json;
 *   - prints aggregate counts only, never customer values or PII.
 */

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const OUTPUT_DIR = path.join(ROOT, 'public', 'uploads', 'logos', 'extracted');
const PLAN_FILE = path.join(DATA_DIR, 'migration_backup', 'logo-extraction-plan.json');
const CHECKPOINT_FILE = path.join(DATA_DIR, 'migration_backup', 'migration-checkpoint.json');

const MAX_LOGO_BYTES = 512 * 1024;
const ALLOWED: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

interface CardLike {
  id?: string;
  logoUrl?: string;
  [key: string]: unknown;
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function summarize(file: string): { records: number; fields: number; bytes: number } {
  const filePath = path.join(DATA_DIR, file);
  if (!fs.existsSync(filePath)) return { records: 0, fields: 0, bytes: 0 };
  const bytes = fs.statSync(filePath).size;
  const parsed = readJson<unknown>(filePath, []);
  const list = Array.isArray(parsed) ? parsed : [parsed];
  const fields = new Set<string>();
  for (const item of list.slice(0, 1000)) {
    if (item && typeof item === 'object') {
      Object.keys(item as Record<string, unknown>).forEach((key) => fields.add(key));
    }
  }
  return { records: list.length, fields: fields.size, bytes };
}

function parseDataUrl(value: string): { mime: string; buffer: Buffer } | null {
  const match = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,(.+)$/i.exec(value);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  return { mime, buffer };
}

const inventoryStep: MigrationStep = {
  id: 'data-inventory',
  description: 'Inventory local JSON datasets (no values printed)',
  async run(ctx) {
    const files = fs.existsSync(DATA_DIR)
      ? fs.readdirSync(DATA_DIR).filter((name) => name.endsWith('.json'))
      : [];
    let totalBytes = 0;
    for (const file of files) {
      const summary = summarize(file);
      totalBytes += summary.bytes;
      ctx.log(`  ${file}: ${summary.records} record(s), ${summary.fields} field(s), ${summary.bytes} bytes`);
    }
    return { changed: 0, details: `${files.length} file(s), ${totalBytes} bytes total` };
  },
};

const logoStep: MigrationStep = {
  id: 'extract-embedded-logos',
  description: 'Move base64 logos out of card documents into object storage paths',
  async run(ctx) {
    const cardsFile = path.join(DATA_DIR, 'cards.json');
    if (!fs.existsSync(cardsFile)) {
      return { changed: 0, details: 'data/cards.json not present; nothing to plan' };
    }

    const raw = readJson<unknown>(cardsFile, []);
    const cards: CardLike[] = Array.isArray(raw) ? raw : [];
    const plan: Array<{
      cardId: string;
      contentType: string;
      bytes: number;
      sha256: string;
      targetPath: string;
      status: 'extracted' | 'planned' | 'rejected';
      reason?: string;
    }> = [];

    for (const card of cards) {
      const value = typeof card?.logoUrl === 'string' ? card.logoUrl : '';
      if (!value.startsWith('data:')) continue;

      const parsed = parseDataUrl(value);
      const cardId = String(card.id || 'unknown');
      if (!parsed || !ALLOWED[parsed.mime]) {
        plan.push({
          cardId,
          contentType: parsed?.mime || 'unknown',
          bytes: parsed?.buffer.length || 0,
          sha256: '',
          targetPath: '',
          status: 'rejected',
          reason: 'unsupported content type',
        });
        continue;
      }
      if (parsed.buffer.length === 0 || parsed.buffer.length > MAX_LOGO_BYTES) {
        plan.push({
          cardId,
          contentType: parsed.mime,
          bytes: parsed.buffer.length,
          sha256: '',
          targetPath: '',
          status: 'rejected',
          reason: 'empty or oversized image',
        });
        continue;
      }

      const sha256 = crypto.createHash('sha256').update(parsed.buffer).digest('hex');
      const targetPath = `/uploads/logos/extracted/${sha256.slice(0, 16)}.${ALLOWED[parsed.mime]}`;
      const absolute = path.join(ROOT, 'public', targetPath.replace(/^\/+/, ''));

      plan.push({
        cardId,
        contentType: parsed.mime,
        bytes: parsed.buffer.length,
        sha256,
        targetPath,
        status: ctx.apply ? 'extracted' : 'planned',
      });

      if (ctx.apply && !fs.existsSync(absolute)) {
        fs.mkdirSync(path.dirname(absolute), { recursive: true });
        fs.writeFileSync(absolute, parsed.buffer);
      }
    }

    if (ctx.apply) {
      fs.mkdirSync(path.dirname(PLAN_FILE), { recursive: true });
      fs.writeFileSync(PLAN_FILE, JSON.stringify({ generatedAt: new Date().toISOString(), items: plan }, null, 2));
      fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    }

    return {
      changed: plan.filter((item) => item.status !== 'rejected').length,
      details: `${plan.length} embedded logo(s) found, ${plan.filter((i) => i.status === 'rejected').length} rejected`,
    };
  },
};

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const checkpoint: MigrationCheckpoint = readJson<MigrationCheckpoint>(CHECKPOINT_FILE, {});

  const result = await runMigrations({
    steps: [inventoryStep, logoStep],
    apply,
    checkpoint,
    log: (message) => console.log(message),
    onCheckpoint: (next) => {
      if (!apply) return;
      fs.mkdirSync(path.dirname(CHECKPOINT_FILE), { recursive: true });
      fs.writeFileSync(CHECKPOINT_FILE, JSON.stringify(next, null, 2));
    },
  });

  console.log(apply ? 'Migration plan applied (local files only).' : 'Dry run complete. Re-run with --apply to extract logos locally.');
  if (result.aborted) process.exitCode = 1;
}

void main();
