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
  const report = {};
  if (!bytes.subarray(0, 8).equals(pngSignature)) {
    throw new Error("Invalid PNG signature or truncated PNG");
  }
  report.signature = "PNG signature: OK";

  let offset = 8;
  let chunkCount = 0;
  let dimensions;
  let iendPresent = false;
  while (offset + 12 <= bytes.length) {
    const dataLength = bytes.readUInt32BE(offset);
    const chunkEnd = offset + 12 + dataLength;
    if (chunkEnd > bytes.length) {
      throw new Error("Truncated PNG chunk");
    }

    const type = bytes.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + dataLength;
    if (chunkCount === 0 && (type !== "IHDR" || dataLength !== 13)) {
      throw new Error("PNG must start with a valid IHDR chunk");
    }
    if (crc32(bytes.subarray(offset + 4, dataEnd)) !== bytes.readUInt32BE(dataEnd)) {
      throw new Error(`Invalid PNG ${type} checksum`);
    }
    chunkCount += 1;

    if (type === "IHDR") {
      const width = bytes.readUInt32BE(dataStart);
      const height = bytes.readUInt32BE(dataStart + 4);
      if (width === 0 || height === 0 || width > 1024 || height > 1024) {
        throw new Error("PNG dimensions must be between 1 and 1024 pixels");
      }
      dimensions = { width, height };
      report.dimensions = `IHDR dimensions: ${width}x${height} (within 1024x1024 limit)`;
    }
    if (type === "IEND") {
      if (dataLength !== 0 || chunkEnd !== bytes.length) {
        throw new Error("PNG IEND must be empty and end the file");
      }
      iendPresent = true;
      offset = chunkEnd;
      break;
    }
    offset = chunkEnd;
  }

  if (offset !== bytes.length || !dimensions) {
    throw new Error("PNG is incomplete or missing IHDR");
  }
  report.chunkCrcs = `Per-chunk CRC32 verification: OK (${chunkCount} chunks)`;
  if (!iendPresent) {
    throw new Error("PNG is missing a valid IEND chunk");
  }
  report.iend = "IEND present: OK";
  if (bytes.length > 1048576) {
    throw new Error("PNG exceeds 1048576 bytes");
  }
  report.size = `File size within limit: OK (${bytes.length} bytes)`;
  return { dimensions, report };
}

const sourcePath = fileURLToPath(new URL("./entry.png", import.meta.url));
const source = await readFile(sourcePath);
const { dimensions, report } = validatePng(source);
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
report.outputHash = "Output sha256 matches source: OK";

for (const result of Object.values(report)) {
  console.log(result);
}
console.log(`sha256: ${outputHash}`);
