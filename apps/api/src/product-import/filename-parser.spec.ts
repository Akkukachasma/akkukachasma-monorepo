import { parseImageFilename } from './filename-parser';

const skus = new Map([
  ['sample', 'sample'],
  ['sample_1', 'sample_1'],
  ['abc_123', 'abc_123'],
]);

describe('parseImageFilename', () => {
  it('maps an exact SKU to the thumbnail slot', () => {
    expect(parseImageFilename('sample.jpg', skus)).toEqual({
      sku: 'sample',
      slot: 0,
    });
  });

  it('maps a suffixed file to an extra slot', () => {
    expect(parseImageFilename('sample_2.png', skus)).toEqual({
      sku: 'sample',
      slot: 2,
    });
  });

  it('prefers an exact SKU over the extra suffix', () => {
    expect(parseImageFilename('sample_1.jpg', skus)).toEqual({
      sku: 'sample_1',
      slot: 0,
    });
  });

  it('matches SKUs case-insensitively', () => {
    expect(parseImageFilename('SAMPLE.JPG', skus)).toEqual({
      sku: 'sample',
      slot: 0,
    });
  });

  it('ignores macOS metadata files', () => {
    expect(parseImageFilename('__MACOSX/._sample.jpg', skus)).toBeNull();
  });

  it('ignores unsupported extensions', () => {
    expect(parseImageFilename('sample.gif', skus)).toMatchObject({
      ignored: true,
    });
  });

  it('reports unknown SKUs', () => {
    expect(parseImageFilename('unknown.jpg', skus)).toMatchObject({
      ignored: true,
      sku: 'unknown',
    });
  });

  it('ignores folder structure', () => {
    expect(parseImageFilename('folder/sample_3.webp', skus)).toEqual({
      sku: 'sample',
      slot: 3,
    });
  });
});
