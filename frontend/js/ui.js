import packageJSON from '../../package.json';

const views = {
  service: 'btnNavService',
  settings: 'btnNavSettings',
  logs: 'btnNavLogs',
  about: 'btnNavAbout',
};
let currentView = 'service';
let dialogAction = null;
let focusBeforeDialog = null;
let contributorsLoaded = false;

function byId(id) {
  return document.getElementById(id);
}

function select(id, selected) {
  byId(id).classList[selected ? 'add' : 'remove']('selected');
}

function getJSON(url, callback) {
  const xhr = new XMLHttpRequest();
  xhr.open('GET', url, true);
  xhr.timeout = 8000;
  xhr.onload = () => {
    if (xhr.status !== 200) {
      return;
    }
    try {
      callback(JSON.parse(xhr.responseText));
    } catch (err) {
      console.error(err);
    }
  };
  xhr.send();
}

function loadContributors() {
  if (contributorsLoaded) {
    return;
  }
  contributorsLoaded = true;
  [['tbsniller/piccap', '.piccapContributors'], ['webosbrew/hyperion-webos', '.hyperionwebosContributors']].forEach(([repo, target]) => {
    getJSON(`https://api.github.com/repos/${repo}/contributors`, (users) => {
      document.querySelector(target).textContent = `${repo}: ${users.map((user) => user.login).join(', ')}`;
    });
  });
}

window.switchView = (view) => {
  currentView = view;
  Object.keys(views).forEach((name) => {
    byId(name).style.display = name === view ? 'block' : 'none';
    select(views[name], name === view);
  });
  if (view === 'about') {
    loadContributors();
  }
};

window.resolutionChanged = (elem) => {
  byId('manualres').style.display = elem.value === 'manual' ? 'inline' : 'none';
};

window.socketCheckChanged = (elem) => {
  byId('settingaddressport').style.display = elem.checked === true ? 'none' : 'flex';
  byId('settingsocket').style.display = elem.checked === true ? 'flex' : 'none';
};

window.socketSelectChanged = (elem) => {
  byId('manualsocket').style.display = elem.value === 'manual' ? 'inline' : 'none';
};

window.toggleAdvanced = () => {
  const advanced = byId('settingItemsAdv').style.display === 'none';
  byId('settingItemsAdv').style.display = advanced ? 'block' : 'none';
  byId('settingItemsNormal').style.display = advanced ? 'none' : 'block';
  select('btnSettingsAdvanced', advanced);
};

window.switchLog = (location) => {
  const service = location === 'hyperion';
  byId('consoleLog').style.display = service ? 'none' : 'block';
  byId('hyperionLog').style.display = service ? 'block' : 'none';
  select('btnLogSwitchHyperion', service);
  select('btnLogSwitchPicCap', !service);
};

window.switchLightMode = (color) => {
  const theme = ['dark', 'blue', 'black'].indexOf(color) >= 0 ? color : 'dark';
  document.body.className = `theme-${theme}`;
  byId('selectTheme').value = theme;
  localStorage.setItem('lightMode', theme);
};

window.switchLanguage = (language) => {
  localStorage.setItem('language', language);
  window.applyLanguage(language);
  byId('selectLanguage').value = window.currentLanguage();
  window.refreshTexts();
};

function closeDialog() {
  byId('dialog').style.display = 'none';
  dialogAction = null;
  if (focusBeforeDialog) {
    focusBeforeDialog.focus();
  }
}

// Asks before something that cannot simply be undone. The cancel button has the focus.
window.askUser = (title, text, confirm, action) => {
  focusBeforeDialog = document.activeElement;
  dialogAction = action;
  byId('dialogTitle').textContent = title;
  byId('dialogText').textContent = text;
  byId('dialogConfirm').textContent = confirm;
  byId('dialog').style.display = 'flex';
  byId('dialogCancel').focus();
};

const KEY_BACK = 461;

function onKey(event) {
  const dialogOpen = byId('dialog').style.display !== 'none';
  if (dialogOpen && event.keyCode >= 37 && event.keyCode <= 40) {
    // Keep the focus inside, the spatial navigation does not know about dialogs.
    event.preventDefault();
    event.stopImmediatePropagation();
    byId(event.keyCode === 37 || event.keyCode === 38 ? 'dialogConfirm' : 'dialogCancel').focus();
  } else if (event.keyCode === KEY_BACK) {
    event.preventDefault();
    if (dialogOpen) {
      closeDialog();
    } else if (currentView !== 'service') {
      window.switchView('service');
      byId('btnNavService').focus();
    } else if (window.webOS && window.webOS.platformBack) {
      window.webOS.platformBack();
    }
  }
}

// The spatial navigation only finds what is on screen, so keep the next rows in sight.
function showSurroundings(event) {
  const container = document.querySelector(`#${currentView} .scroll`);
  if (!container || !container.contains(event.target) || event.target === container) {
    return;
  }
  const outer = container.getBoundingClientRect();
  const inner = event.target.getBoundingClientRect();
  const margin = outer.height / 3;
  if (inner.top < outer.top + margin) {
    container.scrollTop -= outer.top + margin - inner.top;
  } else if (inner.bottom > outer.bottom - margin) {
    container.scrollTop += inner.bottom - (outer.bottom - margin);
  }
}

window.addEventListener('load', () => {
  document.addEventListener('focus', showSurroundings, true);
  byId('dialogCancel').addEventListener('click', closeDialog);
  byId('dialogConfirm').addEventListener('click', () => {
    const action = dialogAction;
    closeDialog();
    if (action) {
      action();
    }
  });
  window.addEventListener('keydown', onKey, true);

  byId('txtPicCapVersion').textContent = packageJSON.version;
  const systemLanguage = (navigator.language || 'en').slice(0, 2);
  window.applyLanguage(localStorage.getItem('language') || systemLanguage);
  byId('selectLanguage').value = window.currentLanguage();
  window.switchLightMode(localStorage.getItem('lightMode'));
  window.switchLog('piccap');
  window.switchView('service');
  byId('btnServiceToggle').focus();
});
