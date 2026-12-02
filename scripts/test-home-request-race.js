'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const homeSource = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'js', 'home.js'), 'utf8');

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createHarness() {
  const postList = {
    innerHTML: '',
    insertAdjacentHTML(position, html) {
      assert.strictEqual(position, 'beforeend');
      this.innerHTML += html;
    }
  };
  const elements = {
    postList,
    loadMoreBtn: { disabled: false, textContent: '', style: {} }
  };
  const windowObject = {
    innerHeight: 900,
    matchMedia() { return { matches: false }; },
    addEventListener() {},
    setTimeout,
    clearTimeout,
    scrollTo() {}
  };
  const documentObject = {
    readyState: 'loading',
    addEventListener() {},
    getElementById(id) {
      return elements[id] || null;
    },
    querySelector(selector) {
      return selector === '.load-more-wrapper' ? null : null;
    },
    querySelectorAll() {
      return [];
    }
  };
  class FakeIntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  const sandbox = {
    console,
    document: documentObject,
    window: windowObject,
    IntersectionObserver: FakeIntersectionObserver,
    localStorage: { getItem() { return null; }, setItem() {} },
    isLoggedIn() { return false; },
    fetch() { return Promise.reject(new Error('unexpected fetch')); },
    setTimeout,
    clearTimeout,
    isFinite,
    FormData: function FormData() {}
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(homeSource, sandbox, { filename: 'frontend/js/home.js' });
  sandbox.renderPostCard = (post) => `<article data-post-id="${post.id}">${post.id}</article>`;
  sandbox.initViewObserver = () => {};
  sandbox.showToast = () => {};
  return { sandbox, postList };
}

function responseWithPosts(ids, hasMore) {
  return {
    code: 200,
    data: {
      posts: ids.map((id) => ({ id, images: [] })),
      has_more: hasMore
    }
  };
}

async function testLatestRequestWins() {
  const { sandbox, postList } = createHarness();
  const requests = [];
  sandbox.authFetch = (url) => {
    const request = deferred();
    requests.push({ url, ...request });
    return request.promise;
  };
  sandbox.pageInitialized = true;
  sandbox.currentCategory = '全部';
  sandbox.currentSort = 'latest';
  sandbox.currentKeyword = '';
  sandbox.totalLoaded = 0;
  sandbox.hasMore = true;

  const oldPromise = sandbox.loadPosts(false);
  assert.strictEqual(requests.length, 1, '首个筛选请求应发出');

  sandbox.currentCategory = '表白';
  sandbox.totalLoaded = 0;
  sandbox.hasMore = true;
  const latestPromise = sandbox.loadPosts(false);
  assert.strictEqual(requests.length, 2, '新筛选请求不能因为旧请求未返回而被跳过');
  assert.match(requests[1].url, /category=%E8%A1%A8%E7%99%BD/, '新请求应携带最新分类');

  requests[1].resolve(responseWithPosts([202], false));
  await latestPromise;
  assert.match(postList.innerHTML, /202/, '最新响应应渲染到列表');

  requests[0].resolve(responseWithPosts([101], false));
  await oldPromise;
  assert.doesNotMatch(postList.innerHTML, /101/, '旧响应不得覆盖最新筛选结果');
  assert.strictEqual(sandbox.totalLoaded, 1, '旧响应不得重复增加已加载数量');
  assert.strictEqual(sandbox.isLoading, false, '最新请求结束后应解除加载状态');
}

async function testLoadMoreRemainsSerialized() {
  const { sandbox, postList } = createHarness();
  const requests = [];
  sandbox.authFetch = (url) => {
    const request = deferred();
    requests.push({ url, ...request });
    return request.promise;
  };
  sandbox.pageInitialized = true;
  sandbox.hasMore = true;

  const firstPromise = sandbox.loadPosts(false);
  requests[0].resolve(responseWithPosts(Array.from({ length: 10 }, (_, i) => i + 1), true));
  await firstPromise;
  assert.strictEqual(sandbox.totalLoaded, 10, '首屏应正常累计帖子数量');

  const appendPromise = sandbox.loadPosts(true);
  assert.strictEqual(requests.length, 2, '加载更多应发出下一页请求');
  const duplicateAppend = await sandbox.loadPosts(true);
  assert.strictEqual(duplicateAppend, false, '同一页加载中不得重复发起加载更多请求');
  assert.strictEqual(requests.length, 2, '无限滚动的互斥行为应保留');

  requests[1].resolve(responseWithPosts([11], false));
  await appendPromise;
  assert.match(postList.innerHTML, /11/, '加载更多响应应追加到列表');
  assert.strictEqual(sandbox.totalLoaded, 11, '加载更多应只累计一次');
}

async function testHotSnapshotRefresh() {
  const { sandbox, postList } = createHarness();
  const requests = [];
  sandbox.authFetch = url => { const request = deferred(); requests.push({ url, ...request }); return request.promise; };
  sandbox.pageInitialized = true;
  sandbox.currentSort = 'hot';
  sandbox.hasMore = true;
  const first = sandbox.loadPosts(false);
  const firstResponse = responseWithPosts(Array.from({ length: 10 }, (_, i) => i + 1), true);
  firstResponse.data.hot_snapshot = 'snapshot-A';
  requests[0].resolve(firstResponse);
  await first;
  assert.equal(sandbox.currentHotSnapshot, 'snapshot-A');
  const next = sandbox.loadPosts(true);
  assert.match(requests[1].url, /offset=10/);
  assert.match(requests[1].url, /hot_snapshot=snapshot-A/, '翻页必须带上首屏快照');
  requests[1].resolve({ code: 409, error: 'hot_snapshot_expired' });
  await next;
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(requests.length, 3, '快照失效时自动从第一页恢复');
  assert.match(requests[2].url, /offset=0/);
  assert.doesNotMatch(requests[2].url, /hot_snapshot=/);
  const refreshed = responseWithPosts([90, 91], false);
  refreshed.data.hot_snapshot = 'snapshot-B';
  requests[2].resolve(refreshed);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.match(postList.innerHTML, /90/);
  assert.doesNotMatch(postList.innerHTML, /data-post-id="1"/, '刷新必须替换旧列表而非追加');
  assert.equal(sandbox.currentHotSnapshot, 'snapshot-B');
  assert.equal(sandbox.totalLoaded, 2);
}

(async () => {
  await testLatestRequestWins();
  await testLoadMoreRemainsSerialized();
  await testHotSnapshotRefresh();
  console.log('[home-request-race] 通过：最新筛选优先、串行加载与热榜快照失效后重载');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
