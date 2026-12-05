// 링커리어 채용 목록(표)을 한 쪽씩 넘기며 읽는다. 로그인 없이 된다. ego lite(ego-browser)가 필요하다.
//
//   node .agents/skills/source-linkareer/scripts/list.ts --url "https://linkareer.com/list/recruit?filterBy_activityTypeID=5&filterBy_categoryIDs=103001&filterBy_jobTypes=NEW&filterBy_jobTypes=INTERN&filterBy_regionIDs=2&filterBy_status=OPEN&orderBy_direction=DESC&orderBy_field=RECENT&page=1" [--limit 30]
//
// 결과(표준 출력 한 줄 JSON 배열). 표의 줄 하나가 원소 하나다:
//   [{"postingId":"369165","url":"https://linkareer.com/activity/369165","title":"…","category":"IT/개발",
//     "companyName":"지마켓","jobType":"인턴","region":"서울","deadlineText":"~ 12.18","promoted":false}, …]
// 실패하면 {"ok":false,"step":"…","message":"…"} 한 줄을 내고 종료 코드 1로 끝난다.
//
// 한 쪽에 20줄이다. 다음 쪽은 주소의 page 값을 하나씩 올려 연다(쪽 번호 단추를 누르는 것과 같다).
// 링커리어는 페이지를 열 때마다 브라우저 알림 권한을 묻는다. 그 창이 뜨면 ego lite가 작업을 사람에게 넘기고 멈추므로,
// 이 스크립트는 페이지가 알림 권한을 「거부됨」으로 보게 해 묻지 않게 한다. 봇 확인과는 상관없는 알림 권한만 다룬다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-linkareer/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: { url: { type: 'string' }, limit: { type: 'string', default: '30' } },
})
const fail = (step: string, message: string): never => {
  console.log(JSON.stringify({ ok: false, step, message }))
  process.exit(1)
}
if (!values.url || !/^https:\/\/linkareer\.com\/list\/(recruit|intern)/.test(values.url)) {
  fail('args', '--url 에 https://linkareer.com/list/recruit 로 시작하는 목록 주소가 필요합니다')
}
// 한 사이트에서 많아야 50건까지만 읽는다
const limit = Math.min(Math.max(Number(values.limit) || 30, 1), 50)

const input = JSON.stringify({ url: values.url, limit })

const script = `
const IN = ${input};
const task = await taskSpace("jobvault 링커리어 목록 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };

async function main() {
  await page.cdp("Page.enable");
  await page.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "try { if (window.Notification) { Object.defineProperty(Notification, 'permission', { get: () => 'denied' }); Notification.requestPermission = () => Promise.resolve('denied'); } } catch (e) {}" });
  const out = [];
  const seen = new Set();
  for (let n = 1; n <= 3 && out.length < IN.limit; n++) {
    const u = new URL(IN.url);
    u.searchParams.set("page", String(n));
    try {
      await page.goto(u.toString(), { timeout: 40000 });
      await page.waitForSelector("tr[data-activityid]", { timeout: 20000 });
    } catch (e) {
      if (n === 1) return { ok: false, step: "open-list", message: "목록 페이지를 열지 못했거나 공고 줄이 보이지 않습니다: " + String(e && e.message || e).slice(0, 200) };
      break;
    }
    await page.waitForTimeout(1500);
    const rows = await page.evaluate(() => {
      const clean = (s) => (s || "").replace(/\\s+/g, " ").trim();
      const txt = (tr, sel) => clean(tr.querySelector(sel) && tr.querySelector(sel).textContent) || null;
      return [...document.querySelectorAll("tr[data-activityid]")].map((tr) => {
        const id = tr.getAttribute("data-activityid");
        return {
          postingId: id,
          url: "https://linkareer.com/activity/" + id,
          title: txt(tr, ".recruit-name"),
          category: txt(tr, ".recruit-category"),
          companyName: txt(tr, ".company-name"),
          jobType: txt(tr, ".item-recruit-type"),
          region: txt(tr, ".item-location"),
          deadlineText: txt(tr, ".item-recruit-close"),
          // 「추천」 표시가 붙은 줄은 거르기와 상관없이 맨 위에 끼는 광고 자리다
          promoted: /^추천/.test(clean(tr.querySelector(".item-recruit-name") && tr.querySelector(".item-recruit-name").textContent)),
        };
      });
    });
    if (rows.length === 0) break;
    for (const r of rows) {
      if (seen.has(r.postingId)) continue;
      seen.add(r.postingId);
      out.push(r);
      if (out.length >= IN.limit) break;
    }
    if (rows.length < 20) break;
    await page.waitForTimeout(2000);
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
const result = JSON.parse(line.slice('@@RESULT@@'.length)) as { ok: boolean; items?: unknown[] }
if (!result.ok) {
  console.log(JSON.stringify(result))
  process.exit(1)
}
console.log(JSON.stringify(result.items ?? []))
