// 점핏 포지션 목록(최신순)에서 공고 주소, 제목, 회사를 읽는다. 로그인 없이 된다. ego lite(ego-browser)가 필요하다.
//
//   node .agents/skills/source-jumpit/scripts/list.ts --category 2,3 --career 3 --locations 101000,102180 [--keyword React] [--limit 30]
//   node .agents/skills/source-jumpit/scripts/list.ts --url "https://jumpit.saramin.co.kr/positions?..." [--limit 30]
//
// 결과(표준 출력 한 줄 JSON):
//   성공: [{"url":"https://jumpit.saramin.co.kr/position/55708441","postingId":"55708441","title":"…","company":"…","stack":["React",…],"meta":"서울 강동구, 경력 2~4년","dDay":"D-24"}, …]
//   실패: {"ok":false,"step":"read-list","message":"…"}  종료 코드 1
//
// 사람이 하듯 목록을 열고 아래로 내리며 카드를 읽는다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-jumpit/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: {
    url: { type: 'string' },
    category: { type: 'string' },
    career: { type: 'string' },
    locations: { type: 'string' },
    keyword: { type: 'string' },
    limit: { type: 'string', default: '30' },
    sort: { type: 'string', default: 'latest' }, // latest(최신순) | popular(인기순)
  },
})

// 한 사이트에서 많아야 50건까지만 읽는다(find-jobs 규칙)
const limit = Math.min(Math.max(Number(values.limit) || 30, 1), 50)
const list = (v?: string) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean)

// 정렬: 화면의 「최신순」은 sort=reg_dt, 「인기순」은 sort=popular(2026-12-05 확인)
const SORT = values.sort === 'popular' ? 'popular' : 'reg_dt'

function buildUrl(): string {
  if (values.url) {
    const u = new URL(values.url)
    if (values.sort) u.searchParams.set('sort', SORT)
    return u.toString()
  }
  const q = new URLSearchParams()
  // 직무는 다섯 개까지 고를 수 있다(사이트 제한)
  for (const c of list(values.category).slice(0, 5)) q.append('jobCategory', c)
  if (values.career !== undefined && values.career !== '') q.append('career', values.career)
  for (const l of list(values.locations)) q.append('locationTag', l)
  q.append('sort', SORT)
  // 검색어가 있으면 검색 화면을 쓴다. 같은 거르기가 그대로 먹는다
  if (values.keyword) {
    q.append('keyword', values.keyword)
    return `https://jumpit.saramin.co.kr/search?${q.toString()}`
  }
  return `https://jumpit.saramin.co.kr/positions?${q.toString()}`
}

// 직무를 주지 않으면 점핏이 이 브라우저에서 전에 고른 직무를 되살려 주소에 붙인다. 그래서 직무는 꼭 받는다
if (!values.url && list(values.category).length === 0) {
  console.log(JSON.stringify({ ok: false, step: 'args', message: '--category 로 직무 번호를 하나 이상 주세요(예: 2는 프론트엔드)' }))
  process.exit(1)
}
const listUrl = buildUrl()
if (!listUrl.startsWith('https://jumpit.saramin.co.kr/')) {
  console.log(JSON.stringify({ ok: false, step: 'args', message: '--url 은 https://jumpit.saramin.co.kr/ 로 시작해야 합니다' }))
  process.exit(1)
}

// ego-browser 스크립트는 바깥 변수와 환경을 못 읽는다. 입력을 JSON으로 박아 넣는다
const input = JSON.stringify({ url: listUrl, limit })

const script = `
const IN = ${input};
const task = await taskSpace("jobvault 점핏 목록 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };

const read = () => page.evaluate(() => {
  const out = [];
  const seen = new Set();
  for (const a of document.querySelectorAll('a[href^="/position/"]')) {
    const m = (a.getAttribute("href") || "").match(/^\\/position\\/(\\d+)/);
    if (!m || seen.has(m[1])) continue;
    seen.add(m[1]);
    const uls = [...a.querySelectorAll("ul")];
    const items = (ul) => ul ? [...ul.querySelectorAll("li")].map((li) => li.textContent.replace(/^\\s*·\\s*/, "").trim()).filter(Boolean) : [];
    out.push({
      url: "https://jumpit.saramin.co.kr/position/" + m[1],
      postingId: m[1],
      title: a.querySelector(".position_card_info_title")?.textContent.trim() || a.getAttribute("title") || "",
      company: a.querySelector("img[alt]")?.getAttribute("alt")?.trim() || a.querySelector("h2")?.previousElementSibling?.textContent.trim() || "",
      stack: uls.length >= 2 ? items(uls[0]) : [],
      meta: items(uls[uls.length - 1]).join(", "),
      dDay: (a.innerText.match(/D-\\d+|상시|오늘마감/) || [null])[0],
    });
  }
  return out;
});

let openError = null;
try {
  await page.goto(IN.url, { timeout: 40000, waitUntil: "domcontentloaded" });
} catch (e) {
  // 문서가 열렸는데 늦게 끝난 것이면 그대로 읽는다
  if (!String(e.message).includes("committed")) openError = e.message.slice(0, 200);
}
if (openError) { await done({ ok: false, step: "open-list", message: "목록을 열지 못했습니다: " + openError }); }
else {
  // 사이트가 주소의 직무를 바꿨으면(전에 고른 직무를 되살린 경우) 엉뚱한 목록이다. 멈춘다
  const want = new URL(IN.url).searchParams.getAll("jobCategory").sort().join(",");
  const got = new URL(await page.url()).searchParams.getAll("jobCategory").sort().join(",");
  if (want !== got) { await done({ ok: false, step: "filter-mismatch", message: "사이트가 직무 거르기를 바꿨습니다: 요청 " + (want || "없음") + ", 화면 " + (got || "없음") }); }
  else {
  // 거르기 결과가 0건이면 카드가 끝내 안 생긴다. 기다림이 실패해도 아래에서 빈 목록인지 따진다
  try { await page.waitForSelector('a[href^="/position/"]', { timeout: 12000 }); } catch {}
  await page.waitForTimeout(1500);
  let items = await read();
  let last = -1;
  // 아래로 내리면 카드가 더 붙는다. 사람이 넘기는 속도로 내리고, 더 늘지 않으면 멈춘다
  for (let i = 0; i < 12 && items.length < IN.limit && items.length !== last; i++) {
    last = items.length;
    await page.mouse.move(700, 500);
    await page.mouse.wheel(0, 2500);
    await page.waitForTimeout(2000);
    items = await read();
  }
  if (items.length === 0) {
    const sample = await page.evaluate(() => document.body.innerText.replace(/\\s+/g, " ").slice(0, 300));
    const empty = /결과가 없|포지션이 없|공고가 없/.test(sample);
    await done(empty ? { ok: true, items: [] } : { ok: false, step: "read-list", message: "목록에서 공고 카드를 찾지 못했습니다. 화면이 바뀌었을 수 있습니다", sample });
  } else {
    await done({ ok: true, items: items.slice(0, IN.limit) });
  }
  }
}
`

const r = spawnSync('ego-browser', ['nodejs'], { input: script, encoding: 'utf8', timeout: 240_000 })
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
const result = JSON.parse(line.slice('@@RESULT@@'.length)) as { ok: boolean; items?: unknown[] }
if (!result.ok) {
  console.log(JSON.stringify(result))
  process.exit(1)
}
console.log(JSON.stringify(result.items ?? []))
