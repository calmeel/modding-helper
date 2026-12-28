const updateHistoryEntries = [
  {
    date: "2026/05/03",
    type: "preRelease",
    items: { en: [], ja: [] }
  },
  {
    date: "2026/05/03",
    type: "update",
    items: {
      en: [
        "Added the manual.",
        "Added support for hybrid sets.",
        "Added difficulty sorting."
      ],
      ja: [
        "説明書を追加",
        "ハイブリットセットに対応",
        "Difficultyソート機能を追加"
      ]
    }
  },
  {
    date: "2026/05/04",
    type: "update",
    items: {
      en: [
        "Added an option for uncommon snaps (1/5, 1/7, and 1/9).",
        "Added Volume Check and Tag Check."
      ],
      ja: [
        "レアスナップ（1/5, 1/7, and 1/9）オプションを追加",
        "「ボリュームチェック」「Tagチェック」を追加"
      ]
    }
  },
  {
    date: "2026/05/05",
    type: "update",
    items: {
      en: [
        "Added BN evaluation for NAT use.",
        "Added Slider Multiplier / TickRate checks.",
        "Added Tag spelling checks.",
        "Added first-note lag risk detection."
      ],
      ja: [
        "NAT向けの「BN evaluation」機能を追加",
        "「スライダー感度・目盛り」機能を追加",
        "「Tagのスペルチェック」機能を追加",
        "「プチフリのリスク検知」機能を追加"
      ]
    }
  },
  {
    date: "2026/05/06",
    type: "update",
    items: {
      en: [
        "Added Spread Comparison.",
        "Added the Misc tab.",
        "Significantly updated the manual."
      ],
      ja: [
        "「スプレッド比較」機能を追加",
        "「その他」タブを追加",
        "説明書を大幅アップデート"
      ]
    }
  },
  {
    date: "2026/05/08",
    type: "update",
    items: {
      en: [
        "Added the Artist and Title tabs.",
        "Expanded Spread Comparison.",
        "Added flash / epilepsy warning checks.",
        "Added timeline display."
      ],
      ja: [
        "「アーティスト」「タイトル」タブを追加",
        "「スプレッド比較」機能を拡張",
        "「てんかん警告」機能を追加",
        "「タイムライン表示」機能を追加"
      ]
    }
  },
  {
    date: "2026/05/10",
    type: "release",
    items: {
      en: [
        "Added detection for different BG positions between difficulties.",
        "Completed the initial implementation of all features!"
      ],
      ja: [
        "「Diffごとに異なるBG座標」の検出を実装",
        "全ての機能を実装しました！"
      ]
    }
  },
  {
    date: "2026/05/11",
    type: "update",
    items: {
      en: ["Fixed bugs."],
      ja: ["不具合の修正"]
    }
  },
  {
    date: "2026/05/13",
    type: "update",
    items: {
      en: ["Added detection for excessively high scroll speeds."],
      ja: ["「速すぎるスクロール速度の検出」機能を追加"]
    }
  },
  {
    date: "2026/05/20",
    type: "update",
    items: {
      en: [
        "Added several detectable tags.",
        "Added the Content Usage Permissions tab."
      ],
      ja: [
        "検出出来るTagをいくつか追加",
        "「コンテンツ使用許可」タブを追加"
      ]
    }
  },
  {
    date: "2026/05/22",
    type: "update",
    items: {
      en: [
        "Optimized the program and fixed bugs.",
        "Added a warning for PNG background images."
      ],
      ja: [
        "プログラムの最適化・バグ修正",
        "「BGがpng形式である時に警告」機能を追加"
      ]
    }
  },
  {
    date: "2026/05/29",
    type: "update",
    items: {
      en: ["Fixed a slider-end calculation bug."],
      ja: ["スライダー終点計算に関するバグ修正"]
    }
  },
  {
    date: "2026/06/05",
    type: "update",
    items: {
      en: ["Fixed difficulty-name display when the name contains square brackets."],
      ja: ["難易度名に[]が含まれる際の表示を修正"]
    }
  },
  {
    date: "2026/06/12",
    type: "update",
    items: {
      en: [
        "Minor UI adjustments.",
        "Added source code check and tag check items."
      ],
      ja: [
        "UIの微修正",
        "ソースチェック・タグチェックの項目追加"
      ]
    }
  },
  {
    date: "2026/06/15",
    type: "update",
    items: {
      en: [
        "Supports detecting first-note-lag when the first note is before the first red line.",
        "Corrected false positives related to metadata.",
        "Added graphs for kiai comparison, volume comparison, and scroll comparison."
      ],
      ja: [
        "最初のノーツが最初の赤線より前にある際のプチフリ検出に対応",
        "メタデータに関する誤検出を修正",
        "kiai比較、ボリューム比較、スクロール比較に関するグラフを追加",
      ]
    }
  },
  {
    date: "2026/06/16",
    type: "update",
    items: {
      en: [
        "Fixed a bug in scroll speed calculation.",
        "Added a graph comparing note densities.",
        "Added tag check items."
      ],
      ja: [
        "スクロール速度計算におけるバグを修正",
        "ノーツ密度比較に関するグラフを追加",
        "タグチェックの項目追加"
      ]
    }
  },
  {
    date: "2026/06/23",
    type: "update",
    items: {
      en: [
        "Implemented a check for duplicate tags."
      ],
      ja: [
        "タグの重複チェックを実装"
      ]
    }
  },
  {
    date: "2026/06/28",
    type: "update",
    items: {
      en: [
        "Added a check for the rest moment.",
        "Added a bar line check function.",
        "Added a function to check audio waveforms and offsets.",
        "Change the appearance of the tabs",
        "Implemented MP3 variable bit rate detection.",
        "Implemented a detection function for unapplied SV."
      ],
      ja: [
        "rest moment のチェックを追加",
        "小節線のチェック機能を追加",
        "音声波形とオフセットのチェック機能を追加",
        "タブの見た目を変更",
        "mp3の可変ビットレート判定を実装",
        "SV未適応の検知機能を実装"
      ]
    }
  },
  {
    date: "2026/07/23",
    type: "update",
    items: {
      en: [
        "Supports both osu!stable and osu!lazer regarding the 1ms offset.",
        "Fixed a detection bug in the Barline tab.",
        "Corrected the detection contents of the Unapplied SV tab.",
        "Adjust warning/error criteria"
      ],
      ja: [
        "1ms ズレについて、osu!stable/osu!lazer 両方に対応",
        "「小節線」タブの検出バグを修正",
        "「SV未適応」タブの検出内容を修正",
        "警告/エラー判定を調整"
      ]
    }
  },
  {
    date: "2026/11/01",
    type: "update",
    items: {
      en: [
        "Added a check for .osu / .osz file names",
        "Fixed an issue related to tag suggestions"
      ],
      ja: [
        ".osu / .osz ファイル名のチェックを追加",
        "タグの提案に関する不具合を修正"
      ]
    }
  },
  {
    date: "2026/11/04",
    type: "update",
    items: {
      en: [
        "Expanded 1ms deviation detection functionality",
        "Added a feature to check note positions"
      ],
      ja: [
        "1msズレ検出機能を拡張",
        "ノーツ座標のチェック機能を追加"
      ]
    }
  },
  {
    date: "2026/11/05",
    type: "update",
    items: {
      en: [
        "Corrected the snap calculation method for Kiai and Preview Points to use an accurate formula.",
        "Modified the system to flag red / green lines occurring at the exact same timestamp as an RC violation, displaying the error in red."
      ],
      ja: [
        "Kiai・プレビューポイントのスナップ計算方法を正確な式に修正",
        "完全同一時刻にある赤線・緑線はRC違反として赤字でエラーを出すように修正"
      ]
    }
  },
  {
    date: "2026/11/06",
    type: "update",
    items: {
      en: [
        "Updated the Node.js version",
        "Added a tabular summary to the 1ms Offset tab."
      ],
      ja: [
        "Node.js のバージョン更新",
        "「1msズレ」タブに表形式の集計を追加"
      ]
    }
  },
  {
    date: "2026/11/23",
    type: "update",
    items: {
      en: [
        "Added and revised checklist items for content usage permission",
        "Expanded spelling error detection for Touhou source check",
        {
          before: "Released a ",
          text: "userscript",
          after: " to open beatmaps directly in Modding Helper from the osu! website",
          url: "https://github.com/calmeel/modding-helper/blob/main/userscripts/README.md"
        }
      ],
      ja: [
        "コンテンツ利用許可のチェック項目を追加、修正",
        "東方ソースチェックのスペルミス判定を拡大",
        {
          before: "osu! ブラウザから modding helper を直接開ける ",
          text: "userscript",
          after: " を公開",
          url: "https://github.com/calmeel/modding-helper/blob/main/userscripts/README.md"
        }
      ]
    }
  },
  {
    date: "2026/11/25",
    type: "update",
    items: {
      en: [
        "Various bug fixes",
        "Removed the folder name check feature."
      ],
      ja: [
        "種々のバグ修正",
        "「フォルダ名」チェック機能を削除"
      ]
    }
  },
  {
    date: "2026/12/07",
    type: "update",
    items: {
      en: [
        "Renamed '1ms Offset' to 'Snap'. Expanded the search range for uncommon snaps."
      ],
      ja: [
        "「1msズレ」を「スナップ」に改名。特殊スナップの探索範囲を拡大。"
      ]
    }
  },
  {
    date: "2026/12/28",
    type: "update",
    items: {
      en: [
        "Improved the overall design, including Japanese translations for previously untranslated text and result table formatting.",
        "Updated the DMCA list.",
        "Expanded the scope of double bar line detection and adjusted the result colors."
      ],
      ja: [
        "日本語未翻訳部分の翻訳、結果出力部分の表の体裁など、全体的なデザイン修正",
        "DMCAリストの更新",
        "2重小節線検出の範囲を拡大、判定カラーを調整"
      ]
    }
  },
];

const updateHistoryTypeLabels = {
  en: {
    preRelease: "Pre-Release",
    release: "Release",
    update: "Update"
  },
  ja: {
    preRelease: "プレリリース",
    release: "リリース",
    update: "更新"
  }
};

// 日付だけでなく項目数も記録し、同日の追記も通知する。
function getUpdateHistoryItemIds(entries) {
  const occurrences = new Map();
  return entries.flatMap(entry => {
    const base = `${entry.date}:${entry.type}`;
    const occurrence = occurrences.get(base) || 0;
    occurrences.set(base, occurrence + 1);
    const id = entry.id || `${base}:${occurrence}`;
    const count = Math.max(entry.items.en.length, entry.items.ja.length);
    return [id, ...Array.from({ length: count }, (_, index) => `${id}:item:${index}`)];
  });
}

function createUpdateHistoryNotification(button, {
  entries = updateHistoryEntries,
  getStorage = () => window.localStorage
} = {}) {
  const storageKey = "moddingHelperReadUpdateHistory";
  const currentIds = getUpdateHistoryItemIds(entries);
  let unread = false;

  function saveReadState() {
    try {
      getStorage().setItem(storageKey, JSON.stringify(currentIds));
    } catch (_) {
      // 保存が許可されていなくても、履歴を開く操作は妨げない。
    }
  }

  try {
    const saved = getStorage().getItem(storageKey);
    const readIds = saved === null ? null : JSON.parse(saved);
    if (Array.isArray(readIds) && readIds.every(id => typeof id === "string")) {
      const readSet = new Set(readIds);
      unread = currentIds.some(id => !readSet.has(id));
    } else {
      // 初回は現時点の履歴を基準とし、次回の追加から通知する。
      saveReadState();
    }
  } catch (_) {
    saveReadState();
  }

  function render() {
    button.classList.toggle("has-unread-updates", unread);
    if (unread) button.setAttribute("aria-describedby", "updateHistoryUnread");
    else button.removeAttribute("aria-describedby");
  }

  render();
  return {
    markRead() {
      unread = false;
      saveReadState();
      render();
    }
  };
}

function renderUpdateHistory(container, lang) {
  const resolvedLang = lang === "ja" ? "ja" : "en";
  const fragment = document.createDocumentFragment();

  for (const entry of updateHistoryEntries) {
    const heading = document.createElement("h3");
    heading.className = "update-date";
    heading.textContent = `${entry.date} ${updateHistoryTypeLabels[resolvedLang][entry.type]}`;
    fragment.appendChild(heading);

    const items = entry.items[resolvedLang];
    if (items.length === 0) continue;

    const list = document.createElement("ul");
    for (const item of items) {
      const listItem = document.createElement("li");
      if (typeof item === "string") {
        listItem.textContent = item;
      } else {
        const link = document.createElement("a");
        link.textContent = item.text;
        link.href = item.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        listItem.append(item.before || "", link, item.after || "");
      }
      list.appendChild(listItem);
    }
    fragment.appendChild(list);
  }

  container.replaceChildren(fragment);
}
