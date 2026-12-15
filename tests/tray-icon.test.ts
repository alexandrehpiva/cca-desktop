import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";

const byte = (data: Uint8Array, index: number) => data[index] ?? 0;

const read = (name: string) => readFileSync(resolve(__dirname, "../src-tauri/icons", name));

const sizeOf = (name: string) => {
  const png = read(name);
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
};

/** Decodes an 8-bit RGBA PNG (the format of the tray icons) and returns the pixels row by row. */
const decodeRgba = (name: string) => {
  const png = read(name);
  const { width, height } = sizeOf(name);
  expect([byte(png, 24), byte(png, 25)]).toEqual([8, 6]);
  const chunks: Buffer[] = [];
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    if (png.toString("ascii", at + 4, at + 8) === "IDAT") chunks.push(png.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = width * 4;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = byte(raw, y * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const value = byte(raw, y * (stride + 1) + 1 + x);
      const left = x >= 4 ? byte(pixels, y * stride + x - 4) : 0;
      const up = y > 0 ? byte(pixels, (y - 1) * stride + x) : 0;
      const upLeft = x >= 4 && y > 0 ? byte(pixels, (y - 1) * stride + x - 4) : 0;
      const paeth = () => {
        const p = left + up - upLeft;
        const [dl, du, dul] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - upLeft)];
        return dl <= du && dl <= dul ? left : du <= dul ? up : upLeft;
      };
      const predictor = [0, left, up, (left + up) >> 1, paeth()][filter] ?? 0;
      pixels[y * stride + x] = (value + predictor) & 255;
    }
  }
  return { width, height, pixels };
};

const visibleBox = (name: string) => {
  const { width, height, pixels } = decodeRgba(name);
  let [minX, minY, maxX, maxY] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (byte(pixels, (y * width + x) * 4 + 3) > 40) {
        [minX, minY, maxX, maxY] = [
          Math.min(minX, x),
          Math.min(minY, y),
          Math.max(maxX, x),
          Math.max(maxY, y),
        ];
      }
    }
  }
  return { width: maxX - minX + 1, height: maxY - minY + 1 };
};

describe("tray icon (AC-54)", () => {
  it("given the macOS template icon, when its size is read, then the canvas is 44 px for 22 pt at @2x", () => {
    expect(sizeOf("tray-template.png")).toEqual({ width: 44, height: 44 });
  });

  it("given the macOS template icon, when its visible drawing is measured, then it is 14 pt tall with margin around it", () => {
    const { width, height } = visibleBox("tray-template.png");

    expect(height).toBeGreaterThanOrEqual(28);
    expect(height).toBeLessThanOrEqual(32);
    expect(width).toBeLessThanOrEqual(32);
  });

  it("given the macOS template icon, when its pixels are read, then they are all black so the system paints the color", () => {
    const { pixels } = decodeRgba("tray-template.png");

    for (let at = 0; at < pixels.length; at += 4) {
      if (byte(pixels, at + 3) > 0)
        expect([byte(pixels, at), byte(pixels, at + 1), byte(pixels, at + 2)]).toEqual([0, 0, 0]);
    }
  });

  it("given the macOS template icon, when its line weight is measured, then it is a thin line drawing, not a heavy fill", () => {
    const { pixels } = decodeRgba("tray-template.png");
    let ink = 0;
    for (let at = 3; at < pixels.length; at += 4) ink += byte(pixels, at) / 255;

    expect(ink).toBeLessThan(300);
  });

  it("given the Windows tray icon, when its size is read, then it is 32 px for 16 px at @2x", () => {
    expect(sizeOf("tray-windows.png")).toEqual({ width: 32, height: 32 });
  });
});
