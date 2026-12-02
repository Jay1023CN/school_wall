(function (window) {
  'use strict';

  function ensureContainer(root) {
    var container = root.querySelector(':scope > .toast-container');
    if (container) return container;
    container = document.createElement('div');
    if (root === document.body) container.id = 'toast-container';
    container.className = 'toast-container';
    container.setAttribute('role', 'region');
    container.setAttribute('aria-label', '操作提示');
    root.appendChild(container);
    return container;
  }

  function showToast(message, type, root) {
    type = type || 'success';
    var displayMessage = String(message == null ? '' : message).replace(/^(?:✅|❌|⚠️?|ℹ️?|🎉)\s*/u, '');
    var key = type + '\u0000' + displayMessage;
    var container = ensureContainer(root || document.body);
    var existing = container.children;
    for (var index = 0; index < existing.length; index++) {
      if (existing[index].dataset.toastKey === key) {
        clearTimeout(existing[index].toastTimer);
        clearTimeout(existing[index].removeTimer);
        existing[index].classList.add('show');
        scheduleRemoval(existing[index], type);
        return existing[index];
      }
    }
    var toast = document.createElement('div');
    toast.className = 'toast toast-' + type;
    toast.dataset.toastKey = key;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.setAttribute('aria-atomic', 'true');
    toast.setAttribute('aria-label', announcementPrefix(type) + displayMessage);
    toast.textContent = displayMessage;
    container.appendChild(toast);
    requestAnimationFrame(function () { toast.classList.add('show'); });
    scheduleRemoval(toast, type);
    return toast;
  }

  function scheduleRemoval(toast, type) {
    toast.toastTimer = setTimeout(function () {
      toast.classList.remove('show');
      toast.removeTimer = setTimeout(function () { toast.remove(); }, 180);
    }, type === 'error' ? 6000 : 3200);
  }

  function announcementPrefix(type) {
    if (type === 'error') return '操作未完成：';
    if (type === 'warning') return '请注意：';
    if (type === 'info') return '提示：';
    return '操作完成：';
  }

  window.showToast = showToast;
}(window));
