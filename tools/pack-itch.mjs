// dist/ 를 itch.io HTML 업로드용 zip 으로 묶는다(압축 루트에 index.html). 먼저 npm run build.
// itch 의 HTML zip 제한(파일 수·크기·경로 길이)을 넘으면 묶지 않고 실패한다.
// 의존성 없는 순수 Node: deflate 항목 + 중앙 디렉터리. CRC-32 는 직접 계산한다(zlib.crc32 는 Node 22.2+ 라 Node 20 에서 못 씀).
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { deflateRawSync } from 'node:zlib';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const root = 'dist';
const out = 'release/splash-bash-itch.zip';
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

const walk = (dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]))
  .sort();
const files = walk(root);
if (!files.some((f) => relative(root, f) === 'index.html')) throw new Error('dist/index.html 이 없습니다 — 먼저 npm run build');

// itch.io HTML 업로드 제한(https://itch.io/docs/creators/html5 "ZIP file requirements") — 넘으면 업로드한 뒤에야
// 실패하므로 묶기 전에 막는다. 크기는 압축을 푼 기준이라 파일을 읽기 전에 stat 으로 센다.
const ITCH = { maxFiles: 1000, maxPathChars: 240, maxFileBytes: 200 * 2 ** 20, maxTotalBytes: 500 * 2 ** 20 };
const MB = (n) => `${(n / 2 ** 20).toFixed(1)} MB`;
const sizes = files.map((f) => statSync(f).size);
const totalBytes = sizes.reduce((a, b) => a + b, 0);
const problems = [];
if (files.length > ITCH.maxFiles) problems.push(`파일 ${files.length}개 — 최대 ${ITCH.maxFiles}개`);
if (totalBytes > ITCH.maxTotalBytes) problems.push(`압축을 푼 전체 크기 ${MB(totalBytes)} — 최대 ${MB(ITCH.maxTotalBytes)}`);
files.forEach((f, i) => {
  const name = relative(root, f).split(sep).join('/');
  if (sizes[i] > ITCH.maxFileBytes) problems.push(`${name}: ${MB(sizes[i])} — 파일 하나 최대 ${MB(ITCH.maxFileBytes)}`);
  if (name.length > ITCH.maxPathChars) problems.push(`${name.slice(0, 60)}…: 경로 ${name.length}자 — 최대 ${ITCH.maxPathChars}자`);
});
if (problems.length) {
  console.error(`itch.io HTML 업로드 제한을 넘습니다(${root}/):\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}

// 빌드 파일 중 가장 늦은 수정 시각(DOS 형식) — 같은 빌드를 다시 묶으면 같은 zip 이 나온다
const when = new Date(Math.max(...files.map((f) => statSync(f).mtimeMs)));
const dosTime = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
const dosDate = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();

const locals = [];
const central = [];
let offset = 0;
for (const file of files) {
  const name = Buffer.from(relative(root, file).split(sep).join('/'), 'utf8');
  const data = readFileSync(file);
  const packed = deflateRawSync(data, { level: 9 });
  const crc = crc32(data);
  const head = Buffer.alloc(30);
  head.writeUInt32LE(0x04034b50, 0);
  head.writeUInt16LE(20, 4); // version needed
  head.writeUInt16LE(0x0800, 6); // UTF-8 names
  head.writeUInt16LE(8, 8); // deflate
  head.writeUInt16LE(dosTime, 10);
  head.writeUInt16LE(dosDate, 12);
  head.writeUInt32LE(crc, 14);
  head.writeUInt32LE(packed.length, 18);
  head.writeUInt32LE(data.length, 22);
  head.writeUInt16LE(name.length, 26);
  locals.push(head, name, packed);

  const dir = Buffer.alloc(46);
  dir.writeUInt32LE(0x02014b50, 0);
  dir.writeUInt16LE(20, 4); // made by
  dir.writeUInt16LE(20, 6);
  dir.writeUInt16LE(0x0800, 8);
  dir.writeUInt16LE(8, 10);
  dir.writeUInt16LE(dosTime, 12);
  dir.writeUInt16LE(dosDate, 14);
  dir.writeUInt32LE(crc, 16);
  dir.writeUInt32LE(packed.length, 20);
  dir.writeUInt32LE(data.length, 24);
  dir.writeUInt16LE(name.length, 28);
  dir.writeUInt32LE(offset, 42);
  central.push(dir, name);
  offset += head.length + name.length + packed.length;
}
const dirSize = central.reduce((n, b) => n + b.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(dirSize, 12);
end.writeUInt32LE(offset, 16);

mkdirSync('release', { recursive: true });
const zip = Buffer.concat([...locals, ...central, end]);
writeFileSync(out, zip);
console.log(`${out}: v${version}, ${files.length} files, ${(zip.length / 1024).toFixed(0)} kB`
  + ` (itch 제한: 파일 ${files.length}/${ITCH.maxFiles}개, 압축 푼 크기 ${MB(totalBytes)}/${MB(ITCH.maxTotalBytes)})`);
