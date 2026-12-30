import { parentPort } from 'node:worker_threads';

const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

function clampByte(v) {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  return v | 0;
}

function makeColorBox(colors, histogram) {
  let rMin = 31;
  let rMax = 0;
  let gMin = 31;
  let gMax = 0;
  let bMin = 31;
  let bMax = 0;
  let population = 0;

  for (let i = 0; i < colors.length; i++) {
    const c = colors[i];
    const r = (c >> 10) & 31;
    const g = (c >> 5) & 31;
    const b = c & 31;
    if (r < rMin) rMin = r;
    if (r > rMax) rMax = r;
    if (g < gMin) gMin = g;
    if (g > gMax) gMax = g;
    if (b < bMin) bMin = b;
    if (b > bMax) bMax = b;
    population += histogram[c];
  }

  return { colors, rMin, rMax, gMin, gMax, bMin, bMax, population };
}

function quantizeRgbaFrame(rgba, width, height, dither = true) {
  const pixelCount = width * height;
  const histogram = new Uint32Array(32768);

  const stride = pixelCount > 250_000 ? Math.ceil(pixelCount / 250_000) : 1;
  for (let p = 0; p < pixelCount; p += stride) {
    const off = p * 4;
    const a = rgba[off + 3];
    const r = a < 255 ? Math.round((rgba[off] * a) / 255) : rgba[off];
    const g = a < 255 ? Math.round((rgba[off + 1] * a) / 255) : rgba[off + 1];
    const b = a < 255 ? Math.round((rgba[off + 2] * a) / 255) : rgba[off + 2];
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    histogram[key]++;
  }

  const uniqueKeys = [];
  for (let k = 0; k < 32768; k++) {
    if (histogram[k] > 0) uniqueKeys.push(k);
  }

  const palette = new Uint8Array(256 * 3);

  if (uniqueKeys.length === 0) {
    return { palette, indices: new Uint8Array(pixelCount) };
  }

  if (uniqueKeys.length <= 256) {
    for (let i = 0; i < uniqueKeys.length; i++) {
      const k = uniqueKeys[i];
      palette[i * 3] = Math.min(255, (((k >> 10) & 31) << 3) + 4);
      palette[i * 3 + 1] = Math.min(255, (((k >> 5) & 31) << 3) + 4);
      palette[i * 3 + 2] = Math.min(255, ((k & 31) << 3) + 4);
    }
  } else {
    const boxes = [makeColorBox(uniqueKeys, histogram)];

    while (boxes.length < 256) {
      let bestIdx = -1;
      let bestScore = -1;
      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i];
        if (box.colors.length < 2) continue;
        const span =
          (box.rMax - box.rMin + 1) *
          (box.gMax - box.gMin + 1) *
          (box.bMax - box.bMin + 1);
        const score = box.population * Math.cbrt(span);
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      if (bestIdx === -1) break;

      const target = boxes[bestIdx];
      const rSpan = target.rMax - target.rMin;
      const gSpan = target.gMax - target.gMin;
      const bSpan = target.bMax - target.bMin;

      let shift = 0;
      if (rSpan >= gSpan && rSpan >= bSpan) {
        shift = 10;
      } else if (gSpan >= rSpan && gSpan >= bSpan) {
        shift = 5;
      }

      target.colors.sort((a, b) => ((a >> shift) & 31) - ((b >> shift) & 31));

      let acc = 0;
      const halfPop = target.population / 2;
      let splitAt = 1;
      for (let i = 0; i < target.colors.length - 1; i++) {
        acc += histogram[target.colors[i]];
        splitAt = i + 1;
        if (acc >= halfPop) break;
      }

      const leftColors = target.colors.slice(0, splitAt);
      const rightColors = target.colors.slice(splitAt);
      boxes.splice(
        bestIdx,
        1,
        makeColorBox(leftColors, histogram),
        makeColorBox(rightColors, histogram)
      );
    }

    const paletteCount = Math.min(256, boxes.length);
    for (let i = 0; i < paletteCount; i++) {
      const box = boxes[i];
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let total = 0;
      for (let j = 0; j < box.colors.length; j++) {
        const c = box.colors[j];
        const w = histogram[c];
        rSum += (((c >> 10) & 31) * 255) / 31 * w;
        gSum += (((c >> 5) & 31) * 255) / 31 * w;
        bSum += ((c & 31) * 255) / 31 * w;
        total += w;
      }
      if (total > 0) {
        palette[i * 3] = clampByte(Math.round(rSum / total));
        palette[i * 3 + 1] = clampByte(Math.round(gSum / total));
        palette[i * 3 + 2] = clampByte(Math.round(bSum / total));
      }
    }
  }

  const paletteSize = Math.min(256, Math.max(2, uniqueKeys.length));
  const lookupCache = new Int16Array(32768).fill(-1);

  const findNearestIndex = (r, g, b) => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const cached = lookupCache[key];
    if (cached !== -1) return cached;

    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < paletteSize; i++) {
      const dr = r - palette[i * 3];
      const dg = g - palette[i * 3 + 1];
      const db = b - palette[i * 3 + 2];
      const dist = dr * dr * 2 + dg * dg * 4 + db * db;
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
        if (dist === 0) break;
      }
    }
    lookupCache[key] = bestIdx;
    return bestIdx;
  };

  const indices = new Uint8Array(pixelCount);
  if (dither) {
    for (let y = 0; y < height; y++) {
      const rowOffset = y * width;
      const bayerRow = (y & 3) * 4;
      for (let x = 0; x < width; x++) {
        const p = rowOffset + x;
        const off = p * 4;
        const threshold = (BAYER_4X4[bayerRow + (x & 3)] - 7.5) * 1.4;
        const r = clampByte(rgba[off] + threshold);
        const g = clampByte(rgba[off + 1] + threshold);
        const b = clampByte(rgba[off + 2] + threshold);
        indices[p] = findNearestIndex(r, g, b);
      }
    }
  } else {
    for (let p = 0; p < pixelCount; p++) {
      const off = p * 4;
      indices[p] = findNearestIndex(rgba[off], rgba[off + 1], rgba[off + 2]);
    }
  }

  return { palette, indices };
}

function encodeLzwIndices(indices, minCodeSize = 8) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;

  const outBytes = [minCodeSize];
  const subBlock = [];

  let bitBuffer = 0;
  let bitCount = 0;

  const flushSubBlock = () => {
    if (subBlock.length === 0) return;
    outBytes.push(subBlock.length);
    for (let i = 0; i < subBlock.length; i++) {
      outBytes.push(subBlock[i]);
    }
    subBlock.length = 0;
  };

  const emitCode = (code, width) => {
    bitBuffer |= code << bitCount;
    bitCount += width;
    while (bitCount >= 8) {
      subBlock.push(bitBuffer & 0xff);
      if (subBlock.length === 255) {
        flushSubBlock();
      }
      bitBuffer >>>= 8;
      bitCount -= 8;
    }
  };

  const HASH_SIZE = 8192;
  const hashKeys = new Int32Array(HASH_SIZE);
  const hashCodes = new Int16Array(HASH_SIZE);

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  const resetTable = () => {
    hashKeys.fill(-1);
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  resetTable();
  emitCode(clearCode, codeSize);

  if (indices.length > 0) {
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const suffix = indices[i];
      const combined = (prefix << 8) | suffix;
      let slot = ((prefix << 5) ^ suffix) & (HASH_SIZE - 1);
      let matchedCode = -1;

      while (true) {
        const key = hashKeys[slot];
        if (key === combined) {
          matchedCode = hashCodes[slot];
          break;
        }
        if (key === -1) break;
        slot = (slot + 1) & (HASH_SIZE - 1);
      }

      if (matchedCode !== -1) {
        prefix = matchedCode;
      } else {
        emitCode(prefix, codeSize);
        if (nextCode < 4096) {
          hashKeys[slot] = combined;
          hashCodes[slot] = nextCode;
          nextCode++;
          if (nextCode > 1 << codeSize && codeSize < 12) {
            codeSize++;
          }
        } else {
          emitCode(clearCode, codeSize);
          resetTable();
        }
        prefix = suffix;
      }
    }
    emitCode(prefix, codeSize);
  }

  emitCode(eoiCode, codeSize);

  if (bitCount > 0) {
    subBlock.push(bitBuffer & 0xff);
  }
  flushSubBlock();
  outBytes.push(0x00);

  return Uint8Array.from(outBytes);
}

function writeUint16LE(target, value) {
  const clamped = Math.max(0, Math.min(0xffff, Math.round(value)));
  target.push(clamped & 0xff, (clamped >> 8) & 0xff);
}

function encodeAnimatedGif(frames, options) {
  if (!frames || frames.length === 0) {
    throw new Error('At least one frame is required to encode an animated GIF.');
  }

  const width = Math.max(1, Math.min(4096, Math.round(options.width)));
  const height = Math.max(1, Math.min(4096, Math.round(options.height)));
  const loopCount = options.loopCount ?? 0;
  const dither = options.dither ?? true;

  const chunks = [];
  const header = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61];
  writeUint16LE(header, width);
  writeUint16LE(header, height);
  header.push(0x70, 0x00, 0x00);

  if (loopCount !== 1) {
    header.push(
      0x21, 0xff, 0x0b,
      0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
      0x03, 0x01
    );
    const netscapeRepeats = loopCount <= 0 ? 0 : Math.max(1, loopCount - 1);
    writeUint16LE(header, netscapeRepeats);
    header.push(0x00);
  }
  chunks.push(Uint8Array.from(header));

  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const delayCs = Math.max(2, Math.min(65535, Math.round(frame.delayMs / 10)));
    const { palette, indices } = quantizeRgbaFrame(frame.rgba, width, height, dither);
    const lzwData = encodeLzwIndices(indices, 8);

    const frameHeader = [0x21, 0xf9, 0x04, 0x04];
    writeUint16LE(frameHeader, delayCs);
    frameHeader.push(0x00, 0x00);

    frameHeader.push(0x2c);
    writeUint16LE(frameHeader, 0);
    writeUint16LE(frameHeader, 0);
    writeUint16LE(frameHeader, width);
    writeUint16LE(frameHeader, height);
    frameHeader.push(0x87);

    chunks.push(Uint8Array.from(frameHeader));
    chunks.push(palette);
    chunks.push(lzwData);

    parentPort?.postMessage({
      type: 'progress',
      completedFrames: i + 1,
      totalFrames: frames.length,
    });
  }

  chunks.push(Uint8Array.from([0x3b]));

  let totalBytes = 0;
  for (const chunk of chunks) {
    totalBytes += chunk.length;
  }

  const output = new Uint8Array(totalBytes);
  let cursor = 0;
  for (const chunk of chunks) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }

  return output;
}

if (parentPort) {
  parentPort.on('message', (msg) => {
    try {
      const frames = msg.frames.map((frame) => ({
        rgba: new Uint8ClampedArray(frame.buffer),
        width: frame.width,
        height: frame.height,
        delayMs: frame.delayMs,
      }));
      const encoded = encodeAnimatedGif(frames, msg.options);
      parentPort.postMessage(
        {
          type: 'done',
          buffer: encoded.buffer,
          byteOffset: encoded.byteOffset,
          byteLength: encoded.byteLength,
        },
        [encoded.buffer]
      );
    } catch (err) {
      parentPort.postMessage({
        type: 'error',
        error: err instanceof Error ? err.message : String(err || 'GIF worker failed.'),
      });
    }
  });
}
