export type LookupType =
  | 'category'
  | 'shape'
  | 'frame_material'
  | 'power_type'
  | 'color';

/**
 * Lookup parsed from the uploaded workbook's hidden `_lookup` sheet.
 * `byType` maps entity type -> label -> ObjectId.
 */
export interface ImportLookup {
  present: boolean;
  byType: Map<LookupType, Map<string, string>>;
}

/**
 * Legacy name lookup loaded from the database. Values are arrays so duplicate
 * names can be rejected as ambiguous instead of silently resolving last-wins.
 */
export type RefMap = Map<string, string | string[]>;

export interface ImportRefMaps {
  categories: RefMap;
  shapes: RefMap;
  frameMaterials: RefMap;
  colors: RefMap;
  powerTypes: RefMap;
}

/** ObjectIds that still exist in the database and belong to the tenant. */
export interface ValidIdSets {
  category: Set<string>;
  shape: Set<string>;
  frame_material: Set<string>;
  power_type: Set<string>;
  color: Set<string>;
}

/** ObjectIds referenced by the uploaded sheet, before DB verification. */
export type CandidateIds = ValidIdSets;

export interface RawImportRow {
  [key: string]: unknown;
}

export interface ValidatedProductRow {
  sku: string;
  slug: string;
  model_name: string;
  seo_title: string;
  meta_description?: string;
  description: string;
  tags: string[];
  gender: 'MALE' | 'FEMALE' | 'UNISEX' | 'OTHER';
  lens_width: number;
  lens_height: number;
  frame_width: number;
  listing_price: number;
  price: number;
  discount_percent: number;
  raw_material_sourced_from?: string;
  lens_material?: string;
  frame_style: 'FULL_FRAME' | 'HALF_FRAME' | 'RIMLESS';
  frame_size: string[];
  power_type_ids: string[];
  color_ids: string[];
  shape_id?: string;
  frame_material_id?: string;
  category_id?: string;
  stock_quantity?: number;
  is_featured: boolean;
}

export interface RowError {
  column: string;
  value?: string;
  message: string;
}

export interface RowValidationResult {
  data?: ValidatedProductRow;
  /** Human-readable messages, kept for the existing report/UI. */
  errors: string[];
  /** Structured errors used to populate the report's `column` field. */
  details: RowError[];
}

export interface ParsedImageName {
  sku: string;
  /** 0 = thumbnail, 1-4 = extra gallery image. */
  slot: number;
  ignored?: boolean;
  reason?: string;
}
