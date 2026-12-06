// 채용 페이지의 공고 하나를 읽어 본문 글로 돌려준다. 로그인 없이 된다.
//
//   node .agents/skills/source-career-pages/scripts/career-detail.ts --url https://kurly.career.greetinghr.com/ko/o/216526
//
// 결과(표준 출력 한 줄 JSON):
//   성공: {"ok":true,"kind":"greeting","url":"…","postingId":"216526","title":"…","location":"…","text":"…",
//          "hiringText":"서류 전형\n과제 전형\n1차 면접(기술)\n최종 면접","hiringHints":["서류 전형 > 과제 전형 > 1차 면접 > 최종 면접","과제는 1주일 동안 진행됩니다"]}
//   실패: {"ok":false,"step":"read-detail","message":"…"}  종료 코드 1
//
// 본문에서 경력, 고용 형태, 자격 요건 같은 값을 골라내는 일은 에이전트가 한다. 이 스크립트는 읽은 글을 그대로 넘긴다.
// 전형 절차는 그 구역 글(hiringText, 「채용 절차」 「Hiring process」 같은 제목 아래 줄)과,
// 본문에서 전형, 과제, 코딩 테스트, 면접을 말한 줄(hiringHints, source-wanted 와 같은 정규식)을 따로 넘긴다. 구역이 없으면 hiringText 는 "".
//   greeting, own  ego lite로 렌더링된 상세 페이지의 글을 읽는다
//   greenhouse     공개 공고 API의 공고 하나(boards-api.greenhouse.io/v1/boards/<회사>/jobs/<id>)를 읽는다
//   lever          공개 공고 API의 공고 하나(api.lever.co/v0/postings/<회사>/<id>)를 읽는다
import { parseArgs } from 'node:util'
import { detectKind, EGO_HELPERS, fail, hiringFromText, htmlToText, runEgo, type Kind } from './lib.ts'

const { values } = parseArgs({ options: { url: { type: 'string' }, kind: { type: 'string' } } })
if (!values.url) fail('args', '--url 이 필요합니다')
const url = values.url
const kind: Kind = (values.kind as Kind | undefined) ?? detectKind(url)
const MAX = 12000

async function greenhouse(url: string) {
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

async function lever(url: string) {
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

function rendered(url: string) {
  const input = JSON.stringify({ url, kind, max: MAX })
  const script = `
${EGO_HELPERS}
const IN = ${input};
const task = await taskSpace("jobvault 채용 공고 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };
await page.goto(IN.url, { timeout: 40000 });
await waitStable(page, { min: 800, max: 8000 });
const r = await page.evaluate(() => {
  // <main> 이 본문 일부만 감싼 사이트(토스)가 있다. main 글이 body 의 6할보다 짧으면 body 를 읽는다
  const m = document.querySelector("main");
  const main = m && m.innerText.trim().length > document.body.innerText.trim().length * 0.6 ? m : document.body;
  // 직무명 고르기. 그리팅은 og:title, 그 밖은 h1, og:title, 제목 칸(class 에 title, tit_), h2, h3, 문서 제목 순으로 본다.
  // 머리말·메뉴·꼬리말 안의 글, 사이트 이름, 「채용공고」 같은 일반어는 빼고, 「직무 | 회사」는 앞쪽만 쓴다
  const clean = (t) => (t || "").replace(/\\s+/g, " ").trim().split(/\\s+[|｜]\\s+/)[0];
  const site = clean(document.querySelector('meta[property="og:site_name"]')?.getAttribute("content"));
  const generic = /^(채용\\s*공고|채용|careers?|jobs?|recruit(ing|ment)?|filter|menu|메인 메뉴|제목|.*\\s(careers|채용|영입))$/i;
  // og:site_name 에 「직무 | 회사」를 그대로 넣는 사이트(리디)도 있다. 그때 앞쪽은 사이트 이름이 아니다
  const siteRaw = document.querySelector('meta[property="og:site_name"]')?.getAttribute("content") || "";
  const brand = /\\s[|｜]\\s/.test(siteRaw) ? clean(siteRaw.split(/\\s[|｜]\\s/).pop()) : site;
  const ok = (t) => t && t.length >= 3 && t.length <= 150 && t !== brand && !generic.test(t);
  const inChrome = (x) => !!x.closest("header,nav,footer,aside,[role=banner],[role=navigation]");
  const fromEls = (sel) => [...document.querySelectorAll(sel)].filter((x) => !inChrome(x)).map((x) => clean(x.innerText));
  const og = clean(document.querySelector('meta[property="og:title"]')?.getAttribute("content"));
  const greeting = /\\/o\\/\\d+/.test(location.pathname);
  // og:title 이 화면에 한 줄로 그대로 보이면 직무명으로 믿고 먼저 쓴다(h1 이 직군 이름인 사이트). 안 보이면 h1 을 먼저 본다(og 가 다른 글인 사이트)
  const shown = new Set(document.body.innerText.split("\\n").map(clean));
  const cands = greeting || (ok(og) && shown.has(og)) ? [og, ...fromEls("h1")] : [...fromEls("h1"), og, ...fromEls("[class*=title i]:not(meta):not(title),[class*=tit_]"), ...fromEls("h2"), ...fromEls("h3"), clean(document.title)];
  // 본문을 다른 사이트의 iframe 으로 넣은 공고(크래프톤 → 그린하우스)는 그 주소를 같이 넘긴다
  const frames = [...document.querySelectorAll("iframe[src]")].map((f) => f.src).filter((x) => /^https?:/.test(x) && !/youtube|vimeo|google|facebook|doubleclick|recaptcha|kakao\\.com\\/link/i.test(x));
  return { frames, title: cands.find(ok) || og || clean(document.title), text: main.innerText.replace(/[\\u200b\\u00a0]/g, " ").replace(/\\n{2,}/g, "\\n").trim() };
});
const finalUrl = await page.url();
const id = postingIdOf(finalUrl);
if (!r.text) await done({ ok: false, step: "read-detail", message: "상세 페이지에서 글을 읽지 못했습니다", url: finalUrl });
else await done({ ok: true, url: finalUrl, postingId: id, title: r.title, location: "", text: r.text.slice(0, IN.max), frames: r.frames });
`
  const r = runEgo(script, 90_000) as { ok: boolean; step?: string; message?: string; url: string; postingId: string | null; title: string; location: string; text: string; frames?: string[] }
  if (!r.ok) fail(r.step ?? 'read-detail', r.message ?? '상세 페이지를 읽지 못했습니다')
  const { ok: _ok, frames: _frames, ...rest } = r
  return { ...rest, frame: r.text.length < 1500 ? (r.frames ?? [])[0] ?? null : null }
}

async function read(u: string, k: Kind) {
  return k === 'greenhouse' ? await greenhouse(u) : k === 'lever' ? await lever(u) : rendered(u)
}

let result: { url: string; postingId: string | null; title: string; location: string; text: string; frame?: string | null } = await read(url, kind)
// 글이 짧고 본문이 iframe 이면 그 주소를 한 번 더 읽는다. 주소(공고 원래 주소)와 공고 번호는 처음 것을 둔다
if (result.frame) {
  const inner = await read(result.frame, detectKind(result.frame))
  if (inner.text.length > result.text.length) result = { ...inner, url: result.url, postingId: result.postingId ?? inner.postingId, title: inner.title || result.title }
}
const { frame: _frame, ...out } = result
console.log(JSON.stringify({ ok: true, kind, ...out, ...hiringFromText(out.text) }))
