'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const express = require('express');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wall-upload-test-'));
process.env.UPLOAD_DIR = root;
const authPath = require.resolve('../middleware/auth');
require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: {
  auth(req, res, next) { req.user = { id: 1 }; next(); }
} };
const databasePath = require.resolve('../config/database');
require.cache[databasePath] = { id: databasePath, filename: databasePath, loaded: true, exports: { pool: {} } };
const upload = require('../routes/upload');

(async () => {
  const app = express();
  app.use('/api/upload', upload);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const image = await sharp({ create: { width: 400, height: 400, channels: 4, background: { r: 32, g: 96, b: 64, alpha: 0.5 } } }).png({ compressionLevel: 0 }).toBuffer();
    const form = new FormData();
    form.append('images', new Blob([image], { type: 'image/png' }), 'photo.png');
    const result = await (await fetch('http://127.0.0.1:' + server.address().port + '/api/upload/post-images', { method: 'POST', body: form })).json();
    assert.equal(result.code, 200);
    const filename = path.basename(result.data.images[0].split('?')[0]);
    assert(filename.endsWith('.webp'));
    const saved = fs.readFileSync(path.join(root, 'posts', filename));
    assert(saved.length < image.length);
    assert.equal((await sharp(saved).metadata()).hasAlpha, true);
    console.log('[image-upload-http] 通过：真实上传接口、WebP 路径、透明度和体积');
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
