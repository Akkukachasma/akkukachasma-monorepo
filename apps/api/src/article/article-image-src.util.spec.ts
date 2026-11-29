import {
  publicObjectUrl,
  renderArticleImageUrls,
  storeArticleImageKeys,
  stripCompressionNotes,
} from './article-image-src.util';

const region = 'ap-south-1';
const bucket = 'akkukachasmanew';

describe('article image src', () => {
  it('builds a public URL from a key', () => {
    expect(publicObjectUrl(region, bucket, 'public/173_lens.webp')).toBe(
      'https://s3.ap-south-1.amazonaws.com/akkukachasmanew/public/173_lens.webp',
    );
  });

  it('stores the key and restores the URL', () => {
    const url = publicObjectUrl(region, bucket, 'public/173_lens.webp');
    const html = `<p><img src="${url}"></p><img src="https://example.com/a.jpg">`;
    const stored = storeArticleImageKeys(html, region, bucket);
    expect(stored).toContain('src="public/173_lens.webp"');
    expect(stored).toContain('https://example.com/a.jpg');
    expect(renderArticleImageUrls(stored, region, bucket)).toContain(url);
  });

  it('drops the editor compression caption before save', () => {
    const html =
      '<img src="public/173_lens.webp"><p class="compress-note" contenteditable="false">photo.png · 2.40 MB → 180 KB · 93% smaller</p>';
    expect(stripCompressionNotes(html)).toBe('<img src="public/173_lens.webp">');
  });

  it('leaves base64 images unchanged', () => {
    const html = '<img src="data:image/png;base64,aaaa">';
    expect(storeArticleImageKeys(html, region, bucket)).toBe(html);
    expect(renderArticleImageUrls(html, region, bucket)).toBe(html);
  });
});
