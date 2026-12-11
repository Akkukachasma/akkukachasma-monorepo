import { Module } from '@nestjs/common';
import { BucketModule } from '../bucket/bucket.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ProductImportController } from './product-import.controller';
import { ProductImportService } from './product-import.service';
import { ProductImportTemplateService } from './product-import.template';

@Module({
  imports: [PrismaModule, BucketModule],
  controllers: [ProductImportController],
  providers: [ProductImportService, ProductImportTemplateService],
})
export class ProductImportModule {}
