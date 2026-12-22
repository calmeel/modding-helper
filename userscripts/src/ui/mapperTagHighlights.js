// Add categories here; phrases match adjacent tag links, ignoring case.
// hoverColor is optional and defaults to color. Proper names stay the same in both languages.
const MAPPER_TAG_CATEGORIES = [
  {
    id: "fa",
    tags: ["featured artist", "fa"],
    title: { ja: "Featured Artist", en: "Featured Artist" },
    color: "hsl(var(--hsl-blue-2))",
    hoverColor: "hsl(var(--hsl-blue-1))",
  },
  {
    id: "guild",
    tags: ["mappers'", "mappers", "mapper's", "guild", "mg", "mpg"],
    title: { ja: "Mappers' Guild", en: "Mappers' Guild" },
    color: "#ff5e37", // Mappers' Guild site's --guild accent colour.
    hoverColor: "#ff947a",
  },
  {
    id: "genre",
    tags: [
      "video", "game", "anime", "rock", "pop", "novelty", "hip hop",
      "electronic", "metal", "classical", "folk", "jazz",
    ],
    title: { ja: "ジャンル", en: "Genre" },
    color: "hsl(var(--hsl-green-2))",
    hoverColor: "hsl(var(--hsl-green-1))",
  },
  {
    id: "language",
    tags: [
      "english", "japanese", "chinese", "instrumental", "korean", "french",
      "german", "swedish", "spanish", "italian", "russian", "polish",
      "conlang", "hindi", "arabic", "portuguese", "turkish", "vietnamese",
      "persian", "indonesian", "ukrainian", "romanian", "dutch", "thai",
      "greek", "somali", "malay", "hungarian", "czech", "norwegian",
      "finnish", "danish", "latvian", "lithuanian", "estonian", "punjabi", "bengali",
    ],
    title: { ja: "言語", en: "Language" },
    color: "#fff2cc",
    hoverColor: "#fff9e6",
  },
];

// Tags and roles come from the current mapset's GDer check, including fallback candidates.
const GDER_TAG_HIGHLIGHT = {
  id: "gder",
  color: "hsl(var(--hsl-pink-2))",
  hoverColor: "hsl(var(--hsl-pink-1))",
  titles: {
    host: { ja: "ホストのユーザー名", en: "Host username" },
    guest: { ja: "ゲストのユーザー名", en: "Guest username" },
  },
};

function getGderTagRoles(report) {
  const rolesByTag = new Map();
  for (const result of report?.results || []) {
    if (!GDER_TAG_HIGHLIGHT.titles[result.role]) continue;
    for (const field of [...result.fields.required, ...result.fields.optional]) {
      for (const tag of field.tags) {
        const token = tag.toLowerCase();
        if (!rolesByTag.has(token)) rolesByTag.set(token, new Set());
        rolesByTag.get(token).add(result.role);
      }
    }
  }
  return rolesByTag;
}

function matchMapperTagCategories(words, categories = MAPPER_TAG_CATEGORIES) {
  const normalized = words.map(word => word.trim().toLowerCase());
  const phrases = categories.flatMap(category => category.tags.map(tag => ({
    category, words: tag.toLowerCase().trim().split(/\s+/u),
  }))).sort((a, b) => b.words.length - a.words.length);
  const matches = words.map(() => null);
  // Prefer the longest phrase; definition order resolves equal-length matches.
  for (let index = 0; index < words.length;) {
    const match = phrases.find(phrase => phrase.words.every((word, offset) => normalized[index + offset] === word));
    if (!match) { index++; continue; }
    matches.fill(match.category, index, index + match.words.length);
    index += match.words.length;
  }
  return matches;
}

function installMapperTagHighlightStyles() {
  if (document.getElementById("modding-helper-mapper-tag-style")) return;
  const style = document.createElement("style");
  style.id = "modding-helper-mapper-tag-style";
  style.textContent = [...MAPPER_TAG_CATEGORIES, GDER_TAG_HIGHLIGHT].map(category => {
    const selector = `.beatmapset-info__row a.beatmapset-info__link.mh-${category.id}-tag`;
    return `${selector} { color:${category.color}; }
      ${selector}:hover, ${selector}:focus { color:${category.hoverColor || category.color}; }`;
  }).join("\n");
  document.head.append(style);
}

const highlightedMapperTagLinks = new Map();

function clearMapperTagHighlight(link, { previousTitle, className, title }) {
  link.classList.remove(className);
  if (link.getAttribute("title") === title) {
    if (previousTitle === null) link.removeAttribute("title");
    else link.setAttribute("title", previousTitle);
  }
  highlightedMapperTagLinks.delete(link);
}

function mountMapperTagHighlights(heading, gderReport = null) {
  // Keep the original links and search destinations intact.
  const links = heading ? [...heading.parentElement.querySelectorAll("a.beatmapset-info__link")] : [];
  const categories = matchMapperTagCategories(links.map(link => link.textContent));
  const rolesByTag = getGderTagRoles(gderReport);
  const matches = new Map();
  links.forEach((link, index) => {
    const category = categories[index];
    const roles = rolesByTag.get(link.textContent.trim().toLowerCase());
    const titles = ["host", "guest"].filter(role => roles?.has(role)).map(role => {
      const title = GDER_TAG_HIGHLIGHT.titles[role];
      return label(title.ja, title.en);
    });
    if (category) titles.push(label(category.title.ja, category.title.en));
    if (titles.length) matches.set(link, {
      className: `mh-${roles ? GDER_TAG_HIGHLIGHT.id : category.id}-tag`, title: titles.join("\n"),
    });
  });
  for (const [link, state] of highlightedMapperTagLinks) {
    if (matches.get(link)?.className !== state.className) clearMapperTagHighlight(link, state);
  }
  for (const [link, { className, title }] of matches) {
    if (!highlightedMapperTagLinks.has(link)) {
      highlightedMapperTagLinks.set(link, { previousTitle: link.getAttribute("title"), className, title });
    }
    highlightedMapperTagLinks.get(link).title = title;
    link.classList.add(className);
    if (link.getAttribute("title") !== title) link.setAttribute("title", title);
  }
  if (matches.size) installMapperTagHighlightStyles();
}
