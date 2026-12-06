// 사람인 검색 결과에서 공고 목록을 읽는다. 로그인 없이 된다. ego lite(ego-browser)가 필요하다.
//
//   node .agents/skills/source-saramin/scripts/list.ts --query "프론트엔드" [--loc-mcd 101000] [--loc-cd 102180]
//        [--exp-cd 1,2] [--exp-min 0] [--exp-max 5] [--exp-none] [--include-agency] [--limit 40] [--page 1]
//
// 결과(표준 출력 한 줄 JSON):
//   성공: {"ok":true,"url":"…","total":"1,230","items":[{"id":"55761105","title":"…","company":"…","url":"…",
//          "location":"서울 용산구","experience":"경력2년↑","education":"대졸↑","employment":"정규직","salary":null,
//          "deadline":"채용시","posted":"등록일 26/12/04","sectors":["웹개발", …],"flags":["파견"],"badge":"오늘 뜬"}]}
//   실패: {"ok":false,"step":"open-list","message":"…"}  종료 코드 1
//
// 사람이 검색창에 검색어를 넣고 거르기를 고른 뒤 등록일순으로 보는 화면을 주소 하나로 연다.
// 기본은 「일반 채용정보」만 본다(company_cd=0,1,…,7). --include-agency를 주면 파견/대행(9), 헤드헌팅(10)도 섞인다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-saramin/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: {
    query: { type: 'string' },
    'loc-mcd': { type: 'string' },
    'loc-cd': { type: 'string' },
    'exp-cd': { type: 'string' },
    'exp-min': { type: 'string' },
    'exp-max': { type: 'string' },
    'exp-none': { type: 'boolean', default: false },
    'include-agency': { type: 'boolean', default: false },
    limit: { type: 'string', default: '40' },
    page: { type: 'string', default: '1' },
  },
})
if (!values.query) {
  console.log(JSON.stringify({ ok: false, step: 'args', message: '--query 가 필요합니다' }))
  process.exit(1)
}
// 한 번에 많아야 50건까지만 읽는다(find-jobs 규칙)
const limit = Math.min(Math.max(Number(values.limit) || 40, 1), 50)
const pageNo = Math.max(Number(values.page) || 1, 1)

const params = new URLSearchParams({
  searchword: values.query,
  recruitPage: String(pageNo),
  recruitSort: 'reg_dt',
  recruitPageCount: limit > 40 ? '50' : '40',
  company_cd: values['include-agency'] ? '0,1,2,3,4,5,6,7,9,10' : '0,1,2,3,4,5,6,7',
})
if (values['loc-mcd']) params.set('loc_mcd', values['loc-mcd'])
if (values['loc-cd']) params.set('loc_cd', values['loc-cd'])
if (values['exp-cd']) params.set('exp_cd', values['exp-cd'])
if (values['exp-min']) params.set('exp_min', values['exp-min'])
if (values['exp-max']) params.set('exp_max', values['exp-max'])
if (values['exp-none']) params.set('exp_none', 'y')
const listUrl = `https://www.saramin.co.kr/zf_user/search/recruit?${params.toString()}`

// 페이지 안에서 돈다. 바깥 변수를 못 읽으므로 필요한 값은 인자로 받는다. 타입 표기를 쓰지 않는다(toString으로 넘긴다)
function readList(max) {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim()
  const total = (document.title.match(/총 ([\d,]+)건/) || [])[1] || null
  const items = []
  for (const node of document.querySelectorAll('.item_recruit')) {
    if (items.length >= max) break
    const id = node.getAttribute('value')
    const link = node.querySelector('.job_tit a')
    if (!id || !link) continue
    const conds = [...node.querySelectorAll('.job_condition > span')].map((s) => clean(s.innerText))
    const salary = conds.find((c) => /만원|연봉|월급|시급/.test(c)) || null
    const sectors = [...node.querySelectorAll('.job_sector a')].map((a) => clean(a.innerText)).filter(Boolean)
    // 파견, 헤드헌팅 같은 표시는 회사 이름 옆 span.flag_* 에 붙는다
    const flags = [...node.querySelectorAll('[class^="flag_"], [class*=" flag_"]')].map((f) => clean(f.innerText)).filter(Boolean)
    items.push({
      id,
      title: clean(link.getAttribute('title') || link.innerText),
      company: clean(node.querySelector('.corp_name a')?.innerText),
      url: 'https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=' + id,
      location: conds[0] || null,
      experience: conds[1] || null,
      education: conds[2] || null,
      employment: conds[3] || null,
      salary,
      deadline: clean(node.querySelector('.job_date .date')?.innerText) || null,
      posted: clean(node.querySelector('.job_day')?.innerText) || null,
      sectors,
      flags,
      badge: clean(node.querySelector('.area_badge')?.innerText) || null,
    })
  }
  return { total, items }
}

const input = JSON.stringify({ url: listUrl, limit })
const script = `
const IN = ${input};
const task = await taskSpace("jobvault 사람인 목록 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };
try {
  await page.goto(IN.url, { timeout: 40000 });
  // 고정 3초 대신 공고 줄이 그려질 때까지 기다린다. 결과가 없거나 확인 화면이면 10초 뒤 아래에서 가린다
  try { await page.waitForSelector(".item_recruit", { timeout: 10000 }); } catch {}
  const blocked = await page.evaluate(() => /captcha|자동입력 방지|비정상적인 접근/i.test(document.body.innerText));
  if (blocked) { await done({ ok: false, step: "blocked", message: "사람인이 자동 접근 확인 화면을 띄웠습니다. 우회하지 말고 멈춥니다", url: IN.url }); }
  else {
    const r = await page.evaluate(${readList.toString()}, IN.limit);
    if (!r.items.length) { await done({ ok: false, step: "read-list", message: "검색 결과에서 공고를 찾지 못했습니다. 결과가 없거나 화면이 바뀌었을 수 있습니다", url: IN.url, total: r.total }); }
    else { await done({ ok: true, url: IN.url, total: r.total, items: r.items }); }
  }
} catch (e) {
  await done({ ok: false, step: "open-list", message: String(e && e.message || e).slice(0, 300), url: IN.url });
}
`

const r = spawnSync('ego-browser', ['nodejs'], { input: script, encoding: 'utf8', timeout: 180_000 })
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
