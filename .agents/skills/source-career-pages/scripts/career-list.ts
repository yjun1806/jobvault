// 회사 채용 페이지에서 열린 공고 목록을 읽는다. 로그인 없이 된다.
//
//   node .agents/skills/source-career-pages/scripts/career-list.ts --url https://kurly.career.greetinghr.com [--match "프론트|웹|Frontend"] [--kind greeting] [--limit 200]
//
// --match 는 직무명과 메타(부문, 경력, 근무지 등)에 거는 정규식이다(대소문자 무시). 없으면 모두 낸다.
// 목록 한 장을 읽는 것은 페이지 하나를 보는 일이라 공고 수를 세지 않는다. 「많아야 50건」은 상세 페이지를 여는 수에 건다.
//
// 결과(표준 출력 한 줄 JSON):
//   성공: {"ok":true,"kind":"greeting","listUrl":"…","total":65,"matched":12,"jobs":[{"title":"…","url":"…","postingId":"…","meta":"…","updatedAt":null}]}
//   실패: {"ok":false,"step":"read-list","message":"…"}  종료 코드 1
//
// 채용 페이지 종류마다 읽는 길이 다르다.
//   greeting   ego lite로 렌더링된 목록을 읽는다. 공고 링크는 /o/<숫자> 모양이다
//   greenhouse 그린하우스가 공개한 공고 API(boards-api.greenhouse.io/v1/boards/<회사>/jobs)를 읽는다
//   lever      레버가 공개한 공고 API(api.lever.co/v0/postings/<회사>)를 읽는다
//   own        ego lite로 렌더링된 페이지의 링크를 모은다. 공고인지는 에이전트가 판단한다
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-career-pages/scripts/ 로 복사해 그쪽을 고친다.
import { parseArgs } from 'node:util'
import { detectKind, fail, runEgo, type Kind } from './lib.ts'

const { values } = parseArgs({
  options: { url: { type: 'string' }, kind: { type: 'string' }, match: { type: 'string' }, limit: { type: 'string', default: '200' } },
})
if (!values.url) fail('args', '--url 이 필요합니다')
const url = values.url
const kind: Kind = (values.kind as Kind | undefined) ?? detectKind(url)
const limit = Math.min(Math.max(Number(values.limit) || 200, 1), 500)
let match: RegExp | null = null
try {
  match = values.match ? new RegExp(values.match, 'i') : null
} catch (e) {
  fail('args', `--match 정규식이 틀렸습니다: ${(e as Error).message}`)
}

type Job = { title: string; url: string; postingId: string | null; meta: string; updatedAt: string | null }

async function greenhouse(): Promise<{ listUrl: string; total: number; jobs: Job[] }> {
  const board = new URL(url).pathname.split('/').filter(Boolean)[0]
  if (!board) fail('board', `그린하우스 주소에서 회사 이름을 읽지 못했습니다: ${url}`)
  const api = `https://boards-api.greenhouse.io/v1/boards/${board}/jobs`
  const res = await fetch(api)
  if (!res.ok) fail('read-list', `그린하우스 공고 API가 ${res.status}를 돌려줬습니다: ${api}`)
  const data = (await res.json()) as { jobs: { id: number; title: string; absolute_url: string; updated_at: string; location?: { name?: string } }[] }
  const sorted = [...data.jobs].sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  return {
    listUrl: `https://job-boards.greenhouse.io/${board}`,
    total: data.jobs.length,
    jobs: sorted.slice(0, limit).map((j) => ({ title: j.title, url: j.absolute_url, postingId: String(j.id), meta: j.location?.name ?? '', updatedAt: j.updated_at })),
  }
}

async function lever(): Promise<{ listUrl: string; total: number; jobs: Job[] }> {
  const u = new URL(url)
  const site = u.pathname.split('/').filter(Boolean)[0]
  if (!site) fail('board', `레버 주소에서 회사 이름을 읽지 못했습니다: ${url}`)
  // 유럽 계정은 jobs.eu.lever.co, api.eu.lever.co 를 쓴다
  const host = u.hostname.includes('.eu.') ? 'api.eu.lever.co' : 'api.lever.co'
  const api = `https://${host}/v0/postings/${site}?mode=json`
  const res = await fetch(api)
  if (!res.ok) fail('read-list', `레버 공고 API가 ${res.status}를 돌려줬습니다: ${api}`)
  const data = (await res.json()) as { id: string; text: string; hostedUrl: string; createdAt: number; workplaceType?: string; categories?: { commitment?: string; location?: string; team?: string } }[]
  const sorted = [...data].sort((a, b) => b.createdAt - a.createdAt)
  return {
    listUrl: `https://${u.hostname}/${site}`,
    total: data.length,
    jobs: sorted.slice(0, limit).map((j) => ({
      title: j.text,
      url: j.hostedUrl,
      postingId: j.id,
      meta: [j.categories?.team, j.categories?.commitment, j.categories?.location, j.workplaceType].filter(Boolean).join(' | '),
      updatedAt: new Date(j.createdAt).toISOString(),
    })),
  }
}

function rendered(): { listUrl: string; total: number; jobs: Job[] } {
  // ego-browser 스크립트는 바깥 변수를 못 읽는다. 입력을 JSON으로 박아 넣는다
  const input = JSON.stringify({ url, kind, limit })
  const script = `
const IN = ${input};
const task = await taskSpace("jobvault 채용 페이지 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };

const collect = () => page.evaluate((kind) => {
  const lines = (el) => el.innerText.split("\\n").map((s) => s.trim()).filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const a of document.querySelectorAll("a[href]")) {
    const href = a.href.split("#")[0];
    if (seen.has(href)) continue;
    const ok = kind === "greeting" ? /\\/o\\/\\d+/.test(href) : href.startsWith(location.origin) || /recruit|career|job|position|posting|공고|채용/i.test(href);
    if (!ok) continue;
    const ls = lines(a);
    if (!ls.length) continue;
    seen.add(href);
    const id = kind === "greeting" ? (href.match(/\\/o\\/(\\d+)/) || [])[1] : null;
    out.push({ title: ls[0], url: href, postingId: id || null, meta: ls.slice(1).join(" | "), updatedAt: null });
  }
  return out;
}, IN.kind);

await page.goto(IN.url, { timeout: 40000 });
await page.waitForTimeout(4000);
let jobs = await collect();
// 그리팅 첫 화면은 회사 소개일 때가 많다. 「Jobs」, 「채용 공고」 같은 메뉴를 따라 목록으로 간다
if (IN.kind === "greeting" && jobs.length === 0) {
  const next = await page.evaluate(() => {
    const a = [...document.querySelectorAll("a[href]")].find((x) => /\\/recruiting|\\/jobs?(\\/|$)/.test(x.getAttribute("href") || "") || /^(jobs|채용\\s?공고|채용 중인 공고|채용 공고 보러가기!?)$/i.test(x.innerText.trim()));
    return a ? a.href : null;
  });
  if (next) { await page.goto(next, { timeout: 40000 }); await page.waitForTimeout(4000); jobs = await collect(); }
}
const listUrl = await page.url();
if (IN.kind === "greeting" && jobs.length === 0) {
  await done({ ok: false, step: "read-list", message: "그리팅 목록에서 /o/ 공고 링크를 찾지 못했습니다. 열린 공고가 없거나 화면이 바뀌었을 수 있습니다", listUrl });
} else {
  await done({ ok: true, listUrl, total: jobs.length, jobs: jobs.slice(0, IN.limit) });
}
`
  const r = runEgo(script, 120_000) as { ok: boolean; listUrl: string; total: number; jobs: Job[]; step?: string; message?: string }
  if (!r.ok) fail(r.step ?? 'read-list', r.message ?? '목록을 읽지 못했습니다')
  return r
}

const result = kind === 'greenhouse' ? await greenhouse() : kind === 'lever' ? await lever() : rendered()
const picked = match ? result.jobs.filter((j) => match.test(`${j.title} ${j.meta}`)) : result.jobs
console.log(JSON.stringify({ ok: true, kind, listUrl: result.listUrl, total: result.total, matched: picked.length, jobs: picked }))
