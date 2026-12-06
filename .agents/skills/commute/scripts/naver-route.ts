// 네이버 지도 길찾기로 출퇴근 시간을 잰다. 로그인 없이 된다. ego lite(ego-browser)가 필요하다.
//
//   node .agents/skills/commute/scripts/naver-route.ts --from "합정역" --to "서울 강남구 역삼로3길 11" [--mode transit|car] [--detail]
//        [--from-coords 위도,경도] [--to-coords 위도,경도]
//
// 출발지나 도착지의 좌표(--from-coords, --to-coords)를 알면 지도에서 이름을 검색하지 않고 좌표로 길찾기 주소를 바로 만든다. 둘 다 알면 검색이 0번이다
//
// 기본은 시간과 구간(노선, 타고 내리는 역 이름)만 빠르게 읽는다. --detail 을 주면 역 좌표를 찾고 실제 선로와 걷는 길 모양까지 그린다.
// 역 좌표는 저장소에 넣어 둔 철도 데이터(rail-data.ts)에서 찾고, 거기 없는 역과 버스 정류장만 지도에서 검색한다
//
// 결과(표준 출력 한 줄 JSON):
//   성공: {"ok":true,"minutes":45,"route":"2호선지하철 36분, 도보 8분","fromLabel":"…","toLabel":"…","mode":"transit","url":"…",
//          "legs":[{"mode":"subway","line":"2호선","minutes":36,"board":{"name":"합정역","coords":{…}},"alight":{"name":"강남역","coords":{…}}},{"mode":"walk",…}],
//          "fromCoords":{…},"toCoords":{…}}
//   실패: {"ok":false,"step":"search-to","message":"…"}  종료 코드 1
//
// 사람이 하는 순서 그대로 따라간다: 주소 검색 → 「출발」 또는 「도착」 단추 → 길찾기 화면에서 「최적」 경로의 시간을 읽는다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/commute/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { coordsToToken, directionsUrl, tokenToCoords, type LngLat } from './geo.ts'
import { loadRailData, stationKey } from './rail-data.ts'
import { shapeLegs } from './route-shape.ts'

const { values } = parseArgs({
  options: { from: { type: 'string' }, to: { type: 'string' }, mode: { type: 'string', default: 'transit' }, detail: { type: 'boolean' }, 'from-coords': { type: 'string' }, 'to-coords': { type: 'string' } },
})
if (!values.from || !values.to) {
  console.log(JSON.stringify({ ok: false, step: 'args', message: '--from 과 --to 가 필요합니다' }))
  process.exit(1)
}
const mode = values.mode === 'car' ? 'car' : 'transit'

// ego-browser 스크립트는 바깥 변수와 환경을 못 읽는다. 입력을 JSON으로 박아 넣는다
const parseCoords = (t: string | undefined): LngLat | null => {
  const [lat, lng] = (t ?? '').split(',').map(Number)
  return lat !== undefined && lng !== undefined && Number.isFinite(lat) && Number.isFinite(lng) && lat > 30 && lat < 45 && lng > 120 && lng < 135 ? { lat, lng } : null
}
const fromKnown = parseCoords(values['from-coords'])
const toKnown = parseCoords(values['to-coords'])
// 저장된 철도 데이터에 있는 역은 지도에서 좌표를 찾지 않는다
const known = values.detail && mode === 'transit' ? [...(loadRailData()?.stations.keys() ?? [])] : []
const input = JSON.stringify({
  from: values.from, to: values.to, mode, detail: Boolean(values.detail), known,
  fromToken: fromKnown ? coordsToToken(fromKnown, values.from) : null,
  toToken: toKnown ? coordsToToken(toKnown, values.to) : null,
})

const script = `
const IN = ${input};
const task = await taskSpace("jobvault 출퇴근 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };

async function pick(query, button) {
  await page.goto("https://map.naver.com/p/search/" + encodeURIComponent(query), { timeout: 40000 });
  // 검색 결과에 「출발」이나 「도착」 단추가 뜰 때까지만 기다린다. 주소 검색은 상세 화면에 단추가 하나, 장소 검색(역 이름 등)은 결과 목록마다 단추가 있다. 첫 결과를 쓴다
  const sel = 'text="' + button + '" >> nth=0';
  try { await page.waitForSelector(sel, { state: "visible", timeout: 15000 }); } catch (e) {
    return { error: "검색 결과에서 「" + button + "」 단추를 찾지 못했습니다. 검색 결과가 없거나 화면이 바뀌었을 수 있습니다" };
  }
  const label = await page.evaluate(() => (document.body.innerText.replace(/\\s+/g, " ").match(/상세정보닫기 출발도착 저장 공유하기 주소 (.{0,60}?) 복사/) || [])[1] || null);
  try {
    await page.click(sel, { label: "set " + button });
  } catch (e) {
    return { error: "검색 결과에서 「" + button + "」 단추를 찾지 못했습니다. 검색 결과가 없거나 화면이 바뀌었을 수 있습니다" };
  }
  // 길찾기 주소에 고른 위치가 들어올 때까지 기다린다
  try {
    await page.waitForFunction((b) => { const m = decodeURIComponent(location.href).match(/\\/p\\/directions\\/([^/]*)\\/([^/]*)\\//); const t = m ? (b === "출발" ? m[1] : m[2]) : null; return !!t && t !== "-"; }, button, { timeout: 10000 });
  } catch (e) {}
  const url = decodeURIComponent(await page.url());
  const m = url.match(/\\/p\\/directions\\/([^/]*)\\/([^/]*)\\//);
  const token = m ? (button === "출발" ? m[1] : m[2]) : null;
  if (!token || token === "-") return { error: "길찾기 주소에서 위치를 읽지 못했습니다: " + url };
  return { token, label };
}

// 좌표를 아는 쪽은 검색하지 않고 위치 값을 바로 쓴다
const a = IN.fromToken ? { token: IN.fromToken, label: IN.from } : await pick(IN.from, "출발");
if (a.error) { await done({ ok: false, step: "search-from", message: a.error }); }
else {
  const b = IN.toToken ? { token: IN.toToken, label: IN.to } : await pick(IN.to, "도착");
  if (b.error) { await done({ ok: false, step: "search-to", message: b.error }); }
  else {
    const enc = (t) => { const p = t.split(","); return [p[0], p[1], encodeURIComponent(p[2] || ""), p[3] || "", p[4] || ""].join(","); };
    const url = "https://map.naver.com/p/directions/" + enc(a.token) + "/" + enc(b.token) + "/-/" + IN.mode;
    await page.goto(url, { timeout: 40000 });
    // 결과 목록이 뜨면(「최적 N분」이 보이면) 바로 읽는다. 늦게 뜨는 때를 위해 30초까지 기다린다
    let raw = "", flat = "", best = null;
    const BEST = /최적 (?:(\\d+)시간)?\\s?(?:(\\d+)분)?/g;
    try {
      await page.waitForFunction(() => /최적 (?:\\d+시간)?\\s?\\d+분|최적 \\d+시간/.test(document.body.innerText.replace(/\\s+/g, " ")), undefined, { timeout: 30000 });
    } catch (e) {}
    raw = await page.evaluate(() => document.body.innerText);
    flat = raw.replace(/\\s+/g, " ");
    best = [...flat.matchAll(BEST)].find((m) => m[1] || m[2]) || null;
    if (!best) { await done({ ok: false, step: "read-route", message: "길찾기 결과에서 「최적」 경로를 찾지 못했습니다", sample: flat.slice(0, 300) }); }
    else {
      const minutes = Number(best[1] || 0) * 60 + Number(best[2] || 0);
      // 「최적」 경로 하나의 줄들: 시간, 요금, 구간(탈 것과 시간), 타는 곳(노선과 역), 하차 역. 다음 후보가 섞이지 않게 첫 「상세보기」까지만
      const toMin = (t) => { const m = t.match(/^(?:(\\d+)시간)?\\s?(?:(\\d+)분)?$/); return m && (m[1] || m[2]) ? Number(m[1] || 0) * 60 + Number(m[2] || 0) : null; };
      const L = raw.split("\\n").map((x) => x.trim()).filter(Boolean);
      let i = L.findIndex((x, k) => x === "최적" && toMin(L[k + 1] || "") !== null);
      const end = L.indexOf("상세보기", i);
      const block = L.slice(i + 2, end < 0 ? undefined : end);
      
      const segs = [];
      let k = 0;
      while (k < block.length && toMin(block[k]) === null) k++; // 도착 시각, 요금 건너뛰기
      k = Math.max(0, k - 1);
      while (k + 1 < block.length && /(도보|지하철|버스|택시|열차|기차)$/.test(block[k]) && toMin(block[k + 1]) !== null) { segs.push({ label: block[k], minutes: toMin(block[k + 1]) }); k += 2; }
      const BUS = ["간선", "지선", "광역", "마을", "순환", "공항", "직행", "좌석", "일반", "급행", "심야", "경기", "인천"];
      const boards = [];
      let alight = null;
      for (; k < block.length; k++) {
        const x = block[k];
        if (x === "지하철" && block[k + 2]) { boards.push({ kind: "subway", line: block[k + 1], name: block[k + 2] }); k += 2; }
        else if (BUS.includes(x) && block[k + 1] === x && block[k + 2]) { boards.push({ kind: "bus", line: block[k + 3] || null, name: block[k + 2] }); k += 3; }
        else if (x === "하차" && block[k + 1]) { alight = block[k + 1]; k += 1; }
      }
      // 구간마다 타는 곳과 내리는 곳. 내리는 곳은 다음에 타는 곳(갈아타는 역)이나 마지막 하차 역
      const rides = segs.filter((g) => g.label !== "도보");
      const legs = segs.map((g) => {
        if (g.label === "도보") return { mode: "walk", line: null, minutes: g.minutes, board: null, alight: null };
        const n = rides.indexOf(g);
        const b = boards[n] || null;
        const next = boards[n + 1];
        const mode = /지하철$/.test(g.label) ? "subway" : /버스$/.test(g.label) ? "bus" : "etc";
        const line = mode === "subway" ? g.label.replace(/지하철$/, "") : mode === "bus" ? (b && b.line) || g.label : g.label;
        return { mode, line, minutes: g.minutes, board: b ? b.name : null, alight: next ? next.name : alight };
      });
      // 역과 정류장 좌표: 저장된 철도 데이터에 없는 이름(버스 정류장 등)만 지도에서 검색해 「도착」으로 고른 위치 값을 쓴다
      const knownSet = new Set(IN.known);
      const norm = (n) => n.replace(/\\(.*\\)\\s*$/, "").replace(/\\s+/g, "").replace(/역$/, "");
      const need = legs.filter((l) => l.mode !== "subway" || !l.board || !l.alight || !knownSet.has(norm(l.board)) || !knownSet.has(norm(l.alight)));
      const names = [...new Set(need.flatMap((l) => [l.board, l.alight]).filter(Boolean))];
      const tokens = {};
      for (const name of IN.detail ? names.slice(0, 8) : []) {
        const r = await pick(name, "도착");
        if (!r.error) tokens[name] = r.token;
      }
      const route = segs.slice(0, 8).map((g) => g.label + " " + g.minutes + "분").join(", ");
      await done({ ok: true, minutes, route, legs, stopTokens: tokens, fromLabel: a.label, toLabel: b.label, mode: IN.mode, url, fromToken: a.token, toToken: b.token });
    }
  }
}
`

const r = spawnSync('ego-browser', ['nodejs'], { input: script, encoding: 'utf8', timeout: 180_000 })
if (r.error) {
  console.log(JSON.stringify({ ok: false, step: 'ego-browser', message: `ego-browser를 실행하지 못했습니다: ${r.error.message}. ego lite가 깔려 있는지 확인하거나, 에이전트의 브라우저로 SKILL.md의 순서를 직접 따라 주세요` }))
  process.exit(1)
}
// ego-browser는 스크립트의 출력을 표준 오류로 내보내기도 한다. 둘 다 본다
const line = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.split('\n').find((l) => l.startsWith('@@RESULT@@'))
if (!line) {
  console.log(JSON.stringify({ ok: false, step: 'ego-browser', message: '결과를 받지 못했습니다', stderr: (r.stderr ?? '').slice(-600) }))
  process.exit(1)
}
type Leg = { mode: string; line: string | null; minutes: number; board: string | null; alight: string | null }
const result = JSON.parse(line.slice('@@RESULT@@'.length)) as { ok: boolean; fromToken?: string; toToken?: string; legs?: Leg[]; stopTokens?: Record<string, string> }

const coords = (token: string | undefined) => tokenToCoords(token)
const { fromToken, toToken, stopTokens, legs, ...rest } = result
const stop = (name: string | null) => (name ? { name, coords: coords(stopTokens?.[name]) } : null)
const fromCoords = fromKnown ?? coords(fromToken)
const toCoords = toKnown ?? coords(toToken)
// 지도에 그릴 선: 지하철은 실제 선로, 걷기는 실제 걷는 길(route-shape.ts). 실패해도 시간과 역은 그대로 낸다
const plain = (legs ?? []).map((l) => ({ ...l, board: stop(l.board), alight: stop(l.alight), exit: null, path: [] as [number, number][] }))
const outLegs = !result.ok ? [] : values.detail ? await shapeLegs(plain, fromCoords, toCoords) : plain
console.log(JSON.stringify(result.ok ? { ...rest, legs: outLegs, fromCoords, toCoords } : rest))
process.exit(result.ok ? 0 : 1)
