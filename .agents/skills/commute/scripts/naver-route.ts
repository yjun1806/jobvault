// 네이버 지도 길찾기로 출퇴근 시간을 잰다. 로그인 없이 된다. ego lite(ego-browser)가 필요하다.
//
//   node .agents/skills/commute/scripts/naver-route.ts --from "합정역" --to "서울 강남구 역삼로3길 11" [--mode transit|car]
//
// 결과(표준 출력 한 줄 JSON):
//   성공: {"ok":true,"minutes":51,"route":"도보 5분, 2호선지하철 37분, 도보 8분","fromLabel":"…","toLabel":"…","mode":"transit","url":"…"}
//   실패: {"ok":false,"step":"search-to","message":"…"}  종료 코드 1
//
// 사람이 하는 순서 그대로 따라간다: 주소 검색 → 「출발」 또는 「도착」 단추 → 길찾기 화면에서 「최적」 경로의 시간을 읽는다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/commute/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: { from: { type: 'string' }, to: { type: 'string' }, mode: { type: 'string', default: 'transit' } },
})
if (!values.from || !values.to) {
  console.log(JSON.stringify({ ok: false, step: 'args', message: '--from 과 --to 가 필요합니다' }))
  process.exit(1)
}
const mode = values.mode === 'car' ? 'car' : 'transit'

// ego-browser 스크립트는 바깥 변수와 환경을 못 읽는다. 입력을 JSON으로 박아 넣는다
const input = JSON.stringify({ from: values.from, to: values.to, mode })

const script = `
const IN = ${input};
const task = await taskSpace("jobvault 출퇴근 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };

async function pick(query, button) {
  await page.goto("https://map.naver.com/p/search/" + encodeURIComponent(query), { timeout: 40000 });
  await page.waitForTimeout(4000);
  const label = await page.evaluate(() => (document.body.innerText.replace(/\\s+/g, " ").match(/상세정보닫기 출발도착 저장 공유하기 주소 (.{0,60}?) 복사/) || [])[1] || null);
  // 주소 검색은 상세 화면에 단추가 하나, 장소 검색(역 이름 등)은 결과 목록마다 단추가 있다. 첫 결과를 쓴다
  try {
    await page.click('text="' + button + '" >> nth=0', { label: "set " + button });
  } catch (e) {
    return { error: "검색 결과에서 「" + button + "」 단추를 찾지 못했습니다. 검색 결과가 없거나 화면이 바뀌었을 수 있습니다" };
  }
  await page.waitForTimeout(2500);
  const url = decodeURIComponent(await page.url());
  const m = url.match(/\\/p\\/directions\\/([^/]*)\\/([^/]*)\\//);
  const token = m ? (button === "출발" ? m[1] : m[2]) : null;
  if (!token || token === "-") return { error: "길찾기 주소에서 위치를 읽지 못했습니다: " + url };
  return { token, label };
}

const enc = (t) => { const p = t.split(","); return [p[0], p[1], encodeURIComponent(p[2] || ""), p[3] || "", p[4] || ""].join(","); };

const a = await pick(IN.from, "출발");
if (a.error) { await done({ ok: false, step: "search-from", message: a.error }); }
else {
  const b = await pick(IN.to, "도착");
  if (b.error) { await done({ ok: false, step: "search-to", message: b.error }); }
  else {
    const url = "https://map.naver.com/p/directions/" + enc(a.token) + "/" + enc(b.token) + "/-/" + IN.mode;
    await page.goto(url, { timeout: 40000 });
    await page.waitForTimeout(8000);
    const text = await page.evaluate(() => document.body.innerText.replace(/\\s+/g, " "));
    const best = text.match(/최적 ((\\d+)시간\\s?)?(\\d+)분(.{0,220})/);
    if (!best) { await done({ ok: false, step: "read-route", message: "길찾기 결과에서 「최적」 경로를 찾지 못했습니다", sample: text.slice(0, 300) }); }
    else {
      const minutes = Number(best[2] || 0) * 60 + Number(best[3]);
      const first = best[4].split("상세보기")[0]; // 「최적」 경로 하나만. 다음 후보가 섞이지 않게
      const segs = [...first.matchAll(/(도보|[가-힣A-Za-z0-9]*지하철|[가-힣]*버스|택시)\\s?(\\d+시간\\s?)?(\\d+)분/g)].map((m) => m[0].replace(/\\s+/g, " "));
      await done({ ok: true, minutes, route: segs.slice(0, 8).join(", "), fromLabel: a.label, toLabel: b.label, mode: IN.mode, url, fromToken: a.token, toToken: b.token });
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
const result = JSON.parse(line.slice('@@RESULT@@'.length)) as { ok: boolean; fromToken?: string; toToken?: string }

// 네이버 위치 값 → 좌표. 값 = (경도나 위도 × 1천만 + 20억)을 62진수(0-9, a-z, A-Z)로 적은 것
const ALPHA = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
const unbase = (t: string) => [...t].reduce((n, ch) => n * 62 + ALPHA.indexOf(ch), 0)
function coords(token: string | undefined): { lat: number; lng: number } | null {
  const [x, y] = (token ?? '').split(',')
  if (!x || !y || !/^[0-9a-zA-Z]+$/.test(x + y)) return null
  const lng = (unbase(x) - 2e9) / 1e7
  const lat = (unbase(y) - 2e9) / 1e7
  return lat > 30 && lat < 45 && lng > 120 && lng < 135 ? { lat, lng } : null
}
const { fromToken, toToken, ...rest } = result
console.log(JSON.stringify(result.ok ? { ...rest, fromCoords: coords(fromToken), toCoords: coords(toToken) } : rest))
process.exit(result.ok ? 0 : 1)
