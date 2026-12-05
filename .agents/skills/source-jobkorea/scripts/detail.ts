// 잡코리아 공고 하나를 읽는다. 로그인 없이 된다. ego lite(ego-browser)가 필요하다.
//
//   node .agents/skills/source-jobkorea/scripts/detail.ts --id 50488600
//
// 결과(표준 출력 한 줄 JSON):
//   성공: {"ok":true,"id":"50488600","url":"https://www.jobkorea.co.kr/Recruit/GI_Read/50488600","headhunting":false,
//          "title":"…","company":"오픈갤러리","posting":{"datePosted":"2026-12-04","validThrough":"2026-12-07T15:00",
//          "employmentType":["FULL_TIME","OTHER"],"experience":"경력무관","education":"고졸 이상","address":"…"},
//          "fields":{"직무":"…","지역":"서울 성동구","급여":"회사내규에 따름","스킬":"CSS Django …","마감일":"…"},
//          "summary":"화면 위쪽 요약 글","body":"공고 소개 글","bodyImages":0}
//   실패: {"ok":false,"step":"read-detail","message":"…"}  종료 코드 1
//
// 사람이 보는 순서 그대로다: 공고 화면 위쪽 요약(경력, 고용 형태, 직무, 지역, 급여, 스킬, 접수 기간)을 읽고,
// 화면 가운데 「공고 소개」 칸의 글을 읽는다. 검색 엔진용으로 화면에 함께 실린 공고 정보(JobPosting)도 같이 담는다.
// 헤드헌팅 공고는 「잡코리아 헤드헌팅」 화면으로 따로 열린다. 이때는 headhunting이 true이고 posting이 비며,
// fields와 summary에 그 화면의 항목(고용형태, 채용 기업정보, 근무조건, 지원자격, 스킬)이 담긴다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-jobkorea/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const { values } = parseArgs({ options: { id: { type: 'string' }, url: { type: 'string' } } })
const id = values.id ?? values.url?.match(/GI_Read\/(\d+)/)?.[1]
if (!id || !/^\d+$/.test(id)) {
  console.log(JSON.stringify({ ok: false, step: 'args', message: '--id(숫자) 또는 GI_Read/숫자 가 든 --url 이 필요합니다' }))
  process.exit(1)
}
const viewUrl = `https://www.jobkorea.co.kr/Recruit/GI_Read/${id}`

// 공고 화면에서 돈다. 타입 표기를 쓰지 않는다(toString으로 넘긴다)
function readView() {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim()
  const headhunting = /PageGbn=HH/.test(location.href) || /헤드헌팅/.test(document.title)
  // 검색 엔진용 공고 정보. 화면에 이미 실려 있는 것을 읽는다
  let ld = null
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const j = JSON.parse(s.textContent || '')
      if (j && j['@type'] === 'JobPosting') ld = j
    } catch {}
  }
  const fields = {}
  const put = (k, v) => {
    k = clean(k)
    v = clean(v).replace(/^\u00b7 /, '') // 헤드헌팅 화면은 값 앞에 가운뎃점이 붙는다
    v = v.replace(/ 지도보기$/, '')
    // 담당자 이름과 연락처는 공고 판단에 필요 없고 개인 정보라 담지 않는다
    if (/담당자|연락처|전화|이메일|헤드헌터/.test(k)) return
    if (k && k.length <= 20 && v && !(k in fields)) fields[k] = v
  }
  // 위쪽 요약: 아이콘과 이름(직무, 지역, 학력, 급여) 옆에 값이 붙는다
  for (const sp of document.querySelectorAll('span')) {
    if (sp.children.length) continue
    const key = clean(sp.innerText)
    if (!/^(직무|지역|학력|급여|인원)$/.test(key)) continue
    const val = sp.parentElement?.nextElementSibling
    if (val) put(key, val.innerText)
  }
  // 아래쪽 표: 스킬, 근무시간, 근무지주소, 시작일, 마감일, 접수방법. 헤드헌팅 화면도 dt/dd로 되어 있다
  for (const dt of document.querySelectorAll('dt')) {
    if (dt.closest('footer')) continue
    put(dt.innerText, dt.nextElementSibling?.innerText || '')
  }
  // 화면 맨 아래 사이트 안내(고객센터 등)와 헤드헌팅 화면의 인증 표시는 공고 내용이 아니다
  for (const k of ['인증서치펌', '공지사항', '고객센터', 'FAX', 'Email']) delete fields[k]
  const frame = [...document.querySelectorAll('iframe')].find((f) => f.title === '공고 소개' || f.title === '상세요강')
  const fdoc = frame?.contentDocument
  const body = fdoc?.body ? fdoc.body.innerText.replace(/[ \t ]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim() : ''
  const main = clean((document.querySelector('main') || document.body).innerText)
  const at = main.indexOf('포지션')
  // 헤드헌팅 화면은 요약 뒤에 헤드헌터 이름과 그 사람의 다른 공고가 이어진다. 이름 앞에서 자른다
  const hhStart = Math.max(main.indexOf('채용정보 영역'), 0)
  const hhEnd = main.indexOf('헤드헌터', hhStart)
  return {
    headhunting,
    title: clean(ld?.title) || clean(document.querySelector('h1')?.innerText) || clean(document.title.split('|')[0].split(':').pop()),
    company: clean(ld?.hiringOrganization?.name) || null,
    posting: ld
      ? {
          datePosted: ld.datePosted || null,
          validThrough: ld.validThrough || null,
          employmentType: ld.employmentType || null,
          experience: ld.experienceRequirements || null,
          education: ld.educationRequirements || null,
          address: ld.jobLocation?.address?.streetAddress || null,
        }
      : null,
    fields,
    // 요약 줄(「총 1개의 포지션 … 경력무관 정규직 직무 …」). 헤드헌팅 화면은 「채용정보 영역」부터 읽는다
    // 일반 화면의 요약은 「인사담당자」 이름 앞에서 자른다
    summary: (at >= 0 ? main.slice(at, at + 600).split(/ 인사담당자 | 마감일은 기업의/)[0] : main.slice(hhStart, hhEnd > hhStart ? Math.min(hhEnd, hhStart + 900) : hhStart + 900).trim().replace(/ \S+$/, '')) || null,
    body: body.slice(0, 8000),
    bodyImages: fdoc ? fdoc.images.length : 0,
  }
}

const input = JSON.stringify({ id, url: viewUrl })
const script = `
const IN = ${input};
const task = await taskSpace("jobvault 잡코리아 공고 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };
try {
  await page.goto(IN.url, { timeout: 40000 });
  await page.waitForTimeout(4000);
  const blocked = await page.evaluate(() => /captcha|자동입력 방지|비정상적인 접근/i.test(document.body.innerText));
  if (blocked) { await done({ ok: false, step: "blocked", message: "잡코리아가 자동 접근 확인 화면을 띄웠습니다. 우회하지 말고 멈춥니다", url: IN.url }); }
  else {
    const view = await page.evaluate(${readView.toString()});
    if (!view || !view.title) await done({ ok: false, step: "read-detail", message: "공고 화면을 읽지 못했습니다. 마감되어 내려갔거나 화면이 바뀌었을 수 있습니다", url: IN.url });
    else await done({ ok: true, id: IN.id, url: IN.url, ...view });
  }
} catch (e) {
  await done({ ok: false, step: "open-detail", message: String(e && e.message || e).slice(0, 300), url: IN.url });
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
