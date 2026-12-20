// Images (PNG/JPG): header-level analysis (format, size), OCR, and quality flags.
// "Image analysis" here means: can this be read at all? It does NOT interpret drawings.
// (A vision-model description can be added server-side; it would be labelled as AI-generated.)

export function imageInfo(bytes) {
  const b = new Uint8Array(bytes);
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return { format: 'png', width: (b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19], height: (b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23] };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { format: 'jpeg', height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
    return { format: 'jpeg', width: 0, height: 0 };
  }
  return { format: 'unknown', width: 0, height: 0 };
}

const MIN_SIDE = 400; // below this, text in a drawing/scan is rarely legible

export async function processImage(bytes, { ocr = null } = {}) {
  const info = imageInfo(bytes);
  const warnings = [];
  if (info.format === 'unknown') return { pages: [], tables: [], warnings: [{ code: 'bad-image', severity: 'error', message: 'الملف ليس صورة PNG/JPG صالحة.' }], failed: true };
  if (info.width < MIN_SIDE || info.height < MIN_SIDE) warnings.push({ code: 'low-resolution', severity: 'warn', message: `دقة الصورة منخفضة (${info.width}×${info.height}) — قد لا تُقرأ النصوص والأبعاد.` });
  if (!ocr) {
    warnings.push({ code: 'needs-ocr', severity: 'warn', page: 1, message: 'الصورة لم تُقرأ نصياً (لا محرك OCR) — لا يوجد نص يمكن الاستشهاد به.' });
    return { pages: [{ n: 1, text: '', method: 'none', needsOcr: true }], tables: [], warnings, pageCount: 1, image: info };
  }
  try {
    const r = await ocr.recognize(bytes);
    const text = r.text.trim();
    if (!text) warnings.push({ code: 'ocr-empty', severity: 'error', page: 1, message: 'لم يُستخرج أي نص من الصورة — قد تكون غير مقروءة أو بلا نصوص.' });
    else if (r.confidence < 60) warnings.push({ code: 'low-ocr-confidence', severity: 'warn', page: 1, message: `ثقة OCR منخفضة (${Math.round(r.confidence)}%) — راجع النص يدوياً.` });
    return { pages: [{ n: 1, text, method: 'ocr', confidence: r.confidence }], tables: [], warnings, pageCount: 1, image: info };
  } catch (e) {
    warnings.push({ code: 'ocr-failed', severity: 'error', page: 1, message: `فشل OCR: ${e.message}` });
    return { pages: [{ n: 1, text: '', method: 'none', needsOcr: true }], tables: [], warnings, pageCount: 1, image: info };
  }
}
