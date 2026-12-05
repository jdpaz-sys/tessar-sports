"use client";

import { useMemo } from "react";

interface QrVersionSpec {
  version: number;
  size: number;
  eccBits: number;
  dataCodewords: number;
  ecPerBlock: number;
  blocks: number;
  align: readonly number[];
}

const QR_VERSIONS: readonly QrVersionSpec[] = [
  { version: 1, size: 21, eccBits: 0b00, dataCodewords: 16, ecPerBlock: 10, blocks: 1, align: [] },
  { version: 2, size: 25, eccBits: 0b00, dataCodewords: 28, ecPerBlock: 16, blocks: 1, align: [6, 18] },
  { version: 3, size: 29, eccBits: 0b00, dataCodewords: 44, ecPerBlock: 26, blocks: 1, align: [6, 22] },
  { version: 4, size: 33, eccBits: 0b01, dataCodewords: 80, ecPerBlock: 20, blocks: 1, align: [6, 26] },
  { version: 5, size: 37, eccBits: 0b01, dataCodewords: 108, ecPerBlock: 26, blocks: 1, align: [6, 30] },
  { version: 6, size: 41, eccBits: 0b01, dataCodewords: 136, ecPerBlock: 18, blocks: 2, align: [6, 34] },
];

function gfMul(x: number, y: number): number {
  let a = x & 0xff;
  let b = y & 0xff;
  let result = 0;
  for (let i = 0; i < 8; i += 1) {
    if ((b & 1) !== 0) result ^= a;
    const hi = a & 0x80;
    a = (a << 1) & 0xff;
    if (hi !== 0) a ^= 0x1d;
    b >>= 1;
  }
  return result;
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
    root = gfMul(root, 0x02);
  }
  return poly;
}

function rsComputeRemainder(data: Uint8Array, degree: number): Uint8Array {
  const gen = rsGeneratorPoly(degree);
  const rem = new Uint8Array(degree);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    rem.copyWithin(0, 1);
    rem[degree - 1] = 0;
    for (let j = 0; j < degree; j += 1) {
      rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

function pushBits(target: number[], value: number, bitLength: number): void {
  for (let i = bitLength - 1; i >= 0; i -= 1) {
    target.push((value >>> i) & 1);
  }
}

function buildCodewords(bytes: Uint8Array, spec: QrVersionSpec): Uint8Array {
  const bits: number[] = [];
  pushBits(bits, 0b0100, 4);
  pushBits(bits, bytes.length, 8);
  for (const b of bytes) {
    pushBits(bits, b, 8);
  }

  const maxDataBits = spec.dataCodewords * 8;
  const terminator = Math.min(4, maxDataBits - bits.length);
  pushBits(bits, 0, terminator);
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const dataBytes = new Uint8Array(spec.dataCodewords);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let bit = 0; bit < 8; bit += 1) {
      val = (val << 1) | bits[i + bit];
    }
    dataBytes[byteIdx] = val;
    byteIdx += 1;
  }

  const padBytes = [0xec, 0x11];
  let padToggle = 0;
  while (byteIdx < spec.dataCodewords) {
    dataBytes[byteIdx] = padBytes[padToggle % 2];
    byteIdx += 1;
    padToggle += 1;
  }

  const blockDataLen = spec.dataCodewords / spec.blocks;
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  for (let b = 0; b < spec.blocks; b += 1) {
    const slice = dataBytes.subarray(b * blockDataLen, (b + 1) * blockDataLen);
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeRemainder(slice, spec.ecPerBlock));
  }

  const out = new Uint8Array(spec.dataCodewords + spec.ecPerBlock * spec.blocks);
  let offset = 0;
  for (let i = 0; i < blockDataLen; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      out[offset] = dataBlocks[b][i];
      offset += 1;
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      out[offset] = ecBlocks[b][i];
      offset += 1;
    }
  }
  return out;
}

function writeFormatBits(
  modules: boolean[][],
  isFunction: boolean[][] | null,
  size: number,
  eccBits: number,
  mask: number
): void {
  const data = ((eccBits & 0b11) << 3) | (mask & 0b111);
  let rem = data;
  for (let i = 0; i < 10; i += 1) {
    rem = (rem << 1) ^ (((rem >>> 9) & 1) * 0x537);
  }
  const bits = ((data << 10) | rem) ^ 0x5412;

  const setFormatModule = (r: number, c: number, dark: boolean) => {
    modules[r][c] = dark;
    if (isFunction) isFunction[r][c] = true;
  };

  for (let i = 0; i <= 5; i += 1) setFormatModule(i, 8, ((bits >>> i) & 1) === 1);
  setFormatModule(7, 8, ((bits >>> 6) & 1) === 1);
  setFormatModule(8, 8, ((bits >>> 7) & 1) === 1);
  setFormatModule(8, 7, ((bits >>> 8) & 1) === 1);
  for (let i = 9; i < 15; i += 1) {
    setFormatModule(8, 14 - i, ((bits >>> i) & 1) === 1);
  }

  for (let i = 0; i < 8; i += 1) {
    setFormatModule(8, size - 1 - i, ((bits >>> i) & 1) === 1);
  }
  for (let i = 8; i < 15; i += 1) {
    setFormatModule(size - 15 + i, 8, ((bits >>> i) & 1) === 1);
  }

  setFormatModule(size - 8, 8, true);
}

function maskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function penaltyScore(modules: boolean[][]): number {
  const n = modules.length;
  let score = 0;

  for (let r = 0; r < n; r += 1) {
    let runLen = 1;
    for (let c = 1; c < n; c += 1) {
      if (modules[r][c] === modules[r][c - 1]) {
        runLen += 1;
        if (runLen === 5) score += 3;
        else if (runLen > 5) score += 1;
      } else {
        runLen = 1;
      }
    }
  }

  for (let c = 0; c < n; c += 1) {
    let runLen = 1;
    for (let r = 1; r < n; r += 1) {
      if (modules[r][c] === modules[r - 1][c]) {
        runLen += 1;
        if (runLen === 5) score += 3;
        else if (runLen > 5) score += 1;
      } else {
        runLen = 1;
      }
    }
  }

  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const color = modules[r][c];
      if (
        color === modules[r][c + 1] &&
        color === modules[r + 1][c] &&
        color === modules[r + 1][c + 1]
      ) {
        score += 3;
      }
    }
  }

  return score;
}

export function generarMatrizQr(texto: string): boolean[][] | null {
  const limpio = texto.trim();
  if (!limpio) return null;

  const bytes = new TextEncoder().encode(limpio);
  const spec = QR_VERSIONS.find((v) => bytes.length + 2 <= v.dataCodewords);
  if (!spec) return null;

  const { size, align, eccBits } = spec;
  const modules = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const isFunction = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    modules[r][c] = dark;
    isFunction[r][c] = true;
  };

  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onRing = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(top + dr, left + dc, inOuter && (onRing || inCenter));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i += 1) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  for (const ar of align) {
    for (const ac of align) {
      const overlapsFinder =
        (ar <= 8 && ac <= 8) ||
        (ar <= 8 && ac >= size - 8) ||
        (ar >= size - 8 && ac <= 8);
      if (overlapsFinder) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(ar + dr, ac + dc, dist !== 1);
        }
      }
    }
  }

  writeFormatBits(modules, isFunction, size, eccBits, 0);

  const codewords = buildCodewords(bytes, spec);
  let bitIndex = 0;
  const totalBits = codewords.length * 8;

  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc += 1) {
        const c = right - dc;
        if (isFunction[r][c]) continue;
        let dark = false;
        if (bitIndex < totalBits) {
          const byte = codewords[bitIndex >>> 3];
          dark = ((byte >>> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex += 1;
        }
        modules[r][c] = dark;
      }
    }
    upward = !upward;
  }

  let bestMask = 0;
  let bestMatrix = modules;
  let bestPenalty = Number.POSITIVE_INFINITY;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = modules.map((row, r) =>
      row.map((val, c) => (!isFunction[r][c] && maskBit(mask, r, c) ? !val : val))
    );
    writeFormatBits(candidate, null, size, eccBits, mask);
    const penalty = penaltyScore(candidate);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestMatrix = candidate;
    }
  }

  writeFormatBits(bestMatrix, null, size, eccBits, bestMask);
  return bestMatrix;
}

export function QrCodeSvg({
  value,
  size = 208,
  className = "",
  label,
}: {
  value: string;
  size?: number;
  className?: string;
  label?: string;
}) {
  const qr = useMemo(() => {
    const matrix = generarMatrizQr(value);
    if (!matrix) return null;

    const quietZone = 4;
    const total = matrix.length + quietZone * 2;
    const segments: string[] = [];

    for (let r = 0; r < matrix.length; r += 1) {
      for (let c = 0; c < matrix[r].length; c += 1) {
        if (matrix[r][c]) {
          segments.push(`M${c + quietZone} ${r + quietZone}h1v1h-1z`);
        }
      }
    }

    return {
      total,
      path: segments.join(""),
    };
  }, [value]);

  if (!qr) return null;

  return (
    <svg
      role="img"
      aria-label={label ?? `Código QR de ingreso ${value}`}
      width={size}
      height={size}
      viewBox={`0 0 ${qr.total} ${qr.total}`}
      shapeRendering="crispEdges"
      className={`block select-none rounded-2xl bg-white ${className}`}
    >
      <rect width={qr.total} height={qr.total} fill="#FFFFFF" />
      <path d={qr.path} fill="#0B2239" />
    </svg>
  );
}
