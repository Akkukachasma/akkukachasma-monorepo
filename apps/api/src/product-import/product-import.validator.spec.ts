import { slugify, validateProductRow } from './product-import.validator';
import { ImportRefMaps } from './product-import.types';

const refs: ImportRefMaps = {
  categories: new Map([['eyeglasses', 'cat1']]),
  shapes: new Map([['round', 'shape1']]),
  frameMaterials: new Map([['metal', 'fm1']]),
  colors: new Map([['black', 'color1']]),
  powerTypes: new Map([['single vision', 'pt1']]),
};

const baseRow = {
  sku: 'SKU1',
  model_name: 'Crystal Vue X1',
  gender: 'MALE',
  frame_style: 'FULL_FRAME',
  frame_size: 'MEDIUM,WIDE',
  lens_width: '52',
  lens_height: '35',
  frame_width: '138',
  listing_price: '1999',
  price: '1499',
  colors: 'Black',
  power_types: 'Single Vision',
  shape: 'Round',
  frame_material: 'Metal',
  category: 'Eyeglasses',
};

describe('validateProductRow', () => {
  it('validates a row and resolves lookup names', () => {
    const result = validateProductRow(baseRow, refs);

    expect(result.errors).toEqual([]);
    expect(result.data).toMatchObject({
      sku: 'SKU1',
      slug: 'crystal-vue-x1',
      color_ids: ['color1'],
      power_type_ids: ['pt1'],
      shape_id: 'shape1',
      frame_material_id: 'fm1',
      category_id: 'cat1',
      frame_size: ['MEDIUM', 'WIDE'],
    });
    expect(result.data?.discount_percent).toBeCloseTo(25.01, 1);
  });

  it('reports missing required fields', () => {
    const result = validateProductRow({ sku: 'SKU1' }, refs);

    expect(result.data).toBeUndefined();
    expect(result.errors).toEqual(
      expect.arrayContaining([
        'model_name is required',
        'gender is required',
        'frame_style is required',
        'frame_size is required',
        'lens_width is required',
        'price is required',
      ]),
    );
  });

  it('reports unknown lookup names', () => {
    const result = validateProductRow(
      { ...baseRow, colors: 'Neon Pink' },
      refs,
    );

    expect(result.errors).toContain('colors "Neon Pink" not found');
  });

  it('uses an explicit slug when provided', () => {
    const result = validateProductRow(
      { ...baseRow, slug: 'custom-slug' },
      refs,
    );

    expect(result.data?.slug).toBe('custom-slug');
  });
});

describe('slugify', () => {
  it('matches the admin form slug format', () => {
    expect(slugify('Crystal Vue X1')).toBe('crystal-vue-x1');
    expect(slugify('  A/B  Test  ')).toBe('ab-test');
  });
});
