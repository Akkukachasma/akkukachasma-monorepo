import { Injectable, Logger } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { PrismaService } from '../prisma/prisma.service';
import { loadLookup, LookupData } from './product-import.lookup';
import {
  FRAME_SIZES,
  FRAME_STYLES,
  GENDERS,
  IMPORT_LIMITS,
} from './product-import.schema';
import { LookupType } from './product-import.types';
import { createZip } from './product-import.zip';

const LOOKUP_SHEET = '_lookup';
const PRODUCTS_SHEET = 'Products';
const REFERENCE_SHEET = 'Reference';
const MAX_DATA_ROW = 5000;

const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// 1x1 transparent PNG used for the sample bundle's placeholder images.
const PLACEHOLDER_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

type ColumnKind = 'text' | 'number' | 'integer' | 'enum' | 'ref' | 'boolean';

interface ColumnDef {
  header: string;
  key: string;
  width: number;
  kind: ColumnKind;
  required?: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
  lookupType?: LookupType;
  enumValues?: readonly string[];
  prompt?: string;
}

interface MultiValueCounts {
  colors: number;
  powerTypes: number;
  frameSizes: number;
}

type TemplateVariant = 'blank' | 'sample' | 'failure';

export interface TemplateOptions {
  tenantId: string;
  variant: TemplateVariant;
}

export interface TemplateFile {
  buffer: Buffer;
  filename: string;
  contentType: string;
}

@Injectable()
export class ProductImportTemplateService {
  private readonly logger = new Logger(ProductImportTemplateService.name);

  constructor(private readonly prisma: PrismaService) {}

  async build(options: TemplateOptions): Promise<TemplateFile> {
    const { workbook } = await this.generate(options.variant);
    return {
      buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
      filename:
        options.variant === 'sample'
          ? 'product-import-sample.xlsx'
          : options.variant === 'failure'
            ? 'product-import-failure.xlsx'
            : 'product-import-template.xlsx',
      contentType: XLSX_CONTENT_TYPE,
    };
  }

  /**
   * Sample download: the xlsx plus a matching images.zip, bundled together so
   * the pair can be uploaded as-is.
   */
  async buildSampleBundle(options: { tenantId: string }): Promise<TemplateFile> {
    return this.buildBundle('sample');
  }

  /** Same bundle, but with rows that fail validation on purpose. */
  async buildFailureBundle(options: { tenantId: string }): Promise<TemplateFile> {
    return this.buildBundle('failure');
  }

  private async buildBundle(
    variant: 'sample' | 'failure',
  ): Promise<TemplateFile> {
    const { workbook, prefix } = await this.generate(variant);
    const xlsx = Buffer.from(await workbook.xlsx.writeBuffer());
    const skus =
      variant === 'sample'
        ? this.sampleSkus(prefix)
        : this.failureSkus(prefix);
    const imagesZip = createZip(
      skus.map((sku) => ({
        name: `${sku}.png`,
        data: PLACEHOLDER_PNG,
      })),
    );
    const bundle = createZip([
      { name: `product-import-${variant}.xlsx`, data: xlsx },
      { name: 'images.zip', data: imagesZip },
    ]);

    return {
      buffer: bundle,
      filename: `product-import-${variant}.zip`,
      contentType: 'application/zip',
    };
  }

  private async generate(
    variant: TemplateVariant,
  ): Promise<{ workbook: ExcelJS.Workbook; prefix: string }> {
    const [lookup, counts] = await Promise.all([
      loadLookup(this.prisma),
      this.computeMultiValueCounts(),
    ]);
    const prefix = variant === 'failure' ? failurePrefix() : samplePrefix();
    const workbook = this.buildWorkbook(lookup, counts, variant, prefix);
    return { workbook, prefix };
  }

  private buildWorkbook(
    lookup: LookupData,
    counts: MultiValueCounts,
    variant: TemplateVariant,
    prefix: string,
  ): ExcelJS.Workbook {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Akku Ka Chasma';
    workbook.created = new Date();

    const columns = this.buildColumns(counts);
    const products = workbook.addWorksheet(PRODUCTS_SHEET);
    products.columns = columns.map((column) => ({
      header: column.header,
      key: column.key,
      width: column.width,
    }));
    products.getRow(1).font = { bold: true };
    products.views = [{ state: 'frozen', ySplit: 1 }];

    const { ranges } = this.buildLookupSheet(workbook, lookup);
    this.addDefinedNames(workbook, ranges);
    this.addDataValidations(products, columns, ranges);
    this.addConditionalFormatting(products, columns);

    if (variant === 'sample') {
      this.addSampleRows(products, columns, lookup, prefix);
    } else if (variant === 'failure') {
      this.addFailureRows(products, columns, lookup, prefix);
    }

    this.buildReferenceSheet(workbook, lookup);
    return workbook;
  }

  private buildColumns(counts: MultiValueCounts): ColumnDef[] {
    const columns: ColumnDef[] = [
      {
        header: 'sku',
        key: 'sku',
        width: 22,
        kind: 'text',
        required: true,
        maxLength: IMPORT_LIMITS.sku.maxLength,
        prompt: 'Unique SKU / model number. Must match the image file name.',
      },
      {
        header: 'model_name',
        key: 'model_name',
        width: 28,
        kind: 'text',
        required: true,
        maxLength: IMPORT_LIMITS.model_name.maxLength,
      },
      {
        header: 'slug',
        key: 'slug',
        width: 28,
        kind: 'text',
        maxLength: IMPORT_LIMITS.slug.maxLength,
        prompt: 'Optional. Generated from model_name when blank.',
      },
      {
        header: 'seo_title',
        key: 'seo_title',
        width: 36,
        kind: 'text',
        maxLength: IMPORT_LIMITS.seo_title.maxLength,
      },
      {
        header: 'meta_description',
        key: 'meta_description',
        width: 50,
        kind: 'text',
        maxLength: IMPORT_LIMITS.meta_description.maxLength,
      },
      {
        header: 'description',
        key: 'description',
        width: 50,
        kind: 'text',
        maxLength: IMPORT_LIMITS.description.maxLength,
      },
      {
        header: 'tags',
        key: 'tags',
        width: 24,
        kind: 'text',
        maxLength: IMPORT_LIMITS.tags.maxLength * IMPORT_LIMITS.tags.maxItems,
        prompt: 'Comma separated tags.',
      },
      {
        header: 'gender',
        key: 'gender',
        width: 14,
        kind: 'enum',
        required: true,
        enumValues: GENDERS,
      },
      {
        header: 'frame_style',
        key: 'frame_style',
        width: 16,
        kind: 'enum',
        required: true,
        enumValues: FRAME_STYLES,
      },
    ];

    for (let index = 1; index <= counts.frameSizes; index++) {
      columns.push({
        header: `frame_size_${index}`,
        key: `frame_size_${index}`,
        width: 18,
        kind: 'enum',
        required: index === 1,
        enumValues: FRAME_SIZES,
        prompt: 'Select a frame size.',
      });
    }

    columns.push(
      {
        header: 'lens_width',
        key: 'lens_width',
        width: 14,
        kind: 'number',
        required: true,
        min: IMPORT_LIMITS.lens_width.min,
        max: IMPORT_LIMITS.lens_width.max,
      },
      {
        header: 'lens_height',
        key: 'lens_height',
        width: 14,
        kind: 'number',
        required: true,
        min: IMPORT_LIMITS.lens_height.min,
        max: IMPORT_LIMITS.lens_height.max,
      },
      {
        header: 'frame_width',
        key: 'frame_width',
        width: 14,
        kind: 'number',
        required: true,
        min: IMPORT_LIMITS.frame_width.min,
        max: IMPORT_LIMITS.frame_width.max,
      },
      {
        header: 'listing_price',
        key: 'listing_price',
        width: 16,
        kind: 'number',
        required: true,
        min: IMPORT_LIMITS.listing_price.min,
        max: IMPORT_LIMITS.listing_price.max,
      },
      {
        header: 'price',
        key: 'price',
        width: 14,
        kind: 'number',
        required: true,
        min: IMPORT_LIMITS.price.min,
        max: IMPORT_LIMITS.price.max,
      },
      {
        header: 'stock_quantity',
        key: 'stock_quantity',
        width: 16,
        kind: 'integer',
        min: IMPORT_LIMITS.stock_quantity.min,
        max: IMPORT_LIMITS.stock_quantity.max,
      },
    );

    for (let index = 1; index <= counts.colors; index++) {
      columns.push({
        header: `colors_${index}`,
        key: `colors_${index}`,
        width: 24,
        kind: 'ref',
        lookupType: 'color',
        prompt: 'Select a color from the list.',
      });
    }

    for (let index = 1; index <= counts.powerTypes; index++) {
      columns.push({
        header: `power_types_${index}`,
        key: `power_types_${index}`,
        width: 24,
        kind: 'ref',
        lookupType: 'power_type',
        prompt: 'Select a power type from the list.',
      });
    }

    columns.push(
      {
        header: 'shape',
        key: 'shape',
        width: 20,
        kind: 'ref',
        lookupType: 'shape',
        prompt: 'Select a shape from the list.',
      },
      {
        header: 'frame_material',
        key: 'frame_material',
        width: 22,
        kind: 'ref',
        lookupType: 'frame_material',
        prompt: 'Select a frame material from the list.',
      },
      {
        header: 'category',
        key: 'category',
        width: 22,
        kind: 'ref',
        lookupType: 'category',
        prompt: 'Select a category from the list.',
      },
      {
        header: 'raw_material_sourced_from',
        key: 'raw_material_sourced_from',
        width: 28,
        kind: 'text',
        maxLength: IMPORT_LIMITS.raw_material_sourced_from.maxLength,
      },
      {
        header: 'lens_material',
        key: 'lens_material',
        width: 24,
        kind: 'text',
        maxLength: IMPORT_LIMITS.lens_material.maxLength,
      },
      {
        header: 'is_featured',
        key: 'is_featured',
        width: 14,
        kind: 'boolean',
        enumValues: ['TRUE', 'FALSE'],
      },
    );

    return columns;
  }

  private buildLookupSheet(
    workbook: ExcelJS.Workbook,
    lookup: LookupData,
  ): { sheet: ExcelJS.Worksheet; ranges: Map<string, string> } {
    const sheet = workbook.addWorksheet(LOOKUP_SHEET);
    sheet.columns = [
      { header: 'type', key: 'type', width: 18 },
      { header: 'label', key: 'label', width: 40 },
      { header: 'id', key: 'id', width: 28 },
    ];
    sheet.getRow(1).font = { bold: true };

    const ranges = new Map<string, string>();
    let row = 2;

    const addBlock = (
      type: string,
      records: Array<{ label: string; id?: string }>,
    ) => {
      if (records.length === 0) return;
      const start = row;
      for (const record of records) {
        sheet.getCell(row, 1).value = type;
        sheet.getCell(row, 2).value = record.label;
        sheet.getCell(row, 3).value = record.id ?? '';
        row++;
      }
      ranges.set(type, `${LOOKUP_SHEET}!$B$${start}:$B$${row - 1}`);
    };

    addBlock('category', lookup.byType.get('category') ?? []);
    addBlock('shape', lookup.byType.get('shape') ?? []);
    addBlock('frame_material', lookup.byType.get('frame_material') ?? []);
    addBlock('power_type', lookup.byType.get('power_type') ?? []);
    addBlock('color', lookup.byType.get('color') ?? []);
    addBlock(
      'gender',
      GENDERS.map((value) => ({ label: value })),
    );
    addBlock(
      'frame_style',
      FRAME_STYLES.map((value) => ({ label: value })),
    );
    addBlock(
      'frame_size',
      FRAME_SIZES.map((value) => ({ label: value })),
    );
    addBlock(
      'is_featured',
      ['TRUE', 'FALSE'].map((value) => ({ label: value })),
    );

    sheet.state = 'hidden';
    return { sheet, ranges };
  }

  private addDefinedNames(
    workbook: ExcelJS.Workbook,
    ranges: Map<string, string>,
  ): void {
    for (const [type, range] of ranges) {
      workbook.definedNames.add(range, `ref_${type}`);
    }
  }

  private addDataValidations(
    sheet: ExcelJS.Worksheet,
    columns: ColumnDef[],
    ranges: Map<string, string>,
  ): void {
    const validations = (sheet as unknown as {
      dataValidations: {
        add: (address: string, validation: ExcelJS.DataValidation) => void;
      };
    }).dataValidations;

    columns.forEach((column, index) => {
      const letter = sheet.getColumn(index + 1).letter;
      const range = `${letter}2:${letter}${MAX_DATA_ROW}`;
      const base = {
        allowBlank: !column.required,
        showInputMessage: true,
        promptTitle: column.header,
        prompt: column.prompt ?? this.defaultPrompt(column),
        showErrorMessage: true,
        errorTitle: 'Invalid value',
      };

      if (
        column.kind === 'enum' ||
        column.kind === 'ref' ||
        column.kind === 'boolean'
      ) {
        const key =
          column.kind === 'ref'
            ? column.lookupType!
            : column.key.replace(/_\d+$/, '');
        if (!ranges.has(key)) return;
        validations.add(range, {
          ...base,
          type: 'list',
          formulae: [`ref_${key}`],
          error: `Choose a value from the ${column.header} list.`,
        });
        return;
      }

      if (column.kind === 'number' || column.kind === 'integer') {
        validations.add(range, {
          ...base,
          type: column.kind === 'integer' ? 'whole' : 'decimal',
          operator: 'between',
          formulae: [column.min ?? 0, column.max ?? Number.MAX_SAFE_INTEGER],
          error: `${column.header} must be between ${column.min} and ${column.max}.`,
        });
        return;
      }

      if (column.maxLength) {
        // The SKU column gets a combined custom rule below (length +
        // uniqueness); adding a second validation for the same range would
        // overwrite it because ExcelJS keys validations by address.
        if (column.key === 'sku') return;
        validations.add(range, {
          ...base,
          type: 'textLength',
          operator: 'lessThanOrEqual',
          formulae: [column.maxLength],
          error: `${column.header} must be at most ${column.maxLength} characters.`,
        });
      }
    });

    const skuIndex = columns.findIndex((column) => column.key === 'sku');
    if (skuIndex >= 0) {
      const letter = sheet.getColumn(skuIndex + 1).letter;
      validations.add(`${letter}2:${letter}${MAX_DATA_ROW}`, {
        type: 'custom',
        allowBlank: false,
        showInputMessage: true,
        promptTitle: 'sku',
        prompt: `Unique within this sheet, up to ${IMPORT_LIMITS.sku.maxLength} characters.`,
        showErrorMessage: true,
        errorTitle: 'Invalid SKU',
        error: `SKU must be unique within the sheet and at most ${IMPORT_LIMITS.sku.maxLength} characters.`,
        formulae: [
          `AND(${letter}2<>"",LEN(${letter}2)<=${IMPORT_LIMITS.sku.maxLength},COUNTIF($${letter}$2:$${letter}$${MAX_DATA_ROW},${letter}2)=1)`,
        ],
      });
    }
  }

  private addConditionalFormatting(
    sheet: ExcelJS.Worksheet,
    columns: ColumnDef[],
  ): void {
    const lastColumn = sheet.getColumn(columns.length).letter;
    let priority = 1;

    columns.forEach((column, index) => {
      if (!column.required) return;
      const letter = sheet.getColumn(index + 1).letter;
      sheet.addConditionalFormatting({
        ref: `${letter}2:${letter}${MAX_DATA_ROW}`,
        rules: [
          {
            type: 'expression',
            priority: priority++,
            formulae: [
              `AND(COUNTA($A2:$${lastColumn}2)>0,${letter}2="")`,
            ],
            style: {
              fill: {
                type: 'pattern',
                pattern: 'solid',
                bgColor: { argb: 'FFFFC7CE' },
              },
            },
          },
        ],
      });
    });

    const skuIndex = columns.findIndex((column) => column.key === 'sku');
    if (skuIndex >= 0) {
      const letter = sheet.getColumn(skuIndex + 1).letter;
      sheet.addConditionalFormatting({
        ref: `${letter}2:${letter}${MAX_DATA_ROW}`,
        rules: [
          {
            type: 'expression',
            priority: priority++,
            formulae: [
              `AND(${letter}2<>"",COUNTIF($${letter}$2:$${letter}$${MAX_DATA_ROW},${letter}2)>1)`,
            ],
            style: {
              fill: {
                type: 'pattern',
                pattern: 'solid',
                bgColor: { argb: 'FFFFEB9C' },
              },
            },
          },
        ],
      });
    }
  }

  private addSampleRows(
    sheet: ExcelJS.Worksheet,
    columns: ColumnDef[],
    lookup: LookupData,
    prefix: string,
  ): void {
    const colors = lookup.byType.get('color') ?? [];
    const powerTypes = lookup.byType.get('power_type') ?? [];
    const shapes = lookup.byType.get('shape') ?? [];
    const frameMaterials = lookup.byType.get('frame_material') ?? [];
    const categories = lookup.byType.get('category') ?? [];

    const base: Record<string, unknown> = {
      gender: 'UNISEX',
      frame_style: 'FULL_FRAME',
      lens_width: 52,
      lens_height: 42,
      frame_width: 140,
      listing_price: 2999,
      price: 1999,
      stock_quantity: 10,
      is_featured: 'FALSE',
      tags: 'sample, import',
      seo_title: 'Sample product',
      description: 'Sample product created by the bulk import template.',
      raw_material_sourced_from: 'Imported International',
      lens_material: 'Demo Polycarbonate',
    };

    const rows: Array<Record<string, unknown>> = [
      {
        ...base,
        sku: `${prefix}-1`,
        model_name: 'Sample Aviator',
        frame_size_1: 'MEDIUM',
        frame_size_2: 'WIDE',
        colors_1: colors[0]?.label ?? '',
        colors_2: colors[1]?.label ?? '',
        power_types_1: powerTypes[0]?.label ?? '',
        power_types_2: powerTypes[1]?.label ?? '',
        shape: shapes[0]?.label ?? '',
        frame_material: frameMaterials[0]?.label ?? '',
        category: categories[0]?.label ?? '',
      },
      {
        ...base,
        sku: `${prefix}-2`,
        model_name: 'Sample Aviator',
        frame_size_1: 'MEDIUM',
        frame_size_2: 'WIDE',
        colors_1: colors[2]?.label ?? colors[0]?.label ?? '',
        power_types_1: powerTypes[0]?.label ?? '',
        power_types_2: powerTypes[1]?.label ?? '',
        shape: shapes[0]?.label ?? '',
        frame_material: frameMaterials[0]?.label ?? '',
        category: categories[0]?.label ?? '',
      },
      {
        ...base,
        sku: `${prefix}-3`,
        model_name: 'Sample Round',
        frame_size_1: 'NARROW',
        colors_1: colors[0]?.label ?? '',
        power_types_1: powerTypes[0]?.label ?? '',
        shape: shapes[1]?.label ?? shapes[0]?.label ?? '',
        frame_material: frameMaterials[0]?.label ?? '',
        category: categories[0]?.label ?? '',
      },
    ];

    for (const row of rows) {
      const values: Record<string, unknown> = {};
      for (const column of columns) {
        values[column.key] = row[column.key] ?? '';
      }
      sheet.addRow(values);
    }
  }

  /**
   * 10 rows: 6 valid, 4 failing for different reasons (empty gender, out-of-range
   * lens_width, unknown shape, duplicate SKU). Images exist only for the valid
   * SKUs, so the failing rows fail before the thumbnail check.
   */
  private addFailureRows(
    sheet: ExcelJS.Worksheet,
    columns: ColumnDef[],
    lookup: LookupData,
    prefix: string,
  ): void {
    const colors = lookup.byType.get('color') ?? [];
    const powerTypes = lookup.byType.get('power_type') ?? [];
    const shapes = lookup.byType.get('shape') ?? [];
    const frameMaterials = lookup.byType.get('frame_material') ?? [];
    const categories = lookup.byType.get('category') ?? [];

    const base: Record<string, unknown> = {
      gender: 'UNISEX',
      frame_style: 'FULL_FRAME',
      frame_size_1: 'MEDIUM',
      lens_width: 52,
      lens_height: 42,
      frame_width: 140,
      listing_price: 2999,
      price: 1999,
      stock_quantity: 10,
      is_featured: 'FALSE',
      colors_1: colors[0]?.label ?? '',
      power_types_1: powerTypes[0]?.label ?? '',
      shape: shapes[0]?.label ?? '',
      frame_material: frameMaterials[0]?.label ?? '',
      category: categories[0]?.label ?? '',
    };

    const rows: Array<Record<string, unknown>> = [
      { ...base, sku: `${prefix}-1`, model_name: 'Failure Test 1' },
      { ...base, sku: `${prefix}-2`, model_name: 'Failure Test 2' },
      { ...base, sku: `${prefix}-3`, model_name: 'Failure Test 3' },
      { ...base, sku: `${prefix}-4`, model_name: 'Failure Test 4' },
      { ...base, sku: `${prefix}-5`, model_name: 'Failure Test 5' },
      { ...base, sku: `${prefix}-6`, model_name: 'Failure Test 6' },
      { ...base, sku: `${prefix}-7`, model_name: 'Failure Test 7', gender: '' },
      {
        ...base,
        sku: `${prefix}-8`,
        model_name: 'Failure Test 8',
        lens_width: 500,
      },
      {
        ...base,
        sku: `${prefix}-9`,
        model_name: 'Failure Test 9',
        shape: 'Triangle',
      },
      { ...base, sku: `${prefix}-1`, model_name: 'Failure Test 10' },
    ];

    for (const row of rows) {
      const values: Record<string, unknown> = {};
      for (const column of columns) {
        values[column.key] = row[column.key] ?? '';
      }
      sheet.addRow(values);
    }
  }

  private buildReferenceSheet(
    workbook: ExcelJS.Workbook,
    lookup: LookupData,
  ): void {
    const sheet = workbook.addWorksheet(REFERENCE_SHEET);
    sheet.columns = [
      { header: 'Field', key: 'field', width: 28 },
      { header: 'Allowed values / notes', key: 'values', width: 110 },
    ];
    sheet.getRow(1).font = { bold: true };

    const labels = (type: LookupType) =>
      (lookup.byType.get(type) ?? []).map((record) => record.label).join(', ') ||
      '(none)';

    sheet.addRows([
      {
        field: '_lookup',
        values:
          'Hidden sheet. Do not edit or delete it; the importer uses it to resolve names to IDs.',
      },
      { field: 'gender', values: GENDERS.join(', ') },
      { field: 'frame_style', values: FRAME_STYLES.join(', ') },
      {
        field: 'frame_size_1..N',
        values: `${FRAME_SIZES.join(', ')} (one value per column)`,
      },
      { field: 'is_featured', values: 'TRUE / FALSE' },
      { field: 'category', values: labels('category') },
      { field: 'shape', values: labels('shape') },
      { field: 'frame_material', values: labels('frame_material') },
      { field: 'colors_1..N', values: labels('color') },
      { field: 'power_types_1..N', values: labels('power_type') },
      {
        field: 'images',
        values:
          'ZIP: <sku>.png = thumbnail; <sku>_1.png ... = extras. jpg/jpeg/png/webp, max 10MB each.',
      },
    ]);
  }

  private defaultPrompt(column: ColumnDef): string {
    if (column.kind === 'ref') {
      return `Select a ${column.lookupType?.replace('_', ' ')} from the list.`;
    }
    if (column.kind === 'enum') {
      return `Select one of: ${column.enumValues?.join(', ')}.`;
    }
    if (column.kind === 'boolean') {
      return 'Select TRUE or FALSE.';
    }
    if (column.kind === 'number' || column.kind === 'integer') {
      return `Enter a number between ${column.min} and ${column.max}.`;
    }
    if (column.maxLength) {
      return `Up to ${column.maxLength} characters.`;
    }
    return '';
  }

  private sampleSkus(prefix: string): string[] {
    return [`${prefix}-1`, `${prefix}-2`, `${prefix}-3`];
  }

  private failureSkus(prefix: string): string[] {
    return Array.from({ length: 6 }, (_, index) => `${prefix}-${index + 1}`);
  }

  private async computeMultiValueCounts(): Promise<MultiValueCounts> {
    const [colors, powerTypes, frameSizes] = await Promise.all([
      this.maxArrayLength('ProductColor', 'color_ids'),
      this.maxArrayLength('Product', 'power_type_ids'),
      this.maxArrayLength('Product', 'frame_size'),
    ]);

    if (colors > 10 || powerTypes > 10 || frameSizes > 10) {
      this.logger.warn(
        `Multi-value columns exceed 10 (colors=${colors}, power_types=${powerTypes}, frame_size=${frameSizes}); capping at 10.`,
      );
    }

    const clamp = (value: number) => Math.min(10, Math.max(3, value));
    return {
      colors: clamp(colors),
      powerTypes: clamp(powerTypes),
      frameSizes: clamp(frameSizes),
    };
  }

  private async maxArrayLength(
    collection: string,
    field: string,
  ): Promise<number> {
    try {
      const result = (await this.prisma.$runCommandRaw({
        aggregate: collection,
        pipeline: [
          { $project: { size: { $size: { $ifNull: [`$${field}`, []] } } } },
          { $group: { _id: null, max: { $max: '$size' } } },
        ],
        cursor: {},
      })) as {
        cursor?: { firstBatch?: Array<{ max?: number }> };
      };
      return Number(result?.cursor?.firstBatch?.[0]?.max ?? 0);
    } catch (error) {
      this.logger.warn(
        `Could not compute max ${collection}.${field}: ${
          error instanceof Error ? error.message : error
        }`,
      );
      return 0;
    }
  }
}

function samplePrefix(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `SAMPLE-${String(now.getFullYear()).slice(-2)}${pad(
    now.getMonth() + 1,
  )}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}`;
}

function failurePrefix(): string {
  return samplePrefix().replace('SAMPLE-', 'FAIL-');
}
