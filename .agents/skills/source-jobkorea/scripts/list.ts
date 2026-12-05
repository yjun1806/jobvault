// 잡코리아 검색 결과에서 공고 목록을 읽는다. 로그인 없이 된다. ego lite(ego-browser)가 필요하다.
//
//   node .agents/skills/source-jobkorea/scripts/list.ts --query "프론트엔드" [--career-type 1,2,4] [--career-min 1] [--career-max 5]
//        [--region "서울,경기 성남시 분당구"] [--headhunting-only] [--limit 40] [--page 1]
//
// 결과(표준 출력 한 줄 JSON):
//   성공: {"ok":true,"url":"…","total":"786","region":"서울, 경기>성남시 분당구","items":[{"id":"50488600","title":"…","company":"오픈갤러리",
//          "url":"https://www.jobkorea.co.kr/Recruit/GI_Read/50488600","headhunting":false,"location":"서울 성동구",
//          "jobs":"…, 백엔드개발자, 프론트엔드개발자","salary":null,"experience":"경력무관","posted":"18시간 전 등록",
//          "deadline":"12/07(월) 마감","badge":null}]}
//   실패: {"ok":false,"step":"region","message":"…"}  종료 코드 1
//
// 검색어, 경력, 정렬, 쪽 번호는 주소로 준다(stext, careerType, careerMin, careerMax, ord, Page_No).
// 지역은 주소로 줄 수 없다. 잡코리아는 지역 거르기를 쿠키(searchBarLocal)에 담아 다음 검색에도 그대로 쓴다.
// 그래서 이 스크립트는 매번 사람이 하듯 「지역」 창을 열어 초기화하고, --region이 있으면 그 지역을 골라 적용한다.
// 다 읽은 뒤에는 지역을 다시 초기화해 둔다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-jobkorea/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: {
    query: { type: 'string' },
    'career-type': { type: 'string' },
    'career-min': { type: 'string' },
    'career-max': { type: 'string' },
    region: { type: 'string' },
    'headhunting-only': { type: 'boolean', default: false },
    limit: { type: 'string', default: '40' },
    page: { type: 'string', default: '1' },
  },
})
if (!values.query) {
  console.log(JSON.stringify({ ok: false, step: 'args', message: '--query 가 필요합니다' }))
  process.exit(1)
}
// 한 번에 많아야 50건까지만 읽는다(find-jobs 규칙). 잡코리아는 한 쪽에 20건이라 쪽을 넘겨 가며 읽는다
const limit = Math.min(Math.max(Number(values.limit) || 40, 1), 50)
const firstPage = Math.max(Number(values.page) || 1, 1)

const params = new URLSearchParams({ stext: values.query, tabType: 'recruit', ord: 'RegDtDesc' })
if (values['career-type']) params.set('careerType', values['career-type'])
if (values['career-min']) params.set('careerMin', values['career-min'])
if (values['career-max']) params.set('careerMax', values['career-max'])
if (values['headhunting-only']) params.set('filter', '4')
const baseUrl = `https://www.jobkorea.co.kr/Search/?${params.toString()}`

// 「서울」은 시/도 전체, 「경기 성남시 분당구」는 시/도 + 그 안의 한 곳이다
const regions = (values.region ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
  .map((s) => {
    const [sido, ...rest] = s.split(/\s+/)
    return { sido, sub: rest.join(' ') || '전체' }
  })

// 검색 결과 화면에서 돈다. 광고 칸(주소에 eventToken이 붙은 것)은 건너뛴다. 타입 표기를 쓰지 않는다(toString으로 넘긴다)
function readList() {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim()
  const total = (document.body.innerText.match(/총 ([\d,]+)건/) || [])[1] || null
  const seen = new Map()
  for (const a of document.querySelectorAll('a[href*="/Recruit/GI_Read/"]')) {
    const href = a.getAttribute('href') || ''
    if (/eventToken/.test(href)) continue
    const id = (href.match(/GI_Read\/(\d+)/) || [])[1]
    const card = a.closest('div.isolate')
    if (!id || !card || seen.has(id)) continue
    const links = [...card.querySelectorAll('a[href*="/Recruit/GI_Read/"]')]
    const leaves = [...card.querySelectorAll('span')].filter((s) => !s.children.length).map((s) => clean(s.innerText)).filter(Boolean)
    const chips = [...card.querySelectorAll('[data-sentry-component="GrayChip"] span')].filter((s) => !s.children.length).map((s) => clean(s.innerText)).filter(Boolean)
    const title = clean(links[0]?.innerText)
    // 회사 칸에는 회사 이름과 그룹 이름이 따로 붙는다. 헤드헌팅 공고는 회사 대신 「대기업 계열사」 같은 설명이 온다
    const companySpans = links[1] ? [...links[1].querySelectorAll('span')].map((s) => clean(s.innerText)).filter(Boolean) : []
    seen.set(id, {
      id,
      title,
      company: companySpans[0] || null,
      group: companySpans[1] || null,
      url: 'https://www.jobkorea.co.kr/Recruit/GI_Read/' + id,
      // 헤드헌팅 공고는 목록 주소에 PageGbn=HH가 붙고, 상세 화면도 「잡코리아 헤드헌팅」 화면으로 열린다
      headhunting: /PageGbn=HH/.test(href),
      location: chips[0] || null,
      jobs: chips[1] || null,
      salary: chips.find((c) => /^(연봉|월급|주급|일급|시급|건별)/.test(c)) || null,
      experience: leaves.find((t) => /^(신입|경력)/.test(t) && !/지원 가능/.test(t)) || null,
      posted: leaves.find((t) => /등록$/.test(t)) || null,
      deadline: leaves.find((t) => /마감$|상시채용|채용시/.test(t)) || null,
      badge: leaves[0] !== title && leaves[0] !== '스크랩' ? leaves[0] : null,
    })
  }
  return { total, items: [...seen.values()] }
}

const input = JSON.stringify({ baseUrl, regions, limit, firstPage })
const script = `
const IN = ${input};
const task = await taskSpace("jobvault 잡코리아 목록 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };
const dialogOpen = () => page.evaluate(() => !!document.querySelector('[role=dialog]'));
const urlFor = (n) => IN.baseUrl + (n > 1 ? "&Page_No=" + n : "");
try {
  await page.goto(urlFor(IN.firstPage), { timeout: 40000 });
  await page.waitForTimeout(3000);
  const blocked = await page.evaluate(() => /captcha|자동입력 방지|비정상적인 접근/i.test(document.body.innerText));
  if (blocked) throw Object.assign(new Error("잡코리아가 자동 접근 확인 화면을 띄웠습니다. 우회하지 말고 멈춥니다"), { step: "blocked" });

  // 지역: 창을 열어 초기화하고, 고른 지역을 누른 뒤 적용한다.
  // 단추 안에 아이콘 글자가 섞여 있어 글자 일치 선택자가 빗나가므로, 글자가 같은 단추의 순번을 찾아 누른다
  // 시/도를 누르면 그 시/도의 「전체」가 저절로 켜진다. 이미 켜진 칸을 다시 누르면 꺼지므로 켜진 칸은 건너뛴다
  const nthOf = (css, text) => page.evaluate(([c, t]) => {
    const list = [...document.querySelectorAll(c)];
    const i = list.findIndex((b) => b.innerText.trim() === t);
    return { i, on: i >= 0 && list[i].getAttribute("aria-checked") === "true" };
  }, [css, text]);
  const press = async (css, text, label) => {
    const { i, on } = await nthOf(css, text);
    if (i < 0) throw new Error("「" + text + "」 단추가 없습니다");
    if (on && /checkbox/.test(css)) return;
    await page.click(css + " >> nth=" + i, { label });
    await page.waitForTimeout(600);
  };
  let picked = "";
  try {
    if (!(await dialogOpen())) { await page.click('loc=role:button[name*="지역"]', { label: "지역 거르기 열기" }); await page.waitForTimeout(1200); }
    await press("[role=dialog] button", "초기화", "지역 초기화");
    for (const r of IN.regions) {
      await press("[role=dialog] button[role=radio]", r.sido, r.sido + " 고르기");
      await press("[role=dialog] button[role=checkbox]", r.sub, r.sub + " 고르기");
    }
    // 창 아래쪽 「전지역 서울, 경기>성남시 분당구」 줄이 실제로 고른 지역이다. 결과에 그대로 담는다
    picked = await page.evaluate(() => ((document.querySelector("[role=dialog]")?.innerText || "").match(/전지역([\\s\\S]*?)초기화/) || [])[1]?.replace(/\\s+/g, " ").trim() || "");
    await press("[role=dialog] button", "적용하기", "지역 적용");
    await page.waitForTimeout(2500);
  } catch (e) {
    throw Object.assign(new Error("지역을 고르지 못했습니다(" + IN.regions.map((r) => r.sido + " " + r.sub).join(", ") + "). 이름이 화면과 다르거나 화면이 바뀌었을 수 있습니다: " + String(e && e.message || e).slice(0, 200)), { step: "region" });
  }

  const items = [];
  let total = null;
  for (let n = IN.firstPage; items.length < IN.limit && n < IN.firstPage + 3; n++) {
    if (n > IN.firstPage) { await page.waitForTimeout(2500); await page.goto(urlFor(n), { timeout: 40000 }); await page.waitForTimeout(3000); }
    const r = await page.evaluate(${readList.toString()});
    total = total ?? r.total;
    const fresh = r.items.filter((it) => !items.some((x) => x.id === it.id));
    if (!fresh.length) break;
    items.push(...fresh);
  }
  // 지역 거르기는 쿠키에 남아 사람이 나중에 볼 검색에도 걸린다. 다 읽었으면 다시 초기화해 둔다(실패해도 결과는 그대로 낸다)
  if (IN.regions.length) {
    try {
      await page.click('loc=role:button[name*="지역"]', { label: "지역 거르기 열기" });
      await page.waitForTimeout(1000);
      await press("[role=dialog] button", "초기화", "지역 초기화");
      await press("[role=dialog] button", "적용하기", "지역 적용");
    } catch {}
  }
  if (!items.length) await done({ ok: false, step: "read-list", message: "검색 결과에서 공고를 찾지 못했습니다. 결과가 없거나 화면이 바뀌었을 수 있습니다", url: urlFor(IN.firstPage), total });
  else await done({ ok: true, url: urlFor(IN.firstPage), total, region: picked || "전국", items: items.slice(0, IN.limit) });
} catch (e) {
  await done({ ok: false, step: e.step || "open-list", message: String(e && e.message || e).slice(0, 400), url: urlFor(IN.firstPage) });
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
const result = JSON.parse(line.slice('@@RESULT@@'.length)) as { ok: boolean }
console.log(JSON.stringify(result))
process.exit(result.ok ? 0 : 1)
