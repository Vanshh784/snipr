const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

async function buildIcons() {
  const svgPath = path.join(__dirname, '..', 'resources', 'icon.svg');
  const svgBuf = fs.readFileSync(svgPath);
  const outDir = path.join(__dirname, '..', 'resources');

  console.log('Rendering Snipr icon from SVG...');

  // 1. 512x512 PNG
  const png512 = await sharp(svgBuf).resize(512, 512).png().toBuffer();
  fs.writeFileSync(path.join(outDir, 'icon.png'), png512);
  console.log('Created resources/icon.png (512x512)');

  // 2. 256x256 PNG
  const png256 = await sharp(svgBuf).resize(256, 256).png().toBuffer();
  fs.writeFileSync(path.join(outDir, 'icon-256.png'), png256);

  // 3. 32x32 PNG
  const png32 = await sharp(svgBuf).resize(32, 32).png().toBuffer();
  fs.writeFileSync(path.join(outDir, 'icon-32.png'), png32);

  // 4. 16x16 PNG for system tray
  const png16 = await sharp(svgBuf).resize(16, 16).png().toBuffer();
  fs.writeFileSync(path.join(outDir, 'icon-tray.png'), png16);
  fs.writeFileSync(path.join(outDir, 'tray.png'), png16);
  console.log('Created resources/tray.png (16x16)');

  // 5. Windows .ico builder containing 256, 128, 64, 48, 32, 16 PNG images
  const sizes = [256, 128, 64, 48, 32, 16];
  const images = [];
  for (const s of sizes) {
    const buf = await sharp(svgBuf).resize(s, s).png().toBuffer();
    images.push({ size: s, buf });
  }

  // ICO header: 6 bytes
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // icon type
  header.writeUInt16LE(images.length, 4); // count

  let currentOffset = 6 + images.length * 16;
  const entryBuffers = [];
  const imageBuffers = [];

  for (const img of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(img.size === 256 ? 0 : img.size, 0); // width
    entry.writeUInt8(img.size === 256 ? 0 : img.size, 1); // height
    entry.writeUInt8(0, 2); // color count
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(img.buf.length, 8); // size of image
    entry.writeUInt32LE(currentOffset, 12); // offset

    entryBuffers.push(entry);
    imageBuffers.push(img.buf);
    currentOffset += img.buf.length;
  }

  const icoBuf = Buffer.concat([header, ...entryBuffers, ...imageBuffers]);
  fs.writeFileSync(path.join(outDir, 'icon.ico'), icoBuf);
  console.log('Created resources/icon.ico with sizes [256, 128, 64, 48, 32, 16]');

  // Also write to build/icon.ico for electron-builder defaults
  const buildDir = path.join(__dirname, '..', 'build');
  if (!fs.existsSync(buildDir)) fs.mkdirSync(buildDir, { recursive: true });
  fs.writeFileSync(path.join(buildDir, 'icon.ico'), icoBuf);
  fs.writeFileSync(path.join(buildDir, 'icon.png'), png512);

  // 6. macOS .icns builder (Modern PNG-in-ICNS format)
  const icnsSizes = [
    { type: 'ic07', size: 128 },
    { type: 'ic08', size: 256 },
    { type: 'ic09', size: 512 },
    { type: 'ic10', size: 1024 }
  ];
  const icnsEntries = [];
  let icnsTotalLength = 8;
  for (const item of icnsSizes) {
    const buf = await sharp(svgBuf).resize(item.size, item.size).png().toBuffer();
    const entryHead = Buffer.alloc(8);
    entryHead.write(item.type, 0, 4, 'ascii');
    entryHead.writeUInt32BE(buf.length + 8, 4);
    icnsEntries.push(Buffer.concat([entryHead, buf]));
    icnsTotalLength += buf.length + 8;
  }
  const icnsHeader = Buffer.alloc(8);
  icnsHeader.write('icns', 0, 4, 'ascii');
  icnsHeader.writeUInt32BE(icnsTotalLength, 4);
  const icnsBuf = Buffer.concat([icnsHeader, ...icnsEntries]);
  fs.writeFileSync(path.join(outDir, 'icon.icns'), icnsBuf);
  fs.writeFileSync(path.join(buildDir, 'icon.icns'), icnsBuf);
  console.log('Created resources/icon.icns & build/icon.icns (128, 256, 512, 1024)');

  // 7. Generate extension icons
  const extSizes = [16, 32, 48, 128];
  const extDirs = [
    path.join(__dirname, '..', 'extension', 'icons'),
    path.join(__dirname, '..', 'resources', 'extension', 'icons')
  ];
  for (const dir of extDirs) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    for (const es of extSizes) {
      const b = await sharp(svgBuf).resize(es, es).png().toBuffer();
      fs.writeFileSync(path.join(dir, `icon-${es}.png`), b);
    }
  }
  console.log('Updated browser extension icons (16, 32, 48, 128)');

  // Remove temporary generate-icons.js if present
  const oldScript = path.join(__dirname, 'generate-icons.js');
  if (fs.existsSync(oldScript)) fs.unlinkSync(oldScript);

  console.log('Snipr branding icons generated successfully everywhere!');
}

buildIcons().catch(console.error);
