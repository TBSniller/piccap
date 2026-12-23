const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const markup = fs.readFileSync(path.join(root, 'frontend/index.html'), 'utf8');
const ui = fs.readFileSync(path.join(root, 'frontend/js/ui.js'), 'utf8')
  .replace(/^import packageJSON from .*;\r?\n/, '');
const servicecalls = fs.readFileSync(path.join(root, 'frontend/js/servicecalls.js'), 'utf8');

// Exercise the real UI and service callbacks with an in-memory Luna service.
// Network contributor lookups and startup timers are excluded from settings tests.
function app() {
  const elements = new Map();
  const requests = [];
  const context = {
    packageJSON: JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')),
    console: { log() {}, error() {} },
    require(name) {
      assert.equal(name, 'core-js/stable');
    },
    XMLHttpRequest: function MockXHR() {
      this.open = () => {};
      this.send = () => {};
    },
    addEventListener() {},
    document: {
      getElementById(id) {
        if (!elements.has(id)) {
          assert.ok(markup.includes(`id="${id}"`), `unknown control ${id}`);
          const select = markup.match(new RegExp(`<select[^>]*id="${id}"[^>]*>([\\s\\S]*?)</select>`));
          const options = select ? Array.from(select[1].matchAll(/<option value="([^"]+)"/g), (match) => ({ value: match[1] })) : [];
          elements.set(id, {
            value: options.length ? options[0].value : '',
            checked: false,
            options,
            textContent: '',
            style: { display: 'none' },
            classList: { add() {}, remove() {} },
            setAttribute() {},
          });
        }
        return elements.get(id);
      },
    },
    webOS: {
      service: {
        request(uri, request) {
          assert.equal(uri, 'luna://org.webosbrew.piccap.service');
          requests.push(request);
        },
      },
    },
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(ui, context, { filename: 'ui.js' });
  vm.runInContext(servicecalls, context, { filename: 'servicecalls.js' });

  return {
    element: context.document.getElementById,
    requests,
    context,
    load(overrides = {}) {
      context.serviceReload();
      const request = requests.pop();
      assert.equal(request.method, 'getSettings');
      request.onSuccess({
        returnValue: true,
        address: '127.0.0.1',
        'unix-socket': false,
        port: 19400,
        priority: 150,
        width: 320,
        height: 180,
        fps: 30,
        quirks: 0,
        ...overrides,
      });
    },
    save() {
      context.serviceSaveSettings();
      const request = requests.pop();
      assert.equal(request.method, 'setSettings');
      return request.parameters;
    },
  };
}

test('loading custom dimensions reveals manual inputs and preserves them on save', () => {
  const page = app();
  page.load({ width: 128, height: 72 });
  assert.equal(page.element('selectSettingsResolution').value, 'manual');
  assert.equal(page.element('manualres').style.display, 'inline');
  const saved = page.save();
  assert.equal(saved.width, 128);
  assert.equal(saved.height, 72);
});

test('matching pixel area does not replace a custom aspect ratio with a preset', () => {
  const page = app();
  page.load({ width: 240, height: 240 }); // Same area as 320x180.
  assert.equal(page.element('selectSettingsResolution').value, 'manual');
  const saved = page.save();
  assert.equal(saved.width, 240);
  assert.equal(saved.height, 240);
});

test('loading a preset after manual settings hides manual fields again', () => {
  const page = app();
  page.load({ width: 128, height: 72 });
  page.load({ width: 256, height: 144 });
  assert.equal(page.element('selectSettingsResolution').value, '256x144');
  assert.equal(page.element('manualres').style.display, 'none');
  const saved = page.save();
  assert.equal(saved.width, 256);
  assert.equal(saved.height, 144);
});

test('each existing capture preset survives a load-save cycle', () => {
  for (const [width, height] of [[320, 180], [256, 144], [192, 108], [128, 78]]) {
    const page = app();
    page.load({ width, height });
    assert.equal(page.element('selectSettingsResolution').value, `${width}x${height}`);
    const saved = page.save();
    assert.equal(saved.width, width);
    assert.equal(saved.height, height);
  }
});

test('custom local socket paths survive settings reload and save', () => {
  const page = app();
  page.load({ address: '/tmp/custom-hyperhdr.sock', 'unix-socket': true });
  assert.equal(page.element('selectSettingsSocket').value, 'manual');
  assert.equal(page.element('manualsocket').style.display, 'inline');
  assert.equal(page.element('txtInputSettingsSocketPath').value, '/tmp/custom-hyperhdr.sock');
  assert.equal(page.element('txtInputSettingsAddress').value, '127.0.0.1');
  const saved = page.save();
  assert.equal(saved.address, '/tmp/custom-hyperhdr.sock');
  assert.equal(saved['unix-socket'], true);
});

test('relative socket paths without a slash survive reload and save', () => {
  const page = app();
  page.load({ address: 'custom.sock', 'unix-socket': true });
  assert.equal(page.element('txtInputSettingsSocketPath').value, 'custom.sock');
  assert.equal(page.save().address, 'custom.sock');
});

test('the HyperHDR socket preset remains selectable', () => {
  const page = app();
  page.load({ address: '/tmp/hyperhdr-domain', 'unix-socket': true });
  assert.equal(page.element('selectSettingsSocket').value, 'hyperhdr');
  assert.equal(page.element('manualsocket').style.display, 'none');
  assert.equal(page.save().address, '/tmp/hyperhdr-domain');
});

test('an unset address loads the local TCP default without throwing', () => {
  const page = app();
  page.load({ address: undefined });
  assert.equal(page.element('txtInputSettingsAddress').value, '127.0.0.1');
  assert.equal(page.save().address, '127.0.0.1');
});

test('loading settings clears stale capture quirks', () => {
  const page = app();
  page.load({ quirks: 0x102 });
  assert.equal(page.element('checkSettingsQUIRK_DILE_VT_NO_FREEZE_CAPTURE').checked, true);
  assert.equal(page.element('checkSettingsQUIRK_VTCAPTURE_FORCE_CAPTURE').checked, true);
  page.load({ quirks: 0 });
  assert.equal(page.element('checkSettingsQUIRK_DILE_VT_NO_FREEZE_CAPTURE').checked, false);
  assert.equal(page.element('checkSettingsQUIRK_VTCAPTURE_FORCE_CAPTURE').checked, false);
  assert.equal(page.save().quirks, 0);
});

// Brings the page to a known service status: a successful save asks for it.
function pageWithStatus(status) {
  const page = app();
  const questions = [];
  page.context.askUser = (title, text, confirm, action) => questions.push({ text, action });
  page.load();
  page.context.serviceSaveSettings();
  page.requests.pop().onSuccess({ returnValue: true });
  const poll = page.requests.filter((request) => request.method === 'status').pop();
  poll.onSuccess({ returnValue: true, elevated: true, captureMode: 'video', histogramSupported: true, histogramUnlocked: false, version: 'test', ...status });
  page.requests.length = 0;
  return { ...page, questions };
}

test('the histogram is only unlocked after the user has agreed', () => {
  const page = pageWithStatus({});
  page.context.chooseMode('auto');
  assert.equal(page.requests.length, 0);
  assert.equal(page.questions.length, 1);

  page.questions[0].action();
  const unlock = page.requests.pop();
  assert.equal(unlock.method, 'setHistogramLock');
  assert.equal(unlock.parameters.unlocked, true);

  unlock.onSuccess({ returnValue: true });
  const save = page.requests.filter((request) => request.method === 'setSettings').pop();
  assert.equal(save.parameters['capture-mode'], 'auto');
});

test('a refused unlock does not change the mode', () => {
  const page = pageWithStatus({});
  page.context.chooseMode('histogram');
  page.questions[0].action();
  page.requests.pop().onFailure({ returnValue: false, errorText: 'read-only' });
  assert.equal(page.requests.filter((request) => request.method === 'setSettings').length, 0);
  assert.equal(page.questions.length, 2);
});

test('an unlocked TV and plain video need no question', () => {
  for (const [mode, status] of [['auto', { histogramUnlocked: true }], ['video', {}]]) {
    const page = pageWithStatus(status);
    page.context.chooseMode(mode);
    assert.equal(page.questions.length, 0);
    assert.equal(page.requests.pop().parameters['capture-mode'], mode);
  }
});

test('the last app can be added to and removed from the histogram apps', () => {
  const add = pageWithStatus({ lastApp: 'joyn', captureMode: 'auto', histogramUnlocked: true });
  add.context.toggleLastApp();
  assert.ok(add.requests.pop().parameters['histogram-apps'].includes('joyn'));

  const remove = pageWithStatus({ lastApp: 'netflix', captureMode: 'auto', histogramUnlocked: true });
  remove.context.toggleLastApp();
  assert.ok(!remove.requests.pop().parameters['histogram-apps'].includes('netflix'));
});

test('impossible values are not sent', () => {
  const page = app();
  page.load();
  page.element('txtInputSettingsPort').value = '70000';
  page.context.serviceSaveSettings();
  assert.equal(page.requests.length, 0);
});

test('every German text has an English one', () => {
  const source = fs.readFileSync(path.join(root, 'frontend/js/i18n.js'), 'utf8');
  const context = { window: {} };
  vm.runInNewContext(`${source}\nwindow.texts = texts;`, context);
  const { en, de } = context.window.texts;
  const inPage = Array.from(markup.matchAll(/data-i18n="([^"]+)"/g), (match) => match[1]);
  for (const key of Object.keys(de)) {
    assert.ok(en[key] || inPage.includes(key), `unused or untranslated: ${key}`);
  }
  for (const key of Object.keys(en).concat(inPage)) {
    assert.ok(de[key], `missing in German: ${key}`);
  }
});
