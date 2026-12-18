import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
const word = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
function chunk(name, data) {
  const bytes = Buffer.concat([Buffer.from(name), data]);
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return Buffer.concat([word(data.length), bytes, word(~crc >>> 0)]);
}
function pixel(x, y, badge) {
  const navy = 0x12233dff,
    gold = 0xd49a2aff;
  const outside = Math.hypot(Math.max(x - 35, 0), Math.max(Math.abs(y) - 23, 0)) > 7;
  const reel = Math.hypot(x - 17, y + 4);
  if (badge) return outside || reel < 9 ? 0 : 0xffffffff;
  if (outside) return navy;
  if (reel < 4) return navy;
  if (reel < 10) return 0xfcfaf2ff;
  if (Math.hypot(Math.max(x - 17, 0), y + 4) < 15) return navy;
  if (y >= 17 && x < 17 + y * 0.32) return gold;
  if (y < -24 && x < 24) return gold;
  return 0xfae27aff;
}
function draw(name, size, width) {
  const row = size * 4 + 1,
    b = Buffer.alloc(row * size);
  for (let i = 0; i < size; i++)
    for (let j = 0; j < size; j++) {
      const sum = [0, 0, 0, 0];
      for (let a = 0.125; a < 1; a += 0.25)
        for (let c = 0.125; c < 1; c += 0.25) {
          const rgba = pixel(
            Math.abs((j + a) / size - 0.5) * width,
            ((i + c) / size - 0.5) * width,
            name === 'badge',
          );
          for (let k = 0; k < 4; k++) sum[k] += (rgba >>> (24 - k * 8)) & 255;
        }
      for (let k = 0; k < 4; k++)
        b[i * row + 1 + j * 4 + k] = name === 'badge' && k < 3 ? 255 : Math.round(sum[k] / 16);
    }
  writeFileSync(
    'public/' + name + '.png',
    Buffer.concat([
      Buffer.from('89504e470d0a1a0a', 'hex'),
      chunk('IHDR', Buffer.concat([word(size), word(size), Buffer.from([8, 6, 0, 0, 0])])),
      chunk('IDAT', deflateSync(b)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}
for (const n of [192, 512]) {
  draw('icon' + n, n, 100);
  draw('mask' + n, n, 132);
}
draw('apple', 180, 108);
draw('badge', 96, 90);
