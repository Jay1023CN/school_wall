'use strict';

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const WECHAT_BODY_IMAGE_MAX_BYTES = 950000;
let active = 0;
const waiting = [];
async function acquire() {
  if (active < 2) { active++; return; }
  await new Promise(resolve => waiting.push(resolve));
}
function release() {
  const next = waiting.shift();
  if (next) next(); else active--;
}

function isAnimatedPng(input) {
  if (input.length < 8 || input.toString('hex', 0, 8) !== '89504e470d0a1a0a') return false;
  for (let offset = 8; offset + 12 <= input.length;) {
    const size = input.readUInt32BE(offset);
    if (size > input.length - offset - 12) break;
    const type = input.toString('ascii', offset + 4, offset + 8);
    if (type === 'acTL') return true;
    if (type === 'IDAT' || type === 'IEND') break;
    offset += size + 12;
  }
  return false;
}

// Keep animations intact and only replace an upload when the result is smaller.
async function optimizeImageBuffer(input) {
  if (isAnimatedPng(input)) return null;
  const metadata = await sharp(input, { animated: true, limitInputPixels: 40000000 }).metadata();
  if (!['jpeg', 'png'].includes(metadata.format) || (metadata.pages || 1) > 1) return null;
  const image = sharp(input, { limitInputPixels: 40000000 }).rotate();
  const buffer = await image.webp(metadata.format === 'png'
    ? { lossless: true, effort: 4 }
    : { quality: 82, effort: 4 }).toBuffer();
  return buffer.length < input.length ? buffer : null;
}

async function optimizeUploadedImage(file) {
  await acquire();
  try {
    const input = await fs.promises.readFile(file.path);
    const output = await optimizeImageBuffer(input);
    if (!output) return false;
    const target = file.path.replace(/\.[^.]+$/, '.webp');
    const handle = await fs.promises.open(target, 'wx');
    try {
      await handle.writeFile(output);
      await handle.close();
    } catch (error) {
      await handle.close().catch(() => {});
      await fs.promises.unlink(target).catch(() => {});
      throw error;
    }
    const oldPath = file.path;
    file.path = target;
    file.filename = path.basename(target);
    file.mimetype = 'image/webp';
    file.size = output.length;
    await fs.promises.unlink(oldPath).catch(() => {});
    return true;
  } catch (error) {
    console.warn('[图片优化] 保留原图:', error.code || error.message);
    return false;
  } finally {
    release();
  }
}

function wechatImage(buffer, ext) {
  const contentType = ext === '.png' ? 'image/png' : ext === '.gif' ? 'image/gif' : 'image/jpeg';
  return { buffer, ext, contentType, filename: 'image' + ext };
}

async function prepareWechatBodyImage(input) {
  const image = sharp(input, { limitInputPixels: 40000000 });
  const { format, hasAlpha } = await image.metadata();
  if (input.length <= WECHAT_BODY_IMAGE_MAX_BYTES &&
      (format === 'jpeg' || (format === 'png' && !isAnimatedPng(input)))) {
    return wechatImage(input, format === 'png' ? '.png' : '.jpg');
  }

  for (const [size, quality] of [[1920, 86], [1440, 78], [960, 72], [640, 68]]) {
    const resized = image.clone().rotate().resize(size, size, { fit: 'inside', withoutEnlargement: true });
    const buffer = await (hasAlpha
      ? resized.png({ palette: true, quality, effort: 3 })
      : resized.jpeg({ quality, mozjpeg: true })).toBuffer();
    if (buffer.length <= WECHAT_BODY_IMAGE_MAX_BYTES) return wechatImage(buffer, hasAlpha ? '.png' : '.jpg');
  }
  throw new Error('正文图片无法压到微信上传大小上限内');
}

async function prepareWechatImage(buffer, imagePath, { body = false } = {}) {
  if (body) return prepareWechatBodyImage(buffer);
  const pathname = String(imagePath || '').split(/[?#]/)[0];
  let ext = path.extname(pathname).toLowerCase() || '.jpg';
  if (ext === '.webp') {
    const metadata = await sharp(buffer, { animated: true, limitInputPixels: 40000000 }).metadata();
    if ((metadata.pages || 1) > 1) {
      buffer = await sharp(buffer, { animated: true, limitInputPixels: 40000000 }).gif().toBuffer();
      ext = '.gif';
    } else {
      buffer = await sharp(buffer, { limitInputPixels: 40000000 }).png().toBuffer();
      ext = '.png';
    }
  }
  return wechatImage(buffer, ext);
}

module.exports = { optimizeImageBuffer, optimizeUploadedImage, prepareWechatImage };
