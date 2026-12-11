import { z } from 'zod';

/**
 * Single source of truth for import row rules.
 *
 * The same constants drive:
 *  - server-side validation (the Zod schema below), and
 *  - the Excel template's data validation / input hints.
 *
 * Keep the bounds generous: they exist to catch typos, not to model business
 * rules. Anything stricter belongs in the validator with a clear message.
 */
export const GENDERS = ['MALE', 'FEMALE', 'UNISEX', 'OTHER'] as const;
export const FRAME_STYLES = ['FULL_FRAME', 'HALF_FRAME', 'RIMLESS'] as const;
export const FRAME_SIZES = [
  'EXTRA_NARROW',
  'NARROW',
  'MEDIUM',
  'WIDE',
  'EXTRA_WIDE',
] as const;

export const IMPORT_LIMITS = {
  sku: { maxLength: 64 },
  model_name: { maxLength: 120 },
  slug: { maxLength: 120 },
  seo_title: { maxLength: 160 },
  meta_description: { maxLength: 320 },
  description: { maxLength: 5000 },
  tags: { maxItems: 20, maxLength: 40 },
  raw_material_sourced_from: { maxLength: 120 },
  lens_material: { maxLength: 120 },
  lens_width: { min: 1, max: 200 },
  lens_height: { min: 1, max: 200 },
  frame_width: { min: 1, max: 200 },
  listing_price: { min: 1, max: 10_000_000 },
  price: { min: 1, max: 10_000_000 },
  stock_quantity: { min: 0, max: 1_000_000 },
} as const;

/**
 * Validates the normalised row produced by `validateProductRow`. The
 * hand-rolled parser already enforces required fields, enums and positive
 * numbers; this schema adds the shared length/range bounds so the Excel rules
 * and the server cannot drift apart.
 */
export const validatedProductRowSchema = z.object({
  sku: z.string().min(1).max(IMPORT_LIMITS.sku.maxLength),
  slug: z.string().min(1).max(IMPORT_LIMITS.slug.maxLength),
  model_name: z.string().min(1).max(IMPORT_LIMITS.model_name.maxLength),
  seo_title: z.string().min(1).max(IMPORT_LIMITS.seo_title.maxLength),
  meta_description: z
    .string()
    .max(IMPORT_LIMITS.meta_description.maxLength)
    .optional(),
  description: z.string().min(1).max(IMPORT_LIMITS.description.maxLength),
  tags: z
    .array(z.string().max(IMPORT_LIMITS.tags.maxLength))
    .max(IMPORT_LIMITS.tags.maxItems),
  gender: z.enum(GENDERS),
  frame_style: z.enum(FRAME_STYLES),
  frame_size: z.array(z.enum(FRAME_SIZES)).min(1),
  lens_width: z
    .number()
    .min(IMPORT_LIMITS.lens_width.min)
    .max(IMPORT_LIMITS.lens_width.max),
  lens_height: z
    .number()
    .min(IMPORT_LIMITS.lens_height.min)
    .max(IMPORT_LIMITS.lens_height.max),
  frame_width: z
    .number()
    .min(IMPORT_LIMITS.frame_width.min)
    .max(IMPORT_LIMITS.frame_width.max),
  listing_price: z
    .number()
    .min(IMPORT_LIMITS.listing_price.min)
    .max(IMPORT_LIMITS.listing_price.max),
  price: z
    .number()
    .min(IMPORT_LIMITS.price.min)
    .max(IMPORT_LIMITS.price.max),
  stock_quantity: z
    .number()
    .int()
    .min(IMPORT_LIMITS.stock_quantity.min)
    .max(IMPORT_LIMITS.stock_quantity.max)
    .optional(),
  is_featured: z.boolean(),
  raw_material_sourced_from: z
    .string()
    .max(IMPORT_LIMITS.raw_material_sourced_from.maxLength)
    .optional(),
  lens_material: z
    .string()
    .max(IMPORT_LIMITS.lens_material.maxLength)
    .optional(),
  color_ids: z.array(z.string()),
  power_type_ids: z.array(z.string()),
  shape_id: z.string().optional(),
  frame_material_id: z.string().optional(),
  category_id: z.string().optional(),
});
