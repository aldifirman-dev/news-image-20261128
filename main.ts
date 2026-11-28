// make.fun "Sum up 28 November's world news in one image" — news-image-20261128
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function validatePng(bytes) {
  if (bytes.length > 1048576) {
    throw new Error("PNG exceeds 1048576 bytes");
  }
  if (bytes.length < 45 || !bytes.subarray(0, 8).equals(pngSignature)) {
    throw new Error("Invalid PNG signature or truncated PNG");
  }

  const ihdrLength = bytes.readUInt32BE(8);
  if (ihdrLength !== 13 || bytes.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error("PNG must start with a valid IHDR chunk");
  }
  const ihdrCrc = bytes.readUInt32BE(29);
  if (crc32(bytes.subarray(12, 29)) !== ihdrCrc) {
    throw new Error("Invalid PNG IHDR checksum");
  }
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (width === 0 || height === 0 || width > 1024 || height > 1024) {
    throw new Error("PNG dimensions must be between 1 and 1024 pixels");
  }

  const iendOffset = bytes.length - 12;
  if (
    iendOffset < 33 ||
    bytes.readUInt32BE(iendOffset) !== 0 ||
    bytes.toString("ascii", iendOffset + 4, iendOffset + 8) !== "IEND" ||
    crc32(bytes.subarray(iendOffset + 4, iendOffset + 8)) !==
      bytes.readUInt32BE(iendOffset + 8)
  ) {
    throw new Error("PNG does not end with a valid IEND chunk");
  }
  return { width, height };
}

const sourcePath = fileURLToPath(new URL("./entry.png", import.meta.url));
const source = await readFile(sourcePath);
const dimensions = validatePng(source);
const sourceHash = createHash("sha256").update(source).digest("hex");
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const outputPath = join(outputDir, "entry.png");

await mkdir(outputDir, { recursive: true });
await writeFile(outputPath, source);

const output = await readFile(outputPath);
const outputHash = createHash("sha256").update(output).digest("hex");
if (outputHash !== sourceHash) {
  throw new Error("Output PNG sha256 does not match the source");
}

console.log(`${outputHash} ${output.length} bytes ${dimensions.width}x${dimensions.height}`);
