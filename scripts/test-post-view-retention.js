'use strict';

const assert = require('assert');
const express = require('express');
const http = require('http');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'example-post-view-retention-fixture';

let storedValue;
let readFailure = false;
let writeFailure = false;
const statements = [];
const databasePath = require.resolve('../config/database');

const fakePool = {
  async execute(sql, params) {
    statements.push({ sql, params });
    if (sql.startsWith('SELECT config_value')) {
      if (readFailure) throw new Error('settings read failed');
      return [storedValue === undefined ? [] : [{ config_value: storedValue }]];
    }
    if (sql.includes('SELECT id, username, nickname, avatar, role, status FROM users WHERE id = ?')) {
      const users = {
        1: 'user',
        2: 'admin',
        3: 'radio_admin',
        4: 'super_admin'
      };
      const id = Number(params[0]);
      return [[{ id, username: `fixture-${id}`, nickname: `fixture-${id}`, avatar: null, role: users[id], status: 1 }]];
    }
    if (sql.startsWith('INSERT INTO settings')) {
      if (writeFailure) throw new Error('settings write failed');
      storedValue = params[1];
      return [{ affectedRows: 1 }];
    }
    throw new Error(`unexpected SQL: ${sql}`);
  }
};
require.cache[databasePath] = {
  id: databasePath,
  filename: databasePath,
  loaded: true,
  exports: { pool: fakePool }
};

const retention = require('../services/post-view-retention');

async function expectReject(task, message) {
  await assert.rejects(task, /failed/);
  if (message) assert.ok(true, message);
}

async function request(server, method, path, body, token) {
  return new Promise(function(resolve, reject) {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = http.request({
      method,
      port: server.address().port,
      path,
      headers: Object.assign({
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(payload)
      }, token ? { authorization: `Bearer ${token}` } : {})
    }, function(res) {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { data += chunk; });
      res.on('end', function() {
        let json;
        try { json = JSON.parse(data); } catch (_) { return reject(new Error(`invalid response: ${data}`)); }
        resolve({ status: res.statusCode, body: json });
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function main() {
  assert.deepStrictEqual(retention.parseRetentionConfig(undefined), {
    enabled: true, days: 30, valid: true, configured: false
  }, '未配置时必须使用默认策略');
  assert.deepStrictEqual(retention.parseRetentionConfig(JSON.stringify({ enabled: false, days: 180 })), {
    enabled: false, days: 180, valid: true, configured: true
  }, '应支持关闭清理和自定义天数');
  assert.strictEqual(retention.parseRetentionConfig('{bad json}').valid, false, '损坏 JSON 必须标记无效');
  assert.strictEqual(retention.parseRetentionConfig('').valid, false, '空配置必须视为损坏而不是使用默认值');
  assert.strictEqual(retention.parseRetentionConfig(null).valid, false, '空值配置必须视为损坏而不是使用默认值');
  assert.strictEqual(retention.parseRetentionConfig(JSON.stringify({ enabled: true, days: 0 })).enabled, false, '越界配置必须停用清理');
  assert.strictEqual(retention.parseRetentionConfig(JSON.stringify({ enabled: 'true', days: 30 })).valid, false, '错误类型配置必须停用清理');

  for (const input of [
    { enabled: true, days: 0 },
    { enabled: true, days: 36501 },
    { enabled: true, days: 1.5 },
    { enabled: 'true', days: 30 },
    { enabled: true, days: '30' },
    { enabled: true },
    null
  ]) {
    assert.strictEqual(retention.validateRetentionInput(input), null, `必须拒绝无效输入: ${JSON.stringify(input)}`);
  }

  storedValue = undefined;
  assert.deepStrictEqual(await retention.getPostViewRetention(), {
    enabled: true, days: 30, valid: true, configured: false
  }, '数据库未配置时必须返回默认策略');
  storedValue = JSON.stringify({ enabled: false, days: 90 });
  const configured = await retention.getPostViewRetention();
  assert.strictEqual(configured.enabled, false);
  assert.strictEqual(configured.days, 90);

  statements.length = 0;
  await retention.savePostViewRetention({ enabled: true, days: 365 });
  const write = statements.at(-1);
  assert.ok(write.sql.includes('ON DUPLICATE KEY UPDATE'), '保存必须使用原子 upsert');
  assert.ok(write.sql.includes('?'), '保存 SQL 必须参数化');
  assert.deepStrictEqual(write.params.slice(0, 2), [retention.RETENTION_SETTING_KEY, JSON.stringify({ enabled: true, days: 365 })]);
  assert.strictEqual(write.params[1], write.params[2], 'upsert 更新值必须与插入值一致');

  readFailure = true;
  await expectReject(() => retention.getPostViewRetention());
  readFailure = false;
  writeFailure = true;
  await expectReject(() => retention.savePostViewRetention({ enabled: true, days: 30 }));
  writeFailure = false;

  const router = require('../routes/admin/post-views');
  const { auth } = require('../middleware/auth');
  const app = express();
  app.use(express.json());
  app.use('/api/admin', auth, router);
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    let response = await request(server, 'GET', '/api/admin/post-views/retention');
    assert.strictEqual(response.status, 401, '未登录请求必须被拒绝');

    storedValue = undefined;
    const roleTokens = {
      user: jwt.sign({ id: 1 }, process.env.JWT_SECRET),
      admin: jwt.sign({ id: 2 }, process.env.JWT_SECRET),
      radio_admin: jwt.sign({ id: 3 }, process.env.JWT_SECRET),
      super_admin: jwt.sign({ id: 4 }, process.env.JWT_SECRET)
    };
    for (const [role, token] of Object.entries(roleTokens)) {
      response = await request(server, 'GET', '/api/admin/post-views/retention', undefined, token);
      assert.strictEqual(response.status, role === 'super_admin' ? 200 : 403, `${role} GET 权限边界不正确`);
      response = await request(server, 'PUT', '/api/admin/post-views/retention', { enabled: true, days: 30 }, token);
      assert.strictEqual(response.status, role === 'super_admin' ? 200 : 403, `${role} PUT 权限边界不正确`);
    }

    response = await request(server, 'GET', '/api/admin/post-views/retention', undefined, roleTokens.super_admin);
    assert.deepStrictEqual(response.body.data, {
      enabled: true, days: 30, schedule: retention.RETENTION_SCHEDULE
    });

    for (const invalid of [
      { enabled: true, days: 0 },
      { enabled: true, days: 36501 },
      { enabled: true, days: 1.2 },
      { enabled: 'true', days: 30 },
      { enabled: true, days: '30' },
      { enabled: true }
    ]) {
      response = await request(server, 'PUT', '/api/admin/post-views/retention', invalid, roleTokens.super_admin);
      assert.strictEqual(response.body.code, 400, `接口必须拒绝 ${JSON.stringify(invalid)}`);
    }

    response = await request(server, 'PUT', '/api/admin/post-views/retention', { enabled: false, days: 120 }, roleTokens.super_admin);
    assert.strictEqual(response.body.code, 200);
    assert.deepStrictEqual(response.body.data, {
      enabled: false, days: 120, schedule: retention.RETENTION_SCHEDULE
    });

    storedValue = '{not-json';
    response = await request(server, 'GET', '/api/admin/post-views/retention', undefined, roleTokens.super_admin);
    assert.strictEqual(response.body.data.enabled, false, '损坏配置读取时必须显示为停用');
    assert.strictEqual(response.body.data.valid, false);

    readFailure = true;
    response = await request(server, 'GET', '/api/admin/post-views/retention', undefined, roleTokens.super_admin);
    assert.strictEqual(response.body.code, 500, '读取故障必须返回服务器错误');
    readFailure = false;
    writeFailure = true;
    response = await request(server, 'PUT', '/api/admin/post-views/retention', { enabled: true, days: 30 }, roleTokens.super_admin);
    assert.strictEqual(response.body.code, 500, '写入故障必须返回服务器错误');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
  console.log('Post-view retention tests passed');
}

main().catch(function(err) {
  console.error(err);
  process.exitCode = 1;
});
