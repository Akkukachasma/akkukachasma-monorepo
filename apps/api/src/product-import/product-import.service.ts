import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import { randomUUID } from 'crypto';
import { createReadStream, createWriteStream, promises as fs } from 'fs';
import { tmpdir } from 'os';
import { extname, join } from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { BucketService } from '../bucket/bucket.service';
import { CacheService } from '../cache/cache.service';
import { PrismaService } from '../prisma/prisma.service';
import { readProductRows } from './product-import.excel';
import { parseImageFilename } from './filename-parser';
import {
  CandidateIds,
  ImportRefMaps,
  ValidatedProductRow,
  ValidIdSets,
} from './product-import.types';
import {
  cellToString,
  collectCandidateIds,
  validateProductRow,
} from './product-import.validator';
import { ZipEntry, ZipReader } from './zip-reader';

const QUEUE_NAME = 'product-import';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

interface UploadedImage {
  key: string;
  url: string;
  fieldname: string;
  type: string;
  alt_text: string;
  image_slot: number;
}

interface ImportFiles {
  excel?: Express.Multer.File[];
  zip?: Express.Multer.File[];
}

@Injectable()
export class ProductImportService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ProductImportService.name);
  private queue?: Queue;
  private worker?: Worker;

  constructor(
    private readonly prisma: PrismaService,
    private readonly bucket: BucketService,
    private readonly cache: CacheService,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    const connection = {
      host: this.config.get<string>('REDIS_HOST') ?? 'localhost',
      port: Number(this.config.get<string>('REDIS_PORT') ?? 6379),
      password: this.config.get<string>('REDIS_PASSWORD') || undefined,
    };

    // shortcut: every API instance runs a worker, so imports can run concurrently
    // across PM2 instances; add a global Redis lock if that becomes a problem.
    try {
      this.queue = new Queue(QUEUE_NAME, {
        connection: {
          ...connection,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
        },
      });
      this.worker = new Worker(
        QUEUE_NAME,
        async (job) => this.processJob(job.data.jobId as string),
        {
          connection: { ...connection, maxRetriesPerRequest: null },
          concurrency: 1,
        },
      );
      this.worker.on('failed', (job, error) => {
        this.logger.error(
          `Import job ${job?.data?.jobId ?? 'unknown'} failed: ${error.message}`,
        );
      });
    } catch (error) {
      this.logger.warn(
        `Product import queue unavailable: ${
          error instanceof Error ? error.message : error
        }`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }

  async createProductImport(files: ImportFiles, userId: string) {
    const excel = files.excel?.[0];
    const zip = files.zip?.[0];
    if (!excel || !zip) {
      throw new BadRequestException(
        'Both products.xlsx and images.zip are required',
      );
    }

    try {
      const [excelKey, zipKey] = await Promise.all([
        this.uploadImportFile(excel),
        this.uploadImportFile(zip),
      ]);
      const job = await this.prisma.productImportJob.create({
        data: {
          type: 'product_with_images',
          source_file_key: zipKey,
          excel_file_key: excelKey,
          user_id: userId,
        },
      });
      await this.enqueue(job.id);
      return job;
    } finally {
      await this.removeLocalFiles([excel, zip]);
    }
  }

  async createImageImport(
    files: ImportFiles,
    userId: string,
    overwrite: boolean,
  ) {
    const zip = files.zip?.[0];
    if (!zip) throw new BadRequestException('images.zip is required');

    try {
      const zipKey = await this.uploadImportFile(zip);
      const job = await this.prisma.productImportJob.create({
        data: {
          type: 'image_zip',
          source_file_key: zipKey,
          user_id: userId,
          overwrite,
        },
      });
      await this.enqueue(job.id);
      return job;
    } finally {
      await this.removeLocalFiles([zip]);
    }
  }

  async getHistory(page = 1, pageSize = 20) {
    const skip = (Math.max(page, 1) - 1) * pageSize;
    const [data, total] = await this.prisma.$transaction([
      this.prisma.productImportJob.findMany({
        orderBy: { created_at: 'desc' },
        skip,
        take: pageSize,
      }),
      this.prisma.productImportJob.count(),
    ]);
    return { data, total, page, page_size: pageSize };
  }

  async getJob(jobId: string) {
    const job = await this.prisma.productImportJob.findUnique({
      where: { id: jobId },
    });
    if (!job) throw new NotFoundException('Import job not found');
    return job;
  }

  async getRows(jobId: string, page = 1, pageSize = 50) {
    await this.getJob(jobId);
    const skip = (Math.max(page, 1) - 1) * pageSize;
    const [data, total] = await this.prisma.$transaction([
      this.prisma.productImportRow.findMany({
        where: { job_id: jobId },
        orderBy: { created_at: 'asc' },
        skip,
        take: pageSize,
      }),
      this.prisma.productImportRow.count({ where: { job_id: jobId } }),
    ]);
    return { data, total, page, page_size: pageSize };
  }

  async cancelJob(jobId: string) {
    const job = await this.getJob(jobId);
    if (job.status === 'completed' || job.status === 'failed') return job;

    const updated = await this.prisma.productImportJob.update({
      where: { id: jobId },
      data: { status: 'cancelled', finished_at: new Date() },
    });
    await this.queue?.remove(jobId).catch(() => undefined);
    return updated;
  }

  async getReportCsv(jobId: string): Promise<string> {
    await this.getJob(jobId);
    const rows = await this.prisma.productImportRow.findMany({
      where: { job_id: jobId },
      orderBy: { created_at: 'asc' },
    });
    const lines = [
      ['row_number', 'file_name', 'sku', 'slot', 'status', 'reason', 'column']
        .map(csvEscape)
        .join(','),
    ];
    for (const row of rows) {
      lines.push(
        [
          row.row_number ?? '',
          row.file_name ?? '',
          row.sku ?? '',
          row.slot ?? '',
          row.status,
          row.reason ?? '',
          row.column ?? '',
        ]
          .map(csvEscape)
          .join(','),
      );
    }
    return lines.join('\n');
  }

  async getMissingImagesCsv(): Promise<string> {
    const colors = await this.prisma.productColor.findMany({
      select: {
        id: true,
        model_number: true,
        images: { select: { fieldname: true } },
        product: { select: { id: true, slug: true, model_name: true } },
      },
    });
    const missing = colors.filter(
      (color) => !color.images.some((image) => image.fieldname === 'thumbnail'),
    );
    const lines = [
      ['product_id', 'product_slug', 'model_name', 'sku', 'model_number']
        .map(csvEscape)
        .join(','),
    ];
    for (const color of missing) {
      lines.push(
        [
          color.product.id,
          color.product.slug,
          color.product.model_name,
          color.model_number ?? '',
          color.model_number ?? '',
        ]
          .map(csvEscape)
          .join(','),
      );
    }
    return lines.join('\n');
  }

  private async enqueue(jobId: string): Promise<void> {
    if (this.queue) {
      try {
        await this.queue.add(
          'process',
          { jobId },
          {
            jobId,
            attempts: 3,
            backoff: { type: 'exponential', delay: 5000 },
            removeOnComplete: true,
            removeOnFail: false,
          },
        );
        return;
      } catch (error) {
        this.logger.warn(
          `Queue add failed, processing inline: ${
            error instanceof Error ? error.message : error
          }`,
        );
      }
    }

    setImmediate(() => {
      this.processJob(jobId).catch((error) =>
        this.logger.error(
          `Inline import ${jobId} failed: ${
            error instanceof Error ? error.stack : error
          }`,
        ),
      );
    });
  }

  private async processJob(jobId: string): Promise<void> {
    const job = await this.prisma.productImportJob.findUnique({
      where: { id: jobId },
    });
    // shortcut: a worker crash leaves the job in `processing`; add stale-job
    // recovery when retrying crashed imports matters.
    if (!job || job.status !== 'queued') return;

    await this.prisma.productImportJob.update({
      where: { id: jobId },
      data: { status: 'processing', started_at: new Date() },
    });

    const tempDir = await fs.mkdtemp(join(tmpdir(), 'product-import-'));
    let zip: ZipReader | undefined;

    try {
      const zipPath = join(tempDir, 'images.zip');
      await this.downloadToFile(job.source_file_key!, zipPath);
      zip = await ZipReader.open(zipPath);

      if (job.type === 'product_with_images') {
        const excelPath = join(tempDir, 'products.xlsx');
        await this.downloadToFile(job.excel_file_key!, excelPath);
        await this.processProductImport(jobId, excelPath, zip, job.user_id!);
      } else {
        await this.processImageImport(jobId, zip, job.overwrite);
      }

      const current = await this.prisma.productImportJob.findUnique({
        where: { id: jobId },
        select: { status: true },
      });
      if (current?.status !== 'cancelled') {
        await this.prisma.productImportJob.update({
          where: { id: jobId },
          data: { status: 'completed', finished_at: new Date() },
        });
        await this.invalidateProductCache();
      }
    } catch (error) {
      this.logger.error(
        `Product import ${jobId} failed: ${
          error instanceof Error ? error.stack : error
        }`,
      );
      await this.prisma.productImportJob
        .update({
          where: { id: jobId },
          data: {
            status: 'failed',
            error_message:
              error instanceof Error ? error.message : String(error),
            finished_at: new Date(),
          },
        })
        .catch(() => undefined);
    } finally {
      zip?.close();
      await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private async processProductImport(
    jobId: string,
    excelPath: string,
    zip: ZipReader,
    userId: string,
  ): Promise<void> {
    const { rows, lookup } = await readProductRows(excelPath);
    await this.prisma.productImportJob.update({
      where: { id: jobId },
      data: { total_items: rows.length },
    });

    const refs = await this.loadRefs();
    const candidateIds = collectCandidateIds(rows, lookup);
    const validIds = await this.loadValidIds(candidateIds);
    const existingSkus = new Set(
      (
        await this.prisma.productColor.findMany({
          select: { model_number: true },
        })
      )
        .map((color) => color.model_number?.toLowerCase())
        .filter(Boolean) as string[],
    );
    const existingSlugs = new Set(
      (await this.prisma.product.findMany({ select: { slug: true } })).map(
        (product) => product.slug,
      ),
    );

    const knownSkus = new Map<string, string>();
    for (const row of rows) {
      const sku = cellToString(row.sku);
      if (sku) knownSkus.set(sku.toLowerCase(), sku);
    }

    const {
      index: imageIndex,
      ignored,
      duplicates,
    } = this.indexImages(zip, knownSkus);
    if (ignored > 0) {
      await this.prisma.productImportJob.update({
        where: { id: jobId },
        data: { ignored: { increment: ignored } },
      });
    }
    for (const duplicate of duplicates) {
      await this.prisma.$transaction([
        this.prisma.productImportRow.create({
          data: {
            job_id: jobId,
            status: 'skipped',
            file_name: duplicate.fileName,
            sku: duplicate.sku,
            slot: duplicate.slot,
            reason: 'Duplicate slot; first file wins',
          },
        }),
        this.prisma.productImportJob.update({
          where: { id: jobId },
          data: { skipped: { increment: 1 } },
        }),
      ]);
    }

    const groups = new Map<
      string,
      {
        slug: string;
        originalSlug: string;
        productId?: string;
        data: ValidatedProductRow;
      }
    >();
    const seenSkus = new Set<string>();

    for (let i = 0; i < rows.length; i++) {
      if (i % 10 === 0 && (await this.isCancelled(jobId))) return;

      const raw = rows[i];
      const rowNumber = i + 2;
      const sku = cellToString(raw.sku);
      const result = validateProductRow(raw, refs, lookup, validIds);

      if (result.errors.length > 0) {
        await this.failRow(jobId, {
          row_number: rowNumber,
          sku,
          reason: result.errors.join('; '),
          column:
            [...new Set(result.details.map((detail) => detail.column))].join(
              ',',
            ) || undefined,
        });
        continue;
      }

      const data = result.data!;
      const skuLower = data.sku.toLowerCase();

      if (seenSkus.has(skuLower)) {
        await this.failRow(jobId, {
          row_number: rowNumber,
          sku: data.sku,
          reason: 'Duplicate SKU in file',
        });
        continue;
      }
      seenSkus.add(skuLower);

      if (existingSkus.has(skuLower)) {
        await this.failRow(jobId, {
          row_number: rowNumber,
          sku: data.sku,
          reason: 'SKU already exists',
        });
        continue;
      }

      const groupKey = data.model_name.toLowerCase();
      const group = groups.get(groupKey);
      if (group) {
        const explicitSlug = cellToString(raw.slug);
        if (
          explicitSlug &&
          explicitSlug !== group.originalSlug &&
          explicitSlug !== group.slug
        ) {
          await this.failRow(jobId, {
            row_number: rowNumber,
            sku: data.sku,
            reason: 'slug differs from other rows with the same model_name',
          });
          continue;
        }
        const mismatch = this.productGroupMismatch(group.data, data);
        if (mismatch) {
          await this.failRow(jobId, {
            row_number: rowNumber,
            sku: data.sku,
            reason: `Product field "${mismatch}" differs from other rows with the same model_name`,
          });
          continue;
        }
        data.slug = group.slug;
      } else {
        let slug = data.slug;
        if (existingSlugs.has(slug)) {
          let suffix = 2;
          while (existingSlugs.has(`${slug}-${suffix}`)) suffix++;
          slug = `${slug}-${suffix}`;
        }
        data.slug = slug;
        existingSlugs.add(slug);
        groups.set(groupKey, {
          slug,
          originalSlug: cellToString(raw.slug) || slug,
          data,
        });
      }

      const images = imageIndex.get(skuLower) ?? new Map<number, ZipEntry>();
      if (!images.has(0)) {
        await this.failRow(jobId, {
          row_number: rowNumber,
          sku: data.sku,
          reason: 'Thumbnail image is required',
        });
        continue;
      }

      const uploaded: UploadedImage[] = [];
      let committed = false;
      try {
        for (const [slot, entry] of [...images.entries()].sort(
          (a, b) => a[0] - b[0],
        )) {
          const buffer = await zip.read(entry.entry);
          if (buffer.length > MAX_IMAGE_BYTES) {
            throw new Error(`Image ${entry.fileName} exceeds 10MB`);
          }
          const ext = extname(entry.fileName).toLowerCase();
          const mimetype = IMAGE_MIME[ext];
          if (!mimetype) {
            throw new Error(`Unsupported image type ${ext}`);
          }
          const file = await this.bucket.uploadWithoutMulter({
            buffer,
            name: `${randomUUID()}_${entry.fileName.replace(/[^\w.-]+/g, '_')}`,
            mimetype,
            fieldname: slot === 0 ? 'thumbnail' : 'extras',
            size: buffer.length,
            isPublic: true,
          });
          uploaded.push({
            key: file.key,
            url: file.url,
            fieldname: slot === 0 ? 'thumbnail' : 'extras',
            type: mimetype,
            alt_text: this.buildAltText(data.model_name, data.sku, slot),
            image_slot: slot,
          });
        }

        const currentGroup = groups.get(groupKey)!;
        const productId = await this.createProductColor(
          data,
          uploaded,
          userId,
          currentGroup.productId,
        );
        committed = true;
        if (!currentGroup.productId) currentGroup.productId = productId;

        await this.prisma.productImportJob.update({
          where: { id: jobId },
          data: {
            processed_items: { increment: 1 },
            succeeded: { increment: 1 },
          },
        });
      } catch (error) {
        if (committed) {
          this.logger.error(
            `Import ${jobId} committed SKU ${data.sku} but failed to update counters: ${
              error instanceof Error ? error.message : error
            }`,
          );
          continue;
        }
        await this.bucket
          .removeMany(uploaded.map((file) => file.key))
          .catch(() => undefined);
        await this.failRow(jobId, {
          row_number: rowNumber,
          sku: data.sku,
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  private async processImageImport(
    jobId: string,
    zip: ZipReader,
    overwrite: boolean,
  ): Promise<void> {
    const productColors = await this.prisma.productColor.findMany({
      select: {
        id: true,
        model_number: true,
        product: { select: { model_name: true } },
        images: {
          select: {
            id: true,
            key: true,
            fieldname: true,
            image_slot: true,
            created_at: true,
          },
        },
      },
    });

    const bySku = new Map<string, (typeof productColors)[number]>();
    const knownSkus = new Map<string, string>();
    for (const color of productColors) {
      if (!color.model_number) continue;
      bySku.set(color.model_number.toLowerCase(), color);
      knownSkus.set(color.model_number.toLowerCase(), color.model_number);
    }

    const entries = zip
      .list()
      .map((entry) => ({
        entry,
        parsed: parseImageFilename(entry.fileName, knownSkus),
      }))
      .filter(
        (
          item,
        ): item is {
          entry: ZipEntry;
          parsed: NonNullable<ReturnType<typeof parseImageFilename>>;
        } => Boolean(item.parsed),
      );

    await this.prisma.productImportJob.update({
      where: { id: jobId },
      data: { total_items: entries.length },
    });

    for (let i = 0; i < entries.length; i++) {
      if (i % 10 === 0 && (await this.isCancelled(jobId))) return;

      const { entry, parsed } = entries[i];
      if (parsed.ignored) {
        if (parsed.reason === 'SKU not found in import') {
          await this.failRow(jobId, {
            file_name: entry.fileName,
            sku: parsed.sku,
            slot: parsed.slot,
            reason: parsed.reason,
          });
        } else {
          await this.prisma.productImportJob.update({
            where: { id: jobId },
            data: {
              ignored: { increment: 1 },
              processed_items: { increment: 1 },
            },
          });
        }
        continue;
      }

      const color = bySku.get(parsed.sku.toLowerCase());
      if (!color) {
        await this.failRow(jobId, {
          file_name: entry.fileName,
          sku: parsed.sku,
          slot: parsed.slot,
          reason: 'SKU not found',
        });
        continue;
      }

      const existing = this.findExistingImage(color.images, parsed.slot);
      if (existing && !overwrite) {
        await this.skipRow(jobId, {
          file_name: entry.fileName,
          sku: parsed.sku,
          slot: parsed.slot,
          reason: 'Slot already filled',
        });
        continue;
      }

      let uploaded: UploadedImage | undefined;
      let committed = false;
      try {
        const buffer = await zip.read(entry.entry);
        if (buffer.length > MAX_IMAGE_BYTES) {
          throw new Error(`Image ${entry.fileName} exceeds 10MB`);
        }
        const ext = extname(entry.fileName).toLowerCase();
        const mimetype = IMAGE_MIME[ext];
        if (!mimetype) throw new Error(`Unsupported image type ${ext}`);

        const file = await this.bucket.uploadWithoutMulter({
          buffer,
          name: `${randomUUID()}_${entry.fileName.replace(/[^\w.-]+/g, '_')}`,
          mimetype,
          fieldname: parsed.slot === 0 ? 'thumbnail' : 'extras',
          size: buffer.length,
          isPublic: true,
        });
        uploaded = {
          key: file.key,
          url: file.url,
          fieldname: parsed.slot === 0 ? 'thumbnail' : 'extras',
          type: mimetype,
          alt_text: this.buildAltText(
            color.product.model_name,
            parsed.sku,
            parsed.slot,
          ),
          image_slot: parsed.slot,
        };

        await this.prisma.$transaction(async (tx) => {
          if (existing) {
            await tx.file.delete({ where: { id: existing.id } });
          }
          await tx.file.create({
            data: {
              key: uploaded!.key,
              url: uploaded!.url,
              fieldname: uploaded!.fieldname,
              type: uploaded!.type,
              alt_text: uploaded!.alt_text,
              image_slot: uploaded!.image_slot,
              is_temp: false,
              product_color_id: color.id,
            },
          });
        });

        committed = true;
        if (existing?.key) {
          await this.bucket.remove(existing.key).catch(() => undefined);
        }
        await this.prisma.productImportJob.update({
          where: { id: jobId },
          data: {
            processed_items: { increment: 1 },
            succeeded: { increment: 1 },
          },
        });
      } catch (error) {
        if (committed) {
          this.logger.error(
            `Import ${jobId} committed ${entry.fileName} but failed to update counters: ${
              error instanceof Error ? error.message : error
            }`,
          );
          continue;
        }
        if (uploaded?.key) {
          await this.bucket.remove(uploaded.key).catch(() => undefined);
        }
        await this.failRow(jobId, {
          file_name: entry.fileName,
          sku: parsed.sku,
          slot: parsed.slot,
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  private async createProductColor(
    data: ValidatedProductRow,
    files: UploadedImage[],
    userId: string,
    existingProductId?: string,
  ): Promise<string> {
    const fileCreates = files.map((file) => ({
      key: file.key,
      url: file.url,
      fieldname: file.fieldname,
      type: file.type,
      alt_text: file.alt_text,
      image_slot: file.image_slot,
      is_temp: false,
    }));

    return this.prisma.$transaction(async (tx) => {
      if (existingProductId) {
        await tx.productColor.create({
          data: {
            model_number: data.sku,
            stock_quantity: data.stock_quantity,
            ...(data.color_ids.length > 0 && {
              colors: {
                connect: data.color_ids.map((id) => ({ id })),
              },
            }),
            product: { connect: { id: existingProductId } },
            images: { create: fileCreates },
          },
        });
        return existingProductId;
      }

      const product = await tx.product.create({
        data: {
          seo_title: data.seo_title,
          slug: data.slug,
          description: data.description,
          meta_description: data.meta_description,
          tags: data.tags,
          model_name: data.model_name,
          is_featured: data.is_featured,
          gender: data.gender,
          lens_width: data.lens_width,
          lens_height: data.lens_height,
          frame_width: data.frame_width,
          listing_price: data.listing_price,
          price: data.price,
          discount_percent: data.discount_percent,
          raw_material_sourced_from: data.raw_material_sourced_from,
          lens_material: data.lens_material,
          frame_style: data.frame_style,
          frame_size: data.frame_size as any,
          user: { connect: { id: userId } },
          ...(data.category_id && {
            category: { connect: { id: data.category_id } },
          }),
          ...(data.shape_id && { shape: { connect: { id: data.shape_id } } }),
          ...(data.frame_material_id && {
            frame_material: { connect: { id: data.frame_material_id } },
          }),
          ...(data.power_type_ids.length > 0 && {
            power_types: {
              connect: data.power_type_ids.map((id) => ({ id })),
            },
          }),
          product_colors: {
            create: {
              model_number: data.sku,
              stock_quantity: data.stock_quantity,
              ...(data.color_ids.length > 0 && {
                colors: {
                  connect: data.color_ids.map((id) => ({ id })),
                },
              }),
              images: { create: fileCreates },
            },
          },
        },
        select: { id: true },
      });
      return product.id;
    });
  }

  private indexImages(
    zip: ZipReader,
    knownSkus: Map<string, string>,
  ): {
    index: Map<string, Map<number, ZipEntry>>;
    ignored: number;
    duplicates: Array<{ fileName: string; sku: string; slot: number }>;
  } {
    const index = new Map<string, Map<number, ZipEntry>>();
    const duplicates: Array<{ fileName: string; sku: string; slot: number }> =
      [];
    let ignored = 0;

    for (const entry of zip.list()) {
      const parsed = parseImageFilename(entry.fileName, knownSkus);
      if (!parsed) continue;
      if (parsed.ignored) {
        ignored++;
        continue;
      }
      const key = parsed.sku.toLowerCase();
      let slots = index.get(key);
      if (!slots) {
        slots = new Map();
        index.set(key, slots);
      }
      if (!slots.has(parsed.slot)) {
        slots.set(parsed.slot, entry);
      } else {
        duplicates.push({
          fileName: entry.fileName,
          sku: parsed.sku,
          slot: parsed.slot,
        });
      }
    }

    return { index, ignored, duplicates };
  }

  private productGroupMismatch(
    first: ValidatedProductRow,
    current: ValidatedProductRow,
  ): string | null {
    const fields: Array<keyof ValidatedProductRow> = [
      'seo_title',
      'description',
      'meta_description',
      'tags',
      'gender',
      'lens_width',
      'lens_height',
      'frame_width',
      'listing_price',
      'price',
      'frame_style',
      'frame_size',
      'power_type_ids',
      'shape_id',
      'frame_material_id',
      'category_id',
      'raw_material_sourced_from',
      'lens_material',
      'is_featured',
    ];

    for (const field of fields) {
      const a = first[field];
      const b = current[field];
      const left = Array.isArray(a) ? a.join('|') : String(a ?? '');
      const right = Array.isArray(b) ? b.join('|') : String(b ?? '');
      if (left !== right) return field;
    }
    return null;
  }

  private findExistingImage(
    images: Array<{
      id: string;
      key: string;
      fieldname: string;
      image_slot: number | null;
      created_at: Date | null;
    }>,
    slot: number,
  ) {
    if (slot === 0) {
      return images.find((image) => image.fieldname === 'thumbnail');
    }
    const extras = images
      .filter((image) => image.fieldname === 'extras')
      .sort(
        (a, b) =>
          (a.image_slot ?? 99) - (b.image_slot ?? 99) ||
          (a.created_at?.getTime() ?? 0) - (b.created_at?.getTime() ?? 0),
      );
    return (
      extras.find((image) => image.image_slot === slot) ?? extras[slot - 1]
    );
  }

  private async loadRefs(): Promise<ImportRefMaps> {
    const [categories, shapes, frameMaterials, colors, powerTypes] =
      await Promise.all([
        this.prisma.category.findMany({
          select: { id: true, title: true },
        }),
        this.prisma.shape.findMany({
          select: { id: true, title: true },
        }),
        this.prisma.frameMaterial.findMany({
          select: { id: true, title: true },
        }),
        this.prisma.color.findMany({
          select: { id: true, name: true },
        }),
        this.prisma.powerType.findMany({
          select: { id: true, title: true },
        }),
      ]);

    // Values are arrays so duplicate names can be rejected as ambiguous
    // instead of silently resolving to whichever record loaded last.
    const toMap = (
      rows: Array<{ id: string; title?: string; name?: string }>,
    ) => {
      const map = new Map<string, string[]>();
      for (const row of rows) {
        const key = (row.title ?? row.name ?? '').toLowerCase();
        if (!key) continue;
        const list = map.get(key) ?? [];
        list.push(row.id);
        map.set(key, list);
      }
      return map;
    };

    return {
      categories: toMap(categories),
      shapes: toMap(shapes),
      frameMaterials: toMap(frameMaterials),
      colors: toMap(colors),
      powerTypes: toMap(powerTypes),
    };
  }

  /**
   * Re-checks every ObjectId referenced by the uploaded `_lookup` sheet
   * against the database, scoped to the tenant. The sheet is never trusted on
   * its own: a deleted or foreign record is rejected.
   */
  private async loadValidIds(ids: CandidateIds): Promise<ValidIdSets> {
    const [categories, shapes, frameMaterials, powerTypes, colors] =
      await Promise.all([
        ids.category.size
          ? this.prisma.category.findMany({
              where: { id: { in: [...ids.category] } },
              select: { id: true },
            })
          : [],
        ids.shape.size
          ? this.prisma.shape.findMany({
              where: { id: { in: [...ids.shape] } },
              select: { id: true },
            })
          : [],
        ids.frame_material.size
          ? this.prisma.frameMaterial.findMany({
              where: { id: { in: [...ids.frame_material] } },
              select: { id: true },
            })
          : [],
        ids.power_type.size
          ? this.prisma.powerType.findMany({
              where: { id: { in: [...ids.power_type] } },
              select: { id: true },
            })
          : [],
        ids.color.size
          ? this.prisma.color.findMany({
              where: { id: { in: [...ids.color] } },
              select: { id: true },
            })
          : [],
      ]);

    return {
      category: new Set(categories.map((row) => row.id)),
      shape: new Set(shapes.map((row) => row.id)),
      frame_material: new Set(frameMaterials.map((row) => row.id)),
      power_type: new Set(powerTypes.map((row) => row.id)),
      color: new Set(colors.map((row) => row.id)),
    };
  }

  private async failRow(
    jobId: string,
    data: {
      row_number?: number;
      file_name?: string;
      sku?: string;
      slot?: number;
      reason: string;
      column?: string;
    },
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.productImportRow.create({
        data: { job_id: jobId, status: 'failed', ...data },
      }),
      this.prisma.productImportJob.update({
        where: { id: jobId },
        data: {
          processed_items: { increment: 1 },
          failed: { increment: 1 },
        },
      }),
    ]);
  }

  private async skipRow(
    jobId: string,
    data: {
      row_number?: number;
      file_name?: string;
      sku?: string;
      slot?: number;
      reason: string;
      column?: string;
    },
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.productImportRow.create({
        data: { job_id: jobId, status: 'skipped', ...data },
      }),
      this.prisma.productImportJob.update({
        where: { id: jobId },
        data: {
          processed_items: { increment: 1 },
          skipped: { increment: 1 },
        },
      }),
    ]);
  }

  private async isCancelled(jobId: string): Promise<boolean> {
    const job = await this.prisma.productImportJob.findUnique({
      where: { id: jobId },
      select: { status: true },
    });
    return job?.status === 'cancelled';
  }

  private buildAltText(modelName: string, sku: string, slot: number): string {
    return slot === 0
      ? `${modelName} ${sku} front view`
      : `${modelName} ${sku} alternate view ${slot}`;
  }

  private async uploadImportFile(file: Express.Multer.File): Promise<string> {
    const key = `imports/${Date.now()}_${randomUUID()}_${file.originalname.replace(
      /[^\w.-]+/g,
      '_',
    )}`;
    await this.bucket.uploadReadableStream({
      key,
      body: createReadStream(file.path),
      contentType: file.mimetype || 'application/octet-stream',
    });
    return key;
  }

  private async downloadToFile(key: string, filePath: string): Promise<void> {
    const response = await this.bucket.download(key);
    if (!response?.Body) throw new Error(`Could not download ${key}`);
    await pipeline(response.Body as Readable, createWriteStream(filePath));
  }

  private async removeLocalFiles(files: Array<Express.Multer.File | undefined>) {
    await Promise.all(
      files
        .filter((file): file is Express.Multer.File => Boolean(file))
        .map((file) => fs.unlink(file.path).catch(() => undefined)),
    );
  }

  private async invalidateProductCache(): Promise<void> {
    await this.cache.delByPattern('cache:GET:/v1/products*');
    await this.cache.delByPattern('cache:GET:/v1/product-colors*');
  }
}

function csvEscape(value: unknown): string {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
