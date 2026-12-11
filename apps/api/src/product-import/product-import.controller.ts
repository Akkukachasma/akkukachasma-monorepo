import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'crypto';
import { Response } from 'express';
import { diskStorage } from 'multer';
import { tmpdir } from 'os';
import { extname } from 'path';
import { ITenant, Tenant } from '../auth/decorators/tenant.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { ProductImportService } from './product-import.service';
import { ProductImportTemplateService } from './product-import.template';

const uploadStorage = diskStorage({
  destination: tmpdir(),
  filename: (_request, file, callback) =>
    callback(null, `${randomUUID()}${extname(file.originalname)}`),
});

const uploadOptions = {
  storage: uploadStorage,
  limits: { fileSize: 1024 * 1024 * 1024 },
};

@ApiTags('Product Import')
@Roles('admin')
@Controller('admin/products/import')
export class ProductImportController {
  constructor(
    private readonly productImportService: ProductImportService,
    private readonly templateService: ProductImportTemplateService,
  ) {}

  @Get('template')
  @ApiOperation({
    description:
      'Download the product import template. Use ?variant=sample for a filled sample plus images.zip, or ?variant=failure for a bundle with deliberate row failures.',
  })
  async downloadTemplate(
    @Query('variant') variant: string | undefined,
    @Tenant() tenant: ITenant,
    @Res() response: Response,
  ) {
    const file =
      variant === 'sample'
        ? await this.templateService.buildSampleBundle({ tenantId: tenant.id })
        : variant === 'failure'
          ? await this.templateService.buildFailureBundle({
              tenantId: tenant.id,
            })
          : await this.templateService.build({
              tenantId: tenant.id,
              variant: 'blank',
            });

    response.setHeader('Content-Type', file.contentType);
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${file.filename}"`,
    );
    response.send(file.buffer);
  }

  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    description: 'Upload products.xlsx + images.zip for a combined import.',
  })
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'excel', maxCount: 1 },
        { name: 'zip', maxCount: 1 },
      ],
      uploadOptions,
    ),
  )
  async create(
    @UploadedFiles()
    files: { excel?: Express.Multer.File[]; zip?: Express.Multer.File[] },
    @Tenant() tenant: ITenant,
  ) {
    return this.productImportService.createProductImport(files, tenant.id);
  }

  @Post('images')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    description: 'Upload images.zip to update images on existing SKUs.',
  })
  @UseInterceptors(
    FileFieldsInterceptor([{ name: 'zip', maxCount: 1 }], uploadOptions),
  )
  async createImages(
    @UploadedFiles() files: { zip?: Express.Multer.File[] },
    @Body('overwrite') overwrite: string | undefined,
    @Tenant() tenant: ITenant,
  ) {
    return this.productImportService.createImageImport(
      files,
      tenant.id,
      overwrite === 'true',
    );
  }

  @Get()
  @ApiOperation({ description: 'List product import jobs.' })
  async history(
    @Query('page') page?: string,
    @Query('page_size') pageSize?: string,
  ) {
    return this.productImportService.getHistory(
      Number(page) || 1,
      Number(pageSize) || 20,
    );
  }

  @Get('images/missing.csv')
  @ApiOperation({
    description: 'Download SKUs that have no thumbnail image.',
  })
  async missingImages(@Res() response: Response) {
    const csv = await this.productImportService.getMissingImagesCsv();
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader(
      'Content-Disposition',
      'attachment; filename="missing-images.csv"',
    );
    response.send(csv);
  }

  @Get(':jobId')
  @ApiOperation({ description: 'Get one import job and its counters.' })
  async getJob(@Param('jobId') jobId: string) {
    return this.productImportService.getJob(jobId);
  }

  @Get(':jobId/rows')
  @ApiOperation({ description: 'List skipped/failed rows for an import job.' })
  async getRows(
    @Param('jobId') jobId: string,
    @Query('page') page?: string,
    @Query('page_size') pageSize?: string,
  ) {
    return this.productImportService.getRows(
      jobId,
      Number(page) || 1,
      Number(pageSize) || 50,
    );
  }

  @Get(':jobId/report.csv')
  @ApiOperation({ description: 'Download the import error report.' })
  async report(@Param('jobId') jobId: string, @Res() response: Response) {
    const csv = await this.productImportService.getReportCsv(jobId);
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="product-import-${jobId}.csv"`,
    );
    response.send(csv);
  }

  @Post(':jobId/cancel')
  @ApiOperation({ description: 'Cancel a queued or running import.' })
  async cancel(@Param('jobId') jobId: string) {
    return this.productImportService.cancelJob(jobId);
  }
}
