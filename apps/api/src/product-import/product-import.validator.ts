import { computeDiscountPercent } from '../../lib/utils';
import {
  FRAME_SIZES,
  FRAME_STYLES,
  GENDERS,
  validatedProductRowSchema,
} from './product-import.schema';
import {
  CandidateIds,
  ImportLookup,
  ImportRefMaps,
  LookupType,
  RawImportRow,
  RowError,
  RowValidationResult,
  ValidatedProductRow,
  ValidIdSets,
} from './product-import.types';

type AddError = (
  column: string,
  value: string | undefined,
  message: string,
) => void;

interface RefField {
  field: string;
  type: LookupType;
  mapKey: keyof ImportRefMaps;
  single: boolean;
}

const REF_FIELDS: RefField[] = [
  { field: 'colors', type: 'color', mapKey: 'colors', single: false },
  {
    field: 'power_types',
    type: 'power_type',
    mapKey: 'powerTypes',
    single: false,
  },
  { field: 'shape', type: 'shape', mapKey: 'shapes', single: true },
  {
    field: 'frame_material',
    type: 'frame_material',
    mapKey: 'frameMaterials',
    single: true,
  },
  { field: 'category', type: 'category', mapKey: 'categories', single: true },
];

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function cellToString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    const v = value as {
      text?: unknown;
      richText?: Array<{ text?: string }>;
      result?: unknown;
    };
    if (typeof v.text === 'string') return v.text.trim();
    if (Array.isArray(v.richText)) {
      return v.richText.map((part) => part.text ?? '').join('').trim();
    }
    if (v.result !== undefined) return cellToString(v.result);
  }
  return String(value).trim();
}

function parseNumber(
  value: unknown,
  field: string,
  addError: AddError,
  required = true,
  allowZero = false,
): number | undefined {
  const raw = cellToString(value).replace(/,/g, '');
  if (!raw) {
    if (required) addError(field, '', `${field} is required`);
    return undefined;
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || (allowZero ? n < 0 : n <= 0)) {
    addError(
      field,
      raw,
      `${field} must be a ${allowZero ? 'non-negative' : 'positive'} number`,
    );
    return undefined;
  }
  return n;
}

function parseEnum<T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[],
  addError: AddError,
  required = true,
): T | undefined {
  const raw = cellToString(value)
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
  if (!raw) {
    if (required) addError(field, '', `${field} is required`);
    return undefined;
  }
  if (!allowed.includes(raw as T)) {
    addError(field, raw, `${field} must be one of ${allowed.join(', ')}`);
    return undefined;
  }
  return raw as T;
}

function parseList(value: unknown): string[] {
  return cellToString(value)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Reads a multi-value field from either the new indexed columns
 * (`colors_1`, `colors_2`, ...) or the legacy comma-separated column
 * (`colors`). Indexed columns win when present.
 */
function collectValues(
  raw: RawImportRow,
  base: string,
): Array<{ column: string; value: string }> {
  const pattern = new RegExp(`^${base}_(\\d+)$`);
  const indexed: Array<{ index: number; column: string; value: string }> = [];

  for (const key of Object.keys(raw)) {
    const match = key.match(pattern);
    if (!match) continue;
    const value = cellToString(raw[key]);
    if (value) indexed.push({ index: Number(match[1]), column: key, value });
  }

  if (indexed.length > 0) {
    indexed.sort((a, b) => a.index - b.index);
    return indexed.map(({ column, value }) => ({ column, value }));
  }

  return parseList(raw[base]).map((value) => ({ column: base, value }));
}

function resolveRefValues(
  values: Array<{ column: string; value: string }>,
  ref: RefField,
  refs: ImportRefMaps,
  lookup: ImportLookup | undefined,
  validIds: ValidIdSets | undefined,
  addError: AddError,
): string[] {
  if (ref.single && values.length > 1) {
    addError(
      ref.field,
      values.map((item) => item.value).join(', '),
      `${ref.field} accepts a single value`,
    );
    return [];
  }

  const ids: string[] = [];

  for (const { column, value } of values) {
    if (lookup?.present) {
      const id = lookup.byType.get(ref.type)?.get(value);
      if (!id) {
        addError(column, value, `${column} "${value}" not found in _lookup`);
        continue;
      }
      if (validIds && !validIds[ref.type].has(id)) {
        addError(column, value, `${column} "${value}" no longer exists`);
        continue;
      }
      ids.push(id);
      continue;
    }

    const entry = refs[ref.mapKey].get(value.toLowerCase());
    if (!entry) {
      addError(ref.field, value, `${ref.field} "${value}" not found`);
      continue;
    }
    if (Array.isArray(entry)) {
      if (entry.length > 1) {
        addError(
          ref.field,
          value,
          `${ref.field} "${value}" is ambiguous (matches ${entry.length} records)`,
        );
        continue;
      }
      ids.push(entry[0]);
      continue;
    }
    ids.push(entry);
  }

  return ids;
}

/**
 * Collects every ObjectId referenced by the sheet so the service can verify
 * them against the database in one batch before validating rows.
 */
export function collectCandidateIds(
  rows: RawImportRow[],
  lookup: ImportLookup,
): CandidateIds {
  const ids: CandidateIds = {
    category: new Set(),
    shape: new Set(),
    frame_material: new Set(),
    power_type: new Set(),
    color: new Set(),
  };

  if (!lookup.present) return ids;

  for (const raw of rows) {
    for (const ref of REF_FIELDS) {
      for (const { value } of collectValues(raw, ref.field)) {
        const id = lookup.byType.get(ref.type)?.get(value);
        if (id) ids[ref.type].add(id);
      }
    }
  }

  return ids;
}

export function validateProductRow(
  raw: RawImportRow,
  refs: ImportRefMaps,
  lookup?: ImportLookup,
  validIds?: ValidIdSets,
): RowValidationResult {
  const errors: string[] = [];
  const details: RowError[] = [];

  const addError: AddError = (column, value, message) => {
    errors.push(message);
    details.push({ column, value, message });
  };

  const sku = cellToString(raw.sku);
  if (!sku) addError('sku', '', 'sku is required');

  const model_name = cellToString(raw.model_name);
  if (!model_name) addError('model_name', '', 'model_name is required');

  const seo_title = cellToString(raw.seo_title) || model_name;
  const description = cellToString(raw.description) || model_name;
  const meta_description = cellToString(raw.meta_description) || undefined;
  const tags = parseList(raw.tags);

  const gender = parseEnum(raw.gender, 'gender', GENDERS, addError);
  const frame_style = parseEnum(
    raw.frame_style,
    'frame_style',
    FRAME_STYLES,
    addError,
  );

  const frame_size: string[] = [];
  for (const { column, value } of collectValues(raw, 'frame_size')) {
    const normalized = value.toUpperCase().replace(/[\s-]+/g, '_');
    if (!FRAME_SIZES.includes(normalized as (typeof FRAME_SIZES)[number])) {
      addError(column, value, `frame_size "${normalized}" is invalid`);
      continue;
    }
    frame_size.push(normalized);
  }
  if (frame_size.length === 0) {
    addError('frame_size_1', '', 'frame_size is required');
  }

  const lens_width = parseNumber(raw.lens_width, 'lens_width', addError);
  const lens_height = parseNumber(raw.lens_height, 'lens_height', addError);
  const frame_width = parseNumber(raw.frame_width, 'frame_width', addError);
  const listing_price = parseNumber(
    raw.listing_price,
    'listing_price',
    addError,
  );
  const price = parseNumber(raw.price, 'price', addError);
  const stock_quantity = parseNumber(
    raw.stock_quantity,
    'stock_quantity',
    addError,
    false,
    true,
  );

  const power_type_ids = resolveRefValues(
    collectValues(raw, 'power_types'),
    REF_FIELDS[1],
    refs,
    lookup,
    validIds,
    addError,
  );
  const color_ids = resolveRefValues(
    collectValues(raw, 'colors'),
    REF_FIELDS[0],
    refs,
    lookup,
    validIds,
    addError,
  );
  const shape_id = resolveRefValues(
    collectValues(raw, 'shape'),
    REF_FIELDS[2],
    refs,
    lookup,
    validIds,
    addError,
  )[0];
  const frame_material_id = resolveRefValues(
    collectValues(raw, 'frame_material'),
    REF_FIELDS[3],
    refs,
    lookup,
    validIds,
    addError,
  )[0];
  const category_id = resolveRefValues(
    collectValues(raw, 'category'),
    REF_FIELDS[4],
    refs,
    lookup,
    validIds,
    addError,
  )[0];

  const slug = cellToString(raw.slug) || slugify(model_name);
  if (!slug) {
    addError('slug', '', 'slug could not be generated from model_name');
  }

  const is_featured = ['true', '1', 'yes', 'y'].includes(
    cellToString(raw.is_featured).toLowerCase(),
  );
  const raw_material_sourced_from =
    cellToString(raw.raw_material_sourced_from) || undefined;
  const lens_material = cellToString(raw.lens_material) || undefined;

  if (errors.length > 0) return { errors, details };

  const data: ValidatedProductRow = {
    sku,
    slug,
    model_name,
    seo_title,
    meta_description,
    description,
    tags,
    gender: gender!,
    lens_width: lens_width!,
    lens_height: lens_height!,
    frame_width: frame_width!,
    listing_price: listing_price!,
    price: price!,
    discount_percent: computeDiscountPercent(price!, listing_price!),
    raw_material_sourced_from,
    lens_material,
    frame_style: frame_style!,
    frame_size,
    power_type_ids,
    color_ids,
    shape_id,
    frame_material_id,
    category_id,
    stock_quantity,
    is_featured,
  };

  // Shared length/range rules. The parser above already enforces required
  // fields, enums and positive numbers; this adds the bounds used by the
  // Excel template so both sides stay in sync.
  const parsed = validatedProductRowSchema.safeParse(data);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const column = String(issue.path[0] ?? 'row');
      addError(column, undefined, `${column}: ${issue.message}`);
    }
    return { errors, details };
  }

  return { data, errors: [], details: [] };
}
