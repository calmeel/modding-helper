const escapeHtml = value => String(value).replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function renderGderTagLibrary(rules, language = 'ja') {
  const english = language === 'en';
  const t = (ja, en) => english ? en : ja;
  const title = t('GDerタグライブラリー', 'GDer tag library');
  const searchLabel = t('ユーザー名で検索', 'Search by username');
  const tagCell = rule => [...new Set([
    rule.guestOnly.required, rule.guestOnly.optional,
    rule.hostOrGuest.required, rule.hostOrGuest.optional,
  ].flatMap(field => field.text.toLowerCase().split(' ').filter(Boolean)))]
    .map(tag => `<span class="rule-tag">${escapeHtml(tag)}</span>`).join(' ');
  const rows = rules.map(rule => `      <tr data-username="${escapeHtml(rule.username.toLowerCase())}">
        <th scope="row"><a href="https://osu.ppy.sh/users/${rule.userId}" target="_blank" rel="noopener noreferrer">${escapeHtml(rule.username)}</a></th>
        <td>${tagCell(rule)}</td>
      </tr>`).join('\n');
  return `<!DOCTYPE html>
<html lang="${english ? 'en' : 'ja'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link rel="icon" href="images/favicon.ico" type="image/x-icon" />
  <link rel="icon" href="images/favicon.png" sizes="256x256" type="image/png" />
  <title>${title} | Modding Helper</title>
  <style>
    body {
      font-family: sans-serif;
      font-size: 14px;
      line-height: 1.5;
      max-width: 1100px;
      margin: 40px auto;
      padding: 0 20px;
      background: #111;
      color: #eee;
    }
    h1 { color: #9fdcff; border-bottom: 2px solid #333; padding-bottom: 10px; margin-bottom: 30px; }
    h2 { margin-top: 40px; color: #9fdcff; border-bottom: 1px solid #333; padding-bottom: 6px; }
    p { color: #ccc; }
    a { color: #9fdcff; overflow-wrap: anywhere; }
    a:hover { color: #ccecff; }
    a:focus-visible, input:focus-visible { outline: 2px solid #9fdcff; outline-offset: 3px; }
    .section { margin-top: 20px; padding: 14px 16px; background: #181818; border: 1px solid #2a2a2a; border-left: 4px solid #9fdcff; border-radius: 6px; }
    .section p:first-child { margin-top: 0; }
    .section p:last-child { margin-bottom: 0; }
    .notes { margin-top: 30px; padding: 14px 16px; background: #181818; border-left: 4px solid #ffd580; }
    .notes-title { color: #ffd580; font-weight: bold; margin-bottom: 8px; }
    code { font-family: Consolas, monospace; background: #222; padding: 2px 6px; border-radius: 4px; white-space: pre-wrap; overflow-wrap: anywhere; }
    .rule-tag { display: inline-block; padding: 2px 7px; margin: 2px; background: #222; border: 1px solid #333; border-radius: 999px; font-family: Consolas, monospace; white-space: nowrap; }
    .search { margin-top: 24px; }
    input { box-sizing: border-box; width: 100%; max-width: 400px; padding: 10px 12px; border: 1px solid #555; border-radius: 4px; background: #181818; color: #eee; font: inherit; }
    .table-scroll { overflow-x: auto; margin-top: 20px; }
    table { width: 100%; min-width: 520px; border-collapse: collapse; background: #181818; border: 1px solid #2a2a2a; }
    thead th, tbody th { white-space: nowrap; }
    thead th:first-child { width: 24%; }
    tbody th a { text-decoration: none; }
    thead th { background: #202020; color: #9fdcff; border-bottom: 1px solid #333; }
    th, td { padding: 10px 12px; text-align: left; border-bottom: 1px solid #2a2a2a; vertical-align: top; }
    tbody th { font-weight: normal; }
    tbody tr:hover { background: #1d1d1d; }
    [hidden] { display: none !important; }
    @media (max-width: 600px) { body { margin: 24px auto; padding: 0 14px; } h1 { font-size: 24px; } }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <p>${t('Modding Helper の GDerタグチェックで使用する、ユーザーごとのタグ一覧です。登録ユーザー数：', 'Per-user tags used by the GDer tag check in Modding Helper. Registered users: ')}${rules.length}${t('人。', '.')}</p>
  <p>${t('主にTaikoモードで2025~2026年にGD rankedを2つ以上作ったユーザーを対象として、手動で集めたリストです。', 'This manually compiled list mainly covers users who created at least two guest difficulties that became ranked in osu!taiko in 2025–2026.')}</p>
  <p>${t('追加・修正の要望、また他のモードのGDerタグ集めに協力してくださる方は ', 'For additions or corrections, or to help collect GDer tags for other modes, please contact ')}<a href="https://osu.ppy.sh/users/12029122" target="_blank" rel="noopener noreferrer">Vanity8</a>${t(' の osu! PM または discord (id: vanity8) までお願いします。', ' via osu! PM or Discord (id: vanity8).')}</p>
  <h2 id="library-heading">${t('登録ユーザーとタグ', 'Registered users and tags')}</h2>
  <div class="search" id="user-search" hidden>
    <input id="username-search" type="search" placeholder="${searchLabel}" aria-label="${searchLabel}" autocomplete="off" aria-controls="library-table" />
  </div>
  <div class="table-scroll" tabindex="0" role="region" aria-label="${t('GDerタグライブラリーの表（横スクロール可能）', 'GDer tag library table (scroll horizontally)')}">
    <table id="library-table" aria-labelledby="library-heading">
      <thead>
        <tr>
          <th scope="col">${t('ユーザー名', 'Username')}</th>
          <th scope="col">${t('タグ', 'Tags')}</th>
        </tr>
      </thead>
      <tbody>
${rows}
      </tbody>
    </table>
  </div>
  <p id="no-results" role="status" hidden>${t('一致するユーザー名はありません。', 'No matching usernames.')}</p>
  <div class="section">
    <p>${t('タグは小文字で表示しています。追加済みかどうかの判定では大文字・小文字を区別しません。', 'Tags are displayed in lowercase. Presence checks ignore case.')}</p>
    <p>${t('取得したユーザーIDとユーザー名がライブラリーに一致する場合にのみ、表の内容を用いてチェックします。', 'The table is used for checks only when the retrieved user ID and username match the library entry.')}</p>
  </div>
  <h2>${t('未登録・ユーザー名が異なる場合のチェック', 'Checks for unregistered or renamed users')}</h2>
  <div class="section">
    <p>${t('ライブラリーに未登録の場合や登録名と異なる場合も、現在のユーザー名を取得できれば、ゲストのユーザー名を必須タグとして確認します。', 'For users who are unregistered or whose name differs from the library entry, the check still requires a guest’s current username when it is available.')}</p>
    <p>${t('スペースで区切られた部分に記号を含めて1文字だけの部分があれば、ホスト・ゲストともに、名前全体のスペースをアンダーバーに置き換えたタグが必須です。', 'If a space-separated part of a username is a single character, including a symbol, both hosts and guests require the whole name with every space replaced by an underscore.')}<br />
    ${t('例：', 'Examples: ')}<code>-[M o c h a]-</code> → <code>-[m_o_c_h_a]-</code>, <code>- sensei -</code> → <code>-_sensei_-</code>.</p>
    <p>${t('それ以外でスペースを含む名前は、アンダーバーに置き換えたタグが追加可能です。例：', 'For other names containing spaces, the underscored form is optional. Example: ')}<code>Example Name</code> → <code>example_name</code>.</p>
  </div>
  <div class="notes">
    <div class="notes-title">${t('手動確認について', 'Manual verification')}</div>
    ${t('旧ユーザー名などのその他の追加可能なTagは手動確認してください。この一覧はタグの確認を補助するためのものです。', 'Please manually verify other optional tags, including former usernames. This library is an aid for checking tags.')}
  </div>
  <script>
    (() => {
      const input = document.getElementById('username-search');
      const rows = [...document.querySelectorAll('#library-table tbody tr')];
      const empty = document.getElementById('no-results');
      const update = () => {
        const query = input.value.trim().toLowerCase();
        let visible = 0;
        for (const row of rows) {
          row.hidden = !row.dataset.username.includes(query);
          if (!row.hidden) visible++;
        }
        empty.hidden = visible !== 0;
      };
      input.addEventListener('input', update);
      document.getElementById('user-search').hidden = false;
      update();
    })();
  </script>
</body>
</html>
`;
}

module.exports = { renderGderTagLibrary };
