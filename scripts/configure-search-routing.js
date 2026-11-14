'use strict';

// One-time Nginx routing migration. No changes are made without --apply.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { parse } = require('./configure-static-cache');

const MARKER = '# campus-wall-search-routing';
function routeBlock(upstream) {
  return `location ~ ^/post/\\d+$ {\n        ${MARKER}\n        proxy_pass ${upstream};\n        proxy_set_header Host $host;\n        proxy_set_header X-Real-IP $remote_addr;\n        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n        proxy_set_header X-Scheme $scheme;\n    }\n    location = /sitemap.xml {\n        ${MARKER}\n        proxy_pass ${upstream};\n        proxy_set_header Host $host;\n        proxy_set_header X-Real-IP $remote_addr;\n        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n        proxy_set_header X-Scheme $scheme;\n    }`;
}

function prepare(source, domain) {
  if (!/^[a-z0-9.-]+$/i.test(domain)) throw new Error('invalid_domain');
  const servers = parse(source).filter(node => node.name === 'server' && node.children &&
    node.children.some(child => child.name === 'server_name' && child.args.includes(domain)));
  if (servers.length !== 1) throw new Error('server_not_unique');
  const server = servers[0];
  const locations = server.children.filter(node => node.name === 'location');
  const post = locations.filter(node => node.args.length === 2 && node.args[0] === '~' && node.args[1] === '^/post/\\d+$');
  const api = locations.filter(node => node.args.length === 1 && node.args[0] === '/api/');
  const sitemap = locations.filter(node => node.args.length === 2 && node.args[0] === '=' && node.args[1] === '/sitemap.xml');
  if (post.length !== 1 || api.length !== 1) throw new Error('existing_routes_not_unique');
  const proxy = api[0].children.filter(node => node.name === 'proxy_pass' && node.args.length === 1);
  if (proxy.length !== 1 || !/^http:\/\/(?:127\.0\.0\.1|localhost):\d{1,5}$/.test(proxy[0].args[0])) throw new Error('unexpected_api_upstream');
  const upstream = proxy[0].args[0];
  const expected = routeBlock(upstream);
  const currentPost = source.slice(post[0].start, post[0].end);
  if (sitemap.length === 1 && currentPost.includes(MARKER)) {
    const combined = source.slice(post[0].start, sitemap[0].end);
    if (combined === expected) return { source, upstream, changed: false };
    throw new Error('managed_routes_changed');
  }
  if (sitemap.length || source.slice(server.start, server.end).includes(MARKER)) throw new Error('existing_sitemap_route');
  const directives = post[0].children || [];
  if (directives.length !== 1 || directives[0].name !== 'rewrite' ||
      directives[0].args.join(' ') !== '^ /post-detail.html last') throw new Error('unexpected_post_route');
  return { source: source.slice(0, post[0].start) + expected + source.slice(post[0].end), upstream, changed: true };
}

function probe(url, domain, localTls = false) {
  return new Promise((resolve, reject) => {
    const address = new URL(url);
    const client = address.protocol === 'https:' ? https : http;
    const req = client.get(address, { headers: { Host: domain }, servername: domain, rejectUnauthorized: !localTls }, res => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { text += chunk; if (text.length > 10 * 1024 * 1024) req.destroy(new Error('response_too_large')); });
      res.on('end', () => resolve({ status: res.statusCode, robots: res.headers['x-robots-tag'] || '', text }));
      res.on('error', reject);
    });
    req.setTimeout(10000, () => req.destroy(new Error('probe_timeout')));
    req.on('error', reject);
  });
}

function run(binary, args) {
  const result = spawnSync(binary, args, { encoding: 'utf8', timeout: 30000 });
  if (result.status !== 0) throw new Error(`${path.basename(binary)}_failed`);
}

function atomicWrite(file, contents, stat) {
  const temp = `${file}.search-${process.pid}.tmp`;
  try {
    fs.writeFileSync(temp, contents, { mode: stat.mode, flag: 'wx' });
    if (typeof process.getuid === 'function' && process.getuid() === 0) fs.chownSync(temp, stat.uid, stat.gid);
    fs.renameSync(temp, file);
  } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
}

async function applyPrepared({ config, stat, original, result, domain, nginx, probeFn = probe, runFn = run,
  maxChecks = 12, waitFn = () => new Promise(resolve => setTimeout(resolve, 500)) }) {
  const upstreamMap = await probeFn(result.upstream + '/sitemap.xml', domain);
  const upstreamPost = await probeFn(result.upstream + '/post/0', domain);
  if (upstreamMap.status !== 200 || !upstreamMap.text.includes('<urlset') ||
      upstreamPost.status !== 200 || !/noindex/i.test(upstreamPost.robots)) throw new Error('application_not_ready');
  if (fs.readFileSync(config, 'utf8') !== original) throw new Error('config_changed');
  const backup = `${config}.search-backup-${Date.now()}-${randomBytes(4).toString('hex')}`;
  fs.copyFileSync(config, backup, fs.constants.COPYFILE_EXCL);
  let reloadAttempted = false;
  try {
    atomicWrite(config, result.source, stat);
    runFn(nginx, ['-t']);
    reloadAttempted = true;
    runFn('systemctl', ['reload', 'nginx']);
    let verified = false;
    let diagnosis = '';
    // Graceful Nginx reloads can briefly leave old workers handling requests.
    for (let attempt = 0; attempt < maxChecks; attempt++) {
      const checkPost = await probeFn('https://127.0.0.1/post/0', domain, true);
      const checkMap = await probeFn('https://127.0.0.1/sitemap.xml', domain, true);
      const currentMap = await probeFn(result.upstream + '/sitemap.xml', domain);
      const noindex = /noindex/i.test(checkPost.robots);
      const sameMap = checkMap.text === currentMap.text;
      verified = checkPost.status === 200 && noindex && checkMap.status === 200 && currentMap.status === 200 && sameMap;
      if (verified) break;
      diagnosis = `post=${checkPost.status},noindex=${noindex},map=${checkMap.status},upstream=${currentMap.status},sameMap=${sameMap}`;
      if (attempt + 1 < maxChecks) await waitFn();
    }
    if (!verified) throw new Error(`origin_check_failed ${diagnosis}`);
    return { state: 'success', changed: true, backup };
  } catch (error) {
    atomicWrite(config, original, stat);
    runFn(nginx, ['-t']);
    if (reloadAttempted) runFn('systemctl', ['reload', 'nginx']);
    throw error;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const get = name => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1]; };
  const config = get('--config');
  const domain = get('--domain');
  if (!config || !domain || !path.isAbsolute(config)) throw new Error('usage: --config absolute-path --domain hostname [--apply]');
  const stat = fs.lstatSync(config);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('config_not_regular_file');
  const original = fs.readFileSync(config, 'utf8');
  const result = prepare(original, domain);
  if (!args.includes('--apply') || !result.changed) {
    console.log(JSON.stringify({ state: result.changed ? 'ready' : 'already_configured', changed: false }));
    return;
  }
  const nginx = ['/www/server/nginx/sbin/nginx', '/usr/sbin/nginx', '/usr/local/nginx/sbin/nginx'].find(fs.existsSync);
  if (!nginx) throw new Error('nginx_not_found');
  const lock = `${config}.search-routing.lock`;
  const lockFd = fs.openSync(lock, 'wx', 0o600);
  try {
    console.log(JSON.stringify(await applyPrepared({ config, stat, original, result, domain, nginx })));
  } finally {
    fs.closeSync(lockFd);
    fs.unlinkSync(lock);
  }
}

if (require.main === module) main().catch(error => { console.error('[search-routing]', error.message); process.exitCode = 1; });
module.exports = { prepare, applyPrepared };
