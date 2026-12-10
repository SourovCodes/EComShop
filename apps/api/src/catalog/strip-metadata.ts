import { crc32 } from 'node:zlib';

/**
 * Removes the metadata from an image file without touching its pixels: EXIF
 * (with any GPS position), XMP, IPTC, comments and text chunks, and data
 * after the image (embedded previews). Colour profiles stay. When the photo
 * is turned by an EXIF orientation, a minimal EXIF block with only that is
 * written back, so it still shows the right way up.
 *
 * Throws on a file it can't follow; sharp has read it before, so that means
 * a broken file.
 */
export function stripMetadata(
  file: Buffer,
  format: 'jpeg' | 'png' | 'webp',
  orientation = 1,
): Buffer {
  switch (format) {
    case 'jpeg':
      return stripJpeg(file, orientation);
    case 'png':
      return stripPng(file, orientation);
    case 'webp':
      return stripWebp(file, orientation);
  }
}

/** A big-endian TIFF block with one tag: Orientation (0x0112). */
function orientationTiff(orientation: number) {
  return Buffer.from([
    0x4d,
    0x4d,
    0x00,
    0x2a,
    0x00,
    0x00,
    0x00,
    0x08, // header, IFD at 8
    0x00,
    0x01, // one entry
    0x01,
    0x12,
    0x00,
    0x03,
    0x00,
    0x00,
    0x00,
    0x01, // Orientation, SHORT ×1
    0x00,
    orientation,
    0x00,
    0x00, // value
    0x00,
    0x00,
    0x00,
    0x00, // no next IFD
  ]);
}

const broken = () => new Error('Unreadable image structure');

function stripJpeg(file: Buffer, orientation: number): Buffer {
  if (file.readUInt16BE(0) !== 0xffd8) throw broken();
  const out: Buffer[] = [file.subarray(0, 2)];
  let exifAt = 1; // after SOI, or after a JFIF APP0 that comes first
  let i = 2;
  while (i < file.length) {
    if (file[i] !== 0xff) throw broken();
    let marker = file[i + 1];
    while (marker === 0xff) marker = file[++i + 1]; // fill bytes
    if (marker === undefined) throw broken();
    if (marker === 0xd9) {
      out.push(Buffer.from([0xff, 0xd9]));
      break; // end of image: anything after it is dropped
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      out.push(file.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (i + 4 > file.length) throw broken();
    const end = i + 2 + file.readUInt16BE(i + 2);
    if (end > file.length) throw broken();
    const segment = file.subarray(i, end);
    const drop =
      marker === 0xe1 || // EXIF, XMP
      marker === 0xed || // IPTC (Photoshop)
      marker === 0xfe || // comment
      (marker === 0xe2 && !segment.includes('ICC_PROFILE\0', 4, 'latin1')); // MPF etc.
    if (!drop) {
      out.push(segment);
      if (marker === 0xe0 && out.length === 2) exifAt = 2;
    }
    i = end;
    if (marker === 0xda) {
      // Entropy-coded data up to the next marker (FF00 and RSTn are data).
      let j = i;
      while (j < file.length - 1) {
        if (file[j] === 0xff) {
          const next = file[j + 1];
          if (next !== 0x00 && !(next >= 0xd0 && next <= 0xd7)) break;
          j += 2;
        } else j++;
      }
      out.push(file.subarray(i, j));
      i = j;
    }
  }
  if (orientation !== 1) {
    const payload = Buffer.concat([
      Buffer.from('Exif\0\0', 'latin1'),
      orientationTiff(orientation),
    ]);
    const head = Buffer.alloc(4);
    head.writeUInt16BE(0xffe1, 0);
    head.writeUInt16BE(payload.length + 2, 2);
    out.splice(exifAt, 0, head, payload);
  }
  return Buffer.concat(out);
}

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const PNG_DROP = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

function pngChunk(type: string, data: Buffer) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

function stripPng(file: Buffer, orientation: number): Buffer {
  if (!file.subarray(0, 8).equals(PNG_SIGNATURE)) throw broken();
  const out: Buffer[] = [PNG_SIGNATURE];
  let i = 8;
  while (i + 12 <= file.length) {
    const end = i + 12 + file.readUInt32BE(i);
    if (end > file.length) throw broken();
    const type = file.toString('latin1', i + 4, i + 8);
    if (!PNG_DROP.has(type)) out.push(file.subarray(i, end));
    if (type === 'IHDR' && orientation !== 1) {
      out.push(pngChunk('eXIf', orientationTiff(orientation)));
    }
    i = end;
    if (type === 'IEND') return Buffer.concat(out);
  }
  throw broken();
}

const WEBP_EXIF_FLAG = 0x08;
const WEBP_XMP_FLAG = 0x04;

function webpChunk(type: string, data: Buffer) {
  const head = Buffer.alloc(8);
  head.write(type, 0, 'latin1');
  head.writeUInt32LE(data.length, 4);
  const pad = Buffer.alloc(data.length % 2);
  return Buffer.concat([head, data, pad]);
}

function stripWebp(file: Buffer, orientation: number): Buffer {
  if (
    file.toString('latin1', 0, 4) !== 'RIFF' ||
    file.toString('latin1', 8, 12) !== 'WEBP'
  ) {
    throw broken();
  }
  const riffEnd = Math.min(file.length, 8 + file.readUInt32LE(4));
  const chunks: Buffer[] = [];
  let vp8x: Buffer | undefined;
  let i = 12;
  while (i + 8 <= riffEnd) {
    const size = file.readUInt32LE(i + 4);
    const end = i + 8 + size + (size % 2);
    if (i + 8 + size > riffEnd) throw broken();
    const type = file.toString('latin1', i, i + 4);
    if (type === 'VP8X') {
      vp8x = Buffer.from(file.subarray(i, end)); // a copy: its flags change
      chunks.push(vp8x);
    } else if (type !== 'EXIF' && type !== 'XMP ') {
      chunks.push(file.subarray(i, Math.min(end, riffEnd)));
    }
    i = end;
  }
  if (!chunks.length) throw broken();
  // Only the extended format (VP8X) carries metadata or orientation.
  if (vp8x) {
    vp8x[8] &= ~(WEBP_EXIF_FLAG | WEBP_XMP_FLAG);
    if (orientation !== 1) {
      vp8x[8] |= WEBP_EXIF_FLAG;
      chunks.push(webpChunk('EXIF', orientationTiff(orientation)));
    }
  }
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(12);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(body.length + 4, 4);
  head.write('WEBP', 8, 'latin1');
  return Buffer.concat([head, body]);
}
