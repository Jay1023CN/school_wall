(function (window) {
    'use strict';

    function setStatus(msg, type) {
        type = type || 'info';
        var el = document.getElementById('statusBar');
        el.textContent = msg;
        el.dataset.state = type;
    }

    function showMsg(elId, text, type) {
        var el = document.getElementById(elId);
        if (!el) return;
        el.className = 'msg ' + type;
        el.innerHTML = text;
        setTimeout(function () { el.className = 'msg'; }, 6000);
    }

    window.setStatus = setStatus;
    window.showMsg = showMsg;
}(window));
