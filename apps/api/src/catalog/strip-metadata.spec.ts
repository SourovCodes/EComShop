import sharp from 'sharp';
import { stripMetadata } from './strip-metadata.js';

const SECRET = 'SECRET-PLACE-47.37N';

/** A photo with EXIF (a copyright tag standing in for GPS) and XMP. */
async function photo(
  format: 'jpeg' | 'png' | 'webp',
  options: { orientation?: number; progressive?: boolean } = {},
) {
  let image = sharp({
    create: { width: 40, height: 30, channels: 3, background: '#3a7' },
  })
    .composite([
      {
        input: {
          create: { width: 10, height: 10, channels: 3, background: '#fff' },
        },
        left: 3,
        top: 4,
      },
    ])
    .withExif({ IFD0: { Copyright: SECRET } })
    .withXmp(
      `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:source>${SECRET}</dc:source></rdf:Description></rdf:RDF></x:xmpmeta>`,
    )
    .withIccProfile('p3');
  if (options.orientation)
    image = image.withMetadata({ orientation: options.orientation });
  if (format === 'jpeg')
    image = image.jpeg({ progressive: options.progressive });
  if (format === 'png') image = image.png();
  if (format === 'webp') image = image.webp({ lossless: true });
  const buffer = await image.toBuffer();
  // With a comment segment and trailing bytes, for JPEG.
  return format === 'jpeg'
    ? Buffer.concat([
        buffer.subarray(0, 2),
        Buffer.from([0xff, 0xfe, 0x00, 2 + SECRET.length]),
        Buffer.from(SECRET),
        buffer.subarray(2),
        Buffer.from(`trailing ${SECRET}`),
      ])
    : buffer;
}

const pixels = (file: Buffer) => sharp(file).raw().toBuffer();

describe('stripMetadata', () => {
  for (const format of ['jpeg', 'png', 'webp'] as const) {
    it(`removes EXIF and XMP from ${format}, keeping pixels and colour profile`, async () => {
      const file = await photo(format);
      expect(file.includes(SECRET)).toBe(true);

      const stripped = stripMetadata(file, format);

      expect(stripped.includes(SECRET)).toBe(false);
      expect(Buffer.compare(await pixels(stripped), await pixels(file))).toBe(
        0,
      );
      const meta = await sharp(stripped).metadata();
      expect(meta).toMatchObject({ format, width: 40, height: 30 });
      expect(meta.exif).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      expect(meta.icc).toBeDefined();
    });

    it(`keeps the orientation of a turned ${format}`, async () => {
      const file = await photo(format, { orientation: 6 });
      const stripped = stripMetadata(
        file,
        format,
        (await sharp(file).metadata()).orientation,
      );
      expect(stripped.includes(SECRET)).toBe(false);
      const meta = await sharp(stripped).metadata();
      expect(meta.orientation).toBe(6);
      expect(meta.autoOrient).toEqual({ width: 30, height: 40 });
    });
  }

  it('follows progressive JPEGs (several scans)', async () => {
    const file = await photo('jpeg', { progressive: true });
    const stripped = stripMetadata(file, 'jpeg');
    expect(stripped.includes(SECRET)).toBe(false);
    expect(Buffer.compare(await pixels(stripped), await pixels(file))).toBe(0);
  });

  it('leaves a file without metadata as it is', async () => {
    const file = await sharp({
      create: { width: 4, height: 4, channels: 3, background: '#000' },
    })
      .png()
      .toBuffer();
    expect(stripMetadata(file, 'png').equals(file)).toBe(true);
  });

  it('throws on a broken file', () => {
    expect(() => stripMetadata(Buffer.from('nope'), 'jpeg')).toThrow(
      'Unreadable image structure',
    );
    expect(() => stripMetadata(Buffer.alloc(30), 'png')).toThrow(
      'Unreadable image structure',
    );
  });
});
