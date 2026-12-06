// 그룹바이 공고 하나를 열어 화면에 그려진 내용을 읽는다. 로그인 없이 된다. ego lite(ego-browser)가 필요하다.
//
//   node .agents/skills/source-groupby/scripts/detail.ts --id 14160
//   node .agents/skills/source-groupby/scripts/detail.ts --url https://groupby.kr/positions/14160
//
// 결과(표준 출력 한 줄 JSON):
//   성공: {"ok":true,"postingId":"14160","url":"…","title":"…","badges":["계약직","NEW"],"companyName":"SconAI",
//          "companyUrl":"https://groupby.kr/startups/1286","position":"하드웨어 엔지니어","experienceText":"경력 3년 이하",
//          "period":null,"notes":"CTO 있음, 사수 있음, 원격근무 없음","stack":["C++",…],
//          "sections":{"주요업무":["…"],"자격요건":["…"],"우대사항":["…"],"채용절차":["…"]},
//          "address":"서울 영등포구 영등포로 150 생각공장 당산 A동 412호","datePosted":"2026-12-04","validThrough":null,
//          "hiringText":"서류 → 대표와 커피챗 → 처우 협의 → 채용","hiringHints":["…"]}
//   실패: {"ok":false,"step":"open-detail","message":"…"}  종료 코드 1
//
// 화면의 글자와 페이지에 박힌 구조화 정보(JSON-LD, 검색엔진용으로 공개한 것)만 읽는다. 내부 API는 부르지 않는다.
// 전형 절차는 「채용절차」 칸의 글을 hiringText로 담는다. 화면 글에서 전형, 과제, 코딩 테스트, 면접을 말한 줄은 hiringHints로 넘긴다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-groupby/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

// 전형 절차. 본문에서 「전형 절차」, 「채용 절차」 같은 제목 줄을 찾아 다음 제목 줄 앞까지를 hiringText로 담는다.
// 제목 줄이 없으면 「전형절차 : 서류 → 면접」처럼 한 줄로 적힌 것을 담는다.
// 본문에서 전형, 과제, 코딩 테스트, 면접을 말한 줄은 hiringHints로 넘긴다(원티드 상세와 같은 정규식)
const HIRING_HINT = /전형|채용\s*절차|과제|코딩\s*테스트|코테|알고리즘|라이브\s*코딩|인적성|역량\s*검사|면접|처우\s*협의|최종\s*합격/
const HIRING_HEAD = /^((전형|채용|선발)(절차|과정|프로세스|단계)|전형(방법|일정)|hiringprocess|recruitmentprocess)/i
const OTHER_HEAD = /^(자격요건|지원자격|우대사항|주요업무|담당업무|업무내용|근무조건|근무환경|근무지|복지|혜택|복리후생|유의사항|참고사항|기타|제출서류|접수|지원방법|회사소개|문의)/
function readHiring(text: string): { hiringText: string; hiringHints: string[] } {
  const lines = text.split('\n').map((s) => s.trim()).filter(Boolean)
  const hiringHints = lines.filter((s) => s.length < 200 && HIRING_HINT.test(s)).slice(0, 15)
  const bare = (s: string) => s.replace(/^\d+[.)]\s*/, '').replace(/^[^가-힣A-Za-z0-9]+|[^가-힣A-Za-z0-9]+$/g, '').replace(/\s+/g, '')
  // 제목 줄: 짧고, 줄 가운데 쌍점이 없고, 글머리표로 시작하지 않는다. 「3. 전형절차」처럼 번호가 붙을 수 있다
  const isHead = (s: string) => s.length <= 25 && !/[:：]./.test(s) && !/^[•ㆍ·∙\-*–▪◦○✔✓→>]/.test(s)
  const start = lines.findIndex((s) => isHead(s) && HIRING_HEAD.test(bare(s)))
  if (start < 0) {
    const inline = lines.filter((s) => s.length < 200 && /^[^가-힣A-Za-z0-9]*(전형|채용|선발)\s*(절차|과정|프로세스|단계)\s*[:：]/.test(s))
    return { hiringText: inline.join('\n'), hiringHints }
  }
  const out: string[] = []
  for (const s of lines.slice(start + 1)) {
    // 다음 제목 줄에서 멈춘다. 기호나 「4. 」 같은 번호로 시작하는 짧은 줄(「🛎️ 유의사항」, 「[공고상세]」)이나 아는 제목 이름이다
    if (isHead(s) && !HIRING_HINT.test(s) && (/^([^가-힣A-Za-z0-9\s]|\d+\.\s)/.test(s) || OTHER_HEAD.test(bare(s)))) break
    out.push(s)
    if (out.length >= 15) break
  }
  return { hiringText: out.join('\n').slice(0, 1500), hiringHints }
}

const { values } = parseArgs({ options: { id: { type: 'string' }, url: { type: 'string' } } })
const fail = (step: string, message: string): never => {
  console.log(JSON.stringify({ ok: false, step, message }))
  process.exit(1)
}
const id = values.id ?? values.url?.match(/groupby\.kr\/positions\/(\d+)/)?.[1]
if (!id || !/^\d+$/.test(id)) fail('args', '--id <공고 번호> 또는 --url https://groupby.kr/positions/<번호> 가 필요합니다')
if (Number(id) >= 900000000) fail('args', '번호 900000000대는 그룹바이가 대량 요청에 돌려주는 가짜 공고입니다')

const input = JSON.stringify({ url: `https://groupby.kr/positions/${id}`, id })

const script = `
const IN = ${input};
const task = await taskSpace("jobvault 그룹바이 공고 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };

async function main() {
  try {
    await page.goto(IN.url, { timeout: 40000 });
    await page.waitForSelector("h1", { timeout: 20000 });
  } catch (e) {
    return { ok: false, step: "open-detail", message: "공고 페이지를 열지 못했습니다: " + String(e && e.message || e).slice(0, 200) };
  }
  // 고정 1.5초 대신 본문 칸 제목(h2)이 그려질 때까지 기다린다. 5초가 넘으면 그대로 읽는다
  try { await page.waitForSelector("h2", { timeout: 5000 }); } catch {}
  return await page.evaluate((IN) => {
    const clean = (s) => (s || "").replace(/\\s+/g, " ").trim();
    const h1 = document.querySelector("h1");
    if (!h1) return { ok: false, step: "read-title", message: "직무명(h1)을 찾지 못했습니다" };
    const badges = [...h1.parentElement.children].filter((e) => e !== h1).map((e) => clean(e.textContent)).filter(Boolean);
    const h2s = [...document.querySelectorAll("h2")];
    const firstBody = h2s.find((h) => ["스킬", "주요업무"].includes(clean(h.textContent)));
    const between = (el) => (h1.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) && (!firstBody || (el.compareDocumentPosition(firstBody) & Node.DOCUMENT_POSITION_FOLLOWING));
    // 직무명 아래 「포지션 / 경력 구분 / 기간 / 특이사항」 줄. 이름 칸 span과 값 칸 span 두 개로 이루어진다
    const rows = {};
    for (const d of document.querySelectorAll("div")) {
      if (d.children.length !== 2 || ![...d.children].every((c) => c.tagName === "SPAN") || !between(d)) continue;
      const k = clean(d.children[0].textContent);
      if (k && k.length < 10) rows[k] = clean(d.children[1].textContent);
    }
    const section = (name) => {
      const h = h2s.find((x) => clean(x.textContent) === name);
      if (!h || !h.parentElement) return [];
      const box = h.nextElementSibling;
      if (!box) return [];
      if (name === "스킬") return [...box.children].map((e) => clean(e.textContent)).filter(Boolean);
      return box.innerText.split("\\n").map(clean).filter(Boolean);
    };
    const jp = [...document.querySelectorAll('script[type="application/ld+json"]')]
      .map((s) => { try { return JSON.parse(s.textContent); } catch { return null; } })
      .find((o) => o && o["@type"] === "JobPosting") || {};
    const addr = (jp.jobLocation && jp.jobLocation[0] && jp.jobLocation[0].address) || {};
    const address = clean([addr.addressRegion, addr.addressLocality, addr.streetAddress].filter(Boolean).join(" ")) || null;
    const st = document.querySelector('a[href^="/startups/"]');
    const position = rows["포지션"] ? rows["포지션"].replace(/^대표/, "") : null;
    return {
      ok: true,
      postingId: IN.id,
      url: IN.url,
      title: clean(h1.textContent),
      badges,
      companyName: (jp.hiringOrganization && jp.hiringOrganization.name) || null,
      companyUrl: st ? "https://groupby.kr" + st.getAttribute("href") : null,
      position,
      experienceText: rows["경력 구분"] || null,
      period: rows["기간"] || null,
      notes: rows["특이사항"] || null,
      salaryText: rows["연봉"] || null,
      otherRows: Object.fromEntries(Object.entries(rows).filter(([k]) => !["포지션", "경력 구분", "기간", "특이사항", "연봉"].includes(k))),
      stack: section("스킬"),
      sections: { "주요업무": section("주요업무"), "자격요건": section("자격요건"), "우대사항": section("우대사항"), "채용절차": section("채용절차") },
      address,
      datePosted: jp.datePosted || null,
      validThrough: jp.validThrough || null,
      text: (document.querySelector("main") || document.body).innerText.slice(0, 20000),
    };
  }, IN);
}
let result;
try { result = await main(); } catch (e) { result = { ok: false, step: "read-detail", message: String(e && e.message || e).slice(0, 300) }; }
await done(result);
`

const r = spawnSync('ego-browser', ['nodejs'], { input: script, encoding: 'utf8', timeout: 180_000 })
if (r.error) {
  fail('ego-browser', `ego-browser를 실행하지 못했습니다: ${r.error.message}. ego lite가 깔려 있는지 확인하거나, 에이전트의 브라우저로 SKILL.md의 순서를 직접 따라 주세요`)
}
// ego-browser는 스크립트의 출력을 표준 오류로 내보내기도 한다. 둘 다 본다
const line = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.split('\n').find((l) => l.startsWith('@@RESULT@@'))
if (!line) {
  console.log(JSON.stringify({ ok: false, step: 'ego-browser', message: '결과를 받지 못했습니다', stderr: (r.stderr ?? '').slice(-600) }))
  process.exit(1)
}
const result = JSON.parse(line.slice('@@RESULT@@'.length)) as { ok: boolean; text?: string; sections?: Record<string, string[]> }
if (result.ok) {
  const { text, ...rest } = result
  const out = { ...rest, hiringText: (result.sections?.['채용절차'] ?? []).join('\n'), hiringHints: readHiring(text ?? '').hiringHints }
  console.log(JSON.stringify(out))
  process.exit(0)
}
console.log(JSON.stringify(result))
process.exit(result.ok ? 0 : 1)
