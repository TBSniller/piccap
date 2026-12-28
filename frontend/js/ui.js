import packageJSON from '../../package.json';

function logIt(message) {
  const textareaConsoleLog = document.getElementById('textareaConsoleLog');
  console.log(message);
  textareaConsoleLog.value += `${message}\n`;
}

let contributorsLoaded = false;

function ensureContributorsLoaded() {
  if (contributorsLoaded) {
    return;
  }
  contributorsLoaded = true;
  /* eslint-disable no-use-before-define */
  getContributors('webosbrew', 'hyperion-webos');
  getContributors('tbsniller', 'piccap');
  /* eslint-enable no-use-before-define */
}

window.currentView = 'service';

/* eslint-disable func-names */
window.switchView = function (view) {
  const views = {
    service: { el: document.getElementById('service'), btn: document.getElementById('btnNavService') },
    settings: { el: document.getElementById('settings'), btn: document.getElementById('btnNavSettings') },
    logs: { el: document.getElementById('logs'), btn: document.getElementById('btnNavLogs') },
    about: { el: document.getElementById('about'), btn: document.getElementById('btnNavAbout') },
  };
  if (views[view]) {
    window.currentView = view;
  }

  Object.keys(views).forEach((name) => {
    const isActive = name === view;
    views[name].el.style.display = isActive ? 'block' : 'none';
    views[name].btn.style.background = isActive ? 'white' : null;
    views[name].btn.style.color = isActive ? 'black' : null;
  });

  if (view === 'settings') {
    const settingItemsAdv = document.getElementById('settingItemsAdv');
    const settingItemsNormal = document.getElementById('settingItemsNormal');
    const btnAdvanced = document.getElementById('btnSettingsAdvanced');
    btnAdvanced.style.background = null;
    btnAdvanced.style.color = null;
    settingItemsNormal.style.display = 'block';
    settingItemsAdv.style.display = 'none';
  } else if (view === 'about') {
    ensureContributorsLoaded();
  }

  // Keep focus out of a newly hidden view.
  const active = document.activeElement;
  if (active && views[view] && !views[view].el.contains(active) && views[view].btn) {
    const inHiddenView = Object.keys(views).some(
      (name) => name !== view && views[name].el.contains(active),
    );
    if (inHiddenView) {
      views[view].btn.focus();
    }
  }
};

window.resolutionChanged = function (elem) {
  document.getElementById('manualres').style.display = elem.value === 'manual' ? 'inline' : 'none';
};

window.stepInput = function (id, delta, min, max) {
  const input = document.getElementById(id);
  const parsed = parseInt(input.value, 10);
  const current = Number.isNaN(parsed) ? 0 : parsed;
  let next = current + delta;
  if (typeof min === 'number' && next < min) {
    next = min;
  }
  if (typeof max === 'number' && next > max) {
    next = max;
  }
  input.value = String(next);
};

window.socketCheckChanged = function (elem) {
  if (elem.checked === true) {
    document.getElementById('settingaddressport').style.display = 'none';
    document.getElementById('settingsocket').style.display = 'flex';
  } else {
    document.getElementById('settingaddressport').style.display = 'flex';
    document.getElementById('settingsocket').style.display = 'none';
  }
};

window.socketSelectChanged = function (elem) {
  document.getElementById('manualsocket').style.display = elem.value === 'manual' ? 'inline' : 'none';
};

window.toggleAdvanced = function () {
  const settingItemsAdv = document.getElementById('settingItemsAdv');
  const settingItemsNormal = document.getElementById('settingItemsNormal');
  const btnAdvanced = document.getElementById('btnSettingsAdvanced');
  if (settingItemsNormal.style.display === 'block') {
    btnAdvanced.style.background = 'white';
    btnAdvanced.style.color = 'black';
    settingItemsNormal.style.display = 'none';
    settingItemsAdv.style.display = 'block';
  } else {
    btnAdvanced.style.background = null;
    btnAdvanced.style.color = null;
    settingItemsNormal.style.display = 'block';
    settingItemsAdv.style.display = 'none';
  }
};

window.currentLogLocation = 'piccap';

window.switchLog = function (location) {
  const logs = {
    piccap: { el: document.getElementById('consoleLog'), btn: document.getElementById('btnLogSwitchPicCap') },
    hyperion: { el: document.getElementById('hyperionLog'), btn: document.getElementById('btnLogSwitchHyperion') },
    hyperhdr: { el: document.getElementById('hyperhdrLog'), btn: document.getElementById('btnLogSwitchHyperHDR') },
  };
  const selected = logs[location] ? location : 'piccap';
  window.currentLogLocation = selected;

  Object.keys(logs).forEach((name) => {
    const isActive = name === selected;
    logs[name].el.style.display = isActive ? 'block' : 'none';
    logs[name].btn.style.background = isActive ? 'white' : null;
    logs[name].btn.style.color = isActive ? 'black' : null;
  });
};

/* eslint-enable func-names */
function saveLightMode(color) {
  logIt(`Saving ${color} as light mode.`);
  localStorage.setItem('lightMode', color);
}

/* eslint-disable func-names */
window.switchLightMode = function (color) {
  const buttons = {
    blue: document.getElementById('btnLightBlue'),
    dark: document.getElementById('btnLightDark'),
    black: document.getElementById('btnLightBlack'),
  };
  const mode = buttons[color] ? color : 'blue';

  Object.keys(buttons).forEach((name) => {
    const isActive = name === mode;
    buttons[name].style.background = isActive ? 'white' : null;
    buttons[name].style.color = isActive ? 'black' : null;
  });

  if (document.body) {
    document.body.setAttribute('data-theme', mode);
  }
  saveLightMode(mode);
};

function loadLightMode() {
  const lightMode = localStorage.getItem('lightMode') || 'blue';
  /* eslint-disable no-undef */
  switchLightMode(lightMode);
  /* eslint-enable no-undef */
}

function getJSON(url, callback) {
  const xhr = new XMLHttpRequest();
  xhr.open('GET', url, true);
  xhr.responseType = 'json';

  xhr.onload = function () {
    const { status } = xhr;

    if (status === 200) {
      callback(null, xhr.response);
    } else {
      callback(status);
    }
  };

  xhr.onerror = function () {
    callback(new Error('Network error'));
  };

  xhr.send();
}
/* eslint-enable func-names */

function getContributors(owner, repo) {
  getJSON(`https://api.github.com/repos/${owner}/${repo}/contributors`, (err, data) => {
    if (err != null) {
      contributorsLoaded = false;
      console.error(err);
    } else {
      const resp = data;
      let div = document.querySelector('.hyperionwebosContributors');
      if (repo === 'piccap') {
        div = document.querySelector('.piccapContributors');
      }
      const users = resp.map((u) => u.login);
      const avatars = resp.map((a) => a.avatar_url);
      let count = 0;
      let last = document.createElement('ul');
      div.appendChild(last);
      users.forEach((user, pos) => {
        const lielem = document.createElement('li');
        lielem.setAttribute('id', `li${user}`);
        const pelem = document.createElement('p');

        const imgelem = document.createElement('img');
        imgelem.setAttribute('src', avatars[pos]);
        imgelem.setAttribute('alt', user);

        pelem.appendChild(imgelem);
        pelem.appendChild(document.createTextNode(user));
        lielem.appendChild(pelem);

        if (count >= 3) {
          div.appendChild(document.createElement('br'));
          last = document.createElement('ul');
          div.appendChild(last);
          count = 0;
        }
        count += 1;

        last.appendChild(lielem);
      });
    }
  });
}

window.addEventListener('load', () => {
  /* eslint-disable no-undef */
  switchView('service');
  switchLog('piccap');
  loadLightMode();
  /* eslint-enable no-undef */

  const piccapVersion = packageJSON.version;
  document.getElementById('txtPicCapVersion').innerHTML = `v${piccapVersion}`;
});
