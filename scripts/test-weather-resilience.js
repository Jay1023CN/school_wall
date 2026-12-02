'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const express = require('express');

const upstreamResponses = [];
const https = require('node:https');
const originalGet = https.get;
https.get = function mockedGet(url, { signal }, callback) {
  assert.equal(url, 'https://wttr.in/0,0?format=j2&lang=zh');
  assert(signal instanceof AbortSignal);
  const request = new EventEmitter();
  process.nextTick(() => {
    const fixture = upstreamResponses.shift();
    const response = new EventEmitter();
    response.statusCode = fixture.statusCode;
    response.headers = { 'content-type': fixture.contentType };
    response.setEncoding = function() {};
    callback(response);
    process.nextTick(() => {
      response.emit('data', fixture.body);
      response.emit('end');
    });
  });
  return request;
};

require.cache[require.resolve('../config/database')] = {
  loaded: true,
  exports: { pool: { execute: async () => [[], []] } }
};

async function request(app) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/weather');
    return { status: response.status, contentType: response.headers.get('content-type'), body: await response.text() };
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

function createWeatherVm(source, responses) {
  source = source.replace(/\r\n/g, '\n');
  const timers = [];
  let timerId = 0;
  let fetchCalls = 0;
  let pendingResolve = null;
  const elements = {};
  ['weatherTemp', 'weatherIcon', 'weatherCondition', 'weatherHumidity', 'weatherWind', 'weatherTitle'].forEach(id => {
    elements[id] = {
      id, tagName: 'SPAN', textContent: '', innerHTML: '', className: '', attributes: {}, listeners: {},
      setAttribute(name, value) { this.attributes[name] = value; },
      addEventListener(name, handler) { this.listeners[name] = handler; }
    };
  });
  elements.sideWeather = {
    id: 'sideWeather', tagName: 'DIV', textContent: '', innerHTML: '', className: '', attributes: {}, listeners: {},
    title: { textContent: '' },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, handler) { this.listeners[name] = handler; },
    querySelector() { return this.title; }
  };

  class FakeAbortController {
    constructor() { this.signal = { aborted: false }; }
    abort() { this.signal.aborted = true; }
  }
  function setTimer(fn, ms) {
    const timer = { id: ++timerId, fn, ms };
    timers.push(timer);
    return timer.id;
  }
  function clearTimer(id) {
    const index = timers.findIndex(timer => timer.id === id);
    if (index >= 0) timers.splice(index, 1);
  }
  function runTimer(ms) {
    const index = timers.findIndex(timer => timer.ms === ms);
    assert.notEqual(index, -1, '应存在 ' + ms + 'ms 的天气计时器');
    const timer = timers.splice(index, 1)[0];
    timer.fn();
  }
  function fetchMock() {
    fetchCalls += 1;
    if (responses[fetchCalls - 1] === 'pending') {
      return new Promise(resolve => { pendingResolve = resolve; });
    }
    const item = responses[fetchCalls - 1] || responses[responses.length - 1];
    return Promise.resolve({
      ok: item.ok !== false,
      status: item.status || 200,
      text: async () => item.body
    });
  }
  const start = source.indexOf('    (function() {\n      const weatherTemp');
  const end = source.indexOf('    (function() {', start + 30);
  assert(start >= 0 && end > start, '应能提取首页天气IIFE');
  const weatherBlock = source.slice(start, end);
  const context = {
    document: { getElementById(id) { return elements[id] || null; } },
    fetch: fetchMock,
    setTimeout: setTimer,
    clearTimeout: clearTimer,
    AbortController: FakeAbortController,
    console: { error() {} },
    Number, Promise, JSON, Math
  };
  vm.runInNewContext(weatherBlock, context, { filename: 'frontend/index.html:weather' });
  return {
    elements,
    get fetchCalls() { return fetchCalls; },
    get pendingResolve() { return pendingResolve; },
    runTimer,
    timers,
    async flush() { for (let i = 0; i < 12; i += 1) await Promise.resolve(); }
  };
}

const validWeather = body => ({ ok: true, body: JSON.stringify({
  current: { temperature_2m: 22, relative_humidity_2m: 58, weather_code: 2, wind_speed_10m: 2 }, ...body
}) });
const htmlChallenge = { ok: true, body: '<script>function challenge(){}</script>' };
const invalidNullWeather = { ok: true, body: JSON.stringify({ current: {
  temperature_2m: null, relative_humidity_2m: 58, weather_code: 2, wind_speed_10m: 2
} }) };

async function testFrontendWeather(source) {
  const recovered = createWeatherVm(source, [htmlChallenge, validWeather()]);
  recovered.runTimer(100);
  await recovered.flush();
  assert.equal(recovered.fetchCalls, 1, '出错后应直接结束加载');
  assert.match(recovered.elements.weatherCondition.textContent, /点击重试/);
  recovered.elements.sideWeather.listeners.keydown({ key: 'Enter', preventDefault() {} });
  await recovered.flush();
  assert.equal(recovered.fetchCalls, 2, 'Enter应可在降级后重新请求');
  assert.equal(recovered.elements.weatherTemp.textContent, '22°');
  assert.equal(recovered.elements.weatherCondition.textContent, '多云');
  assert.equal(recovered.elements.weatherWind.textContent, '2 km/h');

  const stale = createWeatherVm(source, [validWeather({ stale: true })]);
  stale.runTimer(100);
  await stale.flush();
  assert.equal(stale.elements.weatherCondition.textContent, '多云 · 最近一次');

  const haze = createWeatherVm(source, [{ ok: true, body: JSON.stringify({
    current: { temperature_2m: 13, relative_humidity_2m: 83, weather_code: 4, wind_speed_10m: 6 }
  }) }]);
  haze.runTimer(100);
  await haze.flush();
  assert.equal(haze.elements.weatherCondition.textContent, '霾');
  assert.match(haze.elements.weatherIcon.innerHTML, /#fog/);

  const nullPayload = createWeatherVm(source, [invalidNullWeather]);
  nullPayload.runTimer(100);
  await nullPayload.flush();
  assert.equal(nullPayload.elements.weatherTemp.textContent, '--°');
  assert.match(nullPayload.elements.weatherCondition.textContent, /点击重试/);

  const concurrent = createWeatherVm(source, ['pending', validWeather()]);
  concurrent.runTimer(100);
  await concurrent.flush();
  concurrent.elements.sideWeather.listeners.click();
  assert.equal(concurrent.fetchCalls, 1, '进行中请求期间重复点击不得并发发起第二次请求');
  concurrent.pendingResolve({ ok: true, status: 200, text: async () => validWeather().body });
  await concurrent.flush();
  concurrent.elements.sideWeather.listeners.keydown({ key: ' ', preventDefault() {} });
  await concurrent.flush();
  assert.equal(concurrent.fetchCalls, 2, '请求完成后Space应可触发下一次重试');

  const timeout = createWeatherVm(source, ['pending', validWeather()]);
  timeout.runTimer(100);
  await timeout.flush();
  timeout.runTimer(7000);
  await timeout.flush();
  assert.equal(timeout.fetchCalls, 1, '超时后结束加载');
  assert.match(timeout.elements.weatherCondition.textContent, /点击重试/);
  timeout.elements.sideWeather.listeners.click();
  await timeout.flush();
  assert.equal(timeout.elements.weatherTemp.textContent, '22°');
}

async function main() {
  const app = express();
  app.use('/api', require('../routes/site'));

  delete process.env.WEATHER_CITY;
  const unconfigured = await request(app);
  assert.equal(unconfigured.status, 503);
  assert.equal(JSON.parse(unconfigured.body).message, '天气位置尚未配置');
  process.env.WEATHER_CITY = '示例城市';
  process.env.WEATHER_LATITUDE = '0';
  process.env.WEATHER_LONGITUDE = '0';

  upstreamResponses.push({ statusCode: 200, contentType: 'text/html; charset=UTF-8', body: '<script>function challenge(){}</script>' });
  const challenge = await request(app);
  assert.equal(challenge.status, 503, '上游挑战页应转成受控503');
  assert.match(challenge.contentType || '', /application\/json/);
  assert.deepEqual(JSON.parse(challenge.body), { error: true, message: '天气服务暂时不可用' });

  upstreamResponses.push({
    statusCode: 200,
    contentType: 'text/plain; charset=utf-8',
    body: JSON.stringify({ current_condition: [{ temp_C: '21', humidity: '61', weatherCode: '149', windspeedKmph: '3' }] })
  });
  const valid = await request(app);
  assert.equal(valid.status, 200);
  assert.deepEqual(JSON.parse(valid.body), {
    current: { temperature_2m: 21, relative_humidity_2m: 61, weather_code: 4, wind_speed_10m: 3 },
    city: '示例城市',
    source: 'wttr.in'
  });

  const now = Date.now;
  try {
    const cachedAt = now();
    Date.now = () => cachedAt + 9 * 60 * 1000;
    assert.deepEqual(await request(app), valid);

    Date.now = () => cachedAt + 11 * 60 * 1000;
    upstreamResponses.push({
      statusCode: 200,
      contentType: 'application/json',
      body: JSON.stringify({ current_condition: [{ temp_C: null, humidity: '61', weatherCode: '149', windspeedKmph: '3' }] })
    });
    const stale = await request(app);
    assert.equal(stale.status, 200);
    assert.deepEqual(JSON.parse(stale.body), { ...JSON.parse(valid.body), stale: true });

    Date.now = () => cachedAt + 31 * 60 * 1000;
    upstreamResponses.push({ statusCode: 503, contentType: 'application/json', body: '{}' });
    assert.equal((await request(app)).status, 503);
  } finally {
    Date.now = now;
  }

  const source = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'js', 'home-inline.js'), 'utf8');
  await testFrontendWeather(source);
  console.log('[weather-resilience] 通过：上游HTML与空值拒绝、近期缓存与过期降级、超时、并发保护和键盘重试');
}

main().finally(() => { https.get = originalGet; }).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
