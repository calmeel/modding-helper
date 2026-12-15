// Website setting IDs are stable; display names come from the page JSON.
const GENRE_LANGUAGE_TAG_RULES = {
  genre: {
    unspecifiedId: 1,
    otherId: 6,
    settings: {
      2: ["game"], 3: ["anime"], 4: ["rock"], 5: ["pop"],
      7: ["novelty"], 9: ["hip", "hop"], 10: ["electronic"],
      11: ["metal"], 12: ["classical"], 13: ["folk"], 14: ["jazz"],
    },
    additional: [],
    extraSuggestions: { 2: ["video"] },
  },
  language: {
    unspecifiedId: 1,
    otherId: 14,
    settings: {
      2: ["english"], 3: ["japanese"], 4: ["chinese"], 5: ["instrumental"],
      6: ["korean"], 7: ["french"], 8: ["german"], 9: ["swedish"],
      10: ["spanish"], 11: ["italian"], 12: ["russian"], 13: ["polish"],
    },
    additional: [
      ["conlang"], ["hindi"], ["arabic"], ["portuguese"], ["turkish"],
      ["vietnamese"], ["persian"], ["indonesian"], ["ukrainian"], ["romanian"],
      ["dutch"], ["thai"], ["greek"], ["somali"], ["malay"], ["hungarian"],
      ["czech"], ["norwegian"], ["finnish"], ["danish"], ["latvian"],
      ["lithuanian"], ["estonian"], ["punjabi"], ["bengali"],
    ],
  },
};
