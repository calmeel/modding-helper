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
    tags: ["video", "game", "anime", "rock", "pop", "novelty", "hip hop", "electronic", "metal", "classical", "folk", "jazz"],
    title: { ja: "ジャンル", en: "Genre" },
    color: "hsl(var(--hsl-green-2))",
    hoverColor: "hsl(var(--hsl-green-1))",
  },
  {
    id: "music-genre",
    tags: [
      // ambient related
      "ambient", "drone", "ambient techno", "ambient house", "chillout", "chill out", "chill-out",

      // ballade
      "ballad", "ballade",

      // breakcore related
      "breakcore", "breakbeats", "lolicore", "drenchcore", "amen break", "jungle", "raggacore",

      // chiptune related
      "8-bit", "chiptune", "chipbreak", "bitpop",

      // drum and bass subgenres
      "drum'n'bass", "dnb", "d&b", "d'n'b", "drum and bass", "drum & bass", "drum n bass", "drum & and bass", "drum and & bass",
      "artcore", "drumstep", "drumfunk", "darkstep", "liquid funk", "liquidfunk", "neurofunk",

      // dubstep subgenres
      "dubstep", "dubcore", "200step", "brostep", "chillstep", "riddim", "colour bass", "color bass",

      // edm subgenres
      "edm", "electronic dance music", "jersey club", "skweee", "jungle terror",

      // euro
      "eurobeat", "eurodance", "eurotrance", "eurodisco",

      // folk
      "jodeln", "celt", "celtic", "ethnic", "gypsy", "gypsy jazz", "gypsycore",

      // future bass / future core related
      "future bass", "kawaii future bass", "future core", "j-future core",

      // funkot related
      "funkot", "funky kota", "hardfunk", "house kota", "indonesian house", "indonesian hardcore",

      // full flavor related
      "full flavor", "fullflavor", "medley",

      // footwork
      "footwork", "juke", "footwork/juke", "juke/footwork",

      // hardcore subgenres
      "hardcore", "happy hardcore", "uk hardcore", "progressive hardcore", "digital hardcore", "gothic hardcore", "mainstream hardcore", "doomcore", "acidcore",
      "frenchcore", "gabba", "gabber", "nustyle gabba", "nustyle gabber",
      "uptempo", "ragtimecore", "powerstomp",
      "hard renaissance", "hardrenaissance", "renaissance hardcore",

      // hardstyle subgenres
      "hardstyle", "rawstyle", "jumpstyle", "reverse bass", "reversebass",

      // hexD related
      "hexd", "sextrance",

      // hiphop subgenres
      "hip-hop", "hiphop", "lofi", "lo-fi", "lo-fihip-hop", "lofihiphop", "chillhop", "chill hop", "chill-hop",
      "trip hop", "rap", "trap", "hybrid trap", "horrorcore",

      // house subgenres
      "house", "acid house", "	bass house", "deep house", "tropical house", "electro house", "complextro", "future house", 
      "progressive house", "tech house", "bigroom house", "big room house",
      "future rave", "hardbass", "donk",

      // hyperflip related
      "dariacore", "hyperflip", "hyperflip inspired", "hyperpop", "hyper pop", "plunderphonics", "mashcore", "mashup", "bootleg", "remix",

      // idm / glitch related
      "idm", "intelligent dance music", "electronica", "glitch", "glitch hop", "glitch pop",

      // instruments / orchestral styles
      "orchestral", "symphonic", "piano", "guitar", "violin",

      // j-core
      "j-core", "jcore",

      // metal subgenres
      "death metal", "power metal", "folk metal", "symphonic metal", "progressive metal", "heavy metal", "nu metal",

      // moombahton subgenres
      "moombahton", "moombahcore", "moombahsoul", "moombahtrap", "moombahstep",

      // novelty
      "音mad", "音窓", "oto mad", "otomad", "oto-mad",

      // nerdcore subgenres
      "nerdcore", "nerdcore techno",

      // nrg subgenres
      "nrg", "hard nrg", "hi-nrg", "nu-nrg",

      // otogecore
      "otogecore", "音ゲーコア",

      // pop
      "j-pop", "jpop", "k-pop", "kpop",
      "synthpop", "electropop",

      // psytrance / psy-related styles
      "psytrance", "psychedelic trance", "full on", "fullon", "full-on", "hi-tech", "hitech", "hi-tech full on", "hi-tech fullon", "hi-tech full-on", "techcore",
      "psystyle", "hardpsy",

      // phonk related
      "phonk", "drift phonk", "drift house", "phonk house", "phonkhouse", "brazilian phonk", "brazilianphonk",

      // rock
      "j-rock", "jrock", "alternative rock", "math rock", "post rock", "post-rock", "progressive rock", "indie rock", "punk rock",

      // speedcore subgenres
      "speedcore", "extratone", "splittercore", "terrorcore",

      // swing
      "swing", "electro swing", "swing jazz", "swing hop", "swing house",

      // techno subgenres
      "techno", "bigroom techno", "big room techno", "rotterdam techno", "hard techno", "acid techno", "melodic techno",
      "mákina", "makina", "schranz", "hardtek", "hardtekk", "pumpcore",

      // uk garage subgenres
      "uk garage", "speed garage", "2-step", "2 step", "2step", "future garage", "breakstep",

      // trance subgenres
      "trance", "acid trance", "tech trance", "hard trance", "uplifting trance", "progressive trance", "goa trance", "hypertrance",
      "trancecore",

      // reggae subgenres
      "reggae", "ragga", "raggamuffin", "dancehall", "dub", "ska",

      // rhythm and blues
      "r&b", "r'n'b", "rhythm and blues", "rhythm & blues", "gospel", "funk",

      // vocaloid
      "vocaloid", "ボカロ", "ボーカロイド",

      // wave / vaporwave related
      "wave", "witch house", "darkwave", "synthwave", "dreamwave", "future funk", "vaporwave", "vapor trap", "hardwave",

      // others
      "jazz fusion", "mechakuchacore", "melodic", "nightcore", "bossa nova", "samba", "soca", "waltz",
    ],
    title: { ja: "音楽ジャンル", en: "Music genre" },
    color: "#66ddaa",
    hoverColor: "#99eecc",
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

const preparedMapperTagCategories = new WeakMap();

function prepareMapperTagCategories(categories) {
  if (preparedMapperTagCategories.has(categories)) return preparedMapperTagCategories.get(categories);
  const phrases = categories.flatMap(category => category.tags.map(tag => ({
    category, words: tag.toLowerCase().trim().split(/\s+/u),
  }))).sort((a, b) => b.words.length - a.words.length);
  const prepared = { phrases, genrePhrases: phrases.filter(phrase => phrase.category.id === "genre") };
  preparedMapperTagCategories.set(categories, prepared);
  return prepared;
}

function matchMapperTagCategories(words, categories = MAPPER_TAG_CATEGORIES) {
  const normalized = words.map(word => word.trim().toLowerCase());
  const { phrases, genrePhrases } = prepareMapperTagCategories(categories);
  const matches = words.map(() => null);
  // Prefer the longest phrase; definition order resolves equal-length matches.
  for (let index = 0; index < words.length;) {
    const match = phrases.find(phrase => phrase.words.every((word, offset) => normalized[index + offset] === word));
    if (!match) { index++; continue; }
    matches.fill(match.category, index, index + match.words.length);
    index += match.words.length;
  }
  // Keep website genre tokens green even inside a longer music-genre phrase.
  // Match whole adjacent words so, for example, electropop never matches pop.
  for (const phrase of genrePhrases) {
    for (let index = 0; index <= words.length - phrase.words.length; index++) {
      if (!phrase.words.every((word, offset) => normalized[index + offset] === word)) continue;
      phrase.words.forEach((word, offset) => {
        if (matches[index + offset]?.id === "music-genre") matches[index + offset] = phrase.category;
      });
    }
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
let mapperTagHighlightSnapshot = null;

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
  const texts = links.map(link => link.textContent);
  const hrefs = links.map(link => link.getAttribute("href"));
  const previous = mapperTagHighlightSnapshot;
  if (previous && previous.heading === heading && previous.report === gderReport &&
      links.length === previous.links.length && links.every((link, index) =>
        link === previous.links[index] && texts[index] === previous.texts[index] && hrefs[index] === previous.hrefs[index])) return;
  mapperTagHighlightSnapshot = { heading, links, texts, hrefs, report: gderReport };
  const categories = matchMapperTagCategories(texts);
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
