import jsQR from "npm:jsqr";
import { Jimp } from "npm:jimp";

export type QrisMode = 'DYNAMIC' | 'STATIC_WITH_AMOUNT';

export const DEFAULT_MOCK_STATIC_QRIS = "00020101021151440014ID.CO.QRIS.WWW0215ID10200845344330303UMI5204581253033605802ID5920Resto Ayam Bakar Cbk6009Mojokerto6105613006304C727";

export interface QrisInspectionResult {
  valid: boolean;
  isMock: boolean;
  errors: string[];
  merchantName: string | null;
  merchantCity: string | null;
  nmid: string | null;
  initiationMethod: string | null;
  hasNationalTag51: boolean;
  crcValid: boolean;
}

export function parseEMVCo(qrString: string): Map<string, string> {
  const tags = new Map<string, string>();
  let index = 0;
  while (index < qrString.length) {
    if (index + 4 > qrString.length) break;
    const tag = qrString.slice(index, index + 2);
    const length = parseInt(qrString.slice(index + 2, index + 4), 10);
    index += 4;
    if (isNaN(length) || length < 0) break;
    if (index + length > qrString.length) break;
    const value = qrString.slice(index, index + length);
    tags.set(tag, value);
    index += length;
  }
  return tags;
}

export function serializeEMVCo(tags: Map<string, string>): string {
  let result = "";
  const sortedKeys = Array.from(tags.keys()).sort();
  for (const key of sortedKeys) {
    if (key === '63') continue; // CRC tag is calculated separately
    const val = tags.get(key) || "";
    const lenStr = val.length.toString().padStart(2, '0');
    result += `${key}${lenStr}${val}`;
  }
  return result;
}

export function computeCRC16(data: string): string {
  let crc = 0xFFFF;
  for (let i = 0; i < data.length; i++) {
    const charCode = data.charCodeAt(i);
    crc ^= (charCode << 8);
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
      } else {
        crc = (crc << 1) & 0xFFFF;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function parseTLVOrdered(qrString: string): { tags: Array<{ tag: string; val: string }>; truncated: boolean } {
  const tags: Array<{ tag: string; val: string }> = [];
  let i = 0;
  let truncated = false;
  while (i < qrString.length) {
    if (i + 4 > qrString.length) {
      truncated = true;
      break;
    }
    const tag = qrString.substring(i, i + 2);
    const length = parseInt(qrString.substring(i + 2, i + 4), 10);
    if (isNaN(length) || length < 0 || i + 4 + length > qrString.length) {
      truncated = true;
      break;
    }
    const val = qrString.substring(i + 4, i + 4 + length);
    tags.push({ tag, val });
    i += 4 + length;
  }
  return { tags, truncated };
}

/**
 * Inspect and validate an EMVCo / ASPI QRIS payload string.
 */
export function inspectQRISPayload(rawPayload: string): QrisInspectionResult {
  const payload = (rawPayload || '').trim();
  const errors: string[] = [];

  if (!payload) {
    return {
      valid: false,
      isMock: false,
      errors: ['Payload QRIS kosong.'],
      merchantName: null,
      merchantCity: null,
      nmid: null,
      initiationMethod: null,
      hasNationalTag51: false,
      crcValid: false,
    };
  }

  const isMock = payload === DEFAULT_MOCK_STATIC_QRIS;
  const { tags, truncated } = parseTLVOrdered(payload);
  if (truncated || tags.length === 0) {
    errors.push('Struktur TLV EMVCo tidak lengkap atau terpotong.');
  }

  const tagMap = new Map<string, string>();
  for (const t of tags) {
    tagMap.set(t.tag, t.val);
  }

  if (tagMap.get('00') !== '01') {
    errors.push('Payload Format Indicator (Tag 00) harus bernilai "01".');
  }

  const initiationMethod = tagMap.get('01') || null;
  const tag51 = tagMap.get('51') || '';
  const hasNationalTag51 = tag51.toUpperCase().includes('ID.CO.QRIS.WWW');
  let hasMerchantAccountInfo = hasNationalTag51;
  for (const t of tags) {
    const num = parseInt(t.tag, 10);
    if (num >= 26 && num <= 51) {
      hasMerchantAccountInfo = true;
      break;
    }
  }
  if (!hasMerchantAccountInfo) {
    errors.push('Merchant Account Information (Tag 26-51) tidak ditemukan.');
  }

  let nmid: string | null = null;
  if (tag51) {
    const sub51 = parseEMVCo(tag51);
    nmid = sub51.get('02') || null;
  }

  // Validate CRC-16 (Tag 63) if present at the end
  let crcValid = false;
  const lastTag = tags[tags.length - 1];
  if (lastTag && lastTag.tag === '63' && lastTag.val.length === 4) {
    const bodyWithoutCrc = payload.slice(0, payload.length - 4);
    const expectedCrc = computeCRC16(bodyWithoutCrc);
    crcValid = expectedCrc === lastTag.val.toUpperCase();
    if (!crcValid) {
      errors.push(`Checksum CRC-16 tidak cocok (terbaca ${lastTag.val}, seharusnya ${expectedCrc}).`);
    }
  } else {
    errors.push('Tag 63 (CRC-16) tidak valid atau tidak berada di akhir payload.');
  }

  return {
    valid: errors.length === 0,
    isMock,
    errors,
    merchantName: tagMap.get('59') || null,
    merchantCity: tagMap.get('60') || null,
    nmid,
    initiationMethod,
    hasNationalTag51,
    crcValid,
  };
}

/**
 * Convert a Static QRIS payload string to a Dynamic QRIS payload string
 * by setting Tag 01 ('12' for Dynamic or '11' for Static+Amount),
 * stripping conflicting Tip tags (55-57), and inserting Tag 54 (Transaction Amount).
 * Preserves the exact tag order of the static template and avoids mutating Tag 62,
 * ensuring compatibility with GoPay, BCA, Livin Mandiri, BRI, BNI, and other QRIS scanners.
 */
export function generateDynamicQRIS(
  staticPayload: string,
  amount: number,
  _invoiceId?: string,
  qrisMode: QrisMode = 'DYNAMIC'
): string {
  if (!staticPayload) return "";
  const payload = staticPayload.trim();

  // Parse EMVCo TLV preserving original tag sequence and safely skipping Tag 63 (CRC)
  const { tags } = parseTLVOrdered(payload);
  if (tags.length === 0) return "";

  const targetInitiation = qrisMode === 'STATIC_WITH_AMOUNT' ? '11' : '12';
  const amountStr = Math.round(amount).toString();
  const newTags: Array<{ tag: string; val: string }> = [];
  let hasTag53 = false;
  let hasTag54 = false;
  let hasTag58 = false;

  for (const item of tags) {
    if (item.tag === '63') {
      continue; // Recomputed at the end
    }
    if (item.tag === '55' || item.tag === '56' || item.tag === '57') {
      // Strip Tip / Convenience Indicator tags that conflict with fixed Tag 54 on strict bank parsers
      continue;
    }
    if (item.tag === '01') {
      newTags.push({ tag: '01', val: targetInitiation });
    } else if (item.tag === '53') {
      hasTag53 = true;
      newTags.push(item);
    } else if (item.tag === '54') {
      newTags.push({ tag: '54', val: amountStr });
      hasTag54 = true;
    } else if (item.tag === '58') {
      hasTag58 = true;
      if (!hasTag53) {
        newTags.push({ tag: '53', val: '360' });
        hasTag53 = true;
      }
      if (!hasTag54) {
        // Insert Tag 54 right before Tag 58 (Country Code) per EMVCo standard
        newTags.push({ tag: '54', val: amountStr });
        hasTag54 = true;
      }
      newTags.push(item);
    } else {
      newTags.push(item);
    }
  }

  if (!hasTag53) {
    newTags.push({ tag: '53', val: '360' });
  }
  if (!hasTag54) {
    newTags.push({ tag: '54', val: amountStr });
  }
  if (!hasTag58) {
    newTags.push({ tag: '58', val: 'ID' });
  }

  let result = '';
  for (const item of newTags) {
    const lenStr = item.val.length.toString().padStart(2, '0');
    result += `${item.tag}${lenStr}${item.val}`;
  }

  result += '6304';
  const checksum = computeCRC16(result);
  return result + checksum;
}

function decodeBitmapWithJsQR(bitmap: { data: Uint8Array; width: number; height: number }): string | null {
  const imageData = new Uint8ClampedArray(bitmap.data.buffer, bitmap.data.byteOffset, bitmap.data.byteLength);
  const code = (jsQR as any)(imageData, bitmap.width, bitmap.height, {
    inversionAttempts: 'attemptBoth',
  });
  return code ? code.data : null;
}

export async function decodeQRISFromImage(filePath: string): Promise<string | null> {
  try {
    const image = await Jimp.read(filePath);

    // Pass 1: Original image
    const direct = decodeBitmapWithJsQR(image.bitmap);
    if (direct) return direct;

    // Pass 2: Resize large posters/screenshots to max 1000px width for cleaner finder pattern detection
    if (image.bitmap.width > 1000 || image.bitmap.height > 1000) {
      const resized = image.clone();
      resized.scaleToFit({ w: 1000, h: 1000 });
      const resCode = decodeBitmapWithJsQR(resized.bitmap);
      if (resCode) return resCode;
    }

    // Pass 3: Grayscale + high contrast normalization for styled/low-contrast QRIS posters
    const enhanced = image.clone();
    if (enhanced.bitmap.width > 1000 || enhanced.bitmap.height > 1000) {
      enhanced.scaleToFit({ w: 1000, h: 1000 });
    }
    enhanced.greyscale().contrast(0.5);
    const enhCode = decodeBitmapWithJsQR(enhanced.bitmap);
    if (enhCode) return enhCode;

    return null;
  } catch (err) {
    console.error("[QRIS Decoder] Error decoding QR code:", err);
    return null;
  }
}
