const BARLINE_SCROLL_BASE_PX_PER_BEAT = 175;
const BARLINE_SCROLL_SPEED_EPSILON = 1e-6;
const BARLINE_SCROLL_SPEED_ISSUE_THRESHOLD_PX_PER_SECOND = 1;
const BARLINE_ISSUE_TIME_EPSILON = 1e-7;
const BARLINE_DOUBLE_MAX_GAP_MS = 5;
const BARLINE_SEPARATION_DIRECT_MAX_GAP_MS = 1;
const BARLINE_SEPARATION_BOUNDARY_MAX_GAP_MS = 1;
const BARLINE_SEPARATION_BRIDGED_MAX_GAP_MS =
  BARLINE_SEPARATION_BOUNDARY_MAX_GAP_MS * 2;

function runBarlineCheck(text, fileName) {
  const timelines = buildBarlineTimelines(text);
  const redLines = timelines.redLines;
  const greenLines = parseSpreadGreenLines(text);
  const scrollObjects = parseSpreadScrollObjects(text);
  const sliderMultiplier = parseSpreadDifficulty(text).sliderMultiplier;

  const issues = detectBarlineIssues(
    timelines,
    greenLines,
    scrollObjects,
    sliderMultiplier
  );

  return {
    fileName,
    doubleBarlines: issues.doubleBarlines,
    negativeStartBarlineWarnings: issues.negativeStartBarlineWarnings,
    detachedBarlines: issues.detachedBarlines,
    intentionalDetachedBarlines: issues.intentionalDetachedBarlines
  };
}

function detectBarlineIssues(
  timelines,
  greenLines,
  scrollObjects,
  sliderMultiplier
) {
  const empty = {
    doubleBarlines: [],
    negativeStartBarlineWarnings: [],
    detachedBarlines: [],
    intentionalDetachedBarlines: []
  };

  if (!timelines.redLines.length) {
    return empty;
  }

  const perClient = [
    detectClientBarlineIssues(
      "stable",
      timelines.stable.events,
      timelines.redLines,
      greenLines,
      scrollObjects,
      sliderMultiplier
    ),
    detectClientBarlineIssues(
      "lazer",
      timelines.lazer.events,
      timelines.redLines,
      greenLines,
      scrollObjects,
      sliderMultiplier
    )
  ];

  const doubleBarlines = perClient.flatMap(result => result.doubleBarlines)
    .map(issue => classifyClientDoubleBarline(issue, timelines, greenLines, sliderMultiplier));

  return {
    doubleBarlines: mergeDoubleBarlineClientIssues(completeDoubleBarlineClientIssues(
      doubleBarlines, timelines, greenLines, sliderMultiplier
    )),
    negativeStartBarlineWarnings:
      detectNegativeStartBarlineWarnings(timelines),
    detachedBarlines: mergeBarlineClientIssues(
      perClient.flatMap(result => result.detachedBarlines),
      issue => [
        issue.barlineTime,
        issue.noteTime,
        issue.objectType,
        normalizeBarlineIssueSpeed(issue.barlineSpeed),
        normalizeBarlineIssueSpeed(issue.noteSpeed)
      ].join("|")
    ),
    intentionalDetachedBarlines: mergeBarlineClientIssues(
      perClient.flatMap(result => result.intentionalDetachedBarlines),
      issue => [
        issue.barlineTime,
        issue.noteTime,
        issue.objectType,
        normalizeBarlineIssueSpeed(issue.barlineSpeed),
        normalizeBarlineIssueSpeed(issue.noteSpeed)
      ].join("|")
    )
  };
}

function detectClientBarlineIssues(
  client,
  events,
  redLines,
  greenLines,
  scrollObjects,
  sliderMultiplier
) {
  const doubleBarlines = detectClientDoubleBarlines(events, client, redLines);
  const detachedBarlines = [];
  const intentionalDetachedBarlines = [];
  const greenLineTimes = new Set(
    greenLines
      .map(line => line.time)
      .filter(time => Number.isFinite(time))
  );
  const scrollSpeedBoundaryTimes = [
    ...redLines.map(line => line.time),
    ...greenLines.map(line => line.time)
  ].filter(time => Number.isFinite(time));
  const objectsByTime = new Map();

  for (const object of scrollObjects) {
    if (!Number.isFinite(object.time)) continue;

    if (!objectsByTime.has(object.time)) {
      objectsByTime.set(object.time, []);
    }
    objectsByTime.get(object.time).push(object);
  }

  for (
    const barline of getUniqueBarlineComparisonTimes(events)
  ) {
    const barlineTime = barline.time;
    const firstCandidate =
      barlineTime - BARLINE_SEPARATION_BRIDGED_MAX_GAP_MS;
    const lastCandidate =
      barlineTime + BARLINE_SEPARATION_BRIDGED_MAX_GAP_MS;

    for (
      let noteTime = firstCandidate;
      noteTime <= lastCandidate;
      noteTime++
    ) {
      const objectsAtTime = objectsByTime.get(noteTime);
      if (!objectsAtTime?.length) continue;

      const gap = Math.abs(noteTime - barlineTime);
      if (gap <= BARLINE_ISSUE_TIME_EPSILON) {
        continue;
      }

      const isDirectCandidate =
        gap <=
        BARLINE_SEPARATION_DIRECT_MAX_GAP_MS +
          BARLINE_ISSUE_TIME_EPSILON;
      const scrollSpeedBoundaryTime =
        findBridgingBarlineScrollSpeedBoundary(
          scrollSpeedBoundaryTimes,
          barlineTime,
          noteTime
        );

      if (!isDirectCandidate && scrollSpeedBoundaryTime == null) {
        continue;
      }

      const redLineAtBarline = findBarlineRedLineNearTime(
        redLines,
        barlineTime
      );
      const redLineAtNote = findBarlineRedLineNearTime(redLines, noteTime);
      const target = redLineAtBarline || redLineAtNote
        ? detachedBarlines
        : intentionalDetachedBarlines;

      if (
        target === intentionalDetachedBarlines &&
        noteTime > barlineTime &&
        !greenLineTimes.has(noteTime) &&
        scrollSpeedBoundaryTime == null
      ) {
        continue;
      }

      for (const object of objectsAtTime) {
        addDetachedBarlineIssue(
          target,
          redLines,
          greenLines,
          sliderMultiplier,
          barlineTime,
          noteTime,
          object.objectType,
          redLineAtBarline || redLineAtNote,
          client,
          barline.rawTimes
        );
      }
    }
  }

  return {
    doubleBarlines,
    detachedBarlines,
    intentionalDetachedBarlines
  };
}

function findBridgingBarlineScrollSpeedBoundary(
  boundaryTimes,
  barlineTime,
  objectTime
) {
  const firstTime = Math.min(barlineTime, objectTime);
  const lastTime = Math.max(barlineTime, objectTime);

  for (const boundaryTime of boundaryTimes) {
    if (
      boundaryTime <
        firstTime - BARLINE_ISSUE_TIME_EPSILON ||
      boundaryTime >
        lastTime + BARLINE_ISSUE_TIME_EPSILON
    ) {
      continue;
    }

    if (
      Math.abs(boundaryTime - barlineTime) <=
        BARLINE_SEPARATION_BOUNDARY_MAX_GAP_MS +
          BARLINE_ISSUE_TIME_EPSILON &&
      Math.abs(boundaryTime - objectTime) <=
        BARLINE_SEPARATION_BOUNDARY_MAX_GAP_MS +
          BARLINE_ISSUE_TIME_EPSILON
    ) {
      return boundaryTime;
    }
  }

  return null;
}

function detectClientDoubleBarlines(events, client, redLines) {
  const sortedEvents = events
    .filter(event => Number.isFinite(event.time))
    .slice()
    .sort((a, b) =>
      a.time - b.time ||
      a.sectionIndex - b.sectionIndex
    );
  const issues = [];
  const seen = new Set();

  for (let i = 0; i < sortedEvents.length; i++) {
    const first = sortedEvents[i];

    for (let j = i + 1; j < sortedEvents.length; j++) {
      const second = sortedEvents[j];
      const gap = second.time - first.time;

      if (
        gap >
        BARLINE_DOUBLE_MAX_GAP_MS + BARLINE_ISSUE_TIME_EPSILON
      ) {
        break;
      }

      if (first.sectionIndex === second.sectionIndex) continue;

      const key = [
        getBarlineEventSourceKey(first, redLines),
        getBarlineEventSourceKey(second, redLines),
        normalizeBarlineIssueTime(first.time),
        normalizeBarlineIssueTime(second.time)
      ].join("|");
      if (seen.has(key)) continue;
      seen.add(key);

      issues.push(createDoubleBarlineIssue(first, second, sortedEvents, client, redLines));
    }
  }

  return issues;
}

function getBarlineEventSourceKey(event, redLines) {
  const section = redLines[event.sectionIndex];
  // Use the untruncated time to identify the measure within its section.
  const measureIndex = Math.round(
    (event.rawTime - section.time) / getBarlineMeasureLength(section)
  );
  return `${event.sectionIndex}:${measureIndex}`;
}

function createDoubleBarlineIssue(first, second, events, client, redLines) {
  const count = events.filter(event =>
    event.time >= first.time - BARLINE_ISSUE_TIME_EPSILON &&
    event.time <= second.time + BARLINE_ISSUE_TIME_EPSILON
  ).length;
  return {
    barlineTime: first.time,
    redLineTime: second.time,
    barlineTimeCalculated: first.time !== redLines[first.sectionIndex].time,
    redLineTimeCalculated: second.time !== redLines[second.sectionIndex].time,
    gap: second.time - first.time,
    count,
    sectionIndices: [first.sectionIndex, second.sectionIndex],
    includesInitialCandidate:
      first.source === "initial-candidate" || second.source === "initial-candidate",
    sourceKey: [first, second].map(event => getBarlineEventSourceKey(event, redLines)).join("|"),
    clients: [client],
    clientCounts: { [client]: count }
  };
}

function classifyClientDoubleBarline(issue, timelines, greenLines, sliderMultiplier) {
  const classified = classifyLazerOnlyDoubleBarline(
    classifyStableOnlyDoubleBarline(issue, timelines), timelines, greenLines, sliderMultiplier
  );
  return classifyRemainingSingleClientDoubleBarline(classified, timelines);
}

function getDoubleBarlineSourcePairKey(issue) {
  return issue.sourceKey.split("|").sort().join("|");
}

function completeDoubleBarlineClientIssues(issues, timelines, greenLines, sliderMultiplier) {
  const completed = issues.map(issue => ({ ...issue }));
  const existingPairs = new Map();
  for (const issue of completed) {
    if (issue.clients.length === 1) {
      existingPairs.set(`${issue.clients[0]}|${getDoubleBarlineSourcePairKey(issue)}`, issue);
    }
  }

  const eventsByClient = new Map();
  for (const issue of completed) {
    // Known initial-candidate bugs and omit-boundary cases retain their handling.
    if (issue.reason !== "manual" || issue.occursInBothClients || issue.clients.length !== 1) continue;
    const client = issue.clients[0] === "stable" ? "lazer" : "stable";
    const key = `${client}|${getDoubleBarlineSourcePairKey(issue)}`;
    let counterpart = existingPairs.get(key);
    if (!counterpart) {
      if (!eventsByClient.has(client)) {
        const events = timelines[client].events.filter(event => Number.isFinite(event.time));
        eventsByClient.set(client, {
          events,
          bySource: new Map(events.map(event => [getBarlineEventSourceKey(event, timelines.redLines), event]))
        });
      }
      const { events, bySource } = eventsByClient.get(client);
      const pair = issue.sourceKey.split("|").map(source => bySource.get(source));
      if (pair.some(event => !event)) continue;
      pair.sort((a, b) => a.time - b.time || a.sectionIndex - b.sectionIndex);
      counterpart = createDoubleBarlineIssue(pair[0], pair[1], events, client, timelines.redLines);
      counterpart = classifyClientDoubleBarline(counterpart, timelines, greenLines, sliderMultiplier);
    }
    if (counterpart.reason !== "manual") continue;

    issue.level = counterpart.level = "error";
    issue.occursInBothClients = counterpart.occursInBothClients = true;
    if (!existingPairs.has(key)) {
      existingPairs.set(key, counterpart);
      completed.push(counterpart);
    }
  }
  return completed.sort((a, b) => a.barlineTime - b.barlineTime);
}

function mergeDoubleBarlineClientIssues(issues) {
  const clientsBySource = new Map();
  const sourcesWithSpecificReasons = new Set();

  for (const issue of issues) {
    const key = getDoubleBarlineSourcePairKey(issue);
    if (!clientsBySource.has(key)) clientsBySource.set(key, new Set());
    for (const client of issue.clients) clientsBySource.get(key).add(client);
    if (issue.reason && issue.reason !== "manual") sourcesWithSpecificReasons.add(key);
  }

  const matched = issues.map(issue => {
    const occursInBothClients = clientsBySource.get(getDoubleBarlineSourcePairKey(issue)).size === 2;
    return {
      ...issue,
      // Preserve the shared scope even when precise times require separate rows.
      occursInBothClients,
      level: occursInBothClients ? "error" : issue.level ?? "none",
      reason: occursInBothClients && !sourcesWithSpecificReasons.has(getDoubleBarlineSourcePairKey(issue))
        ? "shared-generation" : issue.reason
    };
  });
  const consolidated = deduplicateDoubleBarlineClientIssues(matched);
  const displayGroups = new Map();
  for (const issue of consolidated) {
    const key = getDoubleBarlineDisplayKey(issue);
    if (!displayGroups.has(key)) displayGroups.set(key, []);
    displayGroups.get(key).push(issue);
  }
  return mergeBarlineClientIssues(consolidated, issue => {
    const key = getDoubleBarlineDisplayKey(issue);
    const peer = displayGroups.get(key).find(other => other.clients[0] !== issue.clients[0]);
    const sharesSource = peer && issue.sourceKeys.some(source => peer.sourceKeys.includes(source));
    return sharesSource ? key : `${key}|${issue.clients[0]}`;
  });
}

function getDoubleBarlineDisplayKey(issue) {
  return [
    normalizeBarlineIssueTime(issue.barlineTime),
    normalizeBarlineIssueTime(issue.redLineTime),
    issue.count,
    issue.reason,
    issue.firstBarlineSpeed,
    issue.secondBarlineSpeed,
    issue.delta
  ].join("|");
}

function deduplicateDoubleBarlineClientIssues(issues) {
  const groups = new Map();
  for (const issue of issues) {
    for (const client of issue.clients) {
      const count = issue.clientCounts?.[client] ?? issue.count;
      const key = [client, normalizeBarlineIssueTime(issue.barlineTime),
        normalizeBarlineIssueTime(issue.redLineTime), count].join("|");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ ...issue, clients: [client], count, clientCounts: { [client]: count } });
    }
  }
  const result = [];
  for (const group of groups.values()) {
    const specific = group.filter(issue => issue.reason &&
      !["manual", "shared-generation"].includes(issue.reason));
    // Keep individual explanations, but carry shared scope from every pair at
    // this client's displayed times and count, including generic pairs.
    const candidates = specific.length ? specific : group.slice().sort((a, b) =>
      Number(b.reason === "shared-generation") - Number(a.reason === "shared-generation") ||
      Number(!!b.occursInBothClients) - Number(!!a.occursInBothClients)
    ).slice(0, 1);
    const occursInBothClients = group.some(issue => issue.occursInBothClients);
    const sourceKeys = [...new Set(group.map(issue => getDoubleBarlineSourcePairKey(issue)))];
    const seen = new Set();
    for (const issue of candidates) {
      const key = getDoubleBarlineDisplayKey(issue);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({ ...issue, sourceKeys, occursInBothClients,
        level: occursInBothClients ? "error" : issue.level });
    }
  }
  return result;
}

function classifyStableOnlyDoubleBarline(issue, timelines) {
  if (issue.level === "error" || issue.clients.length !== 1 || issue.clients[0] !== "stable") {
    return issue;
  }

  const [firstRedLine, nextRedLine] = timelines.redLines;
  if (
    issue.includesInitialCandidate && firstRedLine.time < 0 &&
    nextRedLine && timelines.stable.initialCandidate >= nextRedLine.time
  ) {
    return { ...issue, level: "warn", reason: "stable-initial-overshoot" };
  }

  if (
    issue.includesInitialCandidate &&
    firstRedLine.time < 0 && firstRedLine.omitFirstBarline &&
    nextRedLine && timelines.stable.initialCandidate < nextRedLine.time
  ) {
    // Stable retains this initial candidate despite omit; lazer skips it.
    return { ...issue, level: "error", reason: "stable-initial-omit" };
  }
  return { ...issue, level: "error", reason: "manual" };
}

function classifyRemainingSingleClientDoubleBarline(issue, timelines) {
  if (issue.reason !== "manual" || issue.occursInBothClients || issue.clients.length !== 1 ||
      timelines.stable.truncated || timelines.lazer.truncated) return issue;

  const client = issue.clients[0];
  if (issue.barlineTime < 0) {
    return { ...issue, level: "error", reason: `${client}-negative-time` };
  }
  if (client === "lazer" && issue.redLineTime > timelines.lastHitObjectEndTime + 1) {
    return { ...issue, level: "error", reason: "lazer-after-last-object" };
  }
  if (client === "stable" && issue.gap === 0) {
    const [firstIndex, secondIndex] = issue.sectionIndices;
    const boundary = timelines.redLines[secondIndex];
    if (secondIndex === firstIndex + 1 && boundary && boundary.time !== Math.trunc(boundary.time)) {
      const sources = issue.sourceKey.split("|");
      const first = timelines.stable.events.find(event =>
        getBarlineEventSourceKey(event, timelines.redLines) === sources[0]);
      const lazerSources = new Set(timelines.lazer.events.map(event =>
        getBarlineEventSourceKey(event, timelines.redLines)));
      if (first && first.rawTime < boundary.time &&
          !lazerSources.has(sources[0]) && lazerSources.has(sources[1])) {
        return { ...issue, level: "error", reason: "stable-fractional-boundary" };
      }
    }
  }
  return issue;
}

function classifyLazerOnlyDoubleBarline(issue, timelines, greenLines, sliderMultiplier) {
  if (issue.level === "error" || issue.clients.length !== 1 || issue.clients[0] !== "lazer") {
    return issue;
  }

  const manual = { ...issue, level: "error", reason: "manual" };
  if (
    issue.count !== 2 ||
    issue.barlineTime < 0 ||
    issue.redLineTime > timelines.lastHitObjectEndTime + 1 ||
    timelines.stable.truncated || timelines.lazer.truncated
  ) return manual;

  const [firstIndex, secondIndex] = issue.sectionIndices;
  const redLines = timelines.redLines;
  const sectionIndices = getLazerBarlineSectionIndices(redLines);
  const firstPosition = sectionIndices.indexOf(firstIndex);
  const secondPosition = sectionIndices.indexOf(secondIndex);
  const boundary = redLines[sectionIndices[firstPosition + 1]];
  const secondSection = redLines[secondIndex];
  const atTime = (a, b) => Math.abs(a - b) <= BARLINE_ISSUE_TIME_EPSILON;
  if (firstPosition < 0 || secondPosition < 0 || !boundary || !secondSection ||
      !atTime(secondSection.time, issue.redLineTime)) {
    return manual;
  }

  if (
    secondPosition === firstPosition + 1 &&
    atTime(issue.barlineTime, issue.redLineTime) &&
    atTime(boundary.time, issue.barlineTime)
  ) {
    return { ...issue, level: "warn", reason: "lazer-boundary" };
  }

  if (
    secondPosition < firstPosition + 2 ||
    !sectionIndices.slice(firstPosition + 1, secondPosition).every(index => redLines[index].omitFirstBarline) ||
    !atTime(boundary.time, issue.barlineTime) ||
    atTime(issue.barlineTime, issue.redLineTime)
  ) return manual;

  const lazerRedLines = sectionIndices.map(index => redLines[index]);
  const firstBarlineSpeed = calculateBarlineVisualScrollSpeed(
    lazerRedLines, greenLines, sliderMultiplier, issue.barlineTime
  );
  const secondBarlineSpeed = calculateBarlineVisualScrollSpeed(
    lazerRedLines, greenLines, sliderMultiplier, issue.redLineTime
  );
  if (!Number.isFinite(firstBarlineSpeed) || !Number.isFinite(secondBarlineSpeed)) {
    return manual;
  }

  const delta = secondBarlineSpeed - firstBarlineSpeed;
  return {
    ...issue,
    reason: "omit-boundary",
    level: Math.abs(delta) < BARLINE_SCROLL_SPEED_ISSUE_THRESHOLD_PX_PER_SECOND ? "warn" : "error",
    firstBarlineSpeed,
    secondBarlineSpeed,
    delta
  };
}

function detectNegativeStartBarlineWarnings(timelines) {
  const redLines = timelines.redLines;
  if (redLines.length < 2) return [];

  const firstRedLine = redLines[0];
  const nextRedLine = redLines[1];
  const initialCandidate = timelines.stable.initialCandidate;

  if (
    firstRedLine.time >= 0 ||
    !Number.isFinite(initialCandidate) ||
    initialCandidate < nextRedLine.time
  ) {
    return [];
  }

  return [{
    firstRedLineTime: firstRedLine.time,
    generatedBarlineTime: Math.trunc(initialCandidate),
    rawGeneratedBarlineTime: initialCandidate,
    nextRedLineTime: nextRedLine.time,
    nextRedLine,
    clients: ["stable"],
    stableLazerMessageKey: nextRedLine.omitFirstBarline
      ? "barlineNegativeStartStableSingleLazerMissing"
      : "barlineNegativeStartStableDoubleLazerSingle"
  }];
}

function getUniqueBarlineComparisonTimes(events) {
  const byTime = new Map();

  for (const event of events) {
    if (!Number.isFinite(event.time)) continue;

    const time = Math.trunc(event.time);
    if (!byTime.has(time)) {
      byTime.set(time, []);
    }
    byTime.get(time).push(event.time);
  }

  return [...byTime.entries()]
    .map(([time, rawTimes]) => ({
      time,
      rawTimes
    }))
    .sort((a, b) => a.time - b.time);
}

function findBarlineRedLineNearTime(redLines, time) {
  return redLines.find(redLine =>
    Math.abs(redLine.time - time) <= BARLINE_ISSUE_TIME_EPSILON
  ) ?? null;
}

function mergeBarlineClientIssues(issues, keyBuilder) {
  const merged = new Map();

  for (const issue of issues) {
    const key = keyBuilder(issue);
    const existing = merged.get(key);

    if (!existing) {
      merged.set(key, {
        ...issue,
        clients: [...issue.clients],
        clientCounts: issue.clientCounts
          ? { ...issue.clientCounts }
          : undefined,
        rawBarlineTimes: issue.rawBarlineTimes
          ? { ...issue.rawBarlineTimes }
          : undefined
      });
      continue;
    }

    for (const client of issue.clients) {
      if (!existing.clients.includes(client)) {
        existing.clients.push(client);
      }
    }

    // If either client uses the timestamp read from a red line, keep all its digits.
    if (issue.barlineTimeCalculated === false) existing.barlineTimeCalculated = false;
    if (issue.redLineTimeCalculated === false) existing.redLineTimeCalculated = false;

    if (issue.clientCounts) {
      existing.clientCounts = {
        ...(existing.clientCounts ?? {}),
        ...issue.clientCounts
      };
    }

    if (issue.rawBarlineTimes) {
      existing.rawBarlineTimes = {
        ...(existing.rawBarlineTimes ?? {}),
        ...issue.rawBarlineTimes
      };
    }
  }

  const clientOrder = { stable: 0, lazer: 1 };
  return [...merged.values()]
    .map(issue => ({
      ...issue,
      clients: issue.clients.sort((a, b) =>
        clientOrder[a] - clientOrder[b]
      )
    }))
    .sort((a, b) =>
      (a.barlineTime ?? a.nextRedLineTime) -
      (b.barlineTime ?? b.nextRedLineTime)
    );
}

function normalizeBarlineIssueTime(time) {
  return Math.round(time / BARLINE_ISSUE_TIME_EPSILON);
}

function normalizeBarlineIssueSpeed(speed) {
  return Math.round(speed / BARLINE_SCROLL_SPEED_EPSILON);
}

function addDetachedBarlineIssue(
  detachedBarlines,
  redLines,
  greenLines,
  sliderMultiplier,
  barlineTime,
  noteTime,
  objectType,
  redLine,
  client,
  rawBarlineTimes
) {
  const barlineSpeed = calculateBarlineVisualScrollSpeed(
    redLines,
    greenLines,
    sliderMultiplier,
    barlineTime
  );
  const noteSpeed = calculateBarlineVisualScrollSpeed(
    redLines,
    greenLines,
    sliderMultiplier,
    noteTime
  );

  if (
    !Number.isFinite(barlineSpeed) ||
    !Number.isFinite(noteSpeed) ||
    Math.abs(barlineSpeed - noteSpeed) < BARLINE_SCROLL_SPEED_ISSUE_THRESHOLD_PX_PER_SECOND
  ) {
    return;
  }

  detachedBarlines.push({
    barlineTime,
    noteTime,
    objectType,
    barlineSpeed,
    noteSpeed,
    delta: noteSpeed - barlineSpeed,
    redLine,
    clients: [client],
    rawBarlineTimes: {
      [client]: [...rawBarlineTimes]
    }
  });
}

function calculateBarlineVisualScrollSpeed(
  redLines,
  greenLines,
  sliderMultiplier,
  time
) {
  const red = getCurrentSpreadTimingPoint(redLines, time);
  if (!red || !Number.isFinite(red.beatLength) || red.beatLength <= 0) {
    return null;
  }

  const green = getCurrentSpreadInheritedTimingPoint(
    greenLines,
    time,
    red.time
  );

  const bpm = 60000 / red.beatLength;
  const sv = green ? green.sv : 1;
  return BARLINE_SCROLL_BASE_PX_PER_BEAT * sliderMultiplier * sv * bpm / 60;
}
