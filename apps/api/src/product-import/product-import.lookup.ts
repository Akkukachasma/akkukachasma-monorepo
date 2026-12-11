import { PrismaService } from '../prisma/prisma.service';
import { LookupType } from './product-import.types';

export interface LookupRecord {
  type: LookupType;
  id: string;
  label: string;
}

export interface LookupData {
  records: LookupRecord[];
  byType: Map<LookupType, LookupRecord[]>;
}

interface LabelSource {
  id: string;
  title?: string | null;
  name?: string | null;
  color?: string | null;
}

/**
 * Builds the label -> ObjectId lookup used by the template and the parser.
 *
 * Labels are unique per entity type. When two records share a name we fall
 * back to the Color `color` field, then to a short id suffix. Records are
 * sorted by id so labels stay stable between downloads.
 */
function buildLabels(rows: LabelSource[], type: LookupType): LookupRecord[] {
  const sorted = [...rows].sort((a, b) => a.id.localeCompare(b.id));
  const used = new Set<string>();
  const records: LookupRecord[] = [];

  for (const row of sorted) {
    const base = (row.title ?? row.name ?? '').trim() || row.id;
    let label = base;

    if (used.has(label)) {
      if (type === 'color' && row.color && !used.has(row.color)) {
        label = row.color;
      } else {
        label = `${base} #${row.id.slice(-6)}`;
      }

      let suffix = 2;
      while (used.has(label)) {
        label = `${base} #${row.id.slice(-6)}-${suffix++}`;
      }
    }

    used.add(label);
    records.push({ type, id: row.id, label });
  }

  return records;
}

/**
 * Loads every reference record. These are shared catalog records: the admin
 * list endpoints (e.g. GET /categories) do not scope by owner, so the template
 * and the parser must use the same global scope. `user_id` is the creator, not
 * a tenant boundary.
 */
export async function loadLookup(prisma: PrismaService): Promise<LookupData> {
  const [categories, shapes, frameMaterials, powerTypes, colors] =
    await Promise.all([
      prisma.category.findMany({
        select: { id: true, title: true },
      }),
      prisma.shape.findMany({
        select: { id: true, title: true },
      }),
      prisma.frameMaterial.findMany({
        select: { id: true, title: true },
      }),
      prisma.powerType.findMany({
        select: { id: true, title: true },
      }),
      prisma.color.findMany({
        select: { id: true, name: true, color: true },
      }),
    ]);

  const records: LookupRecord[] = [
    ...buildLabels(categories, 'category'),
    ...buildLabels(shapes, 'shape'),
    ...buildLabels(frameMaterials, 'frame_material'),
    ...buildLabels(powerTypes, 'power_type'),
    ...buildLabels(colors, 'color'),
  ];

  const byType = new Map<LookupType, LookupRecord[]>();
  for (const record of records) {
    const list = byType.get(record.type) ?? [];
    list.push(record);
    byType.set(record.type, list);
  }

  return { records, byType };
}
