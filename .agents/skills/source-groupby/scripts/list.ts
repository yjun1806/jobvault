// 그룹바이 공고 목록을 사람처럼 스크롤하며 카드를 읽는다. 로그인 없이 된다. ego lite(ego-browser)가 필요하다.
//
//   node .agents/skills/source-groupby/scripts/list.ts --url "https://groupby.kr/positions?orderBy=-updatedAt&parentLocations=7&positionTypes=프론트엔드" [--limit 30]
//
// 결과(표준 출력 한 줄 JSON 배열). 카드 하나가 원소 하나다:
//   [{"postingId":"14160","url":"https://groupby.kr/positions/14160","title":"…","experienceText":"경력 3년 이하",
//     "badges":["계약직","NEW"],"stack":["TypeScript"],"companyName":"SconAI","companyUrl":"https://groupby.kr/startups/1286",
//     "location":"서울 영등포구","companyInfo":["11인","AI/데이터"]}, …]
// 실패하면 {"ok":false,"step":"…","message":"…"} 한 줄을 내고 종료 코드 1로 끝난다.
//
// 그룹바이는 스크롤할 때 10건씩 더 불러온다. 한 번에 많이 받는 요청에는 가짜 공고(번호 900000000대)를 돌려주므로,
// 화면을 사람 속도로 스크롤하고 그려진 카드만 읽는다. 내부 API는 부르지 않는다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-groupby/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: { url: { type: 'string' }, limit: { type: 'string', default: '30' } },
})
const fail = (step: string, message: string): never => {
  console.log(JSON.stringify({ ok: false, step, message }))
  process.exit(1)
}
if (!values.url || !values.url.startsWith('https://groupby.kr/positions')) {
  fail('args', '--url 에 https://groupby.kr/positions 로 시작하는 목록 주소가 필요합니다')
}
// 한 사이트에서 많아야 50건까지만 읽는다
const limit = Math.min(Math.max(Number(values.limit) || 30, 1), 50)

// ego-browser 스크립트는 바깥 변수와 환경을 못 읽는다. 입력을 JSON으로 박아 넣는다
const input = JSON.stringify({ url: values.url, limit })

const script = `
const IN = ${input};
const task = await taskSpace("jobvault 그룹바이 목록 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };

const readCards = () => page.evaluate(() => {
  const clean = (s) => (s || "").replace(/\\s+/g, " ").trim();
  return [...document.querySelectorAll('a#position[href^="/positions/"]')].map((a) => {
    const id = (a.getAttribute("href").match(/^\\/positions\\/(\\d+)/) || [])[1] || null;
    const card = a.parentElement;
    const titleEl = a.querySelector("span.clickable") || a.querySelector("span");
    const full = clean(titleEl && titleEl.textContent);
    // 카드 제목은 직무명과 경력 조건을 가운뎃점(U+00B7) 앞뒤 빈칸으로 잇는다. 마지막 구분 뒤가 경력 조건이다
    const cut = full.lastIndexOf(" \\u00b7 ");
    const title = cut > 0 ? full.slice(0, cut) : full;
    const experienceText = cut > 0 ? full.slice(cut + 3) : null;
    const head = titleEl ? titleEl.parentElement : null;
    const badges = head ? [...head.children].filter((e) => e !== titleEl).map((e) => clean(e.textContent)).filter(Boolean) : [];
    const stackBox = head ? head.nextElementSibling : null;
    const stack = stackBox ? [...stackBox.children].map((e) => clean(e.textContent)).filter(Boolean) : [];
    const st = card ? card.querySelector('a[href^="/startups/"]') : null;
    const lines = st ? st.innerText.split("\\n").map(clean).filter(Boolean) : [];
    const locIdx = lines.findIndex((l) => /^(서울|경기|인천|부산|대구|광주|대전|울산|세종|강원|충북|충남|전북|전남|경북|경남|제주|해외)/.test(l));
    return {
      postingId: id,
      url: id ? "https://groupby.kr/positions/" + id : null,
      title,
      experienceText,
      badges,
      stack,
      companyName: lines[0] || null,
      companyUrl: st ? "https://groupby.kr" + st.getAttribute("href") : null,
      location: locIdx >= 0 ? lines[locIdx] : null,
      companyInfo: locIdx >= 0 ? lines.slice(locIdx + 1, locIdx + 3) : [],
    };
  }).filter((c) => c.postingId);
});

async function main() {
try {
  await page.goto(IN.url, { timeout: 40000 });
  await page.waitForSelector('a#position[href^="/positions/"]', { timeout: 20000 });
} catch (e) {
  return { ok: false, step: "open-list", message: "목록 페이지를 열지 못했거나 카드가 보이지 않습니다: " + String(e && e.message || e).slice(0, 200) };
}
let cards = await readCards();
let still = 0;
await page.mouse.move(640, 600);
while (cards.length < IN.limit && still < 4) {
  await page.mouse.wheel(0, 900, { label: "목록 아래로 스크롤" });
  await page.waitForTimeout(1500);
  const next = await readCards();
  still = next.length > cards.length ? 0 : still + 1;
  cards = next;
}
const seen = new Set();
const out = [];
for (const c of cards) {
  // 번호 900000000대는 그룹바이가 대량 요청에 돌려주는 가짜 공고다. 버린다
  if (Number(c.postingId) >= 900000000 || seen.has(c.postingId)) continue;
  seen.add(c.postingId);
  out.push(c);
  if (out.length >= IN.limit) break;
}
return { ok: true, items: out };
}
let result;
try { result = await main(); } catch (e) { result = { ok: false, step: "read-list", message: String(e && e.message || e).slice(0, 300) }; }
await done(result);
`

const r = spawnSync('ego-browser', ['nodejs'], { input: script, encoding: 'utf8', timeout: 240_000 })
if (r.error) {
  fail('ego-browser', `ego-browser를 실행하지 못했습니다: ${r.error.message}. ego lite가 깔려 있는지 확인하거나, 에이전트의 브라우저로 SKILL.md의 순서를 직접 따라 주세요`)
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
