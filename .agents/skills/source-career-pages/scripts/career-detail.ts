// 채용 페이지의 공고 하나를 읽어 본문 글로 돌려준다. 로그인 없이 된다.
//
//   node .agents/skills/source-career-pages/scripts/career-detail.ts --url https://kurly.career.greetinghr.com/ko/o/216526
//
// 결과(표준 출력 한 줄 JSON):
//   성공: {"ok":true,"kind":"greeting","url":"…","postingId":"216526","title":"…","location":"…","text":"…"}
//   실패: {"ok":false,"step":"read-detail","message":"…"}  종료 코드 1
//
// 본문에서 경력, 고용 형태, 자격 요건 같은 값을 골라내는 일은 에이전트가 한다. 이 스크립트는 읽은 글을 그대로 넘긴다.
//   greeting, own  ego lite로 렌더링된 상세 페이지의 글을 읽는다
//   greenhouse     공개 공고 API의 공고 하나(boards-api.greenhouse.io/v1/boards/<회사>/jobs/<id>)를 읽는다
//   lever          공개 공고 API의 공고 하나(api.lever.co/v0/postings/<회사>/<id>)를 읽는다
import { parseArgs } from 'node:util'
import { detectKind, fail, htmlToText, runEgo, type Kind } from './lib.ts'

const { values } = parseArgs({ options: { url: { type: 'string' }, kind: { type: 'string' } } })
if (!values.url) fail('args', '--url 이 필요합니다')
const url = values.url
const kind: Kind = (values.kind as Kind | undefined) ?? detectKind(url)
const MAX = 12000

async function greenhouse() {
  const parts = new URL(url).pathname.split('/').filter(Boolean) // [회사, "jobs", id]
  const board = parts[0]
  const id = parts[2] ?? new URL(url).searchParams.get('gh_jid')
  if (!board || !id) fail('args', `그린하우스 공고 주소에서 회사와 공고 번호를 읽지 못했습니다: ${url}`)
  const api = `https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${id}`
  const res = await fetch(api)
  if (!res.ok) fail('read-detail', `그린하우스 공고 API가 ${res.status}를 돌려줬습니다: ${api}`)
  const j = (await res.json()) as { id: number; title: string; absolute_url: string; content: string; location?: { name?: string } }
  return { url: j.absolute_url, postingId: String(j.id), title: j.title, location: j.location?.name ?? '', text: htmlToText(j.content).slice(0, MAX) }
}

async function lever() {
  const u = new URL(url)
  const [site, id] = u.pathname.split('/').filter(Boolean)
  if (!site || !id) fail('args', `레버 공고 주소에서 회사와 공고 번호를 읽지 못했습니다: ${url}`)
  const host = u.hostname.includes('.eu.') ? 'api.eu.lever.co' : 'api.lever.co'
  const api = `https://${host}/v0/postings/${site}/${id}`
  const res = await fetch(api)
  if (!res.ok) fail('read-detail', `레버 공고 API가 ${res.status}를 돌려줬습니다: ${api}`)
  const j = (await res.json()) as {
    id: string
    text: string
    hostedUrl: string
    workplaceType?: string
    categories?: { commitment?: string; location?: string; team?: string }
    descriptionPlain?: string
    lists?: { text: string; content: string }[]
    additionalPlain?: string
  }
  const lists = (j.lists ?? []).map((l) => `${l.text}\n${htmlToText(l.content)}`).join('\n')
  const head = [j.categories?.team, j.categories?.commitment, j.categories?.location, j.workplaceType].filter(Boolean).join(' | ')
  const text = [head, j.descriptionPlain ?? '', lists, j.additionalPlain ?? ''].join('\n').trim()
  return { url: j.hostedUrl, postingId: j.id, title: j.text, location: j.categories?.location ?? '', text: text.slice(0, MAX) }
}

function rendered() {
  const input = JSON.stringify({ url, kind, max: MAX })
  const script = `
const IN = ${input};
const task = await taskSpace("jobvault 채용 공고 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };
await page.goto(IN.url, { timeout: 40000 });
await page.waitForTimeout(3500);
const r = await page.evaluate(() => {
  const main = document.querySelector("main") || document.body;
  // 그리팅은 og:title 이 직무명이다. 자체 페이지는 h1 이 직무명일 때가 많다
  const og = document.querySelector('meta[property="og:title"]')?.getAttribute("content");
  const h1 = [...document.querySelectorAll("h1")].map((x) => x.innerText.trim()).find(Boolean);
  return { title: (og || h1 || document.title || "").trim(), text: main.innerText.replace(/[\\u200b\\u00a0]/g, " ").replace(/\\n{2,}/g, "\\n").trim() };
});
const finalUrl = await page.url();
const id = IN.kind === "greeting" ? (finalUrl.match(/\\/o\\/(\\d+)/) || [])[1] || null : null;
if (!r.text) await done({ ok: false, step: "read-detail", message: "상세 페이지에서 글을 읽지 못했습니다", url: finalUrl });
else await done({ ok: true, url: finalUrl, postingId: id, title: r.title, location: "", text: r.text.slice(0, IN.max) });
`
  const r = runEgo(script, 90_000) as { ok: boolean; step?: string; message?: string; url: string; postingId: string | null; title: string; location: string; text: string }
  if (!r.ok) fail(r.step ?? 'read-detail', r.message ?? '상세 페이지를 읽지 못했습니다')
  const { ok: _ok, ...rest } = r
  return rest
}

const result = kind === 'greenhouse' ? await greenhouse() : kind === 'lever' ? await lever() : rendered()
console.log(JSON.stringify({ ok: true, kind, ...result }))
