// 원티드 채용 목록(최신순)에서 공고 주소, 제목, 회사를 읽는다. 로그인 없이 된다. ego lite(ego-browser)가 필요하다.
//
//   node .agents/skills/source-wanted/scripts/list.ts --category 669,873 --years-min 0 --years-max 5 --locations seoul.all,gyeonggi.seongnam-si [--limit 30]
//   node .agents/skills/source-wanted/scripts/list.ts --url "https://www.wanted.co.kr/wdlist/518?..." [--limit 30]
//   정렬: [--sort latest|popular] (최신순, 인기순)
//
// 결과(표준 출력 한 줄 JSON):
//   성공: [{"url":"https://www.wanted.co.kr/wd/401988","postingId":"401988","title":"…","company":"…","meta":"서울 영등포구, 신입-경력 3년, 계약직"}, …]
//   실패: {"ok":false,"step":"read-list","message":"…"}  종료 코드 1
//
// 사람이 하듯 목록을 열고 아래로 내리며 카드를 읽는다. 맨 위 「…하는 포지션」 같은 추천 묶음(주소에 groupId가 붙은 카드)은 정렬과 거르기를 따르지 않으므로 뺀다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-wanted/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: {
    url: { type: 'string' },
    category: { type: 'string' },
    'years-min': { type: 'string' },
    'years-max': { type: 'string' },
    locations: { type: 'string' },
    limit: { type: 'string', default: '30' },
    sort: { type: 'string', default: 'latest' }, // latest(최신순) | popular(인기순)
  },
})

// 한 사이트에서 많아야 50건까지만 읽는다(find-jobs 규칙)
const limit = Math.min(Math.max(Number(values.limit) || 30, 1), 50)

// 정렬: 화면의 「최신순」은 job.latest_order, 「인기순」은 job.popularity_order(2026-12-05 확인)
const SORT = values.sort === 'popular' ? 'job.popularity_order' : 'job.latest_order'

function buildUrl(): string {
  if (values.url) {
    const u = new URL(values.url)
    if (values.sort) u.searchParams.set('job_sort', SORT)
    return u.toString()
  }
  const q = new URLSearchParams({ country: 'kr', job_sort: SORT })
  const min = values['years-min']
  const max = values['years-max']
  if (min !== undefined || max !== undefined) {
    q.append('years', String(min ?? 0))
    q.append('years', String(max ?? 10))
  } else {
    q.append('years', '-1')
  }
  const locs = (values.locations ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  if (locs.length === 0) q.append('locations', 'all')
  for (const l of locs) q.append('locations', l)
  // 518은 개발 직군 전체다. 직무 번호는 selected로 여러 개 줄 수 있다
  for (const c of (values.category ?? '').split(',').map((s) => s.trim()).filter(Boolean)) q.append('selected', c)
  return `https://www.wanted.co.kr/wdlist/518?${q.toString()}`
}

const listUrl = buildUrl()
if (!listUrl.startsWith('https://www.wanted.co.kr/')) {
  console.log(JSON.stringify({ ok: false, step: 'args', message: '--url 은 https://www.wanted.co.kr/ 로 시작해야 합니다' }))
  process.exit(1)
}

// ego-browser 스크립트는 바깥 변수와 환경을 못 읽는다. 입력을 JSON으로 박아 넣는다
const input = JSON.stringify({ url: listUrl, limit })

const script = `
const IN = ${input};
const task = await taskSpace("jobvault 원티드 목록 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };

const read = () => page.evaluate(() => {
  const out = [];
  const seen = new Set();
  for (const a of document.querySelectorAll('a[href*="/wd/"]')) {
    const href = a.getAttribute("href") || "";
    if (href.includes("groupId")) continue; // 추천 묶음
    const m = href.match(/\\/wd\\/(\\d+)/);
    if (!m || seen.has(m[1])) continue;
    seen.add(m[1]);
    const pick = (sel) => a.querySelector(sel)?.textContent?.trim() || "";
    const btn = a.querySelector("button[data-position-name]");
    const lines = a.innerText.split("\\n").map((s) => s.trim()).filter((s) => s && !s.startsWith("합격보상금"));
    out.push({
      url: "https://www.wanted.co.kr/wd/" + m[1],
      postingId: m[1],
      title: pick('[class*="JobCard__body__position"]') || btn?.dataset.positionName || lines[0] || "",
      company: pick('[class*="__company__"]') || btn?.dataset.companyName || lines[1] || "",
      meta: (pick('[class*="__location__"]') || lines[2] || "").replace(/\\s*[·∙]\\s*/g, ", "),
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
await page.waitForTimeout(4000);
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
  const empty = /포지션이 없|검색 결과가 없/.test(sample);
  await done(empty ? { ok: true, items: [] } : { ok: false, step: "read-list", message: "목록에서 공고 카드를 찾지 못했습니다. 화면이 바뀌었을 수 있습니다", sample });
} else {
  await done({ ok: true, items: items.slice(0, IN.limit) });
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
