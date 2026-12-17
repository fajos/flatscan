import jpeg from 'jpeg-js';

// Pure-JS Base64 <-> Uint8Array helpers (no Node Buffer required in React Native Hermes)
const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = new Uint8Array(256);
for (let i = 0; i < BASE64_CHARS.length; i++) {
  BASE64_LOOKUP[BASE64_CHARS.charCodeAt(i)] = i;
}

export function base64ToUint8Array(base64) {
  const clean = base64.includes(',') ? base64.split(',')[1] : base64;
  const len = clean.length;
  let pad = 0;
  if (len >= 2 && clean[len - 1] === '=') pad++;
  if (len >= 2 && clean[len - 2] === '=') pad++;
  const outLen = Math.floor((len * 3) / 4) - pad;
  const bytes = new Uint8Array(outLen);
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const a = BASE64_LOOKUP[clean.charCodeAt(i)];
    const b = BASE64_LOOKUP[clean.charCodeAt(i + 1)];
    const c = BASE64_LOOKUP[clean.charCodeAt(i + 2)];
    const d = BASE64_LOOKUP[clean.charCodeAt(i + 3)];
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    if (p < outLen) bytes[p++] = (triple >> 16) & 255;
    if (p < outLen) bytes[p++] = (triple >> 8) & 255;
    if (p < outLen) bytes[p++] = triple & 255;
  }
  return bytes;
}

export function uint8ArrayToBase64(bytes) {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const a = bytes[i];
    const b = i + 1 < len ? bytes[i + 1] : 0;
    const c = i + 2 < len ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += BASE64_CHARS[(triple >> 18) & 63];
    out += BASE64_CHARS[(triple >> 12) & 63];
    out += i + 1 < len ? BASE64_CHARS[(triple >> 6) & 63] : '=';
    out += i + 2 < len ? BASE64_CHARS[triple & 63] : '=';
  }
  return out;
}

function morphOp(mask, w, h, radius, dilate) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      let hit = dilate ? 0 : 1;
      outer: for (let yy = y0; yy <= y1; yy++) {
        const row = yy * w;
        for (let xx = x0; xx <= x1; xx++) {
          const v = mask[row + xx];
          if (dilate && v) {
            hit = 1;
            break outer;
          }
          if (!dilate && !v) {
            hit = 0;
            break outer;
          }
        }
      }
      out[y * w + x] = hit;
    }
  }
  return out;
}

function otsuThreshold(values) {
  const hist = new Uint32Array(256);
  const total = values.length;
  for (let i = 0; i < total; i++) {
    hist[values[i]]++;
  }
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let bestT = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      bestT = t;
    }
  }
  return bestT;
}

/**
 * Pure-JS on-device automatic document corner detector.
 * Works 100% offline in Expo Go, iOS, and Android with zero server calls.
 * Returns normalized 4 corners [[tlX, tlY], [trX, trY], [brX, brY], [blX, blY]]
 * or null if no confident document boundary is found.
 */
export function detectDocumentCornersFromRgba(rgba, w, h) {
  if (!rgba || w < 24 || h < 24) return null;

  // 1. Sample outer 2% border pixels to model background color clusters (wood, desk, fabric)
  const bx = Math.max(2, Math.round(w * 0.02));
  const by = Math.max(2, Math.round(h * 0.02));
  const borderSamples = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < bx || x >= w - bx || y < by || y >= h - by) {
        const idx = (y * w + x) * 4;
        borderSamples.push([rgba[idx], rgba[idx + 1], rgba[idx + 2]]);
      }
    }
  }
  if (borderSamples.length < 10) return null;

  // Quantize border colors into 8x8x8 RGB bins to find the dominant background colors
  const binCounts = new Map();
  for (let i = 0; i < borderSamples.length; i++) {
    const [r, g, b] = borderSamples[i];
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const entry = binCounts.get(key);
    if (entry) {
      entry.n++;
      entry.r += r;
      entry.g += g;
      entry.b += b;
    } else {
      binCounts.set(key, { n: 1, r, g, b });
    }
  }
  const topClusters = Array.from(binCounts.values())
    .sort((a, b) => b.n - a.n)
    .slice(0, 3)
    .map((c) => [c.r / c.n, c.g / c.n, c.b / c.n]);

  // 2. Compute each pixel's minimum RGB distance from the dominant border background clusters
  const distMap = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < w * h; i++, p += 4) {
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    let minD = 1e9;
    for (let k = 0; k < topClusters.length; k++) {
      const dr = r - topClusters[k][0];
      const dg = g - topClusters[k][1];
      const db = b - topClusters[k][2];
      const d = Math.sqrt(dr * dr + dg * dg + db * db);
      if (d < minD) minD = d;
    }
    distMap[i] = Math.min(255, Math.round(minD * 0.58));
  }

  // 3. Otsu threshold on distance map -> binary foreground mask
  const thresh = Math.max(14, otsuThreshold(distMap));
  let mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    mask[i] = distMap[i] >= thresh ? 1 : 0;
  }

  // 4. Morphological Close (fill text/graphics inside page) + Open (sever thin shadow tendrils)
  mask = morphOp(mask, w, h, 3, true);
  mask = morphOp(mask, w, h, 3, false);
  mask = morphOp(mask, w, h, 4, false);
  mask = morphOp(mask, w, h, 4, true);

  // 5. Connected-component BFS: pick largest foreground region overlapping the center
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);
  let bestComp = null;
  let bestScore = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const start = y * w + x;
      if (!mask[start] || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let area = 0;
      let sumX = 0;
      let sumY = 0;
      let minX = w, maxX = 0, minY = h, maxY = 0;
      const compPixels = [];

      while (head < tail) {
        const cur = queue[head++];
        const py = Math.floor(cur / w);
        const px = cur - py * w;
        area++;
        sumX += px;
        sumY += py;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
        compPixels.push(cur);

        if (px > 0 && mask[cur - 1] && !visited[cur - 1]) { visited[cur - 1] = 1; queue[tail++] = cur - 1; }
        if (px < w - 1 && mask[cur + 1] && !visited[cur + 1]) { visited[cur + 1] = 1; queue[tail++] = cur + 1; }
        if (py > 0 && mask[cur - w] && !visited[cur - w]) { visited[cur - w] = 1; queue[tail++] = cur - w; }
        if (py < h - 1 && mask[cur + w] && !visited[cur + w]) { visited[cur + w] = 1; queue[tail++] = cur + w; }
      }

      const areaRatio = area / (w * h);
      if (areaRatio < 0.08 || areaRatio > 0.96) continue;

      const bboxW = Math.max(1, maxX - minX);
      const bboxH = Math.max(1, maxY - minY);

      // Build per-column top/bottom and per-row left/right envelopes for this component
      const topY = new Int16Array(w).fill(-1);
      const botY = new Int16Array(w).fill(-1);
      const leftX = new Int16Array(h).fill(-1);
      const rightX = new Int16Array(h).fill(-1);
      for (let i = 0; i < compPixels.length; i++) {
        const cur = compPixels[i];
        const py = Math.floor(cur / w);
        const px = cur - py * w;
        if (topY[px] === -1 || py < topY[px]) topY[px] = py;
        if (py > botY[px]) botY[px] = py;
        if (leftX[py] === -1 || px < leftX[py]) leftX[py] = px;
        if (px > rightX[py]) rightX[py] = px;
      }

      // Robust line fit (trimmed iteratively to reject corner blobs/fabric bridges)
      const fitRobustLine = (pts) => {
        if (pts.length < 4) return null;
        let active = pts;
        let a = 0, b = 0;
        for (let iter = 0; iter < 3; iter++) {
          let sx = 0, sy = 0, sxx = 0, sxy = 0;
          const n = active.length;
          for (let i = 0; i < n; i++) {
            sx += active[i][0];
            sy += active[i][1];
            sxx += active[i][0] * active[i][0];
            sxy += active[i][0] * active[i][1];
          }
          const denom = n * sxx - sx * sx;
          a = Math.abs(denom) > 1e-6 ? (n * sxy - sx * sy) / denom : 0;
          b = (sy - a * sx) / n;
          if (iter < 2 && n > 8) {
            const resid = active.map((p) => ({ p, r: Math.abs(p[1] - (a * p[0] + b)) }));
            resid.sort((u, v) => u.r - v.r);
            const keep = Math.max(6, Math.floor(resid.length * 0.72));
            active = resid.slice(0, keep).map((u) => u.p);
          }
        }
        return { a, b };
      };

      const xStart = minX + Math.floor(bboxW * 0.15);
      const xEnd = maxX - Math.floor(bboxW * 0.15);
      const yStart = minY + Math.floor(bboxH * 0.15);
      const yEnd = maxY - Math.floor(bboxH * 0.15);

      const topPts = [], botPts = [], leftPts = [], rightPts = [];
      for (let xx = xStart; xx <= xEnd; xx++) {
        if (topY[xx] >= 0) topPts.push([xx, topY[xx]]);
        if (botY[xx] >= 0) botPts.push([xx, botY[xx]]);
      }
      for (let yy = yStart; yy <= yEnd; yy++) {
        if (leftX[yy] >= 0) leftPts.push([yy, leftX[yy]]);
        if (rightX[yy] >= 0) rightPts.push([yy, rightX[yy]]);
      }

      const lineT = fitRobustLine(topPts);   // y = a*x + b
      const lineB = fitRobustLine(botPts);   // y = a*x + b
      const lineL = fitRobustLine(leftPts);  // x = a*y + b
      const lineR = fitRobustLine(rightPts); // x = a*y + b
      if (!lineT || !lineB || !lineL || !lineR) continue;

      // Intersect horizontal line (y = ah*x + bh) with vertical line (x = av*y + bv)
      const intersect = (lh, lv) => {
        const denom = 1 - lh.a * lv.a;
        if (Math.abs(denom) < 1e-4) return null;
        const x = (lv.a * lh.b + lv.b) / denom;
        const y = lh.a * x + lh.b;
        return [
          Math.max(0, Math.min(w - 1, x)),
          Math.max(0, Math.min(h - 1, y))
        ];
      };

      const tl = intersect(lineT, lineL);
      const tr = intersect(lineT, lineR);
      const br = intersect(lineB, lineR);
      const bl = intersect(lineB, lineL);
      if (!tl || !tr || !br || !bl) continue;

      // Quad area via shoelace formula
      const quadArea = 0.5 * Math.abs(
        tl[0] * tr[1] - tr[0] * tl[1] +
        tr[0] * br[1] - br[0] * tr[1] +
        br[0] * bl[1] - bl[0] * br[1] +
        bl[0] * tl[1] - tl[0] * bl[1]
      );
      if (quadArea < 10) continue;
      const fillRatio = Math.min(1.0, area / quadArea);
      if (fillRatio < 0.62) continue;

      // Prefer large rectangular regions near the center of the photo
      const meanX = sumX / area;
      const meanY = sumY / area;
      const distCenter = Math.hypot((meanX - cx) / w, (meanY - cy) / h);
      const score = quadArea * fillRatio * Math.max(0.4, 1.2 - distCenter);

      if (score > bestScore) {
        bestScore = score;
        bestComp = [tl, tr, br, bl];
      }
    }
  }

  if (!bestComp) return null;

  return bestComp.map(([px, py]) => [
    Math.max(0, Math.min(1, px / (w - 1))),
    Math.max(0, Math.min(1, py / (h - 1)))
  ]);
}

/**
 * High-level on-device corner detection from any local image URI.
 * Resizes to a 160px thumbnail via ImageManipulator, decodes in pure JS, and
 * detects the 4 document corners in <35ms completely offline.
 */
export async function detectDocumentCornersFromUri(uri, ImageManipulator) {
  if (!uri || !ImageManipulator) return null;
  try {
    const thumb = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: 160 } }],
      {
        compress: 0.85,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true
      }
    );
    if (!thumb?.base64) return null;
    const rawBytes = base64ToUint8Array(thumb.base64);
    const decoded = jpeg.decode(rawBytes, { useTArray: true, formatAsRGBA: true });
    if (!decoded || !decoded.data) return null;
    return detectDocumentCornersFromRgba(decoded.data, decoded.width, decoded.height);
  } catch (e) {
    return null;
  }
}

/**
 * Pure-JS SVG 4x5 ColorMatrix pixel baker for exporting filtered documents as crisp JPEGs.
 * Matches the exact 20-value ColorMatrix used on the Enhance screen and PDF export.
 */
export function applyColorMatrixToJpegBase64(jpegBase64, matrixStr, quality = 92) {
  if (!jpegBase64) return null;
  if (!matrixStr) return jpegBase64;
  const m = matrixStr
    .trim()
    .split(/\s+/)
    .map(Number);
  if (m.length !== 20 || m.some(Number.isNaN)) return jpegBase64;

  const bytes = base64ToUint8Array(jpegBase64);
  const decoded = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true });
  const data = decoded.data;

  const m0 = m[0], m1 = m[1], m2 = m[2], m4 = m[4] * 255;
  const m5 = m[5], m6 = m[6], m7 = m[7], m9 = m[9] * 255;
  const m10 = m[10], m11 = m[11], m12 = m[12], m14 = m[14] * 255;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const nr = r * m0 + g * m1 + b * m2 + m4;
    const ng = r * m5 + g * m6 + b * m7 + m9;
    const nb = r * m10 + g * m11 + b * m12 + m14;
    data[i] = nr < 0 ? 0 : nr > 255 ? 255 : nr;
    data[i + 1] = ng < 0 ? 0 : ng > 255 ? 255 : ng;
    data[i + 2] = nb < 0 ? 0 : nb > 255 ? 255 : nb;
  }

  const encoded = jpeg.encode(
    { data, width: decoded.width, height: decoded.height },
    quality
  );
  return uint8ArrayToBase64(encoded.data);
}
