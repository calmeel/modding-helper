// プレビューの時刻と操作を、アプリのテーマに合わせて表示する。
function createElectronPreviewTimestampMenu() {
  var menu = null, previousFocus = null;
  var close = function () {
    if (!menu) return;
    var restore = menu.contains(document.activeElement);
    menu.remove();
    menu = null;
    if (restore && previousFocus && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
  };
  document.addEventListener('mousedown', function (e) {
    if (menu && !menu.contains(e.target)) close();
  }, true);
  document.addEventListener('keydown', function (e) {
    if (!menu) return;
    if (e.key === 'Escape' || e.key === 'Tab') {
      close();
      e.preventDefault(); e.stopImmediatePropagation();
      return;
    }
    if (!menu.contains(e.target)) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
      var buttons = Array.from(menu.querySelectorAll('button'));
      var index = buttons.indexOf(document.activeElement);
      var next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 :
        (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next].focus({ preventScroll: true });
      e.preventDefault();
    }
    e.stopImmediatePropagation();
  }, true);
  window.addEventListener('blur', close);
  window.addEventListener('resize', close);
  document.addEventListener('scroll', close, true);
  return {
    close: close,
    show: function (options) {
      close();
      previousFocus = document.activeElement;
      menu = document.createElement('div');
      menu.className = 'etb-preview-timestamp-menu';
      menu.setAttribute('role', 'menu');
      menu.setAttribute('aria-label', options.openLabel);
      menu.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      if (options.preview) {
        var preview = document.createElement('div');
        preview.className = 'etb-preview-timestamp-preview';
        preview.textContent = options.preview;
        menu.appendChild(preview);
      }
      var addAction = function (label, svg, action) {
        var button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('role', 'menuitem');
        button.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">' + svg + '</svg>';
        var text = document.createElement('span');
        text.textContent = label;
        button.appendChild(text);
        button.addEventListener('click', function () { close(); action(); });
        menu.appendChild(button);
      };
      addAction(options.openLabel, '<path d="M6 3.5 16 10 6 16.5Z"/>', options.onOpen);
      addAction(options.copyLabel, '<rect x="6.5" y="6.5" width="10" height="10" rx="1.5"/><path d="M13.5 6.5v-3a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3"/>', options.onCopy);
      document.body.appendChild(menu);
      var rect = menu.getBoundingClientRect(), gap = 8;
      var x = options.anchorRect ? options.anchorRect.left : options.x;
      var y = options.anchorRect ? options.anchorRect.top - rect.height - gap : options.y;
      menu.style.left = Math.max(gap, Math.min(x, window.innerWidth - rect.width - gap)) + 'px';
      menu.style.top = Math.max(gap, Math.min(y, window.innerHeight - rect.height - gap)) + 'px';
      menu.querySelector('button').focus({ preventScroll: true });
    }
  };
}
