// 링커리어 공고 하나를 열어 화면에 그려진 내용을 읽는다. 로그인 없이 된다. ego lite(ego-browser)가 필요하다.
//
//   node .agents/skills/source-linkareer/scripts/detail.ts --id 369165
//   node .agents/skills/source-linkareer/scripts/detail.ts --url https://linkareer.com/activity/369165
//
// 결과(표준 출력 한 줄 JSON):
//   성공: {"ok":true,"postingId":"369165","url":"…","title":"…","companyName":"지마켓",
//          "fields":{"기업형태":"대기업","접수기간":"2026.12.04 ~ 2026.12.18","채용형태":"신입, 경력직","모집직무":"IT/개발",
//                    "학력":"학력무관","급여":"회사 내규에 따름","근무지역":"서울 성동구"},
//          "address":"서울 성동구 성수이로26길 13","datePosted":"2026-12-04","deadline":"2026-12-18",
//          "body":["[모집분야]","- …"],"sections":{"자격요건":["…"],"우대사항":["…"]},
//          "bodyImages":["https://…"]}
//   실패: {"ok":false,"step":"open-detail","message":"…"}  종료 코드 1
//
// 본문(상세내용)이 그림 한 장으로만 된 공고가 많다. 그때는 body가 거의 비고 bodyImages에 그림 주소가 남는다.
// 화면의 글자와 페이지에 박힌 구조화 정보(JSON-LD, 검색엔진용으로 공개한 것)만 읽는다. 내부 API는 부르지 않는다.
// 링커리어는 페이지를 열 때마다 브라우저 알림 권한을 묻는다. 이 스크립트는 페이지가 알림 권한을 「거부됨」으로 보게 해 묻지 않게 한다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-linkareer/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const { values } = parseArgs({ options: { id: { type: 'string' }, url: { type: 'string' } } })
const fail = (step: string, message: string): never => {
  console.log(JSON.stringify({ ok: false, step, message }))
  process.exit(1)
}
const id = values.id ?? values.url?.match(/linkareer\.com\/activity\/(\d+)/)?.[1]
if (!id || !/^\d+$/.test(id)) fail('args', '--id <공고 번호> 또는 --url https://linkareer.com/activity/<번호> 가 필요합니다')

const input = JSON.stringify({ url: `https://linkareer.com/activity/${id}`, id })

const script = `
const IN = ${input};
const task = await taskSpace("jobvault 링커리어 공고 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };

async function main() {
  await page.cdp("Page.enable");
  await page.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "try { if (window.Notification) { Object.defineProperty(Notification, 'permission', { get: () => 'denied' }); Notification.requestPermission = () => Promise.resolve('denied'); } } catch (e) {}" });
  try {
    await page.goto(IN.url, { timeout: 40000 });
    await page.waitForSelector("dt.field-label", { timeout: 20000 });
  } catch (e) {
    return { ok: false, step: "open-detail", message: "공고 페이지를 열지 못했거나 요약 칸이 보이지 않습니다: " + String(e && e.message || e).slice(0, 200) };
  }
  await page.waitForTimeout(2000);
  return await page.evaluate((IN) => {
    const clean = (s) => (s || "").replace(/\\s+/g, " ").trim();
    const fields = {};
    for (const dt of document.querySelectorAll("dl > dt.field-label")) {
      const dd = dt.nextElementSibling;
      if (dd) fields[clean(dt.textContent)] = clean(dd.innerText);
    }
    const jp = [...document.querySelectorAll('script[type="application/ld+json"]')]
      .map((s) => { try { return JSON.parse(s.textContent); } catch { return null; } })
      .find((o) => o && o["@type"] === "JobPosting") || {};
    const addr = (jp.jobLocation && jp.jobLocation[0] && jp.jobLocation[0].address) || {};
    const address = clean([addr.addressRegion, addr.addressLocality, addr.streetAddress].filter(Boolean).join(" ")) || null;
    // JSON-LD 날짜는 UTC다. 한국 시각으로 바꿔 날짜만 남긴다
    const kstDate = (iso) => { if (!iso) return null; const d = new Date(new Date(iso).getTime() + 9 * 3600 * 1000); return isNaN(d) ? null : d.toISOString().slice(0, 10); };
    const bodyEl = document.querySelector("article#DETAIL .responsive-element") || document.querySelector("article#DETAIL");
    const body = bodyEl ? bodyEl.innerText.split("\\n").map(clean).filter(Boolean) : [];
    // 「[자격요건]」처럼 대괄호나 기호로 시작하는 제목 줄로 본문을 나눈다
    const sections = {};
    let cur = null;
    for (const l of body) {
      const m = l.match(/^[\\[【<■●◆▶#]*\\s*(자격\\s*요건|지원\\s*자격|필수\\s*(?:요건|역량)|우대\\s*사항|우대\\s*요건|주요\\s*업무|담당\\s*업무|업무\\s*내용|모집\\s*(?:분야|부문)|전형\\s*절차|접수\\s*기간|근무\\s*조건|근무\\s*환경|공고\\s*상세)\\s*[\\]】>]*\\s*$/);
      if (m) { cur = m[1].replace(/\\s+/g, ""); sections[cur] = []; continue; }
      // 아는 제목이 아닌 대괄호 줄(「[서비스 개발]」 같은 작은 제목)은 앞 절의 내용으로 둔다
      if (cur) sections[cur].push(l.replace(/^[-•*]\\s*/, ""));
    }
    const bodyImages = bodyEl ? [...bodyEl.querySelectorAll("img")].map((i) => i.src).filter((s) => /^https?:/.test(s)) : [];
    const h1 = document.querySelector("h1");
    return {
      ok: true,
      postingId: IN.id,
      url: IN.url,
      title: clean(h1 && h1.textContent) || null,
      companyName: (jp.hiringOrganization && jp.hiringOrganization.name) || null,
      fields,
      address,
      datePosted: kstDate(jp.datePosted),
      deadline: kstDate(jp.validThrough),
      body: body.slice(0, 300),
      sections,
      bodyImages: bodyImages.slice(0, 10),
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
const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}`
const line = out.split('\n').find((l) => l.startsWith('@@RESULT@@'))
if (!line) {
  const prompt = /permission prompt/i.test(out)
  console.log(JSON.stringify({
    ok: false,
    step: prompt ? 'permission-prompt' : 'ego-browser',
    message: prompt ? 'ego lite 창에 브라우저 권한 창이 떴습니다. 사람이 그 창을 닫은 뒤 다시 실행해 주세요' : '결과를 받지 못했습니다',
    stderr: (r.stderr ?? '').slice(-600),
  }))
  process.exit(1)
}
const result = JSON.parse(line.slice('@@RESULT@@'.length)) as { ok: boolean }
console.log(JSON.stringify(result))
process.exit(result.ok ? 0 : 1)
