// ==UserScript==
// @name         Modding Helper — taiko mapset check
// @namespace    https://github.com/calmeel/modding-helper
// @version      0.2.2
// @updateURL    https://calmeel.github.io/modding-helper/userscripts/modding-helper.user.js
// @downloadURL  https://calmeel.github.io/modding-helper/userscripts/modding-helper.user.js
// @description  Check genre, language, mapper and FA Tags across all modes and open taiko difficulties in Modding Helper.
// @match        https://osu.ppy.sh/*
// @match        https://calmeel.github.io/modding-helper/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_openInTab
// @run-at       document-idle
// @noframes
// ==/UserScript==

(() => {
  "use strict";
  const helperUrl = "https://calmeel.github.io/modding-helper/";
  const prefix = "modding-helper-import:";
  const ttl = 15 * 60 * 1000;
  const japanese = (document.documentElement.lang || navigator.language).startsWith("ja");
  const label = (ja, en) => japanese ? ja : en;
  const keyFor = token => prefix + token;

  // Remove abandoned transfers, including those whose tab was never opened.
  for (const key of GM_listValues()) {
    if (key.startsWith(prefix)) {
      const value = GM_getValue(key);
      if (!value || Date.now() - value.createdAt > ttl) GM_deleteValue(key);
    }
  }

  if (location.origin === new URL(helperUrl).origin && location.pathname.startsWith("/modding-helper/")) {
    const token = new URLSearchParams(location.hash.slice(1)).get("osu-import");
    if (!/^[a-f0-9-]{36}$/.test(token || "")) return;
    const transfer = GM_getValue(keyFor(token));
    const showError = message => {
      const node = document.createElement("p");
      node.setAttribute("role", "alert");
      node.textContent = message;
      (document.querySelector(".drop-area") || document.body).after(node);
    };
    if (!transfer || Date.now() - transfer.createdAt > ttl) {
      showError(label("譜面データの有効期限が切れています。osu! のページから再実行してください。", "Beatmap transfer expired. Please retry from the osu! page."));
      return;
    }
    let sent = false;
    let finished = false;
    const stop = () => {
      finished = true;
      clearInterval(timer);
      clearTimeout(deadline);
      document.removeEventListener("modding-helper-import-state", receive);
    };
    function receive() {
      if (finished) return;
      const bridge = document.getElementById("modding-helper-import-bridge");
      if (!bridge || bridge.dataset.token !== token) return;
      if (bridge.dataset.state === "ready" && !sent) {
        sent = true;
        bridge.textContent = JSON.stringify(transfer.payload);
        bridge.dispatchEvent(new Event("modding-helper-import-data"));
      } else if (bridge.dataset.state === "complete" && sent) {
        GM_deleteValue(keyFor(token));
        stop();
        bridge.remove();
      } else if (bridge.dataset.state === "error") stop();
    }
    document.addEventListener("modding-helper-import-state", receive);
    // Read persistent state as well as events, so either side may start first.
    const timer = setInterval(receive, 250);
    const deadline = setTimeout(() => {
      stop();
      showError(label("連携がタイムアウトしました。スクリプトと Web 版の両方を更新し、osu! のページから再実行してください。", "Import timed out. Update both the userscript and web app, then retry from osu!."));
    }, 60000);
    receive();
    return;
  }

  // Allow short bursts for small sets, but bound all requests in this tab to
  // 60 per rolling minute, across button clicks and SPA navigation.
  const requestTimes = [];
  let lastRequestFinishedAt = null;
  let retryNotBefore = 0;
  let requestQueue = Promise.resolve();
  function fetchText(url, intervalMs = 1000) {
    const request = requestQueue.then(async () => {
      while (true) {
        const now = Date.now();
        while (requestTimes.length && requestTimes[0] <= now - 60000) requestTimes.shift();
        const nextRequestAt = Math.max(
          lastRequestFinishedAt === null ? 0 : lastRequestFinishedAt + intervalMs,
          retryNotBefore,
          requestTimes.length >= 60 ? requestTimes[0] + 60000 : 0
        );
        if (nextRequestAt <= now) break;
        await new Promise(resolve => setTimeout(resolve, nextRequestAt - now));
      }
      requestTimes.push(Date.now());
      try {
        const response = await fetch(url, { credentials: "same-origin", signal: AbortSignal.timeout(30000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await response.text();
      } catch (error) {
        retryNotBefore = Date.now() + 1000;
        throw error;
      } finally {
        lastRequestFinishedAt = Date.now();
      }
    });
    requestQueue = request.catch(() => {});
    return request;
  }

  async function fetchBeatmapset(setId) {
    const html = await fetchText(`https://osu.ppy.sh/beatmapsets/${setId}`);
    const page = new DOMParser().parseFromString(html, "text/html");
    const set = JSON.parse(page.querySelector("#json-beatmapset")?.textContent || "null");
    if (set?.id !== setId || !Array.isArray(set.beatmaps)) {
      throw new Error(label("難易度一覧を取得できませんでした。", "Could not read the difficulty list."));
    }
    return set;
  }

  // Generated from GDer_tag.xlsx (GDer sheet). Do not edit directly.
  // Regenerate: npm run generate:gder-tags
  // text preserves display spelling; tags contains lowercase, distinct whitespace-separated tokens.
  // Guests use guestOnly + hostOrGuest; hosts use hostOrGuest.
  const GDER_TAG_RULES = [
    {
      "userId": 13894938,
      "username": "- Lenkon",
      "diffNamePrefixes": [
        "Lenkon's"
      ],
      "guestOnly": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "-_lenkon",
          "tags": [
            "-_lenkon"
          ]
        },
        "optional": {
          "text": "lenkon",
          "tags": [
            "lenkon"
          ]
        }
      }
    },
    {
      "userId": 5159715,
      "username": "[-E S I A-]",
      "diffNamePrefixes": [
        "[-E S I A-]'s"
      ],
      "guestOnly": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "[-e s i a-]",
          "tags": [
            "[-e",
            "s",
            "i",
            "a-]"
          ]
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "[-e_s_i_a-]",
          "tags": [
            "[-e_s_i_a-]"
          ]
        },
        "optional": {
          "text": "e_s_i_a esia [-esia-]",
          "tags": [
            "e_s_i_a",
            "esia",
            "[-esia-]"
          ]
        }
      }
    },
    {
      "userId": 8609627,
      "username": "[GB]Edward_Tsui",
      "diffNamePrefixes": [
        "Edward's"
      ],
      "guestOnly": {
        "required": {
          "text": "[gb]edward_tsui",
          "tags": [
            "[gb]edward_tsui"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 3577322,
      "username": "[R]",
      "diffNamePrefixes": [
        "Ron's"
      ],
      "guestOnly": {
        "required": {
          "text": "[r]",
          "tags": [
            "[r]"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ron",
          "tags": [
            "ron"
          ]
        }
      }
    },
    {
      "userId": 19207842,
      "username": "-[SnowFlakes]-",
      "diffNamePrefixes": [
        "SnowFlakes'"
      ],
      "guestOnly": {
        "required": {
          "text": "-[snowflakes]-",
          "tags": [
            "-[snowflakes]-"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "snowflakes",
          "tags": [
            "snowflakes"
          ]
        }
      }
    },
    {
      "userId": 32806310,
      "username": "[T14]alicetier_",
      "diffNamePrefixes": [
        "Atier_'s"
      ],
      "guestOnly": {
        "required": {
          "text": "[t14]alicetier_",
          "tags": [
            "[t14]alicetier_"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "alicetier atier_ nokemono_furry8",
          "tags": [
            "alicetier",
            "atier_",
            "nokemono_furry8"
          ]
        }
      }
    },
    {
      "userId": 19119172,
      "username": "_CaptainZero",
      "diffNamePrefixes": [
        "_CaptainZero's"
      ],
      "guestOnly": {
        "required": {
          "text": "_captainzero",
          "tags": [
            "_captainzero"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "captainzero icouldentthink janitor thresh janitor_thresh wholesome _wholesome",
          "tags": [
            "captainzero",
            "icouldentthink",
            "janitor",
            "thresh",
            "janitor_thresh",
            "wholesome",
            "_wholesome"
          ]
        }
      }
    },
    {
      "userId": 8301957,
      "username": "_gt",
      "diffNamePrefixes": [
        "gt's"
      ],
      "guestOnly": {
        "required": {
          "text": "_gt",
          "tags": [
            "_gt"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 14225226,
      "username": "_HeLLFly_",
      "diffNamePrefixes": [
        "HeLLFly's"
      ],
      "guestOnly": {
        "required": {
          "text": "_hellfly_",
          "tags": [
            "_hellfly_"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "hellfly",
          "tags": [
            "hellfly"
          ]
        }
      }
    },
    {
      "userId": 4407678,
      "username": "_knots",
      "diffNamePrefixes": [
        "knots'"
      ],
      "guestOnly": {
        "required": {
          "text": "_knots",
          "tags": [
            "_knots"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9468283,
      "username": "_mtk",
      "diffNamePrefixes": [
        "mtk's"
      ],
      "guestOnly": {
        "required": {
          "text": "_mtk",
          "tags": [
            "_mtk"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "mtdex",
          "tags": [
            "mtdex"
          ]
        }
      }
    },
    {
      "userId": 5217107,
      "username": "_Rise",
      "diffNamePrefixes": [
        "_Rise's"
      ],
      "guestOnly": {
        "required": {
          "text": "_rise",
          "tags": [
            "_rise"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "rise0101",
          "tags": [
            "rise0101"
          ]
        }
      }
    },
    {
      "userId": 11833538,
      "username": "_somet",
      "diffNamePrefixes": [
        "somet's"
      ],
      "guestOnly": {
        "required": {
          "text": "_somet",
          "tags": [
            "_somet"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "somet",
          "tags": [
            "somet"
          ]
        }
      }
    },
    {
      "userId": 33109610,
      "username": "_tivo",
      "diffNamePrefixes": [
        "tivo's"
      ],
      "guestOnly": {
        "required": {
          "text": "_tivo",
          "tags": [
            "_tivo"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "tivo",
          "tags": [
            "tivo"
          ]
        }
      }
    },
    {
      "userId": 27018825,
      "username": "1208",
      "diffNamePrefixes": [
        "1208's"
      ],
      "guestOnly": {
        "required": {
          "text": "1208",
          "tags": [
            "1208"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "sq1em",
          "tags": [
            "sq1em"
          ]
        }
      }
    },
    {
      "userId": 4901066,
      "username": "4901066",
      "diffNamePrefixes": [
        "49's",
        "Vulkin's"
      ],
      "guestOnly": {
        "required": {
          "text": "4901066",
          "tags": [
            "4901066"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "vulkin guitarlol",
          "tags": [
            "vulkin",
            "guitarlol"
          ]
        }
      }
    },
    {
      "userId": 17640749,
      "username": "4lw",
      "diffNamePrefixes": [
        "4lw's"
      ],
      "guestOnly": {
        "required": {
          "text": "4lw",
          "tags": [
            "4lw"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "boy kisser",
          "tags": [
            "boy",
            "kisser"
          ]
        }
      }
    },
    {
      "userId": 11563671,
      "username": "4sbet1",
      "diffNamePrefixes": [
        "4sbet1's"
      ],
      "guestOnly": {
        "required": {
          "text": "4sbet1",
          "tags": [
            "4sbet1"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 6853438,
      "username": "5_5",
      "diffNamePrefixes": [
        "5_5's"
      ],
      "guestOnly": {
        "required": {
          "text": "5_5",
          "tags": [
            "5_5"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "palomar",
          "tags": [
            "palomar"
          ]
        }
      }
    },
    {
      "userId": 28867143,
      "username": "6_4",
      "diffNamePrefixes": [
        "6_4's"
      ],
      "guestOnly": {
        "required": {
          "text": "6_4",
          "tags": [
            "6_4"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 2998248,
      "username": "6_9",
      "diffNamePrefixes": [
        "6_9's"
      ],
      "guestOnly": {
        "required": {
          "text": "6_9",
          "tags": [
            "6_9"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "nokduro",
          "tags": [
            "nokduro"
          ]
        }
      }
    },
    {
      "userId": 7491106,
      "username": "7_7",
      "diffNamePrefixes": [
        "7_7's"
      ],
      "guestOnly": {
        "required": {
          "text": "7_7",
          "tags": [
            "7_7"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 38544129,
      "username": "77hina",
      "diffNamePrefixes": [
        "hina's"
      ],
      "guestOnly": {
        "required": {
          "text": "77hina",
          "tags": [
            "77hina"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "1on 1on_",
          "tags": [
            "1on",
            "1on_"
          ]
        }
      }
    },
    {
      "userId": 14510301,
      "username": "A-40",
      "diffNamePrefixes": [
        "A-40's"
      ],
      "guestOnly": {
        "required": {
          "text": "a-40",
          "tags": [
            "a-40"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "a40",
          "tags": [
            "a40"
          ]
        }
      }
    },
    {
      "userId": 155707,
      "username": "aabc271",
      "diffNamePrefixes": [
        "aabc's"
      ],
      "guestOnly": {
        "required": {
          "text": "aabc271",
          "tags": [
            "aabc271"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 14095291,
      "username": "AelSan",
      "diffNamePrefixes": [
        "AelSan's"
      ],
      "guestOnly": {
        "required": {
          "text": "aelsan",
          "tags": [
            "aelsan"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 1600041,
      "username": "Ak1o",
      "diffNamePrefixes": [
        "Ak1o's"
      ],
      "guestOnly": {
        "required": {
          "text": "ak1o",
          "tags": [
            "ak1o"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "akio",
          "tags": [
            "akio"
          ]
        }
      }
    },
    {
      "userId": 2998491,
      "username": "Akiyama Riemyo",
      "diffNamePrefixes": [
        "AR's"
      ],
      "guestOnly": {
        "required": {
          "text": "akiyama riemyo",
          "tags": [
            "akiyama",
            "riemyo"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 7774222,
      "username": "Akonine",
      "diffNamePrefixes": [
        "Akonine's"
      ],
      "guestOnly": {
        "required": {
          "text": "akonine",
          "tags": [
            "akonine"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 12315824,
      "username": "-Aku",
      "diffNamePrefixes": [
        "Aku's"
      ],
      "guestOnly": {
        "required": {
          "text": "-aku",
          "tags": [
            "-aku"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "bad mapper bad_mapper",
          "tags": [
            "bad",
            "mapper",
            "bad_mapper"
          ]
        }
      }
    },
    {
      "userId": 4993032,
      "username": "Alchyr",
      "diffNamePrefixes": [
        "Alchyr's"
      ],
      "guestOnly": {
        "required": {
          "text": "alchyr",
          "tags": [
            "alchyr"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 12568571,
      "username": "Alejar",
      "diffNamePrefixes": [
        "Alejar's"
      ],
      "guestOnly": {
        "required": {
          "text": "alejar",
          "tags": [
            "alejar"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "alejartv",
          "tags": [
            "alejartv"
          ]
        }
      }
    },
    {
      "userId": 4999506,
      "username": "Alwaysyukaz",
      "diffNamePrefixes": [
        "Yukaz's"
      ],
      "guestOnly": {
        "required": {
          "text": "alwaysyukaz",
          "tags": [
            "alwaysyukaz"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 30537391,
      "username": "amaino3",
      "diffNamePrefixes": [
        "amaino's"
      ],
      "guestOnly": {
        "required": {
          "text": "amaino3",
          "tags": [
            "amaino3"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 10415491,
      "username": "Amasugi",
      "diffNamePrefixes": [
        "Amasugi's"
      ],
      "guestOnly": {
        "required": {
          "text": "amasugi",
          "tags": [
            "amasugi"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 18577066,
      "username": "amynyan",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "amynyan",
          "tags": [
            "amynyan"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "sneznykocur",
          "tags": [
            "sneznykocur"
          ]
        }
      }
    },
    {
      "userId": 36024737,
      "username": "Anders8KJS",
      "diffNamePrefixes": [
        "Anders8KJS'"
      ],
      "guestOnly": {
        "required": {
          "text": "anders8kjs",
          "tags": [
            "anders8kjs"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 21497069,
      "username": "anjinn",
      "diffNamePrefixes": [
        "anjinn's"
      ],
      "guestOnly": {
        "required": {
          "text": "anjinn",
          "tags": [
            "anjinn"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "anj",
          "tags": [
            "anj"
          ]
        }
      }
    },
    {
      "userId": 3388410,
      "username": "Annabel",
      "diffNamePrefixes": [
        "Annabel's",
        "Ayyri's",
        "Ayynna's"
      ],
      "guestOnly": {
        "required": {
          "text": "annabel",
          "tags": [
            "annabel"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ayyri eiri-",
          "tags": [
            "ayyri",
            "eiri-"
          ]
        }
      }
    },
    {
      "userId": 13281473,
      "username": "Antti",
      "diffNamePrefixes": [
        "Antti's"
      ],
      "guestOnly": {
        "required": {
          "text": "antti",
          "tags": [
            "antti"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 29429252,
      "username": "AppleRank",
      "diffNamePrefixes": [
        "Apple's"
      ],
      "guestOnly": {
        "required": {
          "text": "applerank",
          "tags": [
            "applerank"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "tono hanna tono_hanna omg it migu omg_it_migu",
          "tags": [
            "tono",
            "hanna",
            "tono_hanna",
            "omg",
            "it",
            "migu",
            "omg_it_migu"
          ]
        }
      }
    },
    {
      "userId": 983349,
      "username": "applerss",
      "diffNamePrefixes": [
        "Apple's"
      ],
      "guestOnly": {
        "required": {
          "text": "applerss",
          "tags": [
            "applerss"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 12842392,
      "username": "arcpotato",
      "diffNamePrefixes": [
        "arc's"
      ],
      "guestOnly": {
        "required": {
          "text": "arcpotato",
          "tags": [
            "arcpotato"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 19421910,
      "username": "Arcyol",
      "diffNamePrefixes": [
        "Arcyol's"
      ],
      "guestOnly": {
        "required": {
          "text": "arcyol",
          "tags": [
            "arcyol"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 15929172,
      "username": "Ares",
      "diffNamePrefixes": [
        "Ares'"
      ],
      "guestOnly": {
        "required": {
          "text": "ares",
          "tags": [
            "ares"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 113646,
      "username": "arien666",
      "diffNamePrefixes": [
        "aru's"
      ],
      "guestOnly": {
        "required": {
          "text": "arien666",
          "tags": [
            "arien666"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "marksman666",
          "tags": [
            "marksman666"
          ]
        }
      }
    },
    {
      "userId": 22943605,
      "username": "ArjunWasFound",
      "diffNamePrefixes": [
        "Arjun's"
      ],
      "guestOnly": {
        "required": {
          "text": "arjunwasfound",
          "tags": [
            "arjunwasfound"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "arjun",
          "tags": [
            "arjun"
          ]
        }
      }
    },
    {
      "userId": 9039824,
      "username": "arley_",
      "diffNamePrefixes": [
        "arley's"
      ],
      "guestOnly": {
        "required": {
          "text": "arley_",
          "tags": [
            "arley_"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "new zealand zealamb",
          "tags": [
            "new",
            "zealand",
            "zealamb"
          ]
        }
      }
    },
    {
      "userId": 13547767,
      "username": "Asa Kazato",
      "diffNamePrefixes": [
        "Asa's"
      ],
      "guestOnly": {
        "required": {
          "text": "asa kazato",
          "tags": [
            "asa",
            "kazato"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "nytrioum",
          "tags": [
            "nytrioum"
          ]
        }
      }
    },
    {
      "userId": 2403621,
      "username": "Asagi Mutsuki",
      "diffNamePrefixes": [
        "Asagi's",
        "cdh's",
        "Asagi Mutsuki's"
      ],
      "guestOnly": {
        "required": {
          "text": "asagi mutsuki",
          "tags": [
            "asagi",
            "mutsuki"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "cdhsausageboy cdh",
          "tags": [
            "cdhsausageboy",
            "cdh"
          ]
        }
      }
    },
    {
      "userId": 2875968,
      "username": "asuasu_yura",
      "diffNamePrefixes": [
        "Yura's"
      ],
      "guestOnly": {
        "required": {
          "text": "asuasu_yura",
          "tags": [
            "asuasu_yura"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "yura",
          "tags": [
            "yura"
          ]
        }
      }
    },
    {
      "userId": 19859015,
      "username": "auneu",
      "diffNamePrefixes": [
        "Auneu's"
      ],
      "guestOnly": {
        "required": {
          "text": "auneu",
          "tags": [
            "auneu"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "dekovner",
          "tags": [
            "dekovner"
          ]
        }
      }
    },
    {
      "userId": 15787738,
      "username": "Avias_",
      "diffNamePrefixes": [
        "Avias_'s"
      ],
      "guestOnly": {
        "required": {
          "text": "avias_",
          "tags": [
            "avias_"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 31308751,
      "username": "awaoooooooooi",
      "diffNamePrefixes": [
        "awaoi's"
      ],
      "guestOnly": {
        "required": {
          "text": "awaoooooooooi",
          "tags": [
            "awaoooooooooi"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "awaoi",
          "tags": [
            "awaoi"
          ]
        }
      }
    },
    {
      "userId": 7299864,
      "username": "Axer",
      "diffNamePrefixes": [
        "Axer's"
      ],
      "guestOnly": {
        "required": {
          "text": "axer",
          "tags": [
            "axer"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 4669728,
      "username": "BabySnakes",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "babysnakes",
          "tags": [
            "babysnakes"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 6777358,
      "username": "beaw",
      "diffNamePrefixes": [
        "beaw's"
      ],
      "guestOnly": {
        "required": {
          "text": "beaw",
          "tags": [
            "beaw"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "stingy",
          "tags": [
            "stingy"
          ]
        }
      }
    },
    {
      "userId": 13613362,
      "username": "BFKB113PBK",
      "diffNamePrefixes": [
        "MEGA's"
      ],
      "guestOnly": {
        "required": {
          "text": "bfkb113pbk",
          "tags": [
            "bfkb113pbk"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "mega megamela",
          "tags": [
            "mega",
            "megamela"
          ]
        }
      }
    },
    {
      "userId": 16352736,
      "username": "BigHZonda",
      "diffNamePrefixes": [
        "Zonda's"
      ],
      "guestOnly": {
        "required": {
          "text": "bighzonda",
          "tags": [
            "bighzonda"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "bigh 050 big h zonda kit big_h_zonda_kit",
          "tags": [
            "bigh",
            "050",
            "big",
            "h",
            "zonda",
            "kit",
            "big_h_zonda_kit"
          ]
        }
      }
    },
    {
      "userId": 6291741,
      "username": "BlackBN",
      "diffNamePrefixes": [
        "Black's"
      ],
      "guestOnly": {
        "required": {
          "text": "blackbn",
          "tags": [
            "blackbn"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "blackbq",
          "tags": [
            "blackbq"
          ]
        }
      }
    },
    {
      "userId": 11601107,
      "username": "Blaidd",
      "diffNamePrefixes": [
        "Blaidd's"
      ],
      "guestOnly": {
        "required": {
          "text": "blaidd",
          "tags": [
            "blaidd"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "whulf",
          "tags": [
            "whulf"
          ]
        }
      }
    },
    {
      "userId": 4236855,
      "username": "BPChingu",
      "diffNamePrefixes": [
        "BPChingu's"
      ],
      "guestOnly": {
        "required": {
          "text": "bpchingu",
          "tags": [
            "bpchingu"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 2865172,
      "username": "Briesmas",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "briesmas",
          "tags": [
            "briesmas"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 13213075,
      "username": "Burak",
      "diffNamePrefixes": [
        "Burak's"
      ],
      "guestOnly": {
        "required": {
          "text": "burak",
          "tags": [
            "burak"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 7003484,
      "username": "C5H10",
      "diffNamePrefixes": [
        "C5's"
      ],
      "guestOnly": {
        "required": {
          "text": "c5h10",
          "tags": [
            "c5h10"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 689997,
      "username": "captin1",
      "diffNamePrefixes": [
        "captin's"
      ],
      "guestOnly": {
        "required": {
          "text": "captin1",
          "tags": [
            "captin1"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 2474015,
      "username": "Capu",
      "diffNamePrefixes": [
        "Capu's"
      ],
      "guestOnly": {
        "required": {
          "text": "capu",
          "tags": [
            "capu"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 25734391,
      "username": "CarsqL",
      "diffNamePrefixes": [
        "Carsq's"
      ],
      "guestOnly": {
        "required": {
          "text": "carsql",
          "tags": [
            "carsql"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 22942234,
      "username": "cev",
      "diffNamePrefixes": [
        "cev's"
      ],
      "guestOnly": {
        "required": {
          "text": "cev",
          "tags": [
            "cev"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 26031453,
      "username": "chairIess",
      "diffNamePrefixes": [
        "chairless'"
      ],
      "guestOnly": {
        "required": {
          "text": "chairIess",
          "tags": [
            "chairiess"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "chairless",
          "tags": [
            "chairless"
          ]
        }
      }
    },
    {
      "userId": 3686901,
      "username": "Charlotte",
      "diffNamePrefixes": [
        "Charlotte's"
      ],
      "guestOnly": {
        "required": {
          "text": "charlotte",
          "tags": [
            "charlotte"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 10004804,
      "username": "Chitanda Eru",
      "diffNamePrefixes": [
        "Chitanda's"
      ],
      "guestOnly": {
        "required": {
          "text": "chitanda eru",
          "tags": [
            "chitanda",
            "eru"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 7807444,
      "username": "CHMEKO69",
      "diffNamePrefixes": [
        "chmeko's"
      ],
      "guestOnly": {
        "required": {
          "text": "chmeko69",
          "tags": [
            "chmeko69"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "chmekoe d3kuu",
          "tags": [
            "chmekoe",
            "d3kuu"
          ]
        }
      }
    },
    {
      "userId": 10238680,
      "username": "chromb",
      "diffNamePrefixes": [
        "chromb's"
      ],
      "guestOnly": {
        "required": {
          "text": "chromb",
          "tags": [
            "chromb"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 1881639,
      "username": "Chromoxx",
      "diffNamePrefixes": [
        "Chromoxx'"
      ],
      "guestOnly": {
        "required": {
          "text": "chromoxx",
          "tags": [
            "chromoxx"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 16736934,
      "username": "clockbite",
      "diffNamePrefixes": [
        "clockbite's"
      ],
      "guestOnly": {
        "required": {
          "text": "clockbite",
          "tags": [
            "clockbite"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 502722,
      "username": "Cookie_Tree",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "cookie_tree",
          "tags": [
            "cookie_tree"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 22515524,
      "username": "Creeperbrine303",
      "diffNamePrefixes": [
        "Creeper's"
      ],
      "guestOnly": {
        "required": {
          "text": "creeperbrine303",
          "tags": [
            "creeperbrine303"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 25662684,
      "username": "CRHIX69",
      "diffNamePrefixes": [
        "CRHIX's"
      ],
      "guestOnly": {
        "required": {
          "text": "crhix69",
          "tags": [
            "crhix69"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "crhix",
          "tags": [
            "crhix"
          ]
        }
      }
    },
    {
      "userId": 7397496,
      "username": "Cryceptio",
      "diffNamePrefixes": [
        "Cry's"
      ],
      "guestOnly": {
        "required": {
          "text": "cryceptio",
          "tags": [
            "cryceptio"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 6921736,
      "username": "Cychloryn",
      "diffNamePrefixes": [
        "Cychlo's"
      ],
      "guestOnly": {
        "required": {
          "text": "cychloryn",
          "tags": [
            "cychloryn"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 3901754,
      "username": "Cynplytholowazy",
      "diffNamePrefixes": [
        "Cynp-zy's",
        "Cynply's"
      ],
      "guestOnly": {
        "required": {
          "text": "cynplytholowazy",
          "tags": [
            "cynplytholowazy"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "cynpzy cynp-zy cynply -gn junior",
          "tags": [
            "cynpzy",
            "cynp-zy",
            "cynply",
            "-gn",
            "junior"
          ]
        }
      }
    },
    {
      "userId": 1425253,
      "username": "DakeDekaane",
      "diffNamePrefixes": [
        "Dekaane's"
      ],
      "guestOnly": {
        "required": {
          "text": "dakedekaane",
          "tags": [
            "dakedekaane"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 5009970,
      "username": "Dayzeek",
      "diffNamePrefixes": [
        "Dayzeek's"
      ],
      "guestOnly": {
        "required": {
          "text": "dayzeek",
          "tags": [
            "dayzeek"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 22748140,
      "username": "doops",
      "diffNamePrefixes": [
        "doops'"
      ],
      "guestOnly": {
        "required": {
          "text": "doops",
          "tags": [
            "doops"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 13806900,
      "username": "Doug",
      "diffNamePrefixes": [
        "Doug's"
      ],
      "guestOnly": {
        "required": {
          "text": "doug",
          "tags": [
            "doug"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "d0ug d0ug_yt",
          "tags": [
            "d0ug",
            "d0ug_yt"
          ]
        }
      }
    },
    {
      "userId": 8283661,
      "username": "doulph",
      "diffNamePrefixes": [
        "doulph's"
      ],
      "guestOnly": {
        "required": {
          "text": "doulph",
          "tags": [
            "doulph"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 17630767,
      "username": "dtn",
      "diffNamePrefixes": [
        "dtn's"
      ],
      "guestOnly": {
        "required": {
          "text": "dtn",
          "tags": [
            "dtn"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "dtnt0r",
          "tags": [
            "dtnt0r"
          ]
        }
      }
    },
    {
      "userId": 19569198,
      "username": "duppy",
      "diffNamePrefixes": [
        "duppy's"
      ],
      "guestOnly": {
        "required": {
          "text": "duppy",
          "tags": [
            "duppy"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 6092181,
      "username": "Dusk-",
      "diffNamePrefixes": [
        "Dusk's"
      ],
      "guestOnly": {
        "required": {
          "text": "dusk-",
          "tags": [
            "dusk-"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "dusk _dusk_",
          "tags": [
            "dusk",
            "_dusk_"
          ]
        }
      }
    },
    {
      "userId": 6506484,
      "username": "duski",
      "diffNamePrefixes": [
        "duski's"
      ],
      "guestOnly": {
        "required": {
          "text": "duski",
          "tags": [
            "duski"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 4689256,
      "username": "eae",
      "diffNamePrefixes": [
        "flr's"
      ],
      "guestOnly": {
        "required": {
          "text": "eae",
          "tags": [
            "eae"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "flr",
          "tags": [
            "flr"
          ]
        }
      }
    },
    {
      "userId": 4069690,
      "username": "Ectomic",
      "diffNamePrefixes": [
        "Ectomic's"
      ],
      "guestOnly": {
        "required": {
          "text": "ectomic",
          "tags": [
            "ectomic"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 7453536,
      "username": "EJ__",
      "diffNamePrefixes": [
        "EJ's"
      ],
      "guestOnly": {
        "required": {
          "text": "ej__",
          "tags": [
            "ej__"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9119501,
      "username": "ekumea1123",
      "diffNamePrefixes": [
        "ekumea's"
      ],
      "guestOnly": {
        "required": {
          "text": "ekumea1123",
          "tags": [
            "ekumea1123"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9713372,
      "username": "Eloxrad",
      "diffNamePrefixes": [
        "Eloxrad's"
      ],
      "guestOnly": {
        "required": {
          "text": "eloxrad",
          "tags": [
            "eloxrad"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 15191942,
      "username": "Eltigant",
      "diffNamePrefixes": [
        "Eltigant's"
      ],
      "guestOnly": {
        "required": {
          "text": "eltigant",
          "tags": [
            "eltigant"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 21203707,
      "username": "emifuu",
      "diffNamePrefixes": [
        "emifuu's"
      ],
      "guestOnly": {
        "required": {
          "text": "emifuu",
          "tags": [
            "emifuu"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "katk1",
          "tags": [
            "katk1"
          ]
        }
      }
    },
    {
      "userId": 16320311,
      "username": "Eriha",
      "diffNamePrefixes": [
        "Eriha's"
      ],
      "guestOnly": {
        "required": {
          "text": "eriha",
          "tags": [
            "eriha"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 22522738,
      "username": "Erowdi",
      "diffNamePrefixes": [
        "Erowdi's"
      ],
      "guestOnly": {
        "required": {
          "text": "erowdi",
          "tags": [
            "erowdi"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9057823,
      "username": "Escocyan",
      "diffNamePrefixes": [
        "Esco's"
      ],
      "guestOnly": {
        "required": {
          "text": "escocyan",
          "tags": [
            "escocyan"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "esconyan",
          "tags": [
            "esconyan"
          ]
        }
      }
    },
    {
      "userId": 20882798,
      "username": "FabriGamer84",
      "diffNamePrefixes": [
        "Fabri's",
        "FG84's"
      ],
      "guestOnly": {
        "required": {
          "text": "fabrigamer84",
          "tags": [
            "fabrigamer84"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "fg84",
          "tags": [
            "fg84"
          ]
        }
      }
    },
    {
      "userId": 13157438,
      "username": "faheen",
      "diffNamePrefixes": [
        "faheen's"
      ],
      "guestOnly": {
        "required": {
          "text": "faheen",
          "tags": [
            "faheen"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 845733,
      "username": "Faputa",
      "diffNamePrefixes": [
        "Fapu's"
      ],
      "guestOnly": {
        "required": {
          "text": "faputa",
          "tags": [
            "faputa"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 2900881,
      "username": "FastBoy",
      "diffNamePrefixes": [
        "FastBoy's"
      ],
      "guestOnly": {
        "required": {
          "text": "fastboy",
          "tags": [
            "fastboy"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 30109442,
      "username": "Femme Soule",
      "diffNamePrefixes": [
        "Hataya's"
      ],
      "guestOnly": {
        "required": {
          "text": "femme soule",
          "tags": [
            "femme",
            "soule"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "hataya femme_soule",
          "tags": [
            "hataya",
            "femme_soule"
          ]
        }
      }
    },
    {
      "userId": 13660273,
      "username": "fhz",
      "diffNamePrefixes": [
        "Fin's"
      ],
      "guestOnly": {
        "required": {
          "text": "fhz",
          "tags": [
            "fhz"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "finhazel",
          "tags": [
            "finhazel"
          ]
        }
      }
    },
    {
      "userId": 274072,
      "username": "Firce777",
      "diffNamePrefixes": [
        "Firce777's"
      ],
      "guestOnly": {
        "required": {
          "text": "firce777",
          "tags": [
            "firce777"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 7479684,
      "username": "Foxeru",
      "diffNamePrefixes": [
        "Foxeru's"
      ],
      "guestOnly": {
        "required": {
          "text": "foxeru",
          "tags": [
            "foxeru"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 4230454,
      "username": "Froskya",
      "diffNamePrefixes": [
        "Froskya's"
      ],
      "guestOnly": {
        "required": {
          "text": "froskya",
          "tags": [
            "froskya"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "revialink",
          "tags": [
            "revialink"
          ]
        }
      }
    },
    {
      "userId": 7612550,
      "username": "frukoyurdakul",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "frukoyurdakul",
          "tags": [
            "frukoyurdakul"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 2164993,
      "username": "Fynbi",
      "diffNamePrefixes": [
        "Fyn's"
      ],
      "guestOnly": {
        "required": {
          "text": "fynbi",
          "tags": [
            "fynbi"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "finnb",
          "tags": [
            "finnb"
          ]
        }
      }
    },
    {
      "userId": 11294546,
      "username": "G G G G G",
      "diffNamePrefixes": [
        "5G's"
      ],
      "guestOnly": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "g_g_g_g_g",
          "tags": [
            "g_g_g_g_g"
          ]
        },
        "optional": {
          "text": "5g ggggg inveko_",
          "tags": [
            "5g",
            "ggggg",
            "inveko_"
          ]
        }
      }
    },
    {
      "userId": 9856910,
      "username": "Gamelan4",
      "diffNamePrefixes": [
        "Gamelan's"
      ],
      "guestOnly": {
        "required": {
          "text": "gamelan4",
          "tags": [
            "gamelan4"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 2849992,
      "username": "Garden",
      "diffNamePrefixes": [
        "Garden's"
      ],
      "guestOnly": {
        "required": {
          "text": "garden",
          "tags": [
            "garden"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 5938161,
      "username": "gaston_2199",
      "diffNamePrefixes": [
        "2199's"
      ],
      "guestOnly": {
        "required": {
          "text": "gaston_2199",
          "tags": [
            "gaston_2199"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 4455632,
      "username": "gecho",
      "diffNamePrefixes": [
        "gecho's"
      ],
      "guestOnly": {
        "required": {
          "text": "gecho",
          "tags": [
            "gecho"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 3196091,
      "username": "Genjuro",
      "diffNamePrefixes": [
        "Genjuro's"
      ],
      "guestOnly": {
        "required": {
          "text": "genjuro",
          "tags": [
            "genjuro"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 16456158,
      "username": "Gholdengo",
      "diffNamePrefixes": [
        "Gholdengo's"
      ],
      "guestOnly": {
        "required": {
          "text": "gholdengo",
          "tags": [
            "gholdengo"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "optimus prime optimus_prime",
          "tags": [
            "optimus",
            "prime",
            "optimus_prime"
          ]
        }
      }
    },
    {
      "userId": 12453848,
      "username": "Glassive",
      "diffNamePrefixes": [
        "Glassive's"
      ],
      "guestOnly": {
        "required": {
          "text": "glassive",
          "tags": [
            "glassive"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9540073,
      "username": "Grape_Tea",
      "diffNamePrefixes": [
        "G-Tea's"
      ],
      "guestOnly": {
        "required": {
          "text": "grape_tea",
          "tags": [
            "grape_tea"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "tamakagi2000",
          "tags": [
            "tamakagi2000"
          ]
        }
      }
    },
    {
      "userId": 8693851,
      "username": "Greenshell",
      "diffNamePrefixes": [
        "Green's"
      ],
      "guestOnly": {
        "required": {
          "text": "greenshell",
          "tags": [
            "greenshell"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "homielove",
          "tags": [
            "homielove"
          ]
        }
      }
    },
    {
      "userId": 30496573,
      "username": "Gsuncraft",
      "diffNamePrefixes": [
        "Gsun's"
      ],
      "guestOnly": {
        "required": {
          "text": "gsuncraft",
          "tags": [
            "gsuncraft"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 8712289,
      "username": "h3oCharles",
      "diffNamePrefixes": [
        "h3oCharles'"
      ],
      "guestOnly": {
        "required": {
          "text": "h3ocharles",
          "tags": [
            "h3ocharles"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 16650552,
      "username": "HaLTi",
      "diffNamePrefixes": [
        "HaLTi's"
      ],
      "guestOnly": {
        "required": {
          "text": "halti",
          "tags": [
            "halti"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 4601806,
      "username": "Hana Hayashi",
      "diffNamePrefixes": [
        "Hana Hayashi's"
      ],
      "guestOnly": {
        "required": {
          "text": "hana hayashi",
          "tags": [
            "hana",
            "hayashi"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "hana_hayashi",
          "tags": [
            "hana_hayashi"
          ]
        }
      }
    },
    {
      "userId": 14752579,
      "username": "Hashifuzu",
      "diffNamePrefixes": [
        "Hashi's"
      ],
      "guestOnly": {
        "required": {
          "text": "hashifuzu",
          "tags": [
            "hashifuzu"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "yui funami",
          "tags": [
            "yui",
            "funami"
          ]
        }
      }
    },
    {
      "userId": 9950381,
      "username": "Haypzeh",
      "diffNamePrefixes": [
        "hpz's"
      ],
      "guestOnly": {
        "required": {
          "text": "haypzeh",
          "tags": [
            "haypzeh"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "hpz",
          "tags": [
            "hpz"
          ]
        }
      }
    },
    {
      "userId": 13681283,
      "username": "HEAVENLY MOON",
      "diffNamePrefixes": [
        "HEAVENLY MOON's"
      ],
      "guestOnly": {
        "required": {
          "text": "heavenly moon",
          "tags": [
            "heavenly",
            "moon"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ginjani",
          "tags": [
            "ginjani"
          ]
        }
      }
    },
    {
      "userId": 34750396,
      "username": "heitonto",
      "diffNamePrefixes": [
        "heitonto's"
      ],
      "guestOnly": {
        "required": {
          "text": "heitonto",
          "tags": [
            "heitonto"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 4050738,
      "username": "HiroK",
      "diffNamePrefixes": [
        "HiroK's"
      ],
      "guestOnly": {
        "required": {
          "text": "hirok",
          "tags": [
            "hirok"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 22172595,
      "username": "Hirosheap",
      "diffNamePrefixes": [
        "Hirosheap's"
      ],
      "guestOnly": {
        "required": {
          "text": "hirosheap",
          "tags": [
            "hirosheap"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "hirothefemboy",
          "tags": [
            "hirothefemboy"
          ]
        }
      }
    },
    {
      "userId": 14102976,
      "username": "Hivie",
      "diffNamePrefixes": [
        "Hivie's"
      ],
      "guestOnly": {
        "required": {
          "text": "hivie",
          "tags": [
            "hivie"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9503098,
      "username": "hoku",
      "diffNamePrefixes": [
        "hoku's"
      ],
      "guestOnly": {
        "required": {
          "text": "hoku",
          "tags": [
            "hoku"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 8071438,
      "username": "Horiiizon",
      "diffNamePrefixes": [
        "Horiiizon's"
      ],
      "guestOnly": {
        "required": {
          "text": "horiiizon",
          "tags": [
            "horiiizon"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9892196,
      "username": "Hoshikuz",
      "diffNamePrefixes": [
        "Hoshikuz's"
      ],
      "guestOnly": {
        "required": {
          "text": "hoshikuz",
          "tags": [
            "hoshikuz"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "[karcher] 2 [karcher]_2",
          "tags": [
            "[karcher]",
            "2",
            "[karcher]_2"
          ]
        }
      }
    },
    {
      "userId": 6044237,
      "username": "huu",
      "diffNamePrefixes": [
        "huu's"
      ],
      "guestOnly": {
        "required": {
          "text": "huu",
          "tags": [
            "huu"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "huuishuu",
          "tags": [
            "huuishuu"
          ]
        }
      }
    },
    {
      "userId": 14563850,
      "username": "Hyrstrill",
      "diffNamePrefixes": [
        "Hyrstrill's"
      ],
      "guestOnly": {
        "required": {
          "text": "hyrstrill",
          "tags": [
            "hyrstrill"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "hurwex",
          "tags": [
            "hurwex"
          ]
        }
      }
    },
    {
      "userId": 14947043,
      "username": "hz404",
      "diffNamePrefixes": [
        "hz404's"
      ],
      "guestOnly": {
        "required": {
          "text": "hz404",
          "tags": [
            "hz404"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 5482401,
      "username": "iceOC",
      "diffNamePrefixes": [
        "iceOC's"
      ],
      "guestOnly": {
        "required": {
          "text": "iceoc",
          "tags": [
            "iceoc"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 3869519,
      "username": "Ideal",
      "diffNamePrefixes": [
        "Ideal's"
      ],
      "guestOnly": {
        "required": {
          "text": "ideal",
          "tags": [
            "ideal"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "Idealism",
          "tags": [
            "idealism"
          ]
        }
      }
    },
    {
      "userId": 4007649,
      "username": "ikin5050",
      "diffNamePrefixes": [
        "ikin's"
      ],
      "guestOnly": {
        "required": {
          "text": "ikin5050",
          "tags": [
            "ikin5050"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 8767392,
      "username": "ILOVEMARISA",
      "diffNamePrefixes": [
        "ILOVEMARISA's"
      ],
      "guestOnly": {
        "required": {
          "text": "ilovemarisa",
          "tags": [
            "ilovemarisa"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 4964596,
      "username": "iloveyou4ever",
      "diffNamePrefixes": [
        "ily4's"
      ],
      "guestOnly": {
        "required": {
          "text": "iloveyou4ever",
          "tags": [
            "iloveyou4ever"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 22907037,
      "username": "Invisible O",
      "diffNamePrefixes": [
        "Invisible's"
      ],
      "guestOnly": {
        "required": {
          "text": "invisible o",
          "tags": [
            "invisible",
            "o"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "invisibleo invisible_o",
          "tags": [
            "invisibleo",
            "invisible_o"
          ]
        }
      }
    },
    {
      "userId": 8005579,
      "username": "iRedi",
      "diffNamePrefixes": [
        "iRedi's"
      ],
      "guestOnly": {
        "required": {
          "text": "iredi",
          "tags": [
            "iredi"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 10678230,
      "username": "Irone OSU",
      "diffNamePrefixes": [
        "Irone's"
      ],
      "guestOnly": {
        "required": {
          "text": "irone osu",
          "tags": [
            "irone",
            "osu"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "irone_osu",
          "tags": [
            "irone_osu"
          ]
        }
      }
    },
    {
      "userId": 8503743,
      "username": "Izzeee",
      "diffNamePrefixes": [
        "ize's"
      ],
      "guestOnly": {
        "required": {
          "text": "izzeee",
          "tags": [
            "izzeee"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ize chatter this dude",
          "tags": [
            "ize",
            "chatter",
            "this",
            "dude"
          ]
        }
      }
    },
    {
      "userId": 8011704,
      "username": "J a c k y",
      "diffNamePrefixes": [
        "J a c k y's"
      ],
      "guestOnly": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "j a c k y",
          "tags": [
            "j",
            "a",
            "c",
            "k",
            "y"
          ]
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "j_a_c_k_y",
          "tags": [
            "j_a_c_k_y"
          ]
        },
        "optional": {
          "text": "jacky",
          "tags": [
            "jacky"
          ]
        }
      }
    },
    {
      "userId": 3167864,
      "username": "jacky10186",
      "diffNamePrefixes": [
        "10186's"
      ],
      "guestOnly": {
        "required": {
          "text": "jacky10186",
          "tags": [
            "jacky10186"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 2597417,
      "username": "Jaltzu",
      "diffNamePrefixes": [
        "Jaltzu's"
      ],
      "guestOnly": {
        "required": {
          "text": "jaltzu",
          "tags": [
            "jaltzu"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 8601048,
      "username": "JarvisGaming",
      "diffNamePrefixes": [
        "Jarvis'"
      ],
      "guestOnly": {
        "required": {
          "text": "jarvisgaming",
          "tags": [
            "jarvisgaming"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 19951350,
      "username": "Jayceko",
      "diffNamePrefixes": [
        "Jayceko's"
      ],
      "guestOnly": {
        "required": {
          "text": "jayceko",
          "tags": [
            "jayceko"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "koul",
          "tags": [
            "koul"
          ]
        }
      }
    },
    {
      "userId": 605973,
      "username": "Jerry",
      "diffNamePrefixes": [
        "Jerry's"
      ],
      "guestOnly": {
        "required": {
          "text": "jerry",
          "tags": [
            "jerry"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "neppu",
          "tags": [
            "neppu"
          ]
        }
      }
    },
    {
      "userId": 4105747,
      "username": "John Doe",
      "diffNamePrefixes": [
        "John Doe's"
      ],
      "guestOnly": {
        "required": {
          "text": "john doe",
          "tags": [
            "john",
            "doe"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "john_doe johndoe",
          "tags": [
            "john_doe",
            "johndoe"
          ]
        }
      }
    },
    {
      "userId": 15436568,
      "username": "Joltzzz",
      "diffNamePrefixes": [
        "Joltzzz's"
      ],
      "guestOnly": {
        "required": {
          "text": "joltzzz",
          "tags": [
            "joltzzz"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 3653035,
      "username": "Jonarwhal",
      "diffNamePrefixes": [
        "Jon's"
      ],
      "guestOnly": {
        "required": {
          "text": "jonarwhal",
          "tags": [
            "jonarwhal"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "jonawaga",
          "tags": [
            "jonawaga"
          ]
        }
      }
    },
    {
      "userId": 1165475,
      "username": "JUDYDANNY",
      "diffNamePrefixes": [
        "JuDa's"
      ],
      "guestOnly": {
        "required": {
          "text": "judydanny",
          "tags": [
            "judydanny"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 14272451,
      "username": "Juztan",
      "diffNamePrefixes": [
        "Juztan's"
      ],
      "guestOnly": {
        "required": {
          "text": "Juztan",
          "tags": [
            "juztan"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 17664300,
      "username": "K a y o k o",
      "diffNamePrefixes": [
        "Kayoko's"
      ],
      "guestOnly": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "k_a_y_o_k_o",
          "tags": [
            "k_a_y_o_k_o"
          ]
        },
        "optional": {
          "text": "kayoko sammu",
          "tags": [
            "kayoko",
            "sammu"
          ]
        }
      }
    },
    {
      "userId": 11334594,
      "username": "K4L1",
      "diffNamePrefixes": [
        "K4L1's"
      ],
      "guestOnly": {
        "required": {
          "text": "k4l1",
          "tags": [
            "k4l1"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 19148438,
      "username": "K8107",
      "diffNamePrefixes": [
        "K8107's"
      ],
      "guestOnly": {
        "required": {
          "text": "k8107",
          "tags": [
            "k8107"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "kalmlpv mizkifanboy",
          "tags": [
            "kalmlpv",
            "mizkifanboy"
          ]
        }
      }
    },
    {
      "userId": 9274708,
      "username": "kageminori",
      "diffNamePrefixes": [
        "kageminori's"
      ],
      "guestOnly": {
        "required": {
          "text": "kageminori",
          "tags": [
            "kageminori"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "katagiri k_a_t_a_g_i_r_i albionshallah randelman4ik",
          "tags": [
            "katagiri",
            "k_a_t_a_g_i_r_i",
            "albionshallah",
            "randelman4ik"
          ]
        }
      }
    },
    {
      "userId": 394326,
      "username": "kanpakyin",
      "diffNamePrefixes": [
        "Kanpakyin's"
      ],
      "guestOnly": {
        "required": {
          "text": "kanpakyin",
          "tags": [
            "kanpakyin"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "kpy",
          "tags": [
            "kpy"
          ]
        }
      }
    },
    {
      "userId": 6177263,
      "username": "Kasumi-sama",
      "diffNamePrefixes": [
        "Kasumi-sama's"
      ],
      "guestOnly": {
        "required": {
          "text": "kasumi-sama",
          "tags": [
            "kasumi-sama"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 11992585,
      "username": "KawaiiBass",
      "diffNamePrefixes": [
        "KawaiiBass's"
      ],
      "guestOnly": {
        "required": {
          "text": "kawaiibass",
          "tags": [
            "kawaiibass"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 920861,
      "username": "-Kazu-",
      "diffNamePrefixes": [
        "Kazu's",
        "Kiel's"
      ],
      "guestOnly": {
        "required": {
          "text": "-kazu-",
          "tags": [
            "-kazu-"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 29978316,
      "username": "-Kazuha",
      "diffNamePrefixes": [
        "-Kazuha's"
      ],
      "guestOnly": {
        "required": {
          "text": "-kazuha",
          "tags": [
            "-kazuha"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 480689,
      "username": "Kin",
      "diffNamePrefixes": [
        "Kin's"
      ],
      "guestOnly": {
        "required": {
          "text": "kin",
          "tags": [
            "kin"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 7625535,
      "username": "Kingo",
      "diffNamePrefixes": [
        "Kingo's"
      ],
      "guestOnly": {
        "required": {
          "text": "kingo",
          "tags": [
            "kingo"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 14433939,
      "username": "Kioshinxs",
      "diffNamePrefixes": [
        "Kio's"
      ],
      "guestOnly": {
        "required": {
          "text": "kioshinxs",
          "tags": [
            "kioshinxs"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9551196,
      "username": "kiyozi11",
      "diffNamePrefixes": [
        "kiyo's"
      ],
      "guestOnly": {
        "required": {
          "text": "kiyozi11",
          "tags": [
            "kiyozi11"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 6922240,
      "username": "knibblet",
      "diffNamePrefixes": [
        "knibblet's"
      ],
      "guestOnly": {
        "required": {
          "text": "knibblet",
          "tags": [
            "knibblet"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 34027024,
      "username": "knzk1234",
      "diffNamePrefixes": [
        "knzk's"
      ],
      "guestOnly": {
        "required": {
          "text": "knzk1234",
          "tags": [
            "knzk1234"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "uise",
          "tags": [
            "uise"
          ]
        }
      }
    },
    {
      "userId": 1980256,
      "username": "komasy",
      "diffNamePrefixes": [
        "komasy's"
      ],
      "guestOnly": {
        "required": {
          "text": "komasy",
          "tags": [
            "komasy"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 28284695,
      "username": "KONAMIKAN",
      "diffNamePrefixes": [
        "KONA's"
      ],
      "guestOnly": {
        "required": {
          "text": "konamikan",
          "tags": [
            "konamikan"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 533502,
      "username": "Konpaku Sariel",
      "diffNamePrefixes": [
        "Sariel's"
      ],
      "guestOnly": {
        "required": {
          "text": "konpaku sariel",
          "tags": [
            "konpaku",
            "sariel"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 31770077,
      "username": "-Koppe-",
      "diffNamePrefixes": [
        "Koppe's"
      ],
      "guestOnly": {
        "required": {
          "text": "-koppe-",
          "tags": [
            "-koppe-"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "koppe gunzotamamura",
          "tags": [
            "koppe",
            "gunzotamamura"
          ]
        }
      }
    },
    {
      "userId": 17540374,
      "username": "krytwal",
      "diffNamePrefixes": [
        "Krytwal's"
      ],
      "guestOnly": {
        "required": {
          "text": "krytwal",
          "tags": [
            "krytwal"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 15218817,
      "username": "Ksyro_",
      "diffNamePrefixes": [
        "Ksyro's"
      ],
      "guestOnly": {
        "required": {
          "text": "ksyro_",
          "tags": [
            "ksyro_"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 1259391,
      "username": "Kulalaying",
      "diffNamePrefixes": [
        "Kuling's"
      ],
      "guestOnly": {
        "required": {
          "text": "kulalaying",
          "tags": [
            "kulalaying"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "eyenine",
          "tags": [
            "eyenine"
          ]
        }
      }
    },
    {
      "userId": 17302272,
      "username": "Kurumiism",
      "diffNamePrefixes": [
        "Kuru's"
      ],
      "guestOnly": {
        "required": {
          "text": "kurumiism",
          "tags": [
            "kurumiism"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 15118934,
      "username": "KyeX",
      "diffNamePrefixes": [
        "KyeX's"
      ],
      "guestOnly": {
        "required": {
          "text": "kyex",
          "tags": [
            "kyex"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 8145223,
      "username": "Kyoumo",
      "diffNamePrefixes": [
        "Kyoumo's"
      ],
      "guestOnly": {
        "required": {
          "text": "kyoumo",
          "tags": [
            "kyoumo"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 10457907,
      "username": "KyouRekii87",
      "diffNamePrefixes": [
        "Rekii's"
      ],
      "guestOnly": {
        "required": {
          "text": "kyourekii87",
          "tags": [
            "kyourekii87"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 4557972,
      "username": "Lamery",
      "diffNamePrefixes": [
        "Lamery's"
      ],
      "guestOnly": {
        "required": {
          "text": "lamery",
          "tags": [
            "lamery"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 14800030,
      "username": "layxa",
      "diffNamePrefixes": [
        "layxa's"
      ],
      "guestOnly": {
        "required": {
          "text": "layxa",
          "tags": [
            "layxa"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 4719175,
      "username": "Lefty3",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "lefty3",
          "tags": [
            "lefty3"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 15397129,
      "username": "Lexa14",
      "diffNamePrefixes": [
        "Lexa's"
      ],
      "guestOnly": {
        "required": {
          "text": "lexa14",
          "tags": [
            "lexa14"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 8573172,
      "username": "Lightedd",
      "diffNamePrefixes": [
        "Lightedd's"
      ],
      "guestOnly": {
        "required": {
          "text": "lightedd",
          "tags": [
            "lightedd"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 33754270,
      "username": "linedcolt",
      "diffNamePrefixes": [
        "linedcolt's"
      ],
      "guestOnly": {
        "required": {
          "text": "linedcolt",
          "tags": [
            "linedcolt"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 23322958,
      "username": "Linkff001",
      "diffNamePrefixes": [
        "Linkff's"
      ],
      "guestOnly": {
        "required": {
          "text": "linkff001",
          "tags": [
            "linkff001"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 71366,
      "username": "Loctav",
      "diffNamePrefixes": [
        "Loctav's"
      ],
      "guestOnly": {
        "required": {
          "text": "loctav",
          "tags": [
            "loctav"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 1255920,
      "username": "Lost The Lights",
      "diffNamePrefixes": [
        "LTL's"
      ],
      "guestOnly": {
        "required": {
          "text": "lost the lights",
          "tags": [
            "lost",
            "the",
            "lights"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ltl",
          "tags": [
            "ltl"
          ]
        }
      }
    },
    {
      "userId": 30370354,
      "username": "LostF4te",
      "diffNamePrefixes": [
        "Lost's"
      ],
      "guestOnly": {
        "required": {
          "text": "lostf4te",
          "tags": [
            "lostf4te"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 16845442,
      "username": "Lucho",
      "diffNamePrefixes": [
        "Lucho's"
      ],
      "guestOnly": {
        "required": {
          "text": "lucho",
          "tags": [
            "lucho"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ayudame por fa",
          "tags": [
            "ayudame",
            "por",
            "fa"
          ]
        }
      }
    },
    {
      "userId": 35979834,
      "username": "LuisGames",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "luisgames",
          "tags": [
            "luisgames"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 6256027,
      "username": "Lumenite-",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "lumenite-",
          "tags": [
            "lumenite-"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "taikocracy incandescence",
          "tags": [
            "taikocracy",
            "incandescence"
          ]
        }
      }
    },
    {
      "userId": 25689188,
      "username": "LunarSticks",
      "diffNamePrefixes": [
        "LunarSticks'"
      ],
      "guestOnly": {
        "required": {
          "text": "lunarsticks",
          "tags": [
            "lunarsticks"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "[lunar]_sticks [lunar] sticks",
          "tags": [
            "[lunar]_sticks",
            "[lunar]",
            "sticks"
          ]
        }
      }
    },
    {
      "userId": 22504149,
      "username": "LuroxS",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "luroxs",
          "tags": [
            "luroxs"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 11357694,
      "username": "Lycanthrope",
      "diffNamePrefixes": [
        "Lycan's"
      ],
      "guestOnly": {
        "required": {
          "text": "lycanthrope",
          "tags": [
            "lycanthrope"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "broadsword liku the law the_law",
          "tags": [
            "broadsword",
            "liku",
            "the",
            "law",
            "the_law"
          ]
        }
      }
    },
    {
      "userId": 12615278,
      "username": "Maeda",
      "diffNamePrefixes": [
        "Maeda's"
      ],
      "guestOnly": {
        "required": {
          "text": "maeda",
          "tags": [
            "maeda"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 5115345,
      "username": "mafuyun",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "mafuyun",
          "tags": [
            "mafuyun"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "xpokn",
          "tags": [
            "xpokn"
          ]
        }
      }
    },
    {
      "userId": 14106312,
      "username": "Maiiy",
      "diffNamePrefixes": [
        "Maiiy's"
      ],
      "guestOnly": {
        "required": {
          "text": "maiiy",
          "tags": [
            "maiiy"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 14520910,
      "username": "Maimaing",
      "diffNamePrefixes": [
        "Maimai's"
      ],
      "guestOnly": {
        "required": {
          "text": "maimaing",
          "tags": [
            "maimaing"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 156215,
      "username": "Mapper 31",
      "diffNamePrefixes": [
        "31's"
      ],
      "guestOnly": {
        "required": {
          "text": "mapper 31",
          "tags": [
            "mapper",
            "31"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "mapper_31 samiljul",
          "tags": [
            "mapper_31",
            "samiljul"
          ]
        }
      }
    },
    {
      "userId": 7183087,
      "username": "mareep",
      "diffNamePrefixes": [
        "Mareep's"
      ],
      "guestOnly": {
        "required": {
          "text": "mareep",
          "tags": [
            "mareep"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "daanny schmidley",
          "tags": [
            "daanny",
            "schmidley"
          ]
        }
      }
    },
    {
      "userId": 16494567,
      "username": "-Maruko-",
      "diffNamePrefixes": [
        "Maruko's"
      ],
      "guestOnly": {
        "required": {
          "text": "-maruko-",
          "tags": [
            "-maruko-"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 6447505,
      "username": "maxie",
      "diffNamePrefixes": [
        "maxie's"
      ],
      "guestOnly": {
        "required": {
          "text": "maxie",
          "tags": [
            "maxie"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9152166,
      "username": "Mayano",
      "diffNamePrefixes": [
        "Mayano's"
      ],
      "guestOnly": {
        "required": {
          "text": "mayano",
          "tags": [
            "mayano"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 17797595,
      "username": "Meguminx_MAS",
      "diffNamePrefixes": [
        "Megu's"
      ],
      "guestOnly": {
        "required": {
          "text": "meguminx_mas",
          "tags": [
            "meguminx_mas"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "my_angel_seia my_angel_subaru my angel seia subaru meguminx_",
          "tags": [
            "my_angel_seia",
            "my_angel_subaru",
            "my",
            "angel",
            "seia",
            "subaru",
            "meguminx_"
          ]
        }
      }
    },
    {
      "userId": 12565402,
      "username": "meiqth",
      "diffNamePrefixes": [
        "meiqth's"
      ],
      "guestOnly": {
        "required": {
          "text": "meiqth",
          "tags": [
            "meiqth"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 6775507,
      "username": "Melissa",
      "diffNamePrefixes": [
        "Melissa's"
      ],
      "guestOnly": {
        "required": {
          "text": "melissa",
          "tags": [
            "melissa"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 2345156,
      "username": "Mew",
      "diffNamePrefixes": [
        "Mew's"
      ],
      "guestOnly": {
        "required": {
          "text": "mew",
          "tags": [
            "mew"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "mew104",
          "tags": [
            "mew104"
          ]
        }
      }
    },
    {
      "userId": 8834793,
      "username": "MicSup08",
      "diffNamePrefixes": [
        "MicSup's"
      ],
      "guestOnly": {
        "required": {
          "text": "micsup08",
          "tags": [
            "micsup08"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 1506011,
      "username": "Mid",
      "diffNamePrefixes": [
        "Mid's"
      ],
      "guestOnly": {
        "required": {
          "text": "mid",
          "tags": [
            "mid"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "miyoi midnaait reficul",
          "tags": [
            "miyoi",
            "midnaait",
            "reficul"
          ]
        }
      }
    },
    {
      "userId": 3083539,
      "username": "Minami-Kotori",
      "diffNamePrefixes": [
        "Kotori's"
      ],
      "guestOnly": {
        "required": {
          "text": "minami-kotori",
          "tags": [
            "minami-kotori"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "balexi minami kotori",
          "tags": [
            "balexi",
            "minami",
            "kotori"
          ]
        }
      }
    },
    {
      "userId": 9623142,
      "username": "Minh",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "minh",
          "tags": [
            "minh"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "davidminh0111",
          "tags": [
            "davidminh0111"
          ]
        }
      }
    },
    {
      "userId": 10021819,
      "username": "Minion24",
      "diffNamePrefixes": [
        "Minion's"
      ],
      "guestOnly": {
        "required": {
          "text": "minion24",
          "tags": [
            "minion24"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 966210,
      "username": "mintong89",
      "diffNamePrefixes": [
        "mint's"
      ],
      "guestOnly": {
        "required": {
          "text": "mintong89",
          "tags": [
            "mintong89"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 11880324,
      "username": "Miunagi",
      "diffNamePrefixes": [
        "Miunagi's"
      ],
      "guestOnly": {
        "required": {
          "text": "miunagi",
          "tags": [
            "miunagi"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 12630336,
      "username": "miwoo",
      "diffNamePrefixes": [
        "miwoo's"
      ],
      "guestOnly": {
        "required": {
          "text": "miwoo",
          "tags": [
            "miwoo"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 8027517,
      "username": "miyagishima",
      "diffNamePrefixes": [
        "miyagishima's"
      ],
      "guestOnly": {
        "required": {
          "text": "miyagishima",
          "tags": [
            "miyagishima"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 128993,
      "username": "MMzz",
      "diffNamePrefixes": [
        "MM's"
      ],
      "guestOnly": {
        "required": {
          "text": "mmzz",
          "tags": [
            "mmzz"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 14708449,
      "username": "Molybdenum",
      "diffNamePrefixes": [
        "Molybdenum's"
      ],
      "guestOnly": {
        "required": {
          "text": "molybdenum",
          "tags": [
            "molybdenum"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 13857986,
      "username": "MrCB",
      "diffNamePrefixes": [
        "Klarion's"
      ],
      "guestOnly": {
        "required": {
          "text": "mrcb",
          "tags": [
            "mrcb"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "klarion",
          "tags": [
            "klarion"
          ]
        }
      }
    },
    {
      "userId": 14036825,
      "username": "MTNTWarz",
      "diffNamePrefixes": [
        "MTNT's"
      ],
      "guestOnly": {
        "required": {
          "text": "mtntwarz",
          "tags": [
            "mtntwarz"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 26454214,
      "username": "My Angel Eru",
      "diffNamePrefixes": [
        "Eru's"
      ],
      "guestOnly": {
        "required": {
          "text": "my angel eru",
          "tags": [
            "my",
            "angel",
            "eru"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ntefy_",
          "tags": [
            "ntefy_"
          ]
        }
      }
    },
    {
      "userId": 30951432,
      "username": "My Angel Herta",
      "diffNamePrefixes": [
        "Herta's"
      ],
      "guestOnly": {
        "required": {
          "text": "my angel herta",
          "tags": [
            "my",
            "angel",
            "herta"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 8273098,
      "username": "My Angel Koishi",
      "diffNamePrefixes": [
        "Sar7's"
      ],
      "guestOnly": {
        "required": {
          "text": "my angel koishi",
          "tags": [
            "my",
            "angel",
            "koishi"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "my_angel_koishi sar7",
          "tags": [
            "my_angel_koishi",
            "sar7"
          ]
        }
      }
    },
    {
      "userId": 24587831,
      "username": "My Angel Noah",
      "diffNamePrefixes": [
        "Noah's"
      ],
      "guestOnly": {
        "required": {
          "text": "my angel noah",
          "tags": [
            "my",
            "angel",
            "noah"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "my_angel_noah",
          "tags": [
            "my_angel_noah"
          ]
        }
      }
    },
    {
      "userId": 32179762,
      "username": "My Angel Shinku",
      "diffNamePrefixes": [
        "Shinku's"
      ],
      "guestOnly": {
        "required": {
          "text": "my angel shinku",
          "tags": [
            "my",
            "angel",
            "shinku"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "pafeeeeb",
          "tags": [
            "pafeeeeb"
          ]
        }
      }
    },
    {
      "userId": 35793369,
      "username": "-MyDearMoments-",
      "diffNamePrefixes": [
        "ter3q's"
      ],
      "guestOnly": {
        "required": {
          "text": "-mydearmoments-",
          "tags": [
            "-mydearmoments-"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ter3q",
          "tags": [
            "ter3q"
          ]
        }
      }
    },
    {
      "userId": 11341131,
      "username": "N a N a",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "n_a_n_a",
          "tags": [
            "n_a_n_a"
          ]
        },
        "optional": {
          "text": "nana",
          "tags": [
            "nana"
          ]
        }
      }
    },
    {
      "userId": 22747806,
      "username": "na7yuta_osu",
      "diffNamePrefixes": [
        "7yuta's"
      ],
      "guestOnly": {
        "required": {
          "text": "na7yuta_osu",
          "tags": [
            "na7yuta_osu"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 30114023,
      "username": "NaNaHiDa",
      "diffNamePrefixes": [
        "HiDa's"
      ],
      "guestOnly": {
        "required": {
          "text": "nanahida",
          "tags": [
            "nanahida"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "west01",
          "tags": [
            "west01"
          ]
        }
      }
    },
    {
      "userId": 7231722,
      "username": "nananass",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "nananass",
          "tags": [
            "nananass"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "nass",
          "tags": [
            "nass"
          ]
        }
      }
    },
    {
      "userId": 5364763,
      "username": "Nao Tomori",
      "diffNamePrefixes": [
        "Nao's"
      ],
      "guestOnly": {
        "required": {
          "text": "nao tomori",
          "tags": [
            "nao",
            "tomori"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "naotoshi",
          "tags": [
            "naotoshi"
          ]
        }
      }
    },
    {
      "userId": 10446922,
      "username": "Naoise",
      "diffNamePrefixes": [
        "Naoise's"
      ],
      "guestOnly": {
        "required": {
          "text": "naoise",
          "tags": [
            "naoise"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 876419,
      "username": "Nardoxyribonucleic",
      "diffNamePrefixes": [
        "Nardo's"
      ],
      "guestOnly": {
        "required": {
          "text": "nardoxyribonucleic",
          "tags": [
            "nardoxyribonucleic"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 522188,
      "username": "Naryuga",
      "diffNamePrefixes": [
        "Naryuga's"
      ],
      "guestOnly": {
        "required": {
          "text": "naryuga",
          "tags": [
            "naryuga"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 6582864,
      "username": "Nekoharu",
      "diffNamePrefixes": [
        "Nekoharu's"
      ],
      "guestOnly": {
        "required": {
          "text": "nekoharu",
          "tags": [
            "nekoharu"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 1561995,
      "username": "neonat",
      "diffNamePrefixes": [
        "neonat's"
      ],
      "guestOnly": {
        "required": {
          "text": "neonat",
          "tags": [
            "neonat"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 11311583,
      "username": "Ness_Okey",
      "diffNamePrefixes": [
        "Ness'"
      ],
      "guestOnly": {
        "required": {
          "text": "ness_okey",
          "tags": [
            "ness_okey"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ness okay ness_okay okey",
          "tags": [
            "ness",
            "okay",
            "ness_okay",
            "okey"
          ]
        }
      }
    },
    {
      "userId": 14269506,
      "username": "nevqr",
      "diffNamePrefixes": [
        "never's"
      ],
      "guestOnly": {
        "required": {
          "text": "nevqr",
          "tags": [
            "nevqr"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "never",
          "tags": [
            "never"
          ]
        }
      }
    },
    {
      "userId": 5991961,
      "username": "Ney",
      "diffNamePrefixes": [
        "Ney's"
      ],
      "guestOnly": {
        "required": {
          "text": "ney",
          "tags": [
            "ney"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "n1doking",
          "tags": [
            "n1doking"
          ]
        }
      }
    },
    {
      "userId": 4956097,
      "username": "Nifty",
      "diffNamePrefixes": [
        "Nifty's"
      ],
      "guestOnly": {
        "required": {
          "text": "nifty",
          "tags": [
            "nifty"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 30481748,
      "username": "Nintendo 64",
      "diffNamePrefixes": [
        "N64's"
      ],
      "guestOnly": {
        "required": {
          "text": "nintendo 64",
          "tags": [
            "nintendo",
            "64"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "nintendoisgood n64 nintendo_64",
          "tags": [
            "nintendoisgood",
            "n64",
            "nintendo_64"
          ]
        }
      }
    },
    {
      "userId": 29690433,
      "username": "Ninym_",
      "diffNamePrefixes": [
        "Ninym's"
      ],
      "guestOnly": {
        "required": {
          "text": "ninym_",
          "tags": [
            "ninym_"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 2496768,
      "username": "Nishizumi",
      "diffNamePrefixes": [
        "Nishizumi's"
      ],
      "guestOnly": {
        "required": {
          "text": "nishizumi",
          "tags": [
            "nishizumi"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 672430,
      "username": "Nofool",
      "diffNamePrefixes": [
        "Nofool's"
      ],
      "guestOnly": {
        "required": {
          "text": "nofool",
          "tags": [
            "nofool"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 11479122,
      "username": "Nostril",
      "diffNamePrefixes": [
        "Nostril's"
      ],
      "guestOnly": {
        "required": {
          "text": "nostril",
          "tags": [
            "nostril"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 7169208,
      "username": "Nozdormu",
      "diffNamePrefixes": [
        "Nozdormu's"
      ],
      "guestOnly": {
        "required": {
          "text": "nozdormu",
          "tags": [
            "nozdormu"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9905079,
      "username": "Nurend",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "nurend",
          "tags": [
            "nurend"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 1910766,
      "username": "Nwolf",
      "diffNamePrefixes": [
        "Nwolf's"
      ],
      "guestOnly": {
        "required": {
          "text": "nwolf",
          "tags": [
            "nwolf"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 36102,
      "username": "Nyan",
      "diffNamePrefixes": [
        "Nyan's"
      ],
      "guestOnly": {
        "required": {
          "text": "nyan",
          "tags": [
            "nyan"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ddrddr125",
          "tags": [
            "ddrddr125"
          ]
        }
      }
    },
    {
      "userId": 6866480,
      "username": "nyanmi-1828",
      "diffNamePrefixes": [
        "23-'s"
      ],
      "guestOnly": {
        "required": {
          "text": "nyanmi-1828",
          "tags": [
            "nyanmi-1828"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 14706521,
      "username": "Ognjen3800",
      "diffNamePrefixes": [
        "Ognjen's"
      ],
      "guestOnly": {
        "required": {
          "text": "ognjen3800",
          "tags": [
            "ognjen3800"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 290128,
      "username": "OnosakiHito",
      "diffNamePrefixes": [
        "Ono's"
      ],
      "guestOnly": {
        "required": {
          "text": "onosakihito",
          "tags": [
            "onosakihito"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ono onosaki hito",
          "tags": [
            "ono",
            "onosaki",
            "hito"
          ]
        }
      }
    },
    {
      "userId": 9864847,
      "username": "overdahedge2015",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "overdahedge2015",
          "tags": [
            "overdahedge2015"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "b0tch3d botched overdahedge2014",
          "tags": [
            "b0tch3d",
            "botched",
            "overdahedge2014"
          ]
        }
      }
    },
    {
      "userId": 980092,
      "username": "Ozu",
      "diffNamePrefixes": [
        "Ozu's"
      ],
      "guestOnly": {
        "required": {
          "text": "ozu",
          "tags": [
            "ozu"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "404 accnotfound 404_accnotfound",
          "tags": [
            "404",
            "accnotfound",
            "404_accnotfound"
          ]
        }
      }
    },
    {
      "userId": 465153,
      "username": "OzzyOzrock",
      "diffNamePrefixes": [
        "Ozzy's"
      ],
      "guestOnly": {
        "required": {
          "text": "ozzyozrock",
          "tags": [
            "ozzyozrock"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ozzy ozrock",
          "tags": [
            "ozzy",
            "ozrock"
          ]
        }
      }
    },
    {
      "userId": 3220708,
      "username": "Pamela Ibis",
      "diffNamePrefixes": [
        "Pamela's"
      ],
      "guestOnly": {
        "required": {
          "text": "pamela ibis",
          "tags": [
            "pamela",
            "ibis"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 14001000,
      "username": "Paraxia",
      "diffNamePrefixes": [
        "Paraxia's"
      ],
      "guestOnly": {
        "required": {
          "text": "paraxia",
          "tags": [
            "paraxia"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 14861282,
      "username": "pastelliano",
      "diffNamePrefixes": [
        "pastel's"
      ],
      "guestOnly": {
        "required": {
          "text": "pastelliano",
          "tags": [
            "pastelliano"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9964420,
      "username": "paz08",
      "diffNamePrefixes": [
        "08's"
      ],
      "guestOnly": {
        "required": {
          "text": "paz08",
          "tags": [
            "paz08"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 165027,
      "username": "Peaceful",
      "diffNamePrefixes": [
        "Peaceful's"
      ],
      "guestOnly": {
        "required": {
          "text": "peaceful",
          "tags": [
            "peaceful"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9463721,
      "username": "Ph0eNiiXZ",
      "diffNamePrefixes": [
        "Ph0eNiiXZ's"
      ],
      "guestOnly": {
        "required": {
          "text": "ph0eniixz",
          "tags": [
            "ph0eniixz"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "phoeniixz phoenix",
          "tags": [
            "phoeniixz",
            "phoenix"
          ]
        }
      }
    },
    {
      "userId": 38937909,
      "username": "plushbun",
      "diffNamePrefixes": [
        "plushbun's"
      ],
      "guestOnly": {
        "required": {
          "text": "plushbun",
          "tags": [
            "plushbun"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 5082685,
      "username": "POCARI SWEAT",
      "diffNamePrefixes": [
        "POCARI's"
      ],
      "guestOnly": {
        "required": {
          "text": "pocari sweat",
          "tags": [
            "pocari",
            "sweat"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 17148657,
      "username": "Poity",
      "diffNamePrefixes": [
        "Poity's"
      ],
      "guestOnly": {
        "required": {
          "text": "poity",
          "tags": [
            "poity"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 12642144,
      "username": "pottee",
      "diffNamePrefixes": [
        "pottee's"
      ],
      "guestOnly": {
        "required": {
          "text": "pottee",
          "tags": [
            "pottee"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "poxteychiz potechi",
          "tags": [
            "poxteychiz",
            "potechi"
          ]
        }
      }
    },
    {
      "userId": 17050115,
      "username": "qish",
      "diffNamePrefixes": [
        "qish's"
      ],
      "guestOnly": {
        "required": {
          "text": "qish",
          "tags": [
            "qish"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 766371,
      "username": "qoot8123",
      "diffNamePrefixes": [
        "qoot8123's"
      ],
      "guestOnly": {
        "required": {
          "text": "qoot8123",
          "tags": [
            "qoot8123"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 5200775,
      "username": "Quorum",
      "diffNamePrefixes": [
        "Quorum's"
      ],
      "guestOnly": {
        "required": {
          "text": "quorum",
          "tags": [
            "quorum"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 7131099,
      "username": "radar",
      "diffNamePrefixes": [
        "radar's"
      ],
      "guestOnly": {
        "required": {
          "text": "radar",
          "tags": [
            "radar"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 2239480,
      "username": "Raiden",
      "diffNamePrefixes": [
        "Raiden's"
      ],
      "guestOnly": {
        "required": {
          "text": "raiden",
          "tags": [
            "raiden"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 3918650,
      "username": "Raphalge",
      "diffNamePrefixes": [
        "Raph's"
      ],
      "guestOnly": {
        "required": {
          "text": "raphalge",
          "tags": [
            "raphalge"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 25094413,
      "username": "raynald",
      "diffNamePrefixes": [
        "ray's"
      ],
      "guestOnly": {
        "required": {
          "text": "raynald",
          "tags": [
            "raynald"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 8121109,
      "username": "Raytoly",
      "diffNamePrefixes": [
        "Raytoly's"
      ],
      "guestOnly": {
        "required": {
          "text": "raytoly",
          "tags": [
            "raytoly"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "rhytoly",
          "tags": [
            "rhytoly"
          ]
        }
      }
    },
    {
      "userId": 8863359,
      "username": "realy0_",
      "diffNamePrefixes": [
        "reealy_'s"
      ],
      "guestOnly": {
        "required": {
          "text": "realy0_",
          "tags": [
            "realy0_"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "reealy_",
          "tags": [
            "reealy_"
          ]
        }
      }
    },
    {
      "userId": 8050850,
      "username": "Red Riding Hood",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "red riding hood",
          "tags": [
            "red",
            "riding",
            "hood"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "3san",
          "tags": [
            "3san"
          ]
        }
      }
    },
    {
      "userId": 9965069,
      "username": "Reed_405",
      "diffNamePrefixes": [
        "Reed's"
      ],
      "guestOnly": {
        "required": {
          "text": "reed_405",
          "tags": [
            "reed_405"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 25396679,
      "username": "reisen91937",
      "diffNamePrefixes": [
        "reisen's"
      ],
      "guestOnly": {
        "required": {
          "text": "reisen91937",
          "tags": [
            "reisen91937"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "aaron91937",
          "tags": [
            "aaron91937"
          ]
        }
      }
    },
    {
      "userId": 2337821,
      "username": "rezi888",
      "diffNamePrefixes": [
        "rezi's"
      ],
      "guestOnly": {
        "required": {
          "text": "rezi888",
          "tags": [
            "rezi888"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 6793778,
      "username": "rloseise",
      "diffNamePrefixes": [
        "Eloise's"
      ],
      "guestOnly": {
        "required": {
          "text": "rloseise",
          "tags": [
            "rloseise"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "eloise",
          "tags": [
            "eloise"
          ]
        }
      }
    },
    {
      "userId": 1538223,
      "username": "Roger",
      "diffNamePrefixes": [
        "Roger's"
      ],
      "guestOnly": {
        "required": {
          "text": "roger",
          "tags": [
            "roger"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "][ -gh- ][ ][_-gh-_][",
          "tags": [
            "][",
            "-gh-",
            "][_-gh-_]["
          ]
        }
      }
    },
    {
      "userId": 31198498,
      "username": "Rookdaooooo",
      "diffNamePrefixes": [
        "Rook's"
      ],
      "guestOnly": {
        "required": {
          "text": "rookdaooooo",
          "tags": [
            "rookdaooooo"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 5569341,
      "username": "Rossi",
      "diffNamePrefixes": [
        "Rossi's"
      ],
      "guestOnly": {
        "required": {
          "text": "rossi",
          "tags": [
            "rossi"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "franklin_dejavu fdjv",
          "tags": [
            "franklin_dejavu",
            "fdjv"
          ]
        }
      }
    },
    {
      "userId": 1109122,
      "username": "roufou",
      "diffNamePrefixes": [
        "roufou's"
      ],
      "guestOnly": {
        "required": {
          "text": "roufou",
          "tags": [
            "roufou"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "femboy mapper mikaruge trapmaniac tama11 agu",
          "tags": [
            "femboy",
            "mapper",
            "mikaruge",
            "trapmaniac",
            "tama11",
            "agu"
          ]
        }
      }
    },
    {
      "userId": 11931563,
      "username": "Roxy-",
      "diffNamePrefixes": [
        "Roxy's"
      ],
      "guestOnly": {
        "required": {
          "text": "roxy-",
          "tags": [
            "roxy-"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "kurokurokuro",
          "tags": [
            "kurokurokuro"
          ]
        }
      }
    },
    {
      "userId": 4949934,
      "username": "rubies87",
      "diffNamePrefixes": [
        "rubies87's"
      ],
      "guestOnly": {
        "required": {
          "text": "rubies87",
          "tags": [
            "rubies87"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 7394522,
      "username": "Rycy",
      "diffNamePrefixes": [
        "Rycy's"
      ],
      "guestOnly": {
        "required": {
          "text": "rycy",
          "tags": [
            "rycy"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 18603653,
      "username": "-Ryuji-",
      "diffNamePrefixes": [
        "Ryuji's"
      ],
      "guestOnly": {
        "required": {
          "text": "-ryuji-",
          "tags": [
            "-ryuji-"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ryuji",
          "tags": [
            "ryuji"
          ]
        }
      }
    },
    {
      "userId": 15823344,
      "username": "Ryxliee",
      "diffNamePrefixes": [
        "Ryxliee's"
      ],
      "guestOnly": {
        "required": {
          "text": "ryxliee",
          "tags": [
            "ryxliee"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 16761278,
      "username": "Sagasemat",
      "diffNamePrefixes": [
        "Saga's"
      ],
      "guestOnly": {
        "required": {
          "text": "sagasemat",
          "tags": [
            "sagasemat"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9383908,
      "username": "SakurabaEmma",
      "diffNamePrefixes": [
        "Emma's"
      ],
      "guestOnly": {
        "required": {
          "text": "sakurabaemma",
          "tags": [
            "sakurabaemma"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "shoucan91 shoucan sakuraba emma",
          "tags": [
            "shoucan91",
            "shoucan",
            "sakuraba",
            "emma"
          ]
        }
      }
    },
    {
      "userId": 9346502,
      "username": "Santi199",
      "diffNamePrefixes": [
        "199's"
      ],
      "guestOnly": {
        "required": {
          "text": "santi199",
          "tags": [
            "santi199"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 10625447,
      "username": "Satou Matsuzaka",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "satou matsuzaka",
          "tags": [
            "satou",
            "matsuzaka"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "crayzeei",
          "tags": [
            "crayzeei"
          ]
        }
      }
    },
    {
      "userId": 10659264,
      "username": "SB Rookie",
      "diffNamePrefixes": [
        "SB's"
      ],
      "guestOnly": {
        "required": {
          "text": "sb rookie",
          "tags": [
            "sb",
            "rookie"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9731062,
      "username": "Seiabella",
      "diffNamePrefixes": [
        "Seiabella's"
      ],
      "guestOnly": {
        "required": {
          "text": "seiabella",
          "tags": [
            "seiabella"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "-flashlight- silverwolf",
          "tags": [
            "-flashlight-",
            "silverwolf"
          ]
        }
      }
    },
    {
      "userId": 4433058,
      "username": "sendol",
      "diffNamePrefixes": [
        "sendol's"
      ],
      "guestOnly": {
        "required": {
          "text": "sendol",
          "tags": [
            "sendol"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 15252950,
      "username": "Seren58",
      "diffNamePrefixes": [
        "Seren's"
      ],
      "guestOnly": {
        "required": {
          "text": "seren58",
          "tags": [
            "seren58"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 11325757,
      "username": "Shamirin_mzk",
      "diffNamePrefixes": [
        "Shamirin's"
      ],
      "guestOnly": {
        "required": {
          "text": "shamirin_mzk",
          "tags": [
            "shamirin_mzk"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "shamirin",
          "tags": [
            "shamirin"
          ]
        }
      }
    },
    {
      "userId": 1631148,
      "username": "Shannon",
      "diffNamePrefixes": [
        "Shannon's"
      ],
      "guestOnly": {
        "required": {
          "text": "shannon",
          "tags": [
            "shannon"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "lixy l1xy foxgirl foxgiri",
          "tags": [
            "lixy",
            "l1xy",
            "foxgirl",
            "foxgiri"
          ]
        }
      }
    },
    {
      "userId": 20295114,
      "username": "shininghalo",
      "diffNamePrefixes": [
        "Halo's"
      ],
      "guestOnly": {
        "required": {
          "text": "shininghalo",
          "tags": [
            "shininghalo"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "vixlowo _vix",
          "tags": [
            "vixlowo",
            "_vix"
          ]
        }
      }
    },
    {
      "userId": 30147970,
      "username": "shinjinhome",
      "diffNamePrefixes": [
        "Shinji's"
      ],
      "guestOnly": {
        "required": {
          "text": "shinjinhome",
          "tags": [
            "shinjinhome"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "-_sensei_- sensei -sensei-",
          "tags": [
            "-_sensei_-",
            "sensei",
            "-sensei-"
          ]
        }
      }
    },
    {
      "userId": 2140739,
      "username": "Shinsekai-",
      "diffNamePrefixes": [
        "Chi's"
      ],
      "guestOnly": {
        "required": {
          "text": "shinsekai-",
          "tags": [
            "shinsekai-"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "chichinya [_chichinya_]",
          "tags": [
            "chichinya",
            "[_chichinya_]"
          ]
        }
      }
    },
    {
      "userId": 14356353,
      "username": "SilverTyrant",
      "diffNamePrefixes": [
        "SilverT's",
        "Silver's"
      ],
      "guestOnly": {
        "required": {
          "text": "silvertyrant",
          "tags": [
            "silvertyrant"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 15272997,
      "username": "SimplySynthy",
      "diffNamePrefixes": [
        "Synthia's"
      ],
      "guestOnly": {
        "required": {
          "text": "simplysynthy",
          "tags": [
            "simplysynthy"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "callmelyra",
          "tags": [
            "callmelyra"
          ]
        }
      }
    },
    {
      "userId": 6096445,
      "username": "sing216",
      "diffNamePrefixes": [
        "sing's"
      ],
      "guestOnly": {
        "required": {
          "text": "sing216",
          "tags": [
            "sing216"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 31148838,
      "username": "Sinon_33",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "sinon_33",
          "tags": [
            "sinon_33"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ghost n natsuki111",
          "tags": [
            "ghost",
            "n",
            "natsuki111"
          ]
        }
      }
    },
    {
      "userId": 7718539,
      "username": "Skey",
      "diffNamePrefixes": [
        "Skey's"
      ],
      "guestOnly": {
        "required": {
          "text": "skey",
          "tags": [
            "skey"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 3044264,
      "username": "Skid",
      "diffNamePrefixes": [
        "Skid's"
      ],
      "guestOnly": {
        "required": {
          "text": "skid",
          "tags": [
            "skid"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "skull kid",
          "tags": [
            "skull",
            "kid"
          ]
        }
      }
    },
    {
      "userId": 10079029,
      "username": "Skidooskei",
      "diffNamePrefixes": [
        "Skidooskei's"
      ],
      "guestOnly": {
        "required": {
          "text": "skidooskei",
          "tags": [
            "skidooskei"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 11716851,
      "username": "skolodojko",
      "diffNamePrefixes": [
        "skolodojko's"
      ],
      "guestOnly": {
        "required": {
          "text": "skolodojko",
          "tags": [
            "skolodojko"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 2845958,
      "username": "Skylish",
      "diffNamePrefixes": [
        "Skylish's"
      ],
      "guestOnly": {
        "required": {
          "text": "skylish",
          "tags": [
            "skylish"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 11695793,
      "username": "Slyme",
      "diffNamePrefixes": [
        "Slyme's"
      ],
      "guestOnly": {
        "required": {
          "text": "slyme",
          "tags": [
            "slyme"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "mari_0hara mari 0hara",
          "tags": [
            "mari_0hara",
            "mari",
            "0hara"
          ]
        }
      }
    },
    {
      "userId": 31404061,
      "username": "SN707",
      "diffNamePrefixes": [
        "SN's"
      ],
      "guestOnly": {
        "required": {
          "text": "sn707",
          "tags": [
            "sn707"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 21076274,
      "username": "soirT",
      "diffNamePrefixes": [
        "soirT's"
      ],
      "guestOnly": {
        "required": {
          "text": "soirt",
          "tags": [
            "soirt"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 6621158,
      "username": "SolaEclipse",
      "diffNamePrefixes": [
        "Sola's"
      ],
      "guestOnly": {
        "required": {
          "text": "solaeclipse",
          "tags": [
            "solaeclipse"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 25201175,
      "username": "Solor",
      "diffNamePrefixes": [
        "Solor's"
      ],
      "guestOnly": {
        "required": {
          "text": "solor",
          "tags": [
            "solor"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 30549266,
      "username": "SORA_T4kAhqSh1",
      "diffNamePrefixes": [
        "T4kAhqSh1's"
      ],
      "guestOnly": {
        "required": {
          "text": "sora_t4kahqsh1",
          "tags": [
            "sora_t4kahqsh1"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "abusor9086",
          "tags": [
            "abusor9086"
          ]
        }
      }
    },
    {
      "userId": 389236,
      "username": "Star Stream",
      "diffNamePrefixes": [
        "Star Stream's"
      ],
      "guestOnly": {
        "required": {
          "text": "star stream",
          "tags": [
            "star",
            "stream"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "s.s star_stream",
          "tags": [
            "s.s",
            "star_stream"
          ]
        }
      }
    },
    {
      "userId": 626907,
      "username": "Stefan",
      "diffNamePrefixes": [
        "Stefan's"
      ],
      "guestOnly": {
        "required": {
          "text": "stefan",
          "tags": [
            "stefan"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "thenutritiousguy",
          "tags": [
            "thenutritiousguy"
          ]
        }
      }
    },
    {
      "userId": 19926884,
      "username": "SudoKu37",
      "diffNamePrefixes": [
        "SudoKu's"
      ],
      "guestOnly": {
        "required": {
          "text": "sudoku37",
          "tags": [
            "sudoku37"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "nassrall",
          "tags": [
            "nassrall"
          ]
        }
      }
    },
    {
      "userId": 21138904,
      "username": "Sumi Serina",
      "diffNamePrefixes": [
        "Serina's"
      ],
      "guestOnly": {
        "required": {
          "text": "sumi serina",
          "tags": [
            "sumi",
            "serina"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "sumi_serina fua",
          "tags": [
            "sumi_serina",
            "fua"
          ]
        }
      }
    },
    {
      "userId": 4315477,
      "username": "superSSS",
      "diffNamePrefixes": [
        "superSSS'"
      ],
      "guestOnly": {
        "required": {
          "text": "supersss",
          "tags": [
            "supersss"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 14623658,
      "username": "supesan",
      "diffNamePrefixes": [
        "supesan's"
      ],
      "guestOnly": {
        "required": {
          "text": "supesan",
          "tags": [
            "supesan"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "supersupesan",
          "tags": [
            "supersupesan"
          ]
        }
      }
    },
    {
      "userId": 3611370,
      "username": "Surono",
      "diffNamePrefixes": [
        "Sur's"
      ],
      "guestOnly": {
        "required": {
          "text": "surono",
          "tags": [
            "surono"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 12967997,
      "username": "swake",
      "diffNamePrefixes": [
        "swake's"
      ],
      "guestOnly": {
        "required": {
          "text": "swake",
          "tags": [
            "swake"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "gostoza",
          "tags": [
            "gostoza"
          ]
        }
      }
    },
    {
      "userId": 15776151,
      "username": "T w i g",
      "diffNamePrefixes": [
        "T w i g's"
      ],
      "guestOnly": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "t_w_i_g",
          "tags": [
            "t_w_i_g"
          ]
        },
        "optional": {
          "text": "twig -chocoflan-",
          "tags": [
            "twig",
            "-chocoflan-"
          ]
        }
      }
    },
    {
      "userId": 13069714,
      "username": "tachibanaka",
      "diffNamePrefixes": [
        "tachi's"
      ],
      "guestOnly": {
        "required": {
          "text": "tachibanaka",
          "tags": [
            "tachibanaka"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "tachibana_",
          "tags": [
            "tachibana_"
          ]
        }
      }
    },
    {
      "userId": 9086438,
      "username": "TaikoMom",
      "diffNamePrefixes": [
        "TaikoMom's"
      ],
      "guestOnly": {
        "required": {
          "text": "taikomom",
          "tags": [
            "taikomom"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 7563054,
      "username": "Taka030",
      "diffNamePrefixes": [
        "Taka030's"
      ],
      "guestOnly": {
        "required": {
          "text": "taka030",
          "tags": [
            "taka030"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 11793794,
      "username": "takehirotei",
      "diffNamePrefixes": [
        "takehirotei's"
      ],
      "guestOnly": {
        "required": {
          "text": "takehirotei",
          "tags": [
            "takehirotei"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 16662508,
      "username": "takumit25",
      "diffNamePrefixes": [
        "takumit's"
      ],
      "guestOnly": {
        "required": {
          "text": "takumit25",
          "tags": [
            "takumit25"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 36301446,
      "username": "tapperruiii",
      "diffNamePrefixes": [
        "tapperruiii's"
      ],
      "guestOnly": {
        "required": {
          "text": "tapperruiii",
          "tags": [
            "tapperruiii"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 2774767,
      "username": "tasuke912",
      "diffNamePrefixes": [
        "tasuke's"
      ],
      "guestOnly": {
        "required": {
          "text": "tasuke912",
          "tags": [
            "tasuke912"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 17633940,
      "username": "Tatara Kogasa",
      "diffNamePrefixes": [
        "Kogasa's"
      ],
      "guestOnly": {
        "required": {
          "text": "tatara kogasa",
          "tags": [
            "tatara",
            "kogasa"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "sensenko tatara_kogasa",
          "tags": [
            "sensenko",
            "tatara_kogasa"
          ]
        }
      }
    },
    {
      "userId": 6107943,
      "username": "tatatat",
      "diffNamePrefixes": [
        "tatatat's"
      ],
      "guestOnly": {
        "required": {
          "text": "tatatat",
          "tags": [
            "tatatat"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 15142530,
      "username": "Ticy",
      "diffNamePrefixes": [
        "Ticy's"
      ],
      "guestOnly": {
        "required": {
          "text": "ticy",
          "tags": [
            "ticy"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 8631719,
      "username": "Tien",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "tien",
          "tags": [
            "tien"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "defectum",
          "tags": [
            "defectum"
          ]
        }
      }
    },
    {
      "userId": 940878,
      "username": "TKS",
      "diffNamePrefixes": [
        "TK'S"
      ],
      "guestOnly": {
        "required": {
          "text": "tks",
          "tags": [
            "tks"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "tksalt",
          "tags": [
            "tksalt"
          ]
        }
      }
    },
    {
      "userId": 32993153,
      "username": "tmk",
      "diffNamePrefixes": [
        "tmk's"
      ],
      "guestOnly": {
        "required": {
          "text": "tmk",
          "tags": [
            "tmk"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "helondaaa -try again-",
          "tags": [
            "helondaaa",
            "-try",
            "again-"
          ]
        }
      }
    },
    {
      "userId": 9502522,
      "username": "TNTlealu",
      "diffNamePrefixes": [
        "lealu's"
      ],
      "guestOnly": {
        "required": {
          "text": "tntlealu",
          "tags": [
            "tntlealu"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "lealu [_tntlealu_]",
          "tags": [
            "lealu",
            "[_tntlealu_]"
          ]
        }
      }
    },
    {
      "userId": 21719026,
      "username": "Toa Narumi",
      "diffNamePrefixes": [
        "Toa's"
      ],
      "guestOnly": {
        "required": {
          "text": "toa narumi",
          "tags": [
            "toa",
            "narumi"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "toa_narumi namakemono_san",
          "tags": [
            "toa_narumi",
            "namakemono_san"
          ]
        }
      }
    },
    {
      "userId": 8484987,
      "username": "tommy blanket",
      "diffNamePrefixes": [],
      "guestOnly": {
        "required": {
          "text": "tommy blanket",
          "tags": [
            "tommy",
            "blanket"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "cloggybobby",
          "tags": [
            "cloggybobby"
          ]
        }
      }
    },
    {
      "userId": 37049524,
      "username": "tonja",
      "diffNamePrefixes": [
        "tonja's"
      ],
      "guestOnly": {
        "required": {
          "text": "tonja",
          "tags": [
            "tonja"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "smirkz",
          "tags": [
            "smirkz"
          ]
        }
      }
    },
    {
      "userId": 1603962,
      "username": "Touche",
      "diffNamePrefixes": [
        "Touche's"
      ],
      "guestOnly": {
        "required": {
          "text": "touche",
          "tags": [
            "touche"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "t_o_u_c_h_e",
          "tags": [
            "t_o_u_c_h_e"
          ]
        }
      }
    },
    {
      "userId": 5146144,
      "username": "Tsukani",
      "diffNamePrefixes": [
        "Tsukani's"
      ],
      "guestOnly": {
        "required": {
          "text": "tsukani",
          "tags": [
            "tsukani"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 13525805,
      "username": "-UCHIDAYO-",
      "diffNamePrefixes": [
        "Hivan's"
      ],
      "guestOnly": {
        "required": {
          "text": "-uchidayo-",
          "tags": [
            "-uchidayo-"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "hivan111",
          "tags": [
            "hivan111"
          ]
        }
      }
    },
    {
      "userId": 1263669,
      "username": "ulko",
      "diffNamePrefixes": [
        "ulko's"
      ],
      "guestOnly": {
        "required": {
          "text": "ulko",
          "tags": [
            "ulko"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ulqui",
          "tags": [
            "ulqui"
          ]
        }
      }
    },
    {
      "userId": 2062410,
      "username": "UnagiDon",
      "diffNamePrefixes": [
        "Unagi's"
      ],
      "guestOnly": {
        "required": {
          "text": "unagidon",
          "tags": [
            "unagidon"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ensan71714",
          "tags": [
            "ensan71714"
          ]
        }
      }
    },
    {
      "userId": 17415683,
      "username": "Undead Alice",
      "diffNamePrefixes": [
        "Alice's"
      ],
      "guestOnly": {
        "required": {
          "text": "undead alice",
          "tags": [
            "undead",
            "alice"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "slim-san slim san slim_san undeadalice undead_alice",
          "tags": [
            "slim-san",
            "slim",
            "san",
            "slim_san",
            "undeadalice",
            "undead_alice"
          ]
        }
      }
    },
    {
      "userId": 5321719,
      "username": "uone",
      "diffNamePrefixes": [
        "uone's"
      ],
      "guestOnly": {
        "required": {
          "text": "uone",
          "tags": [
            "uone"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 27304274,
      "username": "UoxoU_4rk",
      "diffNamePrefixes": [
        "4rk's"
      ],
      "guestOnly": {
        "required": {
          "text": "uoxou_4rk",
          "tags": [
            "uoxou_4rk"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9029238,
      "username": "uranosu1030",
      "diffNamePrefixes": [
        "uranosu's"
      ],
      "guestOnly": {
        "required": {
          "text": "uranosu1030",
          "tags": [
            "uranosu1030"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 12029122,
      "username": "Vanity8",
      "diffNamePrefixes": [
        "Vanity's"
      ],
      "guestOnly": {
        "required": {
          "text": "vanity8",
          "tags": [
            "vanity8"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 15538779,
      "username": "velamy",
      "diffNamePrefixes": [
        "velamy's"
      ],
      "guestOnly": {
        "required": {
          "text": "velamy",
          "tags": [
            "velamy"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 17685407,
      "username": "Videos",
      "diffNamePrefixes": [
        "Videos'"
      ],
      "guestOnly": {
        "required": {
          "text": "videos",
          "tags": [
            "videos"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "mentee",
          "tags": [
            "mentee"
          ]
        }
      }
    },
    {
      "userId": 4154071,
      "username": "Volta",
      "diffNamePrefixes": [
        "Volta's"
      ],
      "guestOnly": {
        "required": {
          "text": "volta",
          "tags": [
            "volta"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 9939790,
      "username": "Vtuber",
      "diffNamePrefixes": [
        "Vtuber's"
      ],
      "guestOnly": {
        "required": {
          "text": "vtuber",
          "tags": [
            "vtuber"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 22676825,
      "username": "vzlen",
      "diffNamePrefixes": [
        "vzlen's"
      ],
      "guestOnly": {
        "required": {
          "text": "vzlen",
          "tags": [
            "vzlen"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "furiiii",
          "tags": [
            "furiiii"
          ]
        }
      }
    },
    {
      "userId": 25695490,
      "username": "W-108",
      "diffNamePrefixes": [
        "108's"
      ],
      "guestOnly": {
        "required": {
          "text": "w-108",
          "tags": [
            "w-108"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 36055680,
      "username": "waidabu",
      "diffNamePrefixes": [
        "waidabu's"
      ],
      "guestOnly": {
        "required": {
          "text": "waidabu",
          "tags": [
            "waidabu"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 22670606,
      "username": "Wanijimaru",
      "diffNamePrefixes": [
        "Wanijima's"
      ],
      "guestOnly": {
        "required": {
          "text": "wanijimaru",
          "tags": [
            "wanijimaru"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 2250574,
      "username": "Waribashi",
      "diffNamePrefixes": [
        "Waribashi's"
      ],
      "guestOnly": {
        "required": {
          "text": "waribashi",
          "tags": [
            "waribashi"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ktyn kitajimayn",
          "tags": [
            "ktyn",
            "kitajimayn"
          ]
        }
      }
    },
    {
      "userId": 18649724,
      "username": "Warp",
      "diffNamePrefixes": [
        "Warp's"
      ],
      "guestOnly": {
        "required": {
          "text": "warp",
          "tags": [
            "warp"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "warpzoned",
          "tags": [
            "warpzoned"
          ]
        }
      }
    },
    {
      "userId": 20932364,
      "username": "whatever",
      "diffNamePrefixes": [
        "whatever's"
      ],
      "guestOnly": {
        "required": {
          "text": "whatever",
          "tags": [
            "whatever"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 8957119,
      "username": "wth",
      "diffNamePrefixes": [
        "wth's"
      ],
      "guestOnly": {
        "required": {
          "text": "wth",
          "tags": [
            "wth"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "wthbro",
          "tags": [
            "wthbro"
          ]
        }
      }
    },
    {
      "userId": 3738344,
      "username": "X a v y",
      "diffNamePrefixes": [
        "Xavy's"
      ],
      "guestOnly": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "x_a_v_y",
          "tags": [
            "x_a_v_y"
          ]
        },
        "optional": {
          "text": "xavy",
          "tags": [
            "xavy"
          ]
        }
      }
    },
    {
      "userId": 18767654,
      "username": "x7shiro",
      "diffNamePrefixes": [
        "7shiro's"
      ],
      "guestOnly": {
        "required": {
          "text": "x7shiro",
          "tags": [
            "x7shiro"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "7shiro",
          "tags": [
            "7shiro"
          ]
        }
      }
    },
    {
      "userId": 26190106,
      "username": "xoxodia",
      "diffNamePrefixes": [
        "xoxodia's"
      ],
      "guestOnly": {
        "required": {
          "text": "xoxodia",
          "tags": [
            "xoxodia"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "hexe",
          "tags": [
            "hexe"
          ]
        }
      }
    },
    {
      "userId": 136385,
      "username": "xtrem3x",
      "diffNamePrefixes": [
        "3x's"
      ],
      "guestOnly": {
        "required": {
          "text": "xtrem3x",
          "tags": [
            "xtrem3x"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 35619347,
      "username": "yakisode",
      "diffNamePrefixes": [
        "yakisode's"
      ],
      "guestOnly": {
        "required": {
          "text": "yakisode",
          "tags": [
            "yakisode"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 11260982,
      "username": "YaniFR",
      "diffNamePrefixes": [
        "YaniFR's"
      ],
      "guestOnly": {
        "required": {
          "text": "yanifr",
          "tags": [
            "yanifr"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 7095592,
      "username": "yassu-",
      "diffNamePrefixes": [
        "yassu-'s"
      ],
      "guestOnly": {
        "required": {
          "text": "yassu-",
          "tags": [
            "yassu-"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 8458835,
      "username": "Yasuho",
      "diffNamePrefixes": [
        "Yasuho's"
      ],
      "guestOnly": {
        "required": {
          "text": "yasuho",
          "tags": [
            "yasuho"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 7109317,
      "username": "YonGin",
      "diffNamePrefixes": [
        "Ginny's"
      ],
      "guestOnly": {
        "required": {
          "text": "yongin",
          "tags": [
            "yongin"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "ginny",
          "tags": [
            "ginny"
          ]
        }
      }
    },
    {
      "userId": 6442010,
      "username": "youtune3",
      "diffNamePrefixes": [
        "youtune's"
      ],
      "guestOnly": {
        "required": {
          "text": "youtune3",
          "tags": [
            "youtune3"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 2377881,
      "username": "Y-Sun",
      "diffNamePrefixes": [
        "Y-Sun's"
      ],
      "guestOnly": {
        "required": {
          "text": "y-sun",
          "tags": [
            "y-sun"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "yales saoji",
          "tags": [
            "yales",
            "saoji"
          ]
        }
      }
    },
    {
      "userId": 4493348,
      "username": "Yuemiao",
      "diffNamePrefixes": [
        "Yuemiao's"
      ],
      "guestOnly": {
        "required": {
          "text": "yuemiao",
          "tags": [
            "yuemiao"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 34906201,
      "username": "Yukarine-",
      "diffNamePrefixes": [
        "Yukarine's",
        "Yukarine-'s"
      ],
      "guestOnly": {
        "required": {
          "text": "yukarine-",
          "tags": [
            "yukarine-"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 481582,
      "username": "Yuunevia",
      "diffNamePrefixes": [
        "Yun's"
      ],
      "guestOnly": {
        "required": {
          "text": "yuunevia",
          "tags": [
            "yuunevia"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "yuzeyun _gezo_ gezo gezoda",
          "tags": [
            "yuzeyun",
            "_gezo_",
            "gezo",
            "gezoda"
          ]
        }
      }
    },
    {
      "userId": 4616752,
      "username": "yuzu__rinrin",
      "diffNamePrefixes": [
        "yzrin's"
      ],
      "guestOnly": {
        "required": {
          "text": "yuzu__rinrin",
          "tags": [
            "yuzu__rinrin"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 6752242,
      "username": "ZelLink",
      "diffNamePrefixes": [
        "Zel's",
        "ZelLink's"
      ],
      "guestOnly": {
        "required": {
          "text": "zellink",
          "tags": [
            "zellink"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 587737,
      "username": "Zetera",
      "diffNamePrefixes": [
        "Zetera's"
      ],
      "guestOnly": {
        "required": {
          "text": "zetera",
          "tags": [
            "zetera"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "sala-",
          "tags": [
            "sala-"
          ]
        }
      }
    },
    {
      "userId": 9912966,
      "username": "Zeth",
      "diffNamePrefixes": [
        "Zeth's"
      ],
      "guestOnly": {
        "required": {
          "text": "zeth",
          "tags": [
            "zeth"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "[zeth] zethz161 z419",
          "tags": [
            "[zeth]",
            "zethz161",
            "z419"
          ]
        }
      }
    },
    {
      "userId": 11056763,
      "username": "Zhuosh",
      "diffNamePrefixes": [
        "Zhuosh's"
      ],
      "guestOnly": {
        "required": {
          "text": "zhuosh",
          "tags": [
            "zhuosh"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 11490996,
      "username": "zilaxx",
      "diffNamePrefixes": [
        "zilaxx's"
      ],
      "guestOnly": {
        "required": {
          "text": "zilaxx",
          "tags": [
            "zilaxx"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 21303239,
      "username": "zlixik",
      "diffNamePrefixes": [
        "zlixik's"
      ],
      "guestOnly": {
        "required": {
          "text": "zlixik",
          "tags": [
            "zlixik"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 5258461,
      "username": "ZTH",
      "diffNamePrefixes": [
        "ZTH's"
      ],
      "guestOnly": {
        "required": {
          "text": "zth",
          "tags": [
            "zth"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "",
          "tags": []
        }
      }
    },
    {
      "userId": 38149975,
      "username": "zyanther",
      "diffNamePrefixes": [
        "grassbg's"
      ],
      "guestOnly": {
        "required": {
          "text": "zyanther",
          "tags": [
            "zyanther"
          ]
        },
        "optional": {
          "text": "",
          "tags": []
        }
      },
      "hostOrGuest": {
        "required": {
          "text": "",
          "tags": []
        },
        "optional": {
          "text": "grassbg",
          "tags": [
            "grassbg"
          ]
        }
      }
    }
  ];

  // Shared tag evaluation. Callers supply identities; this module never reads pages
  // or infers creators from difficulty names. Library identity matching is exact.
  function evaluateGderTags(people, tagText, rules) {
    const byId = new Map(rules.map(rule => [rule.userId, rule]));
    const tags = new Set(tagText.toLowerCase().split(/\s+/u).filter(Boolean));
    const field = text => ({ text: text.toLowerCase(),
      tags: [...new Set(text.toLowerCase().split(/\s+/u).filter(Boolean))] });
    const results = people.map(person => {
      const rule = byId.get(person.userId);
      const reason = person.isDeleted ? "deleted-account" : !rule ? "unregistered" : person.missingName ? "missing-name"
        : person.names.some(name => name !== rule.username) ? "name-mismatch" : null;
      const fields = { required: [], optional: [] };
      if (!reason) {
        const groups = person.role === "host" ? [rule.hostOrGuest] : [rule.guestOnly, rule.hostOrGuest];
        for (const group of groups) {
          for (const kind of ["required", "optional"]) {
            if (group[kind].text) fields[kind].push(field(group[kind].text));
          }
        }
      } else if (!person.isDeleted && Number.isSafeInteger(person.userId) && person.userId > 0 &&
          !person.missingName && person.names.length === 1) {
        const name = person.names[0];
        const parts = name.split(" ");
        // A space-delimited single character includes punctuation (e.g. "- Lenkon").
        const singleCharacter = parts.length > 1 && parts.some(part => [...part].length === 1);
        const underscored = name.replace(/ /g, "_");
        if (singleCharacter) fields.required.push(field(underscored));
        else {
          if (person.role === "guest") fields.required.push(field(name));
          if (parts.length > 1) fields.optional.push(field(underscored));
        }
      }
      const required = [...new Set(fields.required.flatMap(item => item.tags))];
      // Required tokens take precedence over optional candidates.
      fields.optional = fields.optional.filter(item => item.tags.some(tag => !required.includes(tag)));
      const optional = [...new Set(fields.optional.flatMap(item => item.tags))]
        .filter(tag => !required.includes(tag));
      const missingRequired = required.filter(tag => !tags.has(tag));
      const missingOptional = optional.filter(tag => !tags.has(tag));
      return { ...person, username: person.names[0] || rule?.username || "",
        registeredUsername: rule?.username || "", reason, fields, missingRequired, missingOptional,
        level: missingRequired.length ? "error" : reason || missingOptional.length ? "warn" : "ok" };
    });
    return { results, tags,
      level: results.some(result => result.level === "error") ? "error"
        : results.some(result => result.level === "warn") ? "warn" : "ok" };
  }

  // Web identity comes from the page JSON, never from difficulty name guesses.
  function checkGderTags(set, rules = GDER_TAG_RULES) {
    if (!Number.isSafeInteger(set?.id) || !Array.isArray(set.beatmaps) ||
        typeof set.tags !== "string") {
      throw new Error(label("制作者・Tagsの情報を取得できませんでした。", "Could not read mapper and Tags information."));
    }
    const related = new Map((set.related_users || []).map(user => [user.id, user]));
    if (set.user?.id === set.user_id) {
      const previous = related.get(set.user.id);
      related.set(set.user.id, { ...previous, ...set.user,
        is_deleted: typeof set.user.is_deleted === "boolean" ? set.user.is_deleted : previous?.is_deleted });
    }
    const people = new Map();
    const validId = id => Number.isSafeInteger(id) && id > 0;
    const addPerson = (id, name, map, host = false, deleted = related.get(id)?.is_deleted) => {
      const key = validId(id) ? id : host ? "unknown-host" : `unknown-${map.id}`;
      if (!people.has(key)) people.set(key, {
        userId: validId(id) ? id : null, names: [], diffs: [],
        role: host || (validId(id) && id === set.user_id) ? "host" : "guest",
        missingName: false, isDeleted: false,
      });
      const person = people.get(key);
      person.isDeleted ||= typeof deleted === "boolean" ? deleted : /^DeletedUser_\d+$/i.test(name || "");
      if (typeof name !== "string" || !name || name === "[deleted user]") person.missingName = true;
      else if (!person.names.includes(name)) person.names.push(name);
      const diff = map && String(map.version || map.id);
      if (diff && !person.diffs.includes(diff)) person.diffs.push(diff);
    };
    const hostName = related.get(set.user_id)?.username;
    addPerson(set.user_id, hostName, null, true);
    for (const map of set.beatmaps) {
      if (Array.isArray(map.owners) && map.owners.length) {
        for (const owner of map.owners) addPerson(owner?.id, owner?.username ?? related.get(owner?.id)?.username,
          map, false, typeof owner?.is_deleted === "boolean" ? owner.is_deleted : related.get(owner?.id)?.is_deleted);
      } else {
        // Some page responses omit owners; only use a fallback with a verified name.
        addPerson(map.user_id, related.get(map.user_id)?.username, map);
      }
    }
    return evaluateGderTags([...people.values()], set.tags, rules);
  }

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

  // Pure evaluation of website settings and whitespace-delimited mapper tags.
  function checkGenreLanguageTags(set, rules = GENRE_LANGUAGE_TAG_RULES) {
    const tagsAvailable = typeof set?.tags === "string";
    const tags = new Set(tagsAvailable ? set.tags.toLowerCase().split(/\s+/u).filter(Boolean) : []);
    const results = ["genre", "language"].map(kind => {
      const rule = rules[kind];
      const setting = set?.[kind];
      const id = set?.[`${kind}_id`] ?? setting?.id;
      const known = Number.isSafeInteger(id) &&
        (Object.hasOwn(rule.settings, id) || id === rule.unspecifiedId || id === rule.otherId);
      const settingName = typeof setting?.name === "string" && setting.name.trim() ? setting.name : null;
      const candidates = known && Object.hasOwn(rule.settings, id) ? rule.settings[id] : [];
      const detected = [...Object.values(rule.settings), ...rule.additional]
        .filter(group => group.every(tag => tags.has(tag)));
      const extraSuggestions = known ? rule.extraSuggestions?.[id] || [] : [];
      const suggested = [...extraSuggestions, ...candidates].map(tag => ({ tag, present: tagsAvailable ? tags.has(tag) : null }));
      const added = detected.filter(group => !group.every(tag => candidates.includes(tag)))
        .map(group => group.join(" "));
      const unspecified = id === rule.unspecifiedId;
      const other = id === rule.otherId;
      const noTags = tagsAvailable && detected.length === 0;
      const needsOtherTag = other && noTags;
      const unavailable = !known || !settingName || !tagsAvailable;
      const missingSuggested = tagsAvailable && suggested.some(item => !item.present);
      const level = unspecified || noTags ? "error"
        : unavailable || missingSuggested ? "warn" : "ok";
      return { kind, settingId: id, settingName, suggested, added, unspecified,
        other, noTags, needsOtherTag, unavailable, missingSuggested, level };
    });
    return { results, tags,
      level: results.some(row => row.level === "error") ? "error"
        : results.some(row => row.level === "warn") ? "warn" : "ok" };
  }

  // osu-web's metadata links encode the current setting as g/l, regardless of locale.
  let genreLanguageSettingsSnapshot = null;

  function mountGenreLanguageSettings() {
    const className = "mh-unspecified-setting";
    const onBeatmapset = /^\/beatmapsets\/\d+\/?$/.test(location.pathname);
    const links = [...document.querySelectorAll(
      `.beatmapset-info__row--half a.beatmapset-info__link, a.${className}`)];
    const hrefs = links.map(link => link.href);
    const previous = genreLanguageSettingsSnapshot;
    if (previous && previous.onBeatmapset === onBeatmapset && links.length === previous.links.length &&
        links.every((link, index) => link === previous.links[index] && hrefs[index] === previous.hrefs[index])) return;
    genreLanguageSettingsSnapshot = { onBeatmapset, links, hrefs };
    for (const link of links) {
      let unspecified = false;
      if (onBeatmapset && link.closest(".beatmapset-info__half-entry")) {
        try {
          const url = new URL(link.href, location.href);
          unspecified = url.origin === location.origin && url.pathname === "/beatmapsets" &&
            [["g", "genre"], ["l", "language"]].some(([parameter, kind]) =>
              url.searchParams.get(parameter) === String(GENRE_LANGUAGE_TAG_RULES[kind].unspecifiedId));
        } catch { /* Ignore malformed links. */ }
      }
      link.classList.toggle(className, unspecified);
    }
    if (!onBeatmapset || document.getElementById("modding-helper-genre-language-style")) return;
    const style = document.createElement("style");
    style.id = "modding-helper-genre-language-style";
    style.textContent = `.beatmapset-info__row--half a.beatmapset-info__link.${className} { color:#ff7d91; }`;
    document.head.append(style);
  }

  function renderGenreLanguageTags(dialog, report, element) {
    const title = element("h3", label("ジャンル&言語タグ", "Genre & Language tag"));
    title.id = "modding-helper-genre-language-section";
    dialog.append(title);
    const scroll = element("div", undefined, "mh-gder-scroll");
    const table = element("table");
    table.id = "modding-helper-genre-language-table";
    table.setAttribute("aria-labelledby", title.id);
    const thead = element("thead");
    const headings = element("tr");
    for (const text of [label("種類", "Type"), label("osu!webでの設定", "osu!web setting"),
      label("追加可能なタグ", "Optional Tags"), label("その他の追加済みのタグ", "Other Added Tags")]) {
      const th = element("th", text); th.setAttribute("scope", "col"); headings.append(th);
    }
    thead.append(headings); table.append(thead);
    const tbody = element("tbody");
    for (const result of report.results) {
      const row = element("tr"); row.dataset.level = result.level;
      const kind = element("th", result.kind === "genre" ? label("ジャンル", "Genre") : label("言語", "Language"), "mh-gder-role");
      kind.setAttribute("scope", "row");
      const setting = element("td", result.settingName || label("取得できませんでした", "Unavailable"));
      if (result.unspecified) setting.className = "mh-gder-error";
      if (result.unavailable) setting.append(element("small", label("設定またはタグの情報を取得できませんでした。手動で確認してください。",
        "Setting or Tags information is unavailable. Please verify manually."), "mh-gder-warn"));
      const optional = element("td");
      for (const item of result.suggested) {
        if (optional.childNodes.length) optional.append(document.createTextNode(" "));
        const token = element("span", item.tag, item.present === true ? "mh-gder-present" : "mh-gder-warn");
        token.title = item.present === true ? label("追加済み", "Present")
          : item.present === false ? label("追加可能", "Optional") : label("手動確認してください。", "Please verify manually.");
        optional.append(token);
      }
      if (result.needsOtherTag) optional.append(element("small", result.kind === "genre"
        ? label("最低1つのジャンルタグを、タグに含める必要があります", "Include at least one genre tag in Tags")
        : label("最低1つの言語タグを、タグに含める必要があります", "Include at least one language tag in Tags"), "mh-gder-warn"));
      if (!optional.childNodes.length) optional.append(element("span", "-", "mh-gder-empty"));
      const added = element("td");
      if (result.added.length) added.append(element("span", result.added.join(" "), "mh-gder-present"));
      if (result.noTags) added.append(element("small", result.kind === "genre"
        ? label("ジャンルタグを検出できませんでした。1つ以上のジャンルタグを追加する必要があります。", "No genre tags detected. Add at least one genre tag.")
        : label("言語タグを検出できませんでした。1つ以上の言語タグを追加する必要があります。", "No language tags detected. Add at least one language tag."), "mh-gder-error"));
      if (!added.childNodes.length) added.append(element("span", "-", "mh-gder-empty"));
      row.append(kind, setting, optional, added); tbody.append(row);
    }
    table.append(tbody); scroll.append(table); dialog.append(scroll);
  }

  function checkFaTags(set) {
    const tags = new Set(typeof set?.tags === "string" ? set.tags.toLowerCase().split(/\s+/u).filter(Boolean) : []);
    const hasBadge = Number.isSafeInteger(set?.track_id) && set.track_id > 0;
    const unavailable = (!hasBadge && set?.track_id !== null) || typeof set?.tags !== "string";
    const featuredArtist = tags.has("featured") && tags.has("artist");
    const fa = tags.has("fa");
    const removed = [...(featuredArtist ? ["featured artist"] : []), ...(fa ? ["fa"] : [])];
    const level = unavailable ? "warn" : hasBadge
      ? !featuredArtist ? "error" : !fa ? "warn" : "ok"
      : removed.length ? "error" : "ok";
    return { hasBadge, unavailable, tags, removed, level,
      visible: hasBadge || unavailable || removed.length > 0 };
  }

  function renderFaTags(dialog, report, element) {
    if (!report.visible) return;
    const title = element("h3", label("FAタグ", "FA tag"));
    title.id = "modding-helper-fa-section";
    dialog.append(title);
    dialog.append(element("small", label(
      "FAバッジの有無で自動判定しています。誤っている場合は、FA曲リストに載っているかどうかで手動確認してください。",
      "Automatically checked using the FA badge. If the result is incorrect, manually check whether the track is in the Featured Artist catalogue."), "mh-fa-notice"));
    if (report.unavailable) {
      dialog.append(element("p", label("FAバッジまたはタグの情報を取得できませんでした。手動で確認してください。",
        "FA badge or Tags information is unavailable. Please verify manually."), "mh-gder-warn"));
      return;
    }
    const scroll = element("div", undefined, "mh-gder-scroll");
    const table = element("table");
    table.id = "modding-helper-fa-table";
    table.setAttribute("aria-labelledby", title.id);
    const thead = element("thead");
    const headings = element("tr");
    for (const text of [label("種類", "Type"), label("osu!webでのFAバッジの有無", "FA badge on osu!web"),
      ...(report.hasBadge ? [label("追加必須のタグ", "Required Tags"), label("追加可能なタグ", "Optional Tags")]
        : [label("削除必須のタグ", "Tags to Remove")])]) {
      const th = element("th", text); th.setAttribute("scope", "col"); headings.append(th);
    }
    thead.append(headings); table.append(thead);
    const tbody = element("tbody");
    const row = element("tr"); row.dataset.level = report.level;
    const kind = element("th", label("FAタグ", "FA tag"), "mh-gder-role");
    kind.setAttribute("scope", "row");
    row.append(kind, element("td", report.hasBadge ? label("あり", "Present") : label("なし", "Absent")));
    if (report.hasBadge) {
      for (const [words, missingClass, missingTitle] of [
        [["featured", "artist"], "mh-gder-error", label("追加が必要", "Required")],
        [["fa"], "mh-gder-warn", label("追加可能", "Optional")],
      ]) {
        const cell = element("td");
        for (const word of words) {
          if (cell.childNodes.length) cell.append(document.createTextNode(" "));
          const present = report.tags.has(word);
          const token = element("span", word, present ? "mh-gder-present" : missingClass);
          token.title = present ? label("追加済み", "Present") : missingTitle;
          cell.append(token);
        }
        row.append(cell);
      }
    } else {
      const cell = element("td");
      for (const tag of report.removed) {
        if (cell.childNodes.length) cell.append(document.createTextNode(" "));
        const token = element("span", tag, "mh-gder-error");
        token.title = label("削除が必要", "Must be removed"); cell.append(token);
      }
      row.append(cell);
    }
    tbody.append(row); table.append(tbody); scroll.append(table); dialog.append(scroll);
  }

  function mountMapperTagHighlights() {}

  let gderUi = null;

  function findGderTagsHeading() {
    const found = heading => {
      for (const row of document.querySelectorAll("[data-mh-gder-fallback]")) row.remove();
      return heading;
    };
    for (const row of document.querySelectorAll(".beatmapset-info__row")) {
      if (row.hasAttribute("data-mh-gder-fallback")) continue;
      const heading = row.querySelector(".beatmapset-info__header");
      if (!heading) continue;
      if (/^(マッパータグ|Mapper tags)$/i.test(heading.textContent.trim())) return found(heading);
      // Mapper tag links use a plain q value; user tags/source use tag=/source=.
      // This also locates the heading when osu! is displayed in another language.
      const links = [...row.querySelectorAll("a.beatmapset-info__link")];
      if (links.length && links.every(link => {
        const url = new URL(link.href, location.href);
        const query = url.searchParams.get("q");
        return url.pathname === "/beatmapsets" && query !== null && !/^(tag|source)=/.test(query);
      })) return found(heading);
    }
    // osu! hides the entire mapper tag row when there are no tags.
    const metadata = document.querySelector(".beatmapset-info__row--half")?.parentElement;
    if (!metadata) return null;
    const existing = metadata.querySelector("[data-mh-gder-fallback] .beatmapset-info__header");
    if (existing) return existing;
    const row = document.createElement("div");
    row.className = "beatmapset-info__row";
    row.setAttribute("data-mh-gder-fallback", "");
    const heading = document.createElement("h3");
    heading.className = "beatmapset-info__header beatmapset-info__header--sticky";
    heading.textContent = label("マッパータグ", "Mapper tags");
    row.append(heading);
    metadata.append(row);
    return heading;
  }

  function installGderStyles() {
    if (document.getElementById("modding-helper-gder-style")) return;
    const style = document.createElement("style");
    style.id = "modding-helper-gder-style";
    style.textContent = `
      #modding-helper-gder-button { display:inline-flex; align-items:center; justify-content:center;
        width:26px; height:26px; padding:2px; margin-left:8px; vertical-align:middle;
        border:0; border-radius:50%; background:#ffffff0d; cursor:pointer; color:#ffd36b; }
      #modding-helper-gder-button:hover { background:#ffffff24; }
      #modding-helper-gder-button:focus-visible { outline:2px solid currentColor; outline-offset:3px; }
      #modding-helper-gder-button[data-level="error"] { color:#ff7d91; }
      #modding-helper-gder-button[data-level="ok"] { color:#96d88d; }
      #modding-helper-gder-button[aria-busy="true"] { display:none; }
      #modding-helper-gder-dialog { box-sizing:border-box; width:min(960px,calc(100vw - 32px));
        max-height:85vh; padding:24px; border:1px solid #ffffff26; border-radius:12px;
        background:#272e33; color:#fff; box-shadow:0 20px 80px #0009; font:inherit; font-size:13px; line-height:1.6; }
      #modding-helper-gder-dialog::backdrop { background:#10151acc; }
      #modding-helper-gder-dialog .mh-gder-head { position:relative; display:flex; align-items:center; gap:12px; margin-bottom:12px; padding-right:38px; }
      #modding-helper-gder-dialog .mh-gder-title { display:flex; flex:1; align-items:baseline; flex-wrap:wrap; gap:6px 12px; min-width:0; }
      #modding-helper-gder-dialog h2 { margin:0; font-size:18px; color:#fff; white-space:nowrap; }
      #modding-helper-gder-dialog .mh-gder-legend { font-size:12px; }
      #modding-helper-gder-dialog .mh-gder-author { font-size:11px; color:#b0bec7; white-space:nowrap; }
      #modding-helper-gder-dialog .mh-gder-author a { text-decoration:none; }
      #modding-helper-gder-dialog h3 { margin:20px 0 10px; font-size:15px; color:#fff; }
      #modding-helper-gder-dialog button { padding:5px 12px; border:1px solid #ffffff30;
        border-radius:6px; color:#fff; background:#ffffff0d; cursor:pointer; font:inherit; flex-shrink:0; }
      #modding-helper-gder-dialog button:disabled { opacity:.5; cursor:wait; }
      #modding-helper-gder-dialog .mh-gder-close { position:absolute; top:0; right:0;
        display:inline-flex; align-items:center; justify-content:center; width:30px; height:30px;
        padding:0; border:0; background:transparent; font-size:26px; line-height:1; }
      #modding-helper-gder-dialog .mh-gder-close:hover { background:#ffffff18; }
      #modding-helper-gder-dialog .mh-gder-scroll { overflow-x:auto; }
      #modding-helper-gder-dialog table { width:100%; min-width:630px; table-layout:fixed; border-collapse:collapse; text-align:left; }
      #modding-helper-gder-dialog th:first-child { width:12%; }
      #modding-helper-gder-dialog th:nth-child(2) { width:27%; }
      #modding-helper-gder-dialog .mh-gder-role { white-space:nowrap; }
      #modding-helper-gder-dialog th { background:#ffffff08; color:#d0d9df; font-weight:600; }
      #modding-helper-gder-dialog td, #modding-helper-gder-dialog th { padding:8px 12px; border-bottom:1px solid #ffffff18; vertical-align:top; }
      #modding-helper-gder-dialog td { overflow-wrap:anywhere; }
      #modding-helper-gder-dialog a { color:#a4def5; }
      #modding-helper-gder-dialog small { display:block; font-size:11px; color:#b0bec7; }
      #modding-helper-gder-dialog .mh-gder-library { margin:-6px 0 10px; }
      #modding-helper-gder-dialog .mh-fa-notice { margin:-6px 0 10px; }
      #modding-helper-gder-dialog .mh-gder-error { color:#ff7d91; }
      #modding-helper-gder-dialog .mh-gder-warn { color:#ffd36b; }
      #modding-helper-gder-dialog .mh-gder-present { color:#fff; }
      #modding-helper-gder-dialog .mh-gder-empty { color:#89959d; }
      @media(max-width:600px) {
        #modding-helper-gder-dialog { padding:14px; }
        #modding-helper-gder-dialog .mh-gder-head { flex-wrap:wrap; }
        #modding-helper-gder-dialog .mh-gder-title { flex-basis:100%; }
      }
    `;
    document.head.append(style);
  }

  function setGderButtonState(state, level, message) {
    state.button.dataset.level = level;
    state.button.title = message;
    state.button.setAttribute("aria-label", label("タグチェック: ", "Tags check: ") + message);
    state.button.replaceChildren();
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "22"); svg.setAttribute("height", "22");
    svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8"); svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round"); svg.setAttribute("aria-hidden", "true");
    const circle = document.createElementNS(svg.namespaceURI, "circle");
    circle.setAttribute("cx", "12"); circle.setAttribute("cy", "12"); circle.setAttribute("r", "9");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", level === "ok" ? "m7.5 12 3 3 6-6" : level === "error"
      ? "m9 9 6 6 M15 9l-6 6" : "M12 7.5v5 M12 16h.01");
    svg.append(circle, path); state.button.append(svg);
  }

  function gderIsCurrent(state) {
    return gderUi === state && state.button.isConnected &&
      location.pathname.replace(/\/$/, "") === `/beatmapsets/${state.setId}`;
  }

  function disposeGderUi() {
    if (!gderUi) return;
    if (gderUi.dialog.open) gderUi.dialog.close();
    gderUi.dialog.remove(); gderUi.button.remove(); gderUi = null;
  }

  let gderPageJsonSnapshot = { text: null, signature: "" };

  function getGderPageSignature(heading) {
    const text = document.querySelector("#json-beatmapset")?.textContent || "";
    if (text !== gderPageJsonSnapshot.text) {
      let signature = text;
      try {
        const set = JSON.parse(text);
        const identity = user => user && [user.id, user.username, user.is_deleted];
        signature = JSON.stringify([set.id, set.user_id, identity(set.user),
          set.related_users?.map(identity), set.tags, set.genre_id, set.genre, set.language_id, set.language, set.track_id,
          set.beatmaps?.map(map => [map.id, map.user_id, map.owners?.map(identity)])]);
      } catch { /* A missing or incomplete page JSON must not prevent DOM updates. */ }
      gderPageJsonSnapshot = { text, signature };
    }
    const values = nodes => [...nodes].map(node => [node.textContent, node.getAttribute("href")]);
    return JSON.stringify([
      values(heading.parentElement.querySelectorAll("a.beatmapset-info__link")),
      values(document.querySelectorAll(".beatmapset-info__row--half a.beatmapset-info__link")),
      values(document.querySelectorAll(".beatmapset-header .beatmapset-mapping__user, .beatmapset-header__diff-extra a[href*='/users/']")),
      document.querySelector(".beatmapset-header .beatmapset-badge--featured_artist")?.getAttribute("href") || "",
      gderPageJsonSnapshot.signature,
    ]);
  }

  function mountGderTags() {
    mountGenreLanguageSettings();
    const match = location.pathname.match(/^\/beatmapsets\/(\d+)\/?$/);
    const heading = match ? findGderTagsHeading() : null;
    if (!heading) mountMapperTagHighlights(null);
    if (!match) { disposeGderUi(); return; }
    if (!heading) { disposeGderUi(); return; }
    const signature = getGderPageSignature(heading);
    const currentReport = gderUi?.setId === Number(match[1]) && heading.contains(gderUi.button) &&
      gderUi.signature === signature && !gderUi.loading && !gderUi.error ? gderUi.report : null;
    mountMapperTagHighlights(heading, currentReport);
    if (gderUi?.setId === Number(match[1]) && heading.contains(gderUi.button)) {
      if (gderUi.signature !== signature) { gderUi.signature = signature; refreshGderTags(gderUi); }
      return;
    }
    disposeGderUi(); installGderStyles();
    const button = document.createElement("button");
    button.id = "modding-helper-gder-button"; button.type = "button";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-controls", "modding-helper-gder-dialog");
    const dialog = document.createElement("dialog");
    dialog.id = "modding-helper-gder-dialog";
    dialog.setAttribute("aria-labelledby", "modding-helper-gder-title");
    const state = { button, dialog, heading, setId: Number(match[1]), signature, request: 0 };
    gderUi = state;
    button.addEventListener("click", () => { if (!dialog.open) dialog.showModal(); });
    dialog.addEventListener("click", event => {
      const box = dialog.getBoundingClientRect();
      if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right ||
          event.clientY < box.top || event.clientY > box.bottom)) dialog.close();
    });
    dialog.addEventListener("close", () => { if (gderIsCurrent(state)) button.focus(); });
    heading.append(button); document.body.append(dialog);
    refreshGderTags(state);
  }

  async function refreshGderTags(state) {
    const request = ++state.request;
    state.loading = true;
    mountMapperTagHighlights(state.heading);
    state.button.setAttribute("aria-busy", "true");
    renderGderDialog(state);
    try {
      const set = await fetchBeatmapset(state.setId);
      if (!gderIsCurrent(state) || request !== state.request) return;
      state.report = checkGderTags(set);
      state.faReport = checkFaTags(set);
      state.genreLanguageReport = checkGenreLanguageTags(set); state.error = null;
    } catch (error) {
      if (!gderIsCurrent(state) || request !== state.request) return;
      state.report = null; state.genreLanguageReport = null; state.faReport = null; state.error = error.message;
    } finally {
      if (gderIsCurrent(state) && request === state.request) {
        state.loading = false;
        mountMapperTagHighlights(state.heading, state.error ? null : state.report);
        const { level, message } = getGderButtonStatus(state);
        setGderButtonState(state, level, message);
        state.button.setAttribute("aria-busy", "false");
        renderGderDialog(state);
      }
    }
  }

  function getGderButtonStatus(state) {
    const { report, genreLanguageReport, faReport } = state;
    const levels = [report?.level || "warn", genreLanguageReport?.level || "warn", faReport?.level || "warn"];
    const level = levels.includes("error") ? "error" : levels.includes("warn") ? "warn" : "ok";
    const needsManualCheck = !report || !genreLanguageReport || !faReport ||
      report.results.some(result => result.reason) ||
      genreLanguageReport.results.some(result => result.unavailable) || faReport.unavailable;
    const message = level === "error" ? label("修正が必要です", "Changes are required")
      : needsManualCheck ? label("手動確認が必要です", "Manual verification is required")
        : level === "warn" ? label("追加可能なタグがあります", "Optional tags are available")
          : label("問題は見つかりませんでした", "No issues found");
    return { level, message };
  }

  function renderGderDialog(state) {
    const { dialog, report } = state;
    dialog.replaceChildren();
    const element = (tag, text, className) => {
      const node = document.createElement(tag);
      if (text !== undefined) node.textContent = text;
      if (className) node.className = className;
      return node;
    };
    const head = element("div", undefined, "mh-gder-head");
    const titleGroup = element("div", undefined, "mh-gder-title");
    const title = element("h2", label("タグチェック", "Tags check"));
    title.id = "modding-helper-gder-title";
    const credit = element("span", undefined, "mh-gder-author");
    const author = element("a", "Vanity8");
    author.href = "https://osu.ppy.sh/users/12029122";
    author.target = "_blank"; author.rel = "noopener noreferrer";
    credit.append(document.createTextNode("by "), author);
    const legend = element("span", undefined, "mh-gder-legend");
    legend.append(
      element("span", label("白：追加済み", "White: present"), "mh-gder-present"),
      document.createTextNode(" ／ "),
      element("span", label("赤：追加必須", "Red: required"), "mh-gder-error"),
      document.createTextNode(" ／ "),
      element("span", label("黄：追加可能", "Yellow: optional"), "mh-gder-warn"));
    titleGroup.append(title, credit, legend);
    head.append(titleGroup);
    if (state.error && !state.loading) {
      const refresh = element("button", label("再確認", "Refresh"), "mh-gder-retry");
      refresh.type = "button";
      refresh.addEventListener("click", () => refreshGderTags(state));
      head.append(refresh);
    }
    const close = element("button", "×", "mh-gder-close");
    close.setAttribute("aria-label", label("閉じる", "Close"));
    close.title = label("閉じる", "Close");
    close.type = "button"; close.addEventListener("click", () => dialog.close());
    head.append(close); dialog.append(head);
    if (state.loading || state.error) {
      const status = element("p", state.loading
        ? label("ジャンル・言語と全モードの制作者・タグを確認中…", "Checking genre, language, mappers and Tags across all modes…")
        : label("手動で確認してください。取得失敗: ", "Please verify manually. Could not fetch data: ") + state.error);
      status.setAttribute("role", "status"); dialog.append(status);
    }
    if (dialog.open && !dialog.contains(document.activeElement)) close.focus();
    if (state.loading || !report) return;
    if (state.genreLanguageReport) renderGenreLanguageTags(dialog, state.genreLanguageReport, element);
    const sectionTitle = element("h3", label("GDerタグ", "GDer tag"));
    sectionTitle.id = "modding-helper-gder-section";
    dialog.append(sectionTitle);
    const libraryInfo = element("small", undefined, "mh-gder-library");
    const libraryLink = element("a", label("こちら", "here"));
    libraryLink.href = "https://calmeel.github.io/modding-helper/docs/" + label("gderTagLibrary.html", "gderTagLibrary.en.html");
    libraryLink.target = "_blank"; libraryLink.rel = "noopener noreferrer";
    libraryInfo.append(document.createTextNode(label("検出可能なGDerタグのライブラリーは", "The library of detectable GDer tags is available ")),
      libraryLink, document.createTextNode(label("", ".")));
    dialog.append(libraryInfo);
    const scroll = element("div", undefined, "mh-gder-scroll");
    const table = element("table"); const thead = element("thead"); const tr = element("tr");
    table.setAttribute("aria-labelledby", sectionTitle.id);
    for (const text of [label("種類", "Role"), label("ユーザー名", "Username"),
      label("追加必須のタグ", "Required Tags"), label("追加可能なタグ", "Optional Tags")]) {
      const th = element("th", text); th.setAttribute("scope", "col"); tr.append(th);
    }
    thead.append(tr); table.append(thead); const tbody = element("tbody");
    const orderedResults = [
      ...report.results.filter(result => result.role === "host"),
      ...report.results.filter(result => result.role === "guest")
        .sort((a, b) => a.username.localeCompare(b.username, "en", { sensitivity: "base" })),
    ];
    const shownRoles = new Set();
    for (const result of orderedResults) {
      const row = element("tr"); row.dataset.level = result.level;
      if (!shownRoles.has(result.role)) {
        const roleCell = element("th", result.role === "host" ? label("ホスト", "Host") : label("ゲスト", "Guest"), "mh-gder-role");
        roleCell.setAttribute("scope", "row");
        roleCell.rowSpan = orderedResults.filter(person => person.role === result.role).length;
        row.append(roleCell);
        shownRoles.add(result.role);
      }
      const nameCell = element("td");
      const name = element(result.userId ? "a" : "span", result.username || label("作成者不明", "Unknown mapper"));
      if (result.userId) {
        name.href = `https://osu.ppy.sh/users/${result.userId}`; name.target = "_blank"; name.rel = "noopener noreferrer";
      }
      nameCell.append(name);
      if (result.reason) {
        const reason = result.reason === "deleted-account" ? label("削除されたアカウントです。", "This account has been deleted.")
          : result.reason === "unregistered" ? label("ライブラリーに登録されていないユーザー名です。", "This username is not registered in the library.")
          : result.reason === "missing-name" ? label("ユーザー名を取得できません。", "Username unavailable.")
            : label("ライブラリーに登録されたユーザー名と異なります。直近でユーザー名が変更された可能性があります。", "The username differs from the library entry. It may have changed recently.");
        nameCell.append(element("small", reason + label("手動で確認してください。", " Please verify manually."), "mh-gder-warn"));
      }
      row.append(nameCell);
      for (const kind of ["required", "optional"]) {
        const cell = element("td");
        if (result.reason === "deleted-account") {
          cell.append(element("span", "-", "mh-gder-empty"));
          row.append(cell);
          continue;
        }
        if (!result.fields[kind].length) cell.append(element("span", "-", "mh-gder-empty"));
        else for (const field of result.fields[kind]) {
          const line = element("div");
          for (const part of field.text.split(/(\s+)/u)) {
            if (!part) continue;
            if (/^\s+$/u.test(part)) line.append(document.createTextNode(part));
            else {
              const present = report.tags.has(part.toLowerCase());
              const token = element("span", part, present ? "mh-gder-present" : kind === "required" ? "mh-gder-error" : "mh-gder-warn");
              token.title = present ? label("追加済み", "Present") : kind === "required" ? label("追加が必要", "Required") : label("追加可能", "Optional");
              line.append(token);
            }
          }
          cell.append(line);
        }
        row.append(cell);
      }
      tbody.append(row);
    }
    table.append(tbody); scroll.append(table); dialog.append(scroll);
    if (state.faReport) renderFaTags(dialog, state.faReport, element);
  }

  function mount() {
    const match = location.pathname.match(/^\/beatmapsets\/(\d+)\/?$/);
    const host = document.querySelector(".beatmapset-header__buttons");
    const existing = document.getElementById("modding-helper-launch");
    if (!match || !host) { existing?.remove(); return; }
    if (existing?.dataset.setId === match[1] && host.contains(existing)) return;
    existing?.remove();
    const wrapper = document.createElement("div");
    wrapper.id = "modding-helper-launch";
    wrapper.dataset.setId = match[1];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn-osu-big btn-osu-big--beatmapset-header";
    button.title = label("taiko 全難易度を Modding Helper で開く", "Open all taiko difficulties in Modding Helper");
    const content = document.createElement("span");
    content.className = "btn-osu-big__content";
    const left = document.createElement("span");
    left.className = "btn-osu-big__left";
    const text = document.createElement("span");
    text.className = "btn-osu-big__text-top";
    text.textContent = "modding helper";
    left.append(text);
    const icon = document.createElement("span");
    icon.className = "btn-osu-big__icon";
    icon.setAttribute("aria-hidden", "true");
    const check = document.createElement("i");
    check.className = "fas fa-check fa-fw";
    icon.append(check);
    content.append(left, icon);
    button.append(content);
    const status = document.createElement("span");
    status.setAttribute("role", "status");
    status.style.cssText = "display:block;font-size:12px;max-width:300px;white-space:normal";
    wrapper.append(button, status);
    host.append(wrapper);
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        status.textContent = label("難易度一覧を取得中…", "Fetching difficulties…");
        const setId = Number(wrapper.dataset.setId);
        // Fetch a fresh snapshot: embedded JSON can be stale after SPA navigation.
        const set = await fetchBeatmapset(setId);
        const maps = set.beatmaps.filter(map => map.mode === "taiko" || map.mode_int === 1);
        if (!maps.length) throw new Error(label("taiko の難易度がありません。", "No taiko difficulties found."));
        if (maps.length > 256) throw new Error("Too many difficulties.");
        const intervalMs = maps.length < 10 ? 250 : 1000;
        const payload = { setId, maps: [] };
        let size = 0;
        for (const map of maps) {
          if (!Number.isSafeInteger(map.id) || map.id <= 0) throw new Error("Invalid beatmap ID.");
          status.textContent = label(`譜面を取得中… ${payload.maps.length + 1}/${maps.length}`, `Fetching beatmaps… ${payload.maps.length + 1}/${maps.length}`);
          const text = await fetchText(`https://osu.ppy.sh/osu/${map.id}`, intervalMs);
          if (!/^\uFEFF?osu file format v\d+/.test(text) || !/^Mode\s*:\s*1\s*$/m.test(text)) throw new Error(label("taiko 譜面を取得できませんでした。再実行してください。", "Could not fetch a taiko beatmap. Please retry."));
          size += text.length;
          if (text.length > 10 * 1024 * 1024 || size > 32 * 1024 * 1024) throw new Error("Beatmap set is too large.");
          payload.maps.push({ id: map.id, text });
        }
        const token = crypto.randomUUID();
        GM_setValue(keyFor(token), { createdAt: Date.now(), payload });
        try {
          GM_openInTab(`${helperUrl}#osu-import=${token}`, { active: true, insert: true });
        } catch (error) {
          GM_deleteValue(keyFor(token));
          throw error;
        }
        status.textContent = label(`${maps.length} 難易度を取得しました。`, `Fetched ${maps.length} difficulties.`);
      } catch (error) {
        status.textContent = label("取得失敗: ", "Import failed: ") + error.message;
      } finally {
        button.disabled = false;
      }
    });
  }

  // osu! uses client-side navigation and replaces the header on difficulty changes.
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; mount(); mountGderTags(); });
  }).observe(document.body, { childList: true, characterData: true, subtree: true,
    attributes: true, attributeFilter: ["href"] });
  const mountPage = () => { mount(); mountGderTags(); };
  window.addEventListener("popstate", mountPage);
  document.addEventListener("turbo:load", mountPage);
  document.addEventListener("turbolinks:load", mountPage);
  mount();
  mountGderTags();
})();
