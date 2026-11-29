// src/article/article.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  IWithTransactionClient,
  PrismaService,
} from '../prisma/prisma.service';
import { CreateArticleDto } from './dto/create-article.dto';
import { UpdateArticleDto } from './dto/update-article.dto';
import { Prisma } from '@prisma/client';
import { FileService } from '../file/file.service';
import { estimateArticleReadingTimeMinutes } from './article-reading-time.util';
import {
  renderArticleImageUrls,
  storeArticleImageKeys,
  stripCompressionNotes,
} from './article-image-src.util';

interface IUpdateArticleDto extends IWithTransactionClient {
  article_id: string;
  updateArticleDto: Omit<UpdateArticleDto, 'thumbnail'>;
}
interface IDeleteArticleDto extends IWithTransactionClient {
  article_id: string;
}

interface ICreate extends IWithTransactionClient {
  createArticleDto: CreateArticleDto;
}

type ArticleWithContent = {
  content: string;
  reading_time: number | null;
};

@Injectable()
export class ArticleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fileService: FileService,
    private readonly config: ConfigService,
  ) {}

  private imageLocation() {
    return {
      region: this.config.get<string>('AWS_REGION') ?? '',
      bucket: this.config.get<string>('AWS_BUCKET_NAME') ?? '',
    };
  }

  private storedContent(html: string) {
    const { region, bucket } = this.imageLocation();
    return storeArticleImageKeys(stripCompressionNotes(html), region, bucket);
  }

  private renderedContent<T extends { content?: string | null }>(article: T): T {
    if (!article?.content) return article;
    const { region, bucket } = this.imageLocation();
    return {
      ...article,
      content: renderArticleImageUrls(article.content, region, bucket),
    };
  }

  private listSelect(thumbnail: Prisma.ArticleSelect['thumbnail']): Prisma.ArticleSelect {
    return {
      id: true,
      created_at: true,
      updated_at: true,
      title: true,
      slug: true,
      description: true,
      keywords: true,
      seo_title: true,
      views: true,
      reading_time: true,
      status: true,
      thumbnail_alt: true,
      tags: true,
      shape_ids: true,
      category_ids: true,
      thumbnail,
      shapes: true,
      categories: true,
    };
  }

  private applyReadingTimeFallback<T extends ArticleWithContent>(article: T): T {
    if (article.reading_time != null) {
      return article;
    }
    return {
      ...article,
      reading_time: estimateArticleReadingTimeMinutes(article.content),
    };
  }

  async create({ createArticleDto, prisma = this.prisma }: ICreate) {
    const { thumbnail, ...rest } = createArticleDto;
    const content = this.storedContent(rest.content);
    const reading_time = estimateArticleReadingTimeMinutes(content);
    return prisma.article.create({
      data: {
        ...rest,
        content,
        slug: rest.slug,
        reading_time,
        ...(thumbnail && {
          thumbnail: {
            connect: { id: thumbnail },
          },
        }),
      },
      include: {
        thumbnail: true,
        shapes: true,
        categories: true,
      },
    });
  }

  async findAll({ page = 1, page_size = 10, filters = {} }) {
    const rows = await this.prisma.article.findMany({
      where: filters,
      skip: (page - 1) * page_size,
      orderBy: [{ created_at: 'desc' }, { updated_at: 'desc' }],
      take: page_size,
      select: this.listSelect(true),
    });
    return rows;
  }

  async findPopularArticles() {
    const rows = await this.prisma.article.findMany({
      where: { status: 'PUBLISHED' },
      take: 5,
      orderBy: {
        views: 'desc',
      },
      select: this.listSelect({ select: this.prisma.getFileSelection() }),
    });
    return rows;
  }

  async findOne(id: string) {
    const row = await this.prisma.article.findUnique({
      where: { id },
      include: {
        thumbnail: true,
        shapes: true,
        categories: true,
      },
    });
    return row ? this.renderedContent(this.applyReadingTimeFallback(row)) : null;
  }

  async findOneBySlug(slug: string) {
    const row = await this.prisma.article.findUnique({
      where: { slug },
      include: {
        thumbnail: true,
        shapes: true,
        categories: true,
      },
    });
    return row ? this.renderedContent(this.applyReadingTimeFallback(row)) : null;
  }

  async update({
    article_id,
    updateArticleDto,
    prisma = this.prisma,
  }: IUpdateArticleDto) {
    const data: Prisma.ArticleUpdateInput = {
      ...updateArticleDto,
      ...(updateArticleDto.title && {
        slug: updateArticleDto.slug,
      }),
    };
    if (updateArticleDto.content !== undefined) {
      const content = this.storedContent(updateArticleDto.content);
      data.content = content;
      data.reading_time = estimateArticleReadingTimeMinutes(content);
    }
    return prisma.article.update({
      where: { id: article_id },
      data,
      include: {
        thumbnail: true,
        shapes: true,
        categories: true,
      },
    });
  }

  async delete({ article_id, prisma = this.prisma }: IDeleteArticleDto) {
    return prisma.article.delete({
      where: { id: article_id },
    });
  }

  async count({ filters = {} }: { filters?: Prisma.ArticleWhereInput }) {
    return await this.prisma.article.count({ where: filters });
  }

  async doesExist(id: string) {
    return this.prisma.article.findUnique({
      where: { id },
      include: { thumbnail: true },
    });
  }

  async incrementViewsBySlug(slug: string) {
    const article = await this.prisma.article.findFirst({
      where: { slug, status: 'PUBLISHED' },
    });
    if (!article) {
      throw new NotFoundException('Article not found');
    }
    return this.prisma.article.update({
      where: { id: article.id },
      data: { views: { increment: 1 } },
    });
  }
}
