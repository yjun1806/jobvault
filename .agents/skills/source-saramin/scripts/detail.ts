// 사람인 공고 하나를 읽는다. 로그인 없이 된다. ego lite(ego-browser)가 필요하다.
//
//   node .agents/skills/source-saramin/scripts/detail.ts --id 55761105
//
// 결과(표준 출력 한 줄 JSON):
//   성공: {"ok":true,"id":"55761105","url":"https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=55761105",
//          "title":"…","company":"…","tags":["헤드헌팅기업"],"fields":{"경력":"경력2년↑","근무형태":"정규직 …",
//          "급여":"면접 후 결정","근무지역":"서울 용산구","마감일":"2026.12.19 23:59","업종":"고용 알선업", …},
//          "address":"(04380) 서울 용산구 …","body":"상세요강 글","bodyImages":0}
//   실패: {"ok":false,"step":"read-detail","message":"…"}  종료 코드 1
//
// 사람이 보는 순서 그대로다: 공고 화면에서 위쪽 「핵심 정보」와 아래쪽 근무지, 접수 기간, 기업정보를 읽고,
// 공고 화면 안에 끼워 보여 주는 「상세요강」 문서를 열어 글을 읽는다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-saramin/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const { values } = parseArgs({ options: { id: { type: 'string' }, url: { type: 'string' } } })
const id = values.id ?? values.url?.match(/rec_idx=(\d+)/)?.[1]
if (!id || !/^\d+$/.test(id)) {
  console.log(JSON.stringify({ ok: false, step: 'args', message: '--id(숫자) 또는 rec_idx가 든 --url 이 필요합니다' }))
  process.exit(1)
}
const viewUrl = `https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=${id}`

// 공고 화면에서 돈다. 화면 아래로 다음 공고가 이어 붙으므로 첫 공고 칸(section.jview)만 읽는다
function readView(recIdx) {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim()
  const sec = document.querySelector('section.jview-0-' + recIdx) || document.querySelector('section.jview')
  if (!sec) return null
  const header = sec.querySelector('.jv_header')
  const fields = {}
  for (const dt of sec.querySelectorAll('dt')) {
    // 기업정보의 이름에는 출처 표시 별표가 붙고, 값 끝에는 「지도보기」, 「상세보기」 같은 단추 글자가 붙는다
    const key = clean(dt.innerText).replace(/\*$/, '')
    const val = clean(dt.nextElementSibling?.innerText).replace(/ (지도보기|\S* ?상세보기|제출서류 보기)$/, '')
    // 담당자 이름과 연락처는 공고 판단에 필요 없고 개인 정보라 담지 않는다
    if (/담당자|연락처|전화|휴대폰|이메일/.test(key)) continue
    if (key && key.length <= 20 && val && !(key in fields)) fields[key] = val
  }
  const frame = sec.querySelector('iframe.iframe_content, iframe[id^="iframe_content"]')
  return {
    title: clean(header?.querySelector('.tit_job')?.innerText) || clean(document.querySelector('h1')?.innerText),
    company: clean(header?.querySelector('.company')?.innerText),
    // 회사 이름 앞 작은 표시. 헤드헌팅 회사면 「헤드」(title=헤드헌팅기업), 파견 회사면 「파견」류가 붙는다
    tags: [...(header?.querySelectorAll('.tag') || [])].map((t) => t.getAttribute('title') || clean(t.innerText)),
    fields,
    address: sec.querySelector('.jv_location')?.getAttribute('data-address') || null,
    frameSrc: frame?.getAttribute('src') || null,
  }
}

// 상세요강 문서에서 돈다
function readBody() {
  const text = (document.body?.innerText || '').replace(/[ \t ]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim()
  return { body: text.slice(0, 8000), bodyImages: document.images.length }
}

const input = JSON.stringify({ id, url: viewUrl })
const script = `
const IN = ${input};
const task = await taskSpace("jobvault 사람인 공고 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };
try {
  await page.goto(IN.url, { timeout: 40000 });
  await page.waitForTimeout(3000);
  const view = await page.evaluate(${readView.toString()}, IN.id);
  if (!view || !view.title) { await done({ ok: false, step: "read-detail", message: "공고 화면을 읽지 못했습니다. 마감되어 내려갔거나 화면이 바뀌었을 수 있습니다", url: IN.url }); }
  else {
    let body = { body: "", bodyImages: 0 };
    if (view.frameSrc) {
      await page.waitForTimeout(1500);
      await page.goto(new URL(view.frameSrc, "https://www.saramin.co.kr").href, { timeout: 40000 });
      await page.waitForTimeout(1500);
      body = await page.evaluate(${readBody.toString()});
    }
    const { frameSrc, ...rest } = view;
    await done({ ok: true, id: IN.id, url: IN.url, ...rest, ...body });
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
