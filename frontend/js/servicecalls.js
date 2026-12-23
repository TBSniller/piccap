require('core-js/stable');

const SERVICE = 'luna://org.webosbrew.piccap.service';
const HBCHANNEL = 'luna://org.webosbrew.hbchannel.service';
const UNLOCK_FILE = '/var/luna/preferences/vt_devmode';
const REQUEST_TIMEOUT = 10000;
const POLL_INTERVAL = 2000;
const LOG_LINES = 300;

const availableQuirks = {
  // DILE_VT
  QUIRK_DILE_VT_CREATE_EX: 0x1,
  QUIRK_DILE_VT_NO_FREEZE_CAPTURE: 0x2,
  QUIRK_DILE_VT_DUMP_LOCATION_2: 0x4,
  // vtCapture
  QUIRK_VTCAPTURE_FORCE_CAPTURE: 0x100,
};

// Apps with protected video. Others can be added on the home page.
const knownApps = {
  netflix: 'Netflix',
  amazon: 'Prime Video',
  'com.disney.disneyplus-prod': 'Disney+',
  'com.apple.appletv': 'Apple TV',
  'com.pplus.webapp.prod-intl': 'Paramount+',
  'de.sky.skyonline': 'WOW',
  'com.netrtl.tvnow': 'RTL+',
  ui30: 'Rakuten TV',
  'com.lgtvod.app': 'LG Movies & TV',
};
const defaultApps = Object.keys(knownApps);

let status = null; // last answer of the service, null while it does not answer
let settings = null; // last loaded settings
let histogramApps = defaultApps.slice();
let failedPolls = 0;
let rootState = ''; // '', 'trying' or 'failed'
let logLines = [];

function byId(id) {
  return document.getElementById(id);
}

function tr(key, values) {
  return window.translate ? window.translate(key, values) : key;
}

function setText(id, text) {
  const elem = byId(id);
  if (elem.textContent !== text) {
    elem.textContent = text;
  }
}

function logIt(message) {
  console.log(message);
  logLines.push(`${new Date().toTimeString().slice(0, 8)} ${message}`);
  logLines = logLines.slice(-LOG_LINES);
  byId('textareaConsoleLog').value = logLines.join('\n');
}

function info(text) {
  setText('txtInfoState', text);
}

// One Luna request. Exactly one of the callbacks is called, also if the TV never answers.
function call(uri, method, parameters, onSuccess, onFailure) {
  let timer = null;
  let done = false;
  const finish = (ok, result) => {
    if (done) {
      return;
    }
    done = true;
    if (timer !== null) {
      window.clearTimeout(timer);
    }
    if (ok && result && result.returnValue === true) {
      onSuccess(result);
      return;
    }
    logIt(`${method} failed: ${JSON.stringify(result)}`);
    if (onFailure) {
      onFailure(result || {});
    }
  };
  if (window.setTimeout) {
    timer = window.setTimeout(() => finish(false, { errorText: 'no answer' }), REQUEST_TIMEOUT);
  }
  try {
    window.webOS.service.request(uri, {
      method,
      parameters: parameters || {},
      onSuccess: (result) => finish(true, result),
      onFailure: (result) => finish(false, result),
    });
  } catch (err) {
    finish(false, { errorText: String(err) });
  }
}

function exec(command, onSuccess, onFailure) {
  logIt(`Homebrew Channel: ${command}`);
  call(HBCHANNEL, 'exec', { command }, onSuccess, onFailure);
}

/* ---- Status ---- */

function heroState() {
  if (status === null) {
    return failedPolls < 3
      ? ['wait', 'state_connecting', '']
      : ['error', 'state_no_service', 'state_no_service_text'];
  }
  if (!status.elevated) {
    return ['warn', 'state_no_root', rootState === 'failed' ? 'state_root_failed' : 'state_rooting'];
  }
  if (!status.isRunning) {
    if (status.paused) {
      return ['wait', 'state_paused', 'state_paused_text'];
    }
    return ['wait', 'state_stopped', settings && !settings.address ? 'state_no_address' : 'state_stopped_text'];
  }
  if (!status.connected) {
    return ['warn', 'state_no_receiver', 'state_no_receiver_text'];
  }
  if (!status.videoRunning && !status.uiRunning) {
    return ['warn', 'state_no_picture', 'state_no_picture_text'];
  }
  return ['on', 'state_running', 'state_running_text'];
}

function modeHint() {
  if (status === null || !status.captureMode) {
    return '';
  }
  if (!status.histogramSupported) {
    return 'hint_unsupported';
  }
  if (status.captureMode !== 'video' && !status.histogramUnlocked) {
    return 'hint_locked';
  }
  return status.videoFailed ? 'hint_failed' : '';
}

function showStatus() {
  const [state, title, text] = heroState();
  const known = status !== null;
  const running = known && status.isRunning;
  byId('hero').setAttribute('data-state', state);
  setText('txtServiceStatus', tr(title));
  setText('txtServiceDetail', text ? tr(text) : '');
  setText('btnServiceToggle', tr(running || (known && status.paused) ? 'stop' : 'start'));
  byId('btnServiceToggle').disabled = !known || !status.elevated;

  [['auto', 'btnModeAuto'], ['video', 'btnModeVideo'], ['histogram', 'btnModeHistogram']].forEach(([mode, id]) => {
    byId(id).classList[known && status.captureMode === mode ? 'add' : 'remove']('selected');
    byId(id).disabled = !known || (mode !== 'video' && !status.histogramSupported);
  });
  const hint = modeHint();
  setText('txtModeHint', hint ? tr(hint) : '');

  setText('txtInfoReceiver', tr(running && status.connected ? 'connected' : 'disconnected'));
  let source = '–';
  if (running) {
    source = tr(status.source === 'histogram' ? 'source_histogram' : 'source_video');
    source += status.videoRunning ? '' : ` (${tr('waiting')})`;
  }
  setText('txtInfoVideo', source);
  setText('txtInfoUI', tr(running && status.uiRunning ? 'active' : 'off'));
  setText('txtInfoFPS', running ? Number(status.framerate || 0).toFixed(1) : '–');
  setText('txtServiceVersion', known ? status.version : '–');

  const app = known ? status.lastApp : '';
  const offerApp = Boolean(app && status.captureMode === 'auto' && settings);
  byId('rowLastApp').style.display = offerApp ? 'flex' : 'none';
  if (offerApp) {
    setText('txtLastApp', tr('last_app', { app: knownApps[app] || app }));
    setText('btnLastApp', tr(settings['histogram-apps'].indexOf(app) >= 0 ? 'last_app_remove' : 'last_app_add'));
  }

  const supported = known && status.histogramSupported;
  let lockText = 'lock_state_none';
  if (supported) {
    lockText = status.histogramUnlocked ? 'lock_state_on' : 'lock_state_off';
  }
  setText('txtHistogramLock', tr(lockText, { file: UNLOCK_FILE }));
  setText('btnHistogramLock', tr(known && status.histogramUnlocked ? 'lock_button_on' : 'lock_button_off'));
  byId('btnHistogramLock').disabled = !supported;
}

function getStatus(done) {
  call(SERVICE, 'status', {}, (result) => {
    status = result;
    failedPolls = 0;
    showStatus();
    if (done) done();
  }, () => {
    failedPolls += 1;
    status = null;
    showStatus();
    if (done) done();
  });
}

/* ---- Settings ---- */

function setDirty(dirty) {
  setText('txtDirty', dirty ? tr('dirty') : '');
}

function showApps() {
  const list = byId('listHistogramApps');
  if (!list.appendChild || !document.createElement) {
    return;
  }
  while (list.firstChild) {
    list.removeChild(list.firstChild);
  }
  const custom = histogramApps.filter((app) => !knownApps[app]);
  defaultApps.concat(custom).forEach((app) => {
    const label = document.createElement('label');
    label.className = 'check';
    const name = document.createElement('span');
    name.textContent = knownApps[app] || app;
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = histogramApps.indexOf(app) >= 0;
    box.addEventListener('change', () => {
      histogramApps = histogramApps.filter((other) => other !== app);
      if (box.checked) {
        histogramApps.push(app);
      }
    });
    label.appendChild(name);
    label.appendChild(box);
    list.appendChild(label);
  });
}

function showSettings(result) {
  settings = result;
  settings['histogram-apps'] = result['histogram-apps'] || defaultApps.slice();
  histogramApps = settings['histogram-apps'].slice();
  showApps();

  byId('selectSettingsVideoBackend').value = result.novideo === true ? 'disabled' : result.backend || 'auto';
  byId('selectSettingsGraphicalBackend').value = result.nogui === true ? 'disabled' : result.uibackend || 'auto';

  byId('checkSettingsLocalSocket').checked = result['unix-socket'] === true;
  window.socketCheckChanged(byId('checkSettingsLocalSocket'));
  if (result['unix-socket'] && result.address) {
    const preset = result.address === '/tmp/hyperhdr-domain';
    byId('selectSettingsSocket').value = preset ? 'hyperhdr' : 'manual';
    byId('txtInputSettingsSocketPath').value = preset ? '' : result.address;
    byId('txtInputSettingsAddress').value = '127.0.0.1';
    window.socketSelectChanged(byId('selectSettingsSocket'));
  } else {
    byId('txtInputSettingsAddress').value = result.address || '127.0.0.1';
  }
  byId('txtInputSettingsPort').value = result.port;
  byId('txtInputSettingsPriority').value = result.priority;
  byId('txtInputSettingsFPS').value = result.fps;

  // Match both dimensions so equal-area images retain their aspect ratio.
  const resolutionSelect = byId('selectSettingsResolution');
  const resolution = `${result.width}x${result.height}`;
  const isPreset = Array.prototype.some.call(
    resolutionSelect.options,
    (option) => option.value === resolution,
  );
  resolutionSelect.value = isPreset ? resolution : 'manual';
  byId('txtInputSettingsWidth').value = result.width;
  byId('txtInputSettingsHeight').value = result.height;
  window.resolutionChanged(resolutionSelect);

  Object.keys(availableQuirks).forEach((quirk) => {
    byId(`checkSettings${quirk}`).checked = (result.quirks & availableQuirks[quirk]) !== 0;
  });

  byId('checkSettingsVSync').checked = result.vsync === true;
  byId('checkSettingsAutostart').checked = result.autostart === true;
  byId('checkSettingsNoHDR').checked = result.nohdr === true;
  byId('checkSettingsNoPowerstate').checked = result.nopowerstate === true;
  byId('checkSettingsNV12').checked = result.nv12 === true;
  byId('checkSettingsNotify').checked = result.notify !== false;

  const gain = result['histogram-gain'] || 3;
  byId('selectSettingsGain').value = ['1', '2', '3', '5'].filter((step) => Number(step) >= gain)[0] || '5';
  setDirty(false);
}

function getSettings() {
  call(SERVICE, 'getSettings', {}, showSettings, () => info(tr('load_failed')));
}

// Sends a part of the settings; the service keeps the others.
function saveSettings(config, done) {
  info(tr('saving'));
  call(SERVICE, 'setSettings', config, () => {
    info(tr('saved'));
    getSettings();
    getStatus();
    if (done) done();
  }, () => info(tr('save_failed')));
}

function readNumber(id, label, min, max) {
  const text = String(byId(id).value).trim();
  const value = Number(text);
  if (!/^\d+$/.test(text) || value < min || value > max) {
    throw new Error(tr('invalid', { field: `${tr(label)} (${min}–${max})` }));
  }
  return value;
}

function readAddress() {
  let address = byId('txtInputSettingsAddress').value;
  let label = 'address';
  if (byId('checkSettingsLocalSocket').checked === true) {
    const manual = byId('selectSettingsSocket').value === 'manual';
    address = manual ? byId('txtInputSettingsSocketPath').value : '/tmp/hyperhdr-domain';
    label = 'socket_path';
  }
  address = String(address).trim();
  if (address === '') {
    throw new Error(tr('invalid', { field: tr(label) }));
  }
  return address;
}

function readSettings() {
  let quirks = 0;
  Object.keys(availableQuirks).forEach((quirk) => {
    if (byId(`checkSettings${quirk}`).checked === true) {
      quirks |= availableQuirks[quirk];
    }
  });

  const resolution = byId('selectSettingsResolution').value;
  const size = resolution === 'manual'
    ? [readNumber('txtInputSettingsWidth', 'width', 16, 1920), readNumber('txtInputSettingsHeight', 'height', 16, 1080)]
    : resolution.split('x').map(Number);

  const video = byId('selectSettingsVideoBackend').value;
  const menus = byId('selectSettingsGraphicalBackend').value;
  return {
    backend: video === 'disabled' ? 'auto' : video,
    uibackend: menus === 'disabled' ? 'auto' : menus,
    novideo: video === 'disabled',
    nogui: menus === 'disabled',

    'unix-socket': byId('checkSettingsLocalSocket').checked === true,
    address: readAddress(),
    port: readNumber('txtInputSettingsPort', 'port', 1, 65535),
    priority: readNumber('txtInputSettingsPriority', 'priority', 0, 254),

    fps: readNumber('txtInputSettingsFPS', 'max_fps', 0, 120),
    width: size[0],
    height: size[1],
    quirks,

    vsync: byId('checkSettingsVSync').checked,
    autostart: byId('checkSettingsAutostart').checked,
    nohdr: byId('checkSettingsNoHDR').checked,
    nopowerstate: byId('checkSettingsNoPowerstate').checked,
    nv12: byId('checkSettingsNV12').checked,

    'histogram-apps': histogramApps,
    'histogram-gain': Number(byId('selectSettingsGain').value),
    notify: byId('checkSettingsNotify').checked,
    language: window.currentLanguage ? window.currentLanguage() : 'en',
  };
}

window.serviceReload = getSettings;

window.serviceSaveSettings = () => {
  let config;
  try {
    config = readSettings();
  } catch (err) {
    setText('txtDirty', err.message);
    return;
  }
  logIt(`Settings: ${JSON.stringify(config)}`);
  saveSettings(config);
};

window.serviceResetSettings = () => {
  window.askUser(tr('reset_title'), tr('reset_text'), tr('reset'), () => saveSettings({
    backend: 'auto',
    uibackend: 'auto',
    novideo: false,
    nogui: false,

    'unix-socket': false,
    address: '',
    port: 19400,
    priority: 150,

    fps: 30,
    width: 320,
    height: 180,
    quirks: 0,

    vsync: true,
    autostart: false,
    nv12: false,
    nohdr: false,
    nopowerstate: false,

    'capture-mode': 'video',
    'histogram-apps': defaultApps,
    'histogram-gain': 3,
    notify: true,
  }));
};

/* ---- Picture source ---- */

function setHistogramLock(unlocked, done) {
  call(SERVICE, 'setHistogramLock', { unlocked }, () => {
    getStatus();
    if (done) done();
  }, (result) => {
    window.askUser(tr('unlock_title'), tr('unlock_failed', { error: result.errorText || result.errorCode }), 'OK', null);
    getStatus();
  });
}

function askToUnlock(done) {
  window.askUser(
    tr('unlock_title'),
    tr('unlock_text', { file: UNLOCK_FILE }),
    tr('unlock_confirm'),
    () => setHistogramLock(true, done),
  );
}

window.chooseMode = (mode) => {
  if (status === null) {
    return;
  }
  const apply = () => saveSettings({
    'capture-mode': mode,
    language: window.currentLanguage ? window.currentLanguage() : 'en',
  });
  if (mode === 'video' || status.histogramUnlocked) {
    apply();
  } else {
    askToUnlock(apply);
  }
};

window.toggleHistogramLock = () => {
  if (status === null) {
    return;
  }
  if (!status.histogramUnlocked) {
    askToUnlock();
    return;
  }
  window.askUser(
    tr('lock_title_dialog'),
    tr('lock_text', { file: UNLOCK_FILE }),
    tr('lock_confirm'),
    () => setHistogramLock(false),
  );
};

window.toggleLastApp = () => {
  const app = status && status.lastApp;
  if (!app || !settings) {
    return;
  }
  const apps = settings['histogram-apps'];
  saveSettings({
    'histogram-apps': apps.indexOf(app) >= 0 ? apps.filter((other) => other !== app) : apps.concat(app),
  });
};

/* ---- Service ---- */

window.serviceToggle = () => {
  if (status === null) {
    return;
  }
  const stop = status.isRunning || status.paused;
  call(SERVICE, stop ? 'stop' : 'start', {}, () => {
    info('');
    getStatus();
  }, () => {
    info(tr('command_failed'));
    getStatus();
  });
};

window.restartHyperion = () => {
  status = null;
  showStatus();
  // Luna starts the service again with the next status request.
  exec('kill $(pidof hyperion-webos); sleep 2; kill -9 $(pidof hyperion-webos); true', () => getStatus(), () => getStatus());
};

function makeServiceRoot() {
  rootState = 'trying';
  const elevate = '/media/developer/apps/usr/palm/services/org.webosbrew.hbchannel.service/elevate-service';
  exec(`${elevate} org.webosbrew.piccap; ${elevate} org.webosbrew.piccap.service`, () => {
    exec('kill -9 $(pidof hyperion-webos); true', () => {}, () => {});
  }, () => {
    rootState = 'failed';
    showStatus();
  });
}

window.tvReboot = () => {
  window.askUser(tr('reboot_title'), tr('reboot_text'), tr('reboot'), () => {
    call(HBCHANNEL, 'reboot', {}, () => {}, () => info(tr('command_failed')));
  });
};

/* ---- Logs ---- */

window.reloadHyperionLog = () => {
  window.switchLog('hyperion');
  exec('grep hyperion-webos /var/log/messages | tail -n200', (result) => {
    const area = byId('textareaHyperionLog');
    area.value = result.stdoutString || tr('log_empty');
    area.scrollTop = area.scrollHeight;
  }, () => info(tr('command_failed')));
};

window.startStopLogging = () => {
  exec(
    '/media/developer/apps/usr/palm/services/org.webosbrew.piccap.service/setuplegacylogging.sh',
    () => info('OK'),
    () => info(tr('command_failed')),
  );
};

window.refreshTexts = () => {
  info('');
  showStatus();
};

// The next poll starts only after the last one has been answered, and not in the background.
function poll() {
  const again = () => window.setTimeout(poll, POLL_INTERVAL);
  if (document.hidden || document.webkitHidden) {
    again();
    return;
  }
  getStatus(() => {
    if (status !== null && !status.elevated && rootState === '') {
      makeServiceRoot();
    }
    if (status !== null && status.elevated && settings === null) {
      getSettings();
    }
    again();
  });
}

window.addEventListener('load', () => {
  logIt('PicCap started');
  ['change', 'input'].forEach((type) => byId('settings').addEventListener(type, (event) => {
    if (['selectTheme', 'selectLanguage'].indexOf(event.target.id) < 0) {
      setDirty(true);
    }
  }));
  showStatus();
  poll();
});
