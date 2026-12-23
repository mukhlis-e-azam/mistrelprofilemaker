'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const javascript = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
const idSet = new Set(ids);

assert.strictEqual(idSet.size, ids.length, 'HTML contains duplicate IDs');
assert.strictEqual(
  (css.match(/{/g) || []).length,
  (css.match(/}/g) || []).length,
  'CSS braces are unbalanced'
);

const javascriptIds = [...javascript.matchAll(/byId\('([^']+)'\)/g)].map((match) => match[1]);
for (const id of javascriptIds) {
  assert(idSet.has(id), `JavaScript references missing HTML ID: ${id}`);
}

const symbols = new Set([...html.matchAll(/<symbol id="([^"]+)"/g)].map((match) => match[1]));
const iconNames = new Set();
for (const match of javascript.matchAll(/icon\('([^']+)'\)/g)) iconNames.add(match[1]);
for (const match of javascript.matchAll(/detailInfoItem\('([^']+)'/g)) iconNames.add(match[1]);
for (const name of iconNames) {
  assert(symbols.has(`icon-${name}`), `Missing SVG symbol: icon-${name}`);
}

const between = (start, end) => javascript.slice(javascript.indexOf(start), javascript.indexOf(end));
const { safeImage } = new Function(`${between('  function safeImage', '  function validDateString')}; return { safeImage };`)();
const { validDateString, calculateAge, formatAgeLong } = new Function(
  `${between('  function validDateString', '  function formatDate')}; return { validDateString, calculateAge, formatAgeLong };`
)();

assert.strictEqual(safeImage('data:image/png;base64,abc123'), 'data:image/png;base64,abc123');
assert.strictEqual(safeImage('data:image/png;base64," onerror="x'), '');
assert.strictEqual(safeImage('javascript:alert(1)'), '');
assert.strictEqual(validDateString('2024-02-29'), true);
assert.strictEqual(validDateString('2023-02-29'), false);
assert.strictEqual(calculateAge('2999-01-01'), null);
assert(calculateAge('2000-01-01').years > 0);
assert.strictEqual(formatAgeLong({ years: 0, months: 1, days: 0 }), '1 month');
assert.strictEqual(formatAgeLong({ years: 1, months: 0, days: 0 }), '1 year');
assert.strictEqual(formatAgeLong({ years: 0, months: 0, days: 0 }), '0 days');

const RealDate = global.Date;
try {
  global.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length > 0 ? args : ['2025-06-15T12:00:00']));
    }
  };
  assert.deepStrictEqual(calculateAge('2000-06-15'), { years: 25, months: 0, days: 0 });
} finally {
  global.Date = RealDate;
}

class FakeClassList {
  add() {}
  remove() {}
}

class FakeElement {
  constructor(id) {
    this.id = id;
    this.dataset = {};
    this.style = {};
    this.classList = new FakeClassList();
    this.value = '';
  }

  addEventListener() {}
  setAttribute() {}
  querySelector() { return null; }
  focus() {}
}

const elements = Object.fromEntries(ids.map((id) => [id, new FakeElement(id)]));
global.document = {
  getElementById: (id) => elements[id] || null,
  documentElement: new FakeElement('html'),
  body: new FakeElement('body'),
  querySelectorAll: () => [],
  querySelector: () => null,
  addEventListener: () => {}
};
global.localStorage = { getItem: () => null, setItem: () => {} };
global.window = { setTimeout: () => {} };

require(path.join(root, 'app.js'));
assert.strictEqual(elements.statTotal.textContent, 0);
assert.strictEqual(elements.statCategories.textContent, 3);

console.log(`Smoke test passed: ${ids.length} elements, ${javascriptIds.length} JS ID references, and ${iconNames.size} icons checked.`);
