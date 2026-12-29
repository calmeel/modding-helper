// Ignore layout-only table containers when checking formatter text and colours.
// Track nested spans so warning/status markup remains intact.
function unwrapTextTables(html) {
  const tables = [];
  return html.replace(/<\/?span\b[^>]*>/g, tag => {
    if (tag.startsWith("</")) return tables.pop() ? "" : tag;
    const table = /\bclass="text-table"/.test(tag);
    tables.push(table);
    return table ? "" : tag;
  });
}

module.exports = { unwrapTextTables };
