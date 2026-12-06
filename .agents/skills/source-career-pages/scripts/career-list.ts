// 회사 채용 페이지에서 열린 공고 목록을 읽는다. 로그인 없이 된다.
//
//   node .agents/skills/source-career-pages/scripts/career-list.ts --url https://kurly.career.greetinghr.com [--match "프론트|웹|Frontend"] [--kind greeting] [--limit 200]
//
// --match 는 직무명과 메타(부문, 경력, 근무지 등)에 거는 정규식이다(대소문자 무시). 없으면 모두 낸다.
// 목록 한 장을 읽는 것은 페이지 하나를 보는 일이라 공고 수를 세지 않는다. 「많아야 50건」은 상세 페이지를 여는 수에 건다.
//
// 결과(표준 출력 한 줄 JSON):
//   성공: {"ok":true,"kind":"greeting","listUrl":"…","total":65,"matched":12,"via":"links","clicked":0,"steps":["first:1220","more:1219"],
//          "jobs":[{"title":"…","url":"…","postingId":"…","meta":"…","updatedAt":null}]}
//   실패: {"ok":false,"step":"read-list","message":"…"}  종료 코드 1
//   via, clicked, steps 는 화면을 읽는 종류(greeting, own)에만 있다. steps 는 단계마다 기다린 밀리초다
//
// 채용 페이지 종류마다 읽는 길이 다르다.
//   greeting   ego lite로 렌더링된 목록을 읽는다. 공고 링크는 /o/<숫자> 모양이다
//   greenhouse 그린하우스가 공개한 공고 API(boards-api.greenhouse.io/v1/boards/<회사>/jobs)를 읽는다
//   lever      레버가 공개한 공고 API(api.lever.co/v0/postings/<회사>)를 읽는다
//   own        ego lite로 렌더링된 페이지를 읽는다. 순서는 아래와 같고 그리팅을 쓰는 회사 도메인(/o/<숫자>)도 여기로 온다
//     1. 공고 번호가 보이는 링크(/o/123, gh_jid, job_id, annoId, /jobs/123, /job/<uuid> 등)가 셋 이상이면 그것만 남긴다(메뉴, 소개 글 제외)
//     2. 공고 링크가 없으면 「Jobs」, 「채용 공고」 메뉴를 한 번 따라간다
//     3. 아래로 내리고 「더 보기」를 눌러 목록을 끝까지 연다. 쪽 번호(2, 3, …)가 있으면 눌러 넘긴다(많아야 15쪽)
//     4. 그래도 공고 링크가 없고 줄을 눌러야 열리는 목록(네이버, 하이퍼커넥트)이면 --match 에 맞는 줄만 눌러 열린 주소를 적는다(via "click", 많아야 30줄).
//        이때 total 은 누른 줄 수다
//   기다림은 고정 시간이 아니라 링크 수와 글 길이가 1.2초 동안 그대로일 때까지다(lib.ts 의 waitStable)
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-career-pages/scripts/ 로 복사해 그쪽을 고친다.
import { parseArgs } from 'node:util'
import { detectKind, EGO_HELPERS, fail, runEgo, type Kind } from './lib.ts'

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

function rendered(): { listUrl: string; total: number; jobs: Job[]; via?: string; clicked?: number; steps?: string[] } {
  // ego-browser 스크립트는 바깥 변수를 못 읽는다. 입력을 JSON으로 박아 넣는다
  const input = JSON.stringify({ url, kind, limit, match: values.match ?? null })
  const script = `
${EGO_HELPERS}
const IN = ${input};
const MAX_PAGES = 15, MAX_MORE = 8, MAX_CLICKS = 30;
const task = await taskSpace("jobvault 채용 페이지 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };

// 페이지 안에서 공용 도구(postingIdOf, isJobLink)를 쓰도록 글로 붙여 돌린다(eval 을 막는 사이트에서도 된다)
const inPage = (fn, arg) => page.evaluate("(() => {" + EGO_SRC + "; return (" + fn.toString() + ")(" + JSON.stringify(arg ?? null) + "); })()");

// 화면의 링크를 모은다. 공고 번호가 보이는 링크(isJobLink)가 셋 이상이면 그것만 남겨 메뉴와 소개 글을 뺀다
const collect = () => inPage(() => {
  const lines = (el) => el.innerText.split("\\n").map((s) => s.trim()).filter(Boolean);
  const titleOf = (a, ls) => {
    const h = a.querySelector("h1,h2,h3,h4,h5,h6,[class*=title i],[class*=Title],strong");
    const t = h && h.innerText.trim().split("\\n")[0];
    return t || ls[0];
  };
  const seen = new Set();
  const all = [];
  for (const a of document.querySelectorAll("a[href]")) {
    const href = a.href.split("#")[0];
    if (!/^https?:/.test(href) || seen.has(href) || href === location.href.split("#")[0]) continue;
    const ls = lines(a);
    if (!ls.length) continue;
    seen.add(href);
    const title = titleOf(a, ls);
    all.push({ title, url: href, postingId: postingIdOf(href), meta: ls.filter((x) => x !== title).join(" | "), updatedAt: null, job: isJobLink(href) });
  }
  const jobs = all.filter((j) => j.job);
  const pick = jobs.length >= 3 ? jobs : all.filter((j) => j.job || new URL(j.url).origin === location.origin || /recruit|career|job|position|posting|greetinghr|greenhouse|lever|workday/i.test(j.url));
  return { jobs: pick.map(({ job, ...j }) => j), jobLinks: jobs.length };
});

// 링크 없이 누르면 열리는 줄(행, 카드). 공고 링크가 없을 때만 쓴다
const markRows = () => inPage((re) => {
  const M = re ? new RegExp(re, "i") : null;
  document.querySelectorAll("[data-jv-row]").forEach((e) => e.removeAttribute("data-jv-row"));
  const cands = [...document.querySelectorAll("a,tr,li,[role=button],[role=link],[onclick],div,article")].filter((e) => {
    const t = (e.innerText || "").trim();
    if (t.length < 4 || t.length > 300) return false;
    if (e.tagName === "A" && isJobLink(e.href)) return false;
    const clickable = e.hasAttribute("onclick") || e.onclick || getComputedStyle(e).cursor === "pointer" || (e.tagName === "A" && /#|javascript:/.test(e.getAttribute("href") || ""));
    if (!clickable || e.closest("nav,header,footer,[role=navigation]")) return false;
    return M ? M.test(t) : /engineer|developer|개발|엔지니어/i.test(t);
  });
  // 바깥 행 하나만 남긴다(안쪽 글자 칸은 뺀다)
  const rows = cands.filter((e) => !cands.some((o) => o !== e && o.contains(e) && (o.innerText || "").length < 300));
  const seen = new Set();
  const out = [];
  for (const e of rows) {
    const t = e.innerText.trim();
    if (seen.has(t)) continue;
    seen.add(t);
    e.setAttribute("data-jv-row", String(out.length));
    const ls = t.split(/[\\n\\t]/).map((s) => s.trim()).filter(Boolean);
    out.push({ title: ls.find((x) => !M || M.test(x)) || ls[0], meta: ls.join(" | ") });
  }
  return out;
}, IN.match);

// 같은 공고가 쪽 번호 같은 쿼리만 다른 주소로 다시 나오므로 공고 번호로 견준다
const keyOf = (j) => j.postingId ? new URL(j.url).host + "#" + j.postingId : j.url.split("?")[0];
const merge = (into, more) => { const have = new Set(into.map(keyOf)); let n = 0; for (const j of more) if (!have.has(keyOf(j))) { into.push(j); have.add(keyOf(j)); n++; } return n; };

const steps = [];
try {
await page.goto(IN.url, { timeout: 40000 });
steps.push("first:" + await waitStable(page));
let got = await collect();
// 첫 화면이 회사 소개면 「Jobs」, 「채용 공고」 메뉴를 따라 목록으로 간다
if (got.jobLinks === 0) {
  const next = await page.evaluate(() => {
    const here = location.href.split("#")[0];
    const a = [...document.querySelectorAll("a[href]")].find((x) => x.href.split("#")[0] !== here && /^https?:/.test(x.href)
      && (/\\/recruiting|\\/recruitment\\/?$|\\/jobs?\\/?$|\\/careers\\/jobs/.test(new URL(x.href).pathname)
        || /^(jobs|채용\\s?공고|채용 중인 공고|채용 공고 보러가기!?|open positions|view (all )?jobs)$/i.test(x.innerText.trim())));
    return a ? a.href : null;
  });
  if (next) { await page.goto(next, { timeout: 40000 }); steps.push("menu:" + await waitStable(page)); got = await collect(); }
}
const listUrl = await page.url();
const jobs = got.jobs;

// 아래로 내리거나 「더 보기」를 눌러 더 나오는 목록을 끝까지 연다. 링크 수와 글 길이가 그대로면 멈춘다
const size = () => page.evaluate(() => document.querySelectorAll("a[href]").length + ":" + document.body.innerText.length);
for (let i = 0; i < MAX_MORE; i++) {
  const before = await size();
  const clicked = await page.evaluate(() => {
    window.scrollTo(0, document.body.scrollHeight);
    const b = [...document.querySelectorAll("button,a,[role=button]")].find((x) => /^(더\\s?보기|더 많은 (공고|포지션) 보기|load more|show more|see more|more jobs)\\s*\\+?$/i.test((x.innerText || "").trim()) && x.offsetParent);
    if (b) { b.click(); return true; }
    return false;
  });
  steps.push("more" + (clicked ? "+" : "") + ":" + await waitStable(page, { min: 300, max: 4000 }));
  merge(jobs, (await collect()).jobs);
  if ((await size()) === before) break;
}

// 쪽으로 나뉜 목록은 쪽 번호(2, 3, …)를 눌러 새 공고가 없을 때까지 연다
for (let p = 2; p <= MAX_PAGES && got.jobLinks > 0; p++) {
  const has = await page.evaluate((n) => {
    document.querySelectorAll("[data-jv-pager]").forEach((e) => e.removeAttribute("data-jv-pager"));
    const b = [...document.querySelectorAll("a,button,[role=button],li")].find((x) => (x.innerText || "").trim() === n && x.closest("[class*=pag i],[aria-label*=pag i],[role=navigation],nav") && x.offsetParent);
    if (!b) return false;
    b.setAttribute("data-jv-pager", "1");
    return true;
  }, String(p));
  if (!has) break;
  try { await page.click("loc=css:[data-jv-pager]"); }
  catch { await page.evaluate(() => document.querySelector("[data-jv-pager]")?.click()); }
  steps.push("page" + p + ":" + await waitStable(page, { min: 300, max: 6000 }));
  if (!merge(jobs, (await collect()).jobs)) break;
}

// 공고 링크가 없고 줄을 눌러야 열리는 목록이면, 맞는 줄만 눌러 열린 주소를 적는다
let clicked = 0, via = "links";
if (got.jobLinks === 0) {
  if (await page.url() !== listUrl) { await page.goto(listUrl, { timeout: 40000 }); await waitStable(page); }
  await page.evaluate(() => window.scrollTo(0, 0));
  const rows = await markRows();
  if (rows.length) {
    via = "click";
    const found = [];
    for (let i = 0; i < rows.length && i < MAX_CLICKS && found.length < IN.limit; i++) {
      if (await page.url() !== listUrl) { await page.goto(listUrl, { timeout: 40000 }); await waitStable(page, { min: 300 }); await markRows(); }
      const before = (await task.tabs()).map((t) => t.targetId);
      // 화면 아래 붙은 메뉴가 줄을 가리면 page.click 이 실패한다. 그때는 그 줄의 click() 을 부른다
      try { await page.click('loc=css:[data-jv-row="' + i + '"]'); }
      catch { const ok = await page.evaluate((k) => { const e = document.querySelector('[data-jv-row="' + k + '"]'); if (!e) return false; e.click(); return true; }, String(i)); if (!ok) continue; }
      clicked++;
      try { await page.waitForFunction((u) => location.href !== u, listUrl, { timeout: 5000 }); } catch {}
      let opened = await page.url();
      if (opened === listUrl) {
        const tab = (await task.tabs()).find((t) => !before.includes(t.targetId));
        if (tab) { opened = tab.url; try { const p2 = await task.adopt(tab.page); await p2.close(); } catch {} }
      }
      if (opened && opened !== listUrl) found.push({ title: rows[i].title, url: opened, postingId: postingIdOf(opened), meta: rows[i].meta, updatedAt: null });
    }
    jobs.splice(0, jobs.length, ...found);
  }
}

if (IN.kind === "greeting" && jobs.length === 0) {
  await done({ ok: false, step: "read-list", message: "그리팅 목록에서 /o/ 공고 링크를 찾지 못했습니다. 열린 공고가 없거나 화면이 바뀌었을 수 있습니다", listUrl });
} else {
  await done({ ok: true, listUrl, total: jobs.length, jobs: jobs.slice(0, IN.limit), via, clicked, jobLinks: got.jobLinks, steps });
}
} catch (e) {
  await done({ ok: false, step: "read-list", message: "목록 화면을 읽다 멈췄습니다: " + String(e && e.message || e).slice(0, 300), steps });
}
`.replaceAll('EGO_SRC', () => JSON.stringify(EGO_HELPERS))
  const r = runEgo(script, 240_000) as { ok: boolean; listUrl: string; total: number; jobs: Job[]; via?: string; clicked?: number; steps?: string[]; step?: string; message?: string }
  if (!r.ok) fail(r.step ?? 'read-list', r.message ?? '목록을 읽지 못했습니다')
  return r
}

const result = kind === 'greenhouse' ? await greenhouse() : kind === 'lever' ? await lever() : rendered()
const picked = match ? result.jobs.filter((j) => match.test(`${j.title} ${j.meta}`)) : result.jobs
const how = 'via' in result ? { via: result.via, clicked: result.clicked, steps: result.steps } : {}
console.log(JSON.stringify({ ok: true, kind, listUrl: result.listUrl, total: result.total, matched: picked.length, ...how, jobs: picked }))
