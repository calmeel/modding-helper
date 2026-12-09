const helperUrl = "https://calmeel.github.io/modding-helper/";
const prefix = "modding-helper-import:";
const ttl = 15 * 60 * 1000;
const japanese = (document.documentElement.lang || navigator.language).startsWith("ja");
const label = (ja, en) => japanese ? ja : en;
const keyFor = token => prefix + token;
