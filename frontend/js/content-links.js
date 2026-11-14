/* Campus Wall: turn plain post text into safe, clickable HTML.
   Shared by the site (feed, detail, profile, comments) and the WeChat push editor. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CampusLinks = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TLDS = 'com|cn|net|org|top|xyz|cc|co|io|me|edu|gov|app|site|online|link|vip|club|tv|fm|wang|work|info|biz|ink|shop|store|tech|fun|live|cloud|pro|mobi|asia|hk|tw|jp|kr|uk|us|ru|de|fr';
  // A link ends at whitespace, quotes or any CJK punctuation, so "详见 a.com/x，快来" keeps the comma out.
  var STOP = '\\s<>"\'`，。！？、；：）】》」』“”‘’（【《「『';
  var URL_PATTERN = '(?:https?:\\/\\/|www\\.)[^' + STOP + ']+'
    + '|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:' + TLDS + ')(?![a-z0-9-])(?::\\d{2,5})?(?:[\\/?#][^' + STOP + ']*)?';
  var BEFORE_BLOCKED = /[a-z0-9@._\/\\-]/i;
  var TRUSTED_HOSTS = ['mp.weixin.qq.com', 'weixin.qq.com'];
  var OWN_HOSTS = ['campus.example.com', 'localhost', '127.0.0.1'];

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function trimTrailing(url) {
    var value = url;
    for (;;) {
      var last = value.charAt(value.length - 1);
      if (/[.,;:!?'*_~]/.test(last)) { value = value.slice(0, -1); continue; }
      var pair = { ')': '(', ']': '[', '}': '{' }[last];
      if (pair && value.split(last).length > value.split(pair).length) { value = value.slice(0, -1); continue; }
      return value;
    }
  }

  function classify(host, ownHost) {
    var own = String(ownHost || '').toLowerCase();
    if (host === own || OWN_HOSTS.indexOf(host) >= 0) return 'internal';
    for (var i = 0; i < TRUSTED_HOSTS.length; i++) {
      if (host === TRUSTED_HOSTS[i] || host.slice(-(TRUSTED_HOSTS[i].length + 1)) === '.' + TRUSTED_HOSTS[i]) return 'trusted';
    }
    return 'external';
  }

  function describe(raw, options) {
    var href = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : 'https://' + raw;
    var parsed;
    try { parsed = new URL(href); } catch (error) { return null; }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || parsed.hostname.indexOf('.') < 0 && parsed.hostname !== 'localhost') return null;
    var host = parsed.hostname.toLowerCase();
    var display = (host + (parsed.pathname === '/' ? '' : parsed.pathname) + parsed.search + parsed.hash).replace(/^www\./, '');
    try { display = decodeURIComponent(display); } catch (error) { /* keep the encoded form */ }
    var limit = options && options.maxLength > 0 ? options.maxLength : 0;
    var kind = parsed.username || parsed.password ? 'external' : classify(host, options && options.host);
    return {
      href: parsed.hash ? parsed.href : parsed.href.replace(/#$/, ''),
      host: host,
      kind: kind,
      display: limit && display.length > limit ? display.slice(0, limit - 1) + '…' : display,
      full: display
    };
  }

  /** Split raw text into text and link parts. */
  function tokenize(text, options) {
    var source = String(text == null ? '' : text);
    var parts = [], cursor = 0, regex = new RegExp(URL_PATTERN, 'gi'), match;
    while ((match = regex.exec(source))) {
      var start = match.index, candidate = match[0];
      var previous = start > 0 ? source.charAt(start - 1) : '';
      var bare = !/^(?:https?:\/\/|www\.)/i.test(candidate);
      if (bare && previous && BEFORE_BLOCKED.test(previous)) continue;
      var trimmed = trimTrailing(candidate);
      if (!trimmed) continue;
      var info = describe(trimmed, options);
      if (!info) continue;
      if (start > cursor) parts.push({ type: 'text', value: source.slice(cursor, start) });
      parts.push({ type: 'link', raw: trimmed, info: info });
      cursor = start + trimmed.length;
      regex.lastIndex = cursor;
    }
    if (cursor < source.length) parts.push({ type: 'text', value: source.slice(cursor) });
    return parts;
  }

  function formatText(value, options) {
    var html = escapeHtml(value);
    if (options && options.markdown) {
      html = html
        .replace(/\*\*\*([^*\n]+?)\*\*\*/g, '<strong><em>$1</em></strong>')
        .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*\n]+?)\*(?!\*)/g, '<em>$1</em>');
    }
    return options && options.breaks === false ? html : html.replace(/\r?\n/g, '<br>');
  }

  /** HTML for the website: external links open through a confirmation dialog. */
  function render(text, options) {
    var settings = Object.assign({ breaks: true, maxLength: 38 }, options || {});
    return tokenize(text, settings).map(function (part) {
      if (part.type === 'text') return formatText(part.value, settings);
      var info = part.info;
      var internal = info.kind === 'internal';
      return '<a class="post-link post-link-' + info.kind + '" href="' + escapeHtml(info.href) + '"'
        + (internal ? '' : ' target="_blank" rel="noopener noreferrer nofollow ugc"')
        + ' data-link-kind="' + info.kind + '" title="' + escapeHtml(info.full) + '">'
        + escapeHtml(info.display) + '</a>';
    }).join('');
  }

  /** Comments: links become clickable, and @name in plain text is highlighted (links are never scanned for mentions). */
  function renderComment(text, options) {
    var settings = Object.assign({ breaks: true, maxLength: 30 }, options || {});
    return tokenize(text, settings).map(function (part) {
      if (part.type === 'link') return render(part.raw, settings);
      return formatText(part.value, { breaks: settings.breaks }).replace(/@([^\s<]+)/g, function (match, name) {
        return '<span class="mentioned-user"' + (settings.mentionData ? ' data-username="' + name + '"' : '') + '>@' + name + '</span>';
      });
    }).join('');
  }

  /** Links that appear in the text, without duplicates. */
  function extract(text, options) {
    var seen = {}, links = [];
    tokenize(text, options).forEach(function (part) {
      if (part.type !== 'link' || seen[part.info.href]) return;
      seen[part.info.href] = true;
      links.push(part.info);
    });
    return links;
  }

  /** HTML for a WeChat article: WeChat only opens its own links, so other URLs are shown as copyable text. */
  function renderWechat(text, options) {
    var settings = Object.assign({ breaks: false }, options || {});
    return tokenize(text, settings).map(function (part) {
      if (part.type === 'text') return formatText(part.value, settings);
      var info = part.info;
      if (info.kind === 'trusted') {
        return '<a href="' + escapeHtml(info.href) + '" style="color:#576B95;text-decoration:underline;word-break:break-all;">' + escapeHtml(info.full) + '</a>';
      }
      return '<span style="color:#D9467D;font-weight:600;word-break:break-all;border-bottom:1px dashed #F0A5BF;">' + escapeHtml(info.full) + '</span>';
    }).join('');
  }

  return {
    render: render,
    renderWechat: renderWechat,
    renderComment: renderComment,
    extract: extract,
    tokenize: tokenize,
    escapeHtml: escapeHtml
  };
});
