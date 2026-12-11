import * as yauzl from 'yauzl';

export interface ZipEntry {
  fileName: string;
  entry: yauzl.Entry;
}

export class ZipReader {
  private constructor(
    private readonly zip: yauzl.ZipFile,
    private readonly entries: ZipEntry[],
  ) {}

  static open(filePath: string): Promise<ZipReader> {
    return new Promise((resolve, reject) => {
      yauzl.open(
        filePath,
        { lazyEntries: true, autoClose: false },
        (error, zip) => {
          if (error || !zip) {
            reject(error ?? new Error('Could not open ZIP file'));
            return;
          }

          const entries: ZipEntry[] = [];
          zip.on('entry', (entry: yauzl.Entry) => {
            if (!entry.fileName.endsWith('/')) {
              entries.push({ fileName: entry.fileName, entry });
            }
            zip.readEntry();
          });
          zip.on('end', () => resolve(new ZipReader(zip, entries)));
          zip.on('error', reject);
          zip.readEntry();
        },
      );
    });
  }

  list(): ZipEntry[] {
    return this.entries;
  }

  read(entry: yauzl.Entry): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      this.zip.openReadStream(entry, (error, stream) => {
        if (error || !stream) {
          reject(error ?? new Error('Could not read ZIP entry'));
          return;
        }
        const chunks: Buffer[] = [];
        stream.on('data', (chunk: Buffer) => chunks.push(chunk));
        stream.on('end', () => resolve(Buffer.concat(chunks)));
        stream.on('error', reject);
      });
    });
  }

  close(): void {
    this.zip.close();
  }
}
