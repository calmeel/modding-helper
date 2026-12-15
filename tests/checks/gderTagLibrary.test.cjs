const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const { renderGderTagLibrary } = require('../../checks/metadata/data/render-gder-tag-library.cjs');
const field = text => ({ text, tags: text.toLowerCase().split(/\s+/) });
const rule = {
  userId: 123, username: 'Example Name', diffNamePrefixes: ["NotPublished's"],
  guestOnly: { required: field('GuestRequired'), optional: field('GuestOptional') },
  hostOrGuest: { required: field('SharedRequired'), optional: field('SharedOptional') },
};

test('library lists profile links and a combined Tags column in lowercase', () => {
  const html = renderGderTagLibrary([rule]);
  assert.match(html, /登録ユーザー数：1人/);
  assert.match(html, /href="https:\/\/osu.ppy.sh\/users\/123"/);
  assert.match(html, />Example Name<\/a>/);
  const cells = [...html.matchAll(/<td>(.*?)<\/td>/g)].map(match => match[1]);
  assert.deepEqual(cells, [['guestrequired', 'guestoptional', 'sharedrequired', 'sharedoptional'].map(tag => `<span class="rule-tag">${tag}</span>`).join(' ')]);
  assert.ok(!html.includes('NotPublished'));
  assert.match(html, /記号を含めて1文字/);
  assert.match(html, /旧ユーザー名/);
});

test('Excel-derived names and tags are escaped as text, including search attributes', () => {
  const hostile = `"><script>alert('XSS')</script>&`;
  const html = renderGderTagLibrary([{ ...rule, username: hostile,
    guestOnly: { required: field(hostile), optional: field('') } }]);
  assert.ok(!html.includes(hostile));
  assert.match(html, /&quot;&gt;&lt;script&gt;alert\(&#39;XSS&#39;\)&lt;\/script&gt;&amp;/);
  assert.match(html, /data-username="&quot;&gt;&lt;script&gt;alert\(&#39;xss&#39;\)&lt;\/script&gt;&amp;"/);
  assert.ok(!html.includes('—'));
  assert.equal((html.match(/<script>/g) || []).length, 1);
});

test('search filters usernames case-insensitively and handles empty and cleared results', () => {
  const html = renderGderTagLibrary([rule]);
  const rows = ['example name', 'other'].map(username => ({ dataset: { username }, hidden: false }));
  const elements = {
    'username-search': { value: '', addEventListener(event, fn) { assert.equal(event, 'input'); this.input = fn; } },
    'no-results': {}, 'user-search': { hidden: true },
  };
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
    document: { getElementById: id => elements[id], querySelectorAll: () => rows },
  });
  const input = elements['username-search'];
  assert.equal(elements['user-search'].hidden, false);
  input.value = ' EXAMPLE '; input.input();
  assert.deepEqual(rows.map(row => row.hidden), [false, true]);
  input.value = 'missing'; input.input();
  assert.equal(elements['no-results'].hidden, false);
  assert.ok(rows.every(row => row.hidden));
  input.value = ''; input.input();
  assert.equal(elements['no-results'].hidden, true);
  assert.ok(rows.every(row => !row.hidden));
});

test('English page translates UI and both languages use space-separated chips without counts or captions', () => {
  const data = [{ ...rule, guestOnly: { required: field('First  SECOND First'), optional: field('') } }];
  for (const language of ['ja', 'en']) {
    const html = renderGderTagLibrary(data, language);
    assert.match(html, /<span class="rule-tag">first<\/span> <span class="rule-tag">second<\/span>/);
    assert.equal((html.match(/>first<\/span>/g) || []).length, 1);
    assert.ok(!html.includes('search-count'));
    assert.ok(!html.includes('<caption>'));
  }
  const english = renderGderTagLibrary(data, 'en');
  assert.match(english, /<html lang="en">/);
  assert.match(english, /placeholder="Search by username"/);
  assert.match(english, /<th scope="col">Tags<\/th>/);
  assert.match(english, /Manual verification/);
  assert.ok(!english.includes('href="gderTagLibrary.html"'));
  const japanese = renderGderTagLibrary(data);
  assert.match(japanese, /placeholder="ユーザー名で検索"/);
  assert.ok(!japanese.includes('href="gderTagLibrary.en.html"'));
});

test('blank tag rows stay blank and explanations follow the table in both languages', () => {
  const blank = { required: field(''), optional: field('') };
  for (const language of ['ja', 'en']) {
    const html = renderGderTagLibrary([{ ...rule, guestOnly: blank, hostOrGuest: blank }], language);
    assert.match(html, /<td><\/td>/);
    assert.ok(html.indexOf('</table>') < html.indexOf('<div class="section">'));
    assert.match(html, /<br \/>\s+(?:例：|Examples: )<code>/);
    assert.ok(!html.includes('tagChecklist'));
    assert.ok(!html.includes('Automatic checks are deferred'));
    assert.ok(!html.includes('自動判定を保留'));
  }
});
