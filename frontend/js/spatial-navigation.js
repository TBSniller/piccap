import 'core-js';

(function () {
  const ARROW_KEY_CODE = {
    37: 'left',
    38: 'up',
    39: 'right',
    40: 'down',
  };
  const ENTER_KEY_CODE = 13;
  const ESCAPE_KEY_CODE = 27;
  const BACK_KEY_CODE = 461; // LG webOS remote Back button

  const FOCUSABLE_SELECTOR = 'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])';
  const TEXT_INPUT_TYPES = ['text', 'password', 'search', 'tel', 'url', null];

  let enteringEditMode = false;
  let activeSelect = null;
  let pickerBackdrop = null;
  let pickerOptions = [];
  let pickerIndex = 0;

  function isTextInput(element) {
    return Boolean(
      element
      && element.nodeName === 'INPUT'
      && TEXT_INPUT_TYPES.includes(element.getAttribute('type')),
    );
  }

  function isElementVisible(element) {
    if (!element || element.disabled) {
      return false;
    }
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return false;
    }
    const style = window.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') {
      return false;
    }
    return true;
  }

  function getFocusableElements() {
    const nodes = document.querySelectorAll(FOCUSABLE_SELECTOR);
    const result = [];
    for (let i = 0; i < nodes.length; i += 1) {
      const el = nodes[i];
      if (el.tabIndex >= 0 && isElementVisible(el)) {
        result.push(el);
      }
    }
    return result;
  }

  function enterEditMode(input) {
    enteringEditMode = true;
    input.readOnly = false;
    input.classList.add('nav-editing');
    // Re-focus so webOS opens the on-screen keyboard only on explicit OK/click.
    input.blur();
    input.focus();
    const len = input.value.length;
    if (typeof input.setSelectionRange === 'function') {
      input.setSelectionRange(len, len);
    }
    enteringEditMode = false;
  }

  function exitEditMode(input) {
    input.readOnly = true;
    input.classList.remove('nav-editing');
  }

  function initBrowseModeInputs() {
    const inputs = document.querySelectorAll(
      'input[type="text"], input[type="password"], input[type="search"], input[type="tel"], input[type="url"]',
    );
    Array.prototype.forEach.call(inputs, (input) => {
      input.readOnly = true;
      input.classList.remove('nav-editing');
      input.addEventListener('click', () => {
        if (input.readOnly) {
          enterEditMode(input);
        }
      });
      input.addEventListener('blur', () => {
        if (!enteringEditMode && !input.readOnly) {
          exitEditMode(input);
        }
      });
    });
  }

  function scoreCandidate(originRect, candRect, dir) {
    const originCx = (originRect.left + originRect.right) / 2;
    const originCy = (originRect.top + originRect.bottom) / 2;
    const candCx = (candRect.left + candRect.right) / 2;
    const candCy = (candRect.top + candRect.bottom) / 2;

    let primaryDist;
    let crossDist;
    let overlapsCrossAxis;

    if (dir === 'down') {
      if (candCy <= originCy + 2 || candRect.top < originRect.bottom - 8) {
        return Infinity;
      }
      primaryDist = Math.max(0, candRect.top - originRect.bottom);
      overlapsCrossAxis = candRect.left < originRect.right && candRect.right > originRect.left;
      crossDist = overlapsCrossAxis ? Math.abs(candCx - originCx) * 0.5 : Math.abs(candCx - originCx);
    } else if (dir === 'up') {
      if (candCy >= originCy - 2 || candRect.bottom > originRect.top + 8) {
        return Infinity;
      }
      primaryDist = Math.max(0, originRect.top - candRect.bottom);
      overlapsCrossAxis = candRect.left < originRect.right && candRect.right > originRect.left;
      crossDist = overlapsCrossAxis ? Math.abs(candCx - originCx) * 0.5 : Math.abs(candCx - originCx);
    } else if (dir === 'right') {
      if (candCx <= originCx + 2 || candRect.left < originRect.right - 8) {
        return Infinity;
      }
      primaryDist = Math.max(0, candRect.left - originRect.right);
      overlapsCrossAxis = candRect.top < originRect.bottom && candRect.bottom > originRect.top;
      crossDist = overlapsCrossAxis ? Math.abs(candCy - originCy) * 0.5 : Math.abs(candCy - originCy);
    } else if (dir === 'left') {
      if (candCx >= originCx - 2 || candRect.right > originRect.left + 8) {
        return Infinity;
      }
      primaryDist = Math.max(0, originRect.left - candRect.right);
      overlapsCrossAxis = candRect.top < originRect.bottom && candRect.bottom > originRect.top;
      crossDist = overlapsCrossAxis ? Math.abs(candCy - originCy) * 0.5 : Math.abs(candCy - originCy);
    } else {
      return Infinity;
    }

    // Strongly favor candidates aligned on the perpendicular axis, while still
    // allowing navigation to wider/offset rows (e.g. Settings fields -> Save buttons).
    const crossWeight = overlapsCrossAxis ? 1.5 : 3.0;
    return primaryDist + (crossDist * crossWeight);
  }

  function findBestCandidate(origin, dir) {
    const candidates = getFocusableElements();
    if (candidates.length === 0) {
      return null;
    }
    if (!origin || origin === document.body || origin === document.documentElement || !isElementVisible(origin)) {
      return candidates[0];
    }

    const originRect = origin.getBoundingClientRect();
    let best = null;
    let bestScore = Infinity;

    for (let i = 0; i < candidates.length; i += 1) {
      const cand = candidates[i];
      if (cand !== origin) {
        const score = scoreCandidate(originRect, cand.getBoundingClientRect(), dir);
        if (score < bestScore) {
          bestScore = score;
          best = cand;
        }
      }
    }
    return best;
  }

  function scrollReadonlyTextarea(textarea, dir) {
    const step = 60;
    if (dir === 'down' && textarea.scrollTop + textarea.clientHeight < textarea.scrollHeight - 1) {
      textarea.scrollTop += step;
      return true;
    }
    if (dir === 'up' && textarea.scrollTop > 0) {
      textarea.scrollTop -= step;
      return true;
    }
    return false;
  }

  function getActiveNavButton() {
    const viewMap = {
      service: 'btnNavService',
      settings: 'btnNavSettings',
      logs: 'btnNavLogs',
      about: 'btnNavAbout',
    };
    const id = viewMap[window.currentView] || 'btnNavService';
    return document.getElementById(id) || document.querySelector('nav button');
  }

  function getFirstControlInMain() {
    const main = document.querySelector('.main');
    if (!main) {
      return null;
    }
    const nodes = main.querySelectorAll(FOCUSABLE_SELECTOR);
    let best = null;
    let bestTop = Infinity;
    let bestLeft = Infinity;
    for (let i = 0; i < nodes.length; i += 1) {
      const el = nodes[i];
      if (el.tabIndex >= 0 && isElementVisible(el)) {
        const rect = el.getBoundingClientRect();
        // Pick the topmost visible row, then leftmost control in that row.
        if (rect.top < bestTop - 16 || (Math.abs(rect.top - bestTop) <= 16 && rect.left < bestLeft)) {
          best = el;
          bestTop = rect.top;
          bestLeft = rect.left;
        }
      }
    }
    return best;
  }

  function navigate(dir) {
    const origin = document.activeElement;
    if (origin && origin.nodeName === 'TEXTAREA' && origin.readOnly) {
      if (scrollReadonlyTextarea(origin, dir)) {
        return;
      }
    }

    // Pressing Down from the top nav bar always enters the topmost, leftmost control
    // in the active view instead of jumping to whatever sits below a right-aligned tab.
    const nav = document.querySelector('nav');
    if (dir === 'down' && nav && origin && nav.contains(origin)) {
      const firstInMain = getFirstControlInMain();
      if (firstInMain) {
        firstInMain.focus();
        if (typeof firstInMain.scrollIntoView === 'function') {
          firstInMain.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
        return;
      }
    }

    const next = findBestCandidate(origin, dir);
    if (next) {
      next.focus();
      if (typeof next.scrollIntoView === 'function') {
        next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
  }

  function getSelectLabel(select) {
    const field = select.parentElement;
    if (field) {
      const heading = field.querySelector('p, label');
      if (heading && heading.textContent) {
        return heading.textContent.trim();
      }
    }
    return 'Select option';
  }

  function closeSelectPicker(restoreFocus) {
    const target = activeSelect;
    if (pickerBackdrop && pickerBackdrop.parentNode) {
      pickerBackdrop.parentNode.removeChild(pickerBackdrop);
    }
    pickerBackdrop = null;
    pickerOptions = [];
    pickerIndex = 0;
    activeSelect = null;
    if (restoreFocus && target) {
      target.focus();
    }
  }

  function choosePickerOption(index) {
    if (!activeSelect || index < 0 || index >= activeSelect.options.length) {
      closeSelectPicker(true);
      return;
    }
    const target = activeSelect;
    const changed = target.selectedIndex !== index;
    target.selectedIndex = index;
    closeSelectPicker(true);
    if (changed) {
      target.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function openSelectPicker(select) {
    closeSelectPicker(false);
    activeSelect = select;

    const backdrop = document.createElement('div');
    backdrop.className = 'selectPickerBackdrop';
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) {
        closeSelectPicker(true);
      }
    });

    const dialog = document.createElement('div');
    dialog.className = 'selectPickerDialog';
    dialog.setAttribute('role', 'listbox');

    const title = document.createElement('div');
    title.className = 'selectPickerTitle';
    title.textContent = getSelectLabel(select);
    dialog.appendChild(title);

    const list = document.createElement('div');
    list.className = 'selectPickerList';

    pickerOptions = [];
    pickerIndex = select.selectedIndex >= 0 ? select.selectedIndex : 0;

    for (let i = 0; i < select.options.length; i += 1) {
      const opt = select.options[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'selectPickerOption';
      if (i === pickerIndex) {
        btn.classList.add('is-selected');
      }
      btn.textContent = (i === pickerIndex ? '\u2713 ' : '') + opt.textContent;
      ((idx) => {
        btn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          choosePickerOption(idx);
        });
        btn.addEventListener('mouseenter', () => {
          pickerIndex = idx;
          btn.focus();
        });
      })(i);
      pickerOptions.push(btn);
      list.appendChild(btn);
    }

    const hint = document.createElement('div');
    hint.className = 'selectPickerHint';
    hint.textContent = 'OK: Select  |  Back: Cancel';

    dialog.appendChild(list);
    dialog.appendChild(hint);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    pickerBackdrop = backdrop;

    if (pickerOptions[pickerIndex]) {
      pickerOptions[pickerIndex].focus();
    }
  }

  function initSelectDropdowns() {
    const selects = document.querySelectorAll('select');
    Array.prototype.forEach.call(selects, (select) => {
      select.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        select.focus();
        openSelectPicker(select);
      });
    });
  }

  function pushBackSentinel() {
    if (window.history && typeof window.history.pushState === 'function') {
      window.history.pushState({ piccapNav: true }, '');
    }
  }

  function handleBackAction() {
    const eventTarget = document.activeElement;

    // 1. Custom TV option picker overlay.
    if (activeSelect && pickerBackdrop) {
      closeSelectPicker(true);
      return true;
    }

    // 2. Actively editing a text input.
    if (isTextInput(eventTarget) && !eventTarget.readOnly) {
      exitEditMode(eventTarget);
      return true;
    }

    // 3. Inside a readonly log box -> return focus to the active log tab button.
    if (eventTarget && eventTarget.nodeName === 'TEXTAREA' && eventTarget.readOnly) {
      const logBtnMap = {
        piccap: 'btnLogSwitchPicCap',
        hyperion: 'btnLogSwitchHyperion',
        hyperhdr: 'btnLogSwitchHyperHDR',
      };
      const activeLogBtnId = logBtnMap[window.currentLogLocation] || 'btnLogSwitchPicCap';
      const logTarget = document.getElementById(activeLogBtnId)
        || document.getElementById('btnLogSwitchPicCap')
        || document.querySelector('#logsBtns button');
      if (logTarget && isElementVisible(logTarget)) {
        logTarget.focus();
        return true;
      }
    }

    // 4. Inside main content -> return focus to the active top nav tab button.
    const nav = document.querySelector('nav');
    const inNav = nav && eventTarget && nav.contains(eventTarget);
    if (!inNav) {
      const navBtn = getActiveNavButton();
      if (navBtn && isElementVisible(navBtn)) {
        navBtn.focus();
        return true;
      }
    }

    return false;
  }

  function handleKeyDown(e) {
    const eventTarget = document.activeElement;
    const dir = ARROW_KEY_CODE[e.keyCode];

    // Handle Back/Escape in one place when keydown fires directly (e.g. desktop Escape
    // or webOS models that forward keyCode 461 before history navigation).
    if (e.keyCode === BACK_KEY_CODE || e.keyCode === ESCAPE_KEY_CODE) {
      if (handleBackAction()) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (e.keyCode === BACK_KEY_CODE
        && window.webOS
        && typeof window.webOS.platformBack === 'function') {
        e.preventDefault();
        window.webOS.platformBack();
      }
      return;
    }

    // Custom TV option picker overlay for <select> controls.
    if (activeSelect && pickerBackdrop) {
      if (dir === 'up') {
        e.preventDefault();
        e.stopPropagation();
        if (pickerIndex > 0) {
          pickerIndex -= 1;
          pickerOptions[pickerIndex].focus();
        }
        return;
      }
      if (dir === 'down') {
        e.preventDefault();
        e.stopPropagation();
        if (pickerIndex < pickerOptions.length - 1) {
          pickerIndex += 1;
          pickerOptions[pickerIndex].focus();
        }
        return;
      }
      if (e.keyCode === ENTER_KEY_CODE) {
        e.preventDefault();
        e.stopPropagation();
        choosePickerOption(pickerIndex);
        return;
      }
      // Block Left/Right from escaping the modal while open.
      if (dir === 'left' || dir === 'right') {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }

    if (eventTarget && eventTarget.nodeName === 'SELECT' && e.keyCode === ENTER_KEY_CODE) {
      e.preventDefault();
      e.stopPropagation();
      openSelectPicker(eventTarget);
      return;
    }

    // Toggle checkboxes on Enter and notify listeners (e.g. socketCheckChanged).
    if (e.keyCode === ENTER_KEY_CODE
      && eventTarget
      && eventTarget.nodeName === 'INPUT'
      && eventTarget.type === 'checkbox') {
      e.preventDefault();
      eventTarget.checked = !eventTarget.checked;
      eventTarget.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }

    // Pressing Back/Escape inside a readonly log box returns focus to the active log tab
    // button instead of triggering the webOS exit prompt.
    if (eventTarget
      && eventTarget.nodeName === 'TEXTAREA'
      && eventTarget.readOnly
      && (e.keyCode === BACK_KEY_CODE || e.keyCode === ESCAPE_KEY_CODE)) {
      const logBtnMap = {
        piccap: 'btnLogSwitchPicCap',
        hyperion: 'btnLogSwitchHyperion',
        hyperhdr: 'btnLogSwitchHyperHDR',
      };
      const activeLogBtnId = logBtnMap[window.currentLogLocation] || 'btnLogSwitchPicCap';
      const logTarget = document.getElementById(activeLogBtnId)
        || document.getElementById('btnLogSwitchPicCap')
        || document.querySelector('#logsBtns button');
      if (logTarget && isElementVisible(logTarget)) {
        e.preventDefault();
        e.stopPropagation();
        logTarget.focus();
        return;
      }
    }

    // While actively editing a text input, Back/Escape/Enter exits Edit Mode.
    if (isTextInput(eventTarget)) {
      if (eventTarget.readOnly && e.keyCode === ENTER_KEY_CODE) {
        e.preventDefault();
        enterEditMode(eventTarget);
        return;
      }
      if (!eventTarget.readOnly) {
        if (e.keyCode === ENTER_KEY_CODE
          || e.keyCode === ESCAPE_KEY_CODE
          || e.keyCode === BACK_KEY_CODE) {
          e.preventDefault();
          e.stopPropagation();
          exitEditMode(eventTarget);
          return;
        }
        // Single-line text inputs do not use Up/Down for caret movement; if Up/Down
        // reaches the page, the webOS VKB is already closed, so exit Edit Mode and move.
        if (dir === 'up' || dir === 'down') {
          e.preventDefault();
          exitEditMode(eventTarget);
          navigate(dir);
          return;
        }
        // While actively editing, let Left/Right move the text caret normally.
        return;
      }
    }

    // Pressing Back inside the active view (outside text Edit Mode and log boxes)
    // moves focus back up to the top toolbar instead of triggering the exit prompt.
    if (e.keyCode === BACK_KEY_CODE || e.keyCode === ESCAPE_KEY_CODE) {
      const nav = document.querySelector('nav');
      const inNav = nav && eventTarget && nav.contains(eventTarget);
      if (!inNav) {
        const navBtn = getActiveNavButton();
        if (navBtn && isElementVisible(navBtn)) {
          e.preventDefault();
          e.stopPropagation();
          navBtn.focus();
          return;
        }
      }
      if (e.keyCode === BACK_KEY_CODE
        && window.webOS
        && typeof window.webOS.platformBack === 'function') {
        e.preventDefault();
        window.webOS.platformBack();
      }
      return;
    }

    if (!dir || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) {
      return;
    }

    if (!e.defaultPrevented) {
      e.preventDefault();
      navigate(dir);
    }
  }

  window.addEventListener('load', () => {
    initBrowseModeInputs();
    initSelectDropdowns();
    window.addEventListener('keydown', handleKeyDown, true);

    // Push a single history sentinel so webOS Back (with disableBackHistoryAPI off)
    // fires popstate for in-app Back navigation AND still lets external links on the
    // About page (GitHub/Discord) navigate back cleanly to PicCap without freezing.
    pushBackSentinel();
    window.addEventListener('popstate', () => {
      if (handleBackAction()) {
        pushBackSentinel();
      } else if (window.webOS && typeof window.webOS.platformBack === 'function') {
        window.webOS.platformBack();
      }
    });
    // LG webOS fires keyboardStateChange when the system VKB opens or closes.
    // Pressing Back while the VKB is open is consumed by webOS without firing keydown/blur.
    document.addEventListener('keyboardStateChange', (e) => {
      if (e.detail && e.detail.visibility === false) {
        const active = document.activeElement;
        if (isTextInput(active) && !active.readOnly) {
          exitEditMode(active);
        }
      }
    });
  });
}());
