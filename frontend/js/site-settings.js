(function () {
  function request() {
    if (!window.CampusWallSiteInfoPromise) {
      window.CampusWallSiteInfoPromise = fetch('/api/site-info', { credentials: 'same-origin', cache: 'no-store' })
        .then(function (response) { return response.ok ? response.json() : null; })
        .catch(function () { return null; });
    }
    return window.CampusWallSiteInfoPromise;
  }

  function apply(pageTitle, updatePage) {
    function update(settings) {
      var siteName = settings.site_name || '校园墙';
      document.title = siteName + ' - ' + pageTitle;
      var logo = document.querySelector('.nav-logo');
      if (logo) logo.textContent = '🏠 ' + siteName;
      if (updatePage) updatePage(settings, siteName);
    }

    var cached = localStorage.getItem('siteSettings');
    if (cached) {
      try { update(JSON.parse(cached)); } catch (e) {}
    }
    request().then(function (result) {
      if (result && result.code === 200 && result.data) {
        localStorage.setItem('siteSettings', JSON.stringify(result.data));
        update(result.data);
      }
    }).catch(function () {});
  }

  window.CampusWallSiteSettings = { request: request, apply: apply };
  var title = document.currentScript.dataset.pageTitle;
  if (title) apply(title);
}());
