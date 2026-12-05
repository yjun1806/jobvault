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
//          "address":"서울 영등포구 영등포로 150 생각공장 당산 A동 412호","datePosted":"2026-12-04","validThrough":null}
//   실패: {"ok":false,"step":"open-detail","message":"…"}  종료 코드 1
//
// 화면의 글자와 페이지에 박힌 구조화 정보(JSON-LD, 검색엔진용으로 공개한 것)만 읽는다. 내부 API는 부르지 않는다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-groupby/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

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
  await page.waitForTimeout(1500);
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
const result = JSON.parse(line.slice('@@RESULT@@'.length)) as { ok: boolean }
console.log(JSON.stringify(result))
process.exit(result.ok ? 0 : 1)
