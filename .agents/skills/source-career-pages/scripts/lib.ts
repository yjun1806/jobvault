// career-list.ts 와 career-detail.ts 가 같이 쓰는 도구.
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

export type Kind = 'greeting' | 'greenhouse' | 'lever' | 'own'

// jv watch add 가 watchlist.json 의 kind 를 정하는 규칙과 같다
export function detectKind(url: string): Kind {
  if (/greetinghr\.com/.test(url)) return 'greeting'
  if (/greenhouse\.io/.test(url)) return 'greenhouse'
  if (/lever\.co/.test(url)) return 'lever'
  return 'own'
}

export function fail(step: string, message: string, extra: Record<string, unknown> = {}): never {
  console.log(JSON.stringify({ ok: false, step, message, ...extra }))
  process.exit(1)
}

// ego-browser nodejs 에 스크립트를 표준 입력으로 넘긴다. 스크립트는 결과를 "@@RESULT@@" 뒤에 한 줄 JSON으로 찍는다
// JV_EGO_DUMP=<파일> 을 주면 ego-browser에 넘기는 스크립트를 그 파일에 남긴다(고칠 때 문법 확인용)
export function runEgo(script: string, timeout: number): unknown {
  if (process.env.JV_EGO_DUMP) writeFileSync(process.env.JV_EGO_DUMP, script)
  const r = spawnSync('ego-browser', ['nodejs'], { input: script, encoding: 'utf8', timeout })
  if (r.error) {
    fail('ego-browser', `ego-browser를 실행하지 못했습니다: ${r.error.message}. ego lite가 깔려 있는지 확인하거나, 에이전트의 브라우저로 SKILL.md의 순서를 직접 따라 주세요`)
  }
  // ego-browser는 스크립트의 출력을 표준 오류로 내보내기도 한다. 둘 다 본다
  const line = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.split('\n').find((l) => l.startsWith('@@RESULT@@'))
  if (!line) fail('ego-browser', '결과를 받지 못했습니다', { stderr: (r.stderr ?? '').slice(-600) })
  return JSON.parse(line.slice('@@RESULT@@'.length))
}

// ego-browser 스크립트 앞에 붙이는 공용 도구. ego 스크립트는 바깥 모듈을 못 읽어 글로 넣는다.
//   waitStable(page, { min, max })  공고 링크 수와 글 길이가 1.2초 동안 그대로면 멈춘다(고정 기다림 대신)
//   postingIdOf(href)               주소에서 공고 번호를 읽는다(그리팅 /o/123, 그린하우스 gh_jid, job_id, annoId, 마지막 경로의 번호나 uuid)
export const EGO_HELPERS = String.raw`
const ID_PARAMS = ["gh_jid", "job_id", "jobId", "annoId", "job", "jid", "id", "rcrtNo", "positionId"];
const NOT_JOB = /\/(article|blog|news|story|stories|faq|policy|privacy|terms|culture|people|benefits?|about|community|event|events|tag|category|press|ir|esg|login|sign-in|signup)(\/|$|\?)|page_id=|\.(pdf|png|jpe?g)$/i;
const postingIdOf = (href) => {
  try {
    const u = new URL(href);
    const g = u.pathname.match(/\/o\/(\d+)/);
    if (g) return g[1];
    for (const k of ID_PARAMS) { const v = u.searchParams.get(k); if (v && /\d/.test(v)) return v; }
    const segs = u.pathname.split("/").filter(Boolean).filter((x) => !/^(detail|view|apply|ko|en|kr)$/i.test(x));
    const last = segs[segs.length - 1] || "";
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(last)) return last;
    if (/\d{2,}/.test(last) && /^[\w.-]{2,80}$/.test(last)) return last;
    return null;
  } catch { return null; }
};
const isJobLink = (href) => !NOT_JOB.test(href) && postingIdOf(href) !== null;
const waitStable = async (page, { min = 600, max = 8000 } = {}) => {
  const t0 = Date.now();
  let last = "", same = 0;
  while (Date.now() - t0 < max) {
    const sig = await page.evaluate(() => {
      const hrefs = [...document.querySelectorAll("a[href]")].map((a) => a.href);
      return hrefs.length + ":" + (document.body ? document.body.innerText.length : 0);
    }).catch(() => "");
    same = sig && sig === last ? same + 1 : 0;
    last = sig;
    if (same >= 4 && Date.now() - t0 >= min) return Date.now() - t0;
    await page.waitForTimeout(300);
  }
  return Date.now() - t0;
};
`

// 상세 본문에서 전형 구역 글과 전형을 말한 줄을 고른다.
// hiringHints 정규식은 source-wanted/scripts/detail.ts 와 같다. 둘을 함께 고친다
const HIRING_HINT = /전형|채용\s*절차|과제|코딩\s*테스트|코테|알고리즘|라이브\s*코딩|인적성|역량\s*검사|면접|처우\s*협의|최종\s*합격/
const HIRING_HEAD = /^[\s#*\[【<■●▶◆|-]*(채용\s*절차|채용\s*전형|전형\s*절차|전형\s*안내|채용\s*프로세스|채용\s*과정|합류\s*(여정|과정|절차)|지원\s*절차|Hiring\s*process|Interview\s*process|Recruit(ment|ing)\s*process|Selection\s*process|Our\s*process)/i
// 영문 공고의 전형 줄. hiringHints 에는 쓰지 않고, 전형 구역이 맞는지 볼 때와 한 줄 절차를 찾을 때만 쓴다
const HIRING_EN = /interview|coding\s*(test|challenge)|assignment|take-?home|resume\s*review|application\s*review|offer|screening/i
const NEXT_HEAD = /^[\s#*\[【<■●▶◆|-]*(자격\s*요건|지원\s*자격|필수|우대|주요\s*업무|담당\s*업무|고용\s*형태|근무\s*(조건|지|환경|형태|제도|시간|장소)|복지|혜택|기타|참고|유의|제출\s*서류|지원\s*방법|마감|About|Requirements|Qualifications|Preferred|Benefits|Perks|Location|Compensation|Equal\s*Opportunity)/i

export function hiringFromText(text: string): { hiringText: string; hiringHints: string[] } {
  const lines = text.split('\n').map((s) => s.trim()).filter(Boolean)
  const hiringHints = lines.filter((s) => s.length < 200 && HIRING_HINT.test(s)).slice(0, 15)
  // 메뉴의 「합류 여정」 같은 줄도 제목처럼 보인다. 아래 몇 줄에 전형을 말한 줄이 있는 제목만 쓴다
  const at = lines.findIndex((s, i) => s.length < 60 && HIRING_HEAD.test(s) && lines.slice(i, i + 8).some((x) => { const y = x.replace(HIRING_HEAD, ''); return x.length < 200 && (HIRING_HINT.test(y) || HIRING_EN.test(y)) }))
  if (at < 0) {
    // 제목 없이 「서류 전형 > 코딩테스트 > 면접」처럼 한 줄로 적은 공고(당근, 카카오)는 그 줄을 쓴다
    const chain = lines.find((s) => s.length < 300 && (HIRING_HINT.test(s) || HIRING_EN.test(s)) && (s.match(/>|→|▶|➝|->/g) ?? []).length >= 2)
    return { hiringText: chain ?? '', hiringHints }
  }
  const body: string[] = []
  for (const s of lines.slice(at + 1, at + 25)) {
    if (s.length < 40 && NEXT_HEAD.test(s)) break
    body.push(s)
  }
  return { hiringText: body.join('\n').slice(0, 1500), hiringHints }
}

// HTML을 읽을 수 있는 글로 바꾼다. 공개 API가 돌려준 본문(HTML)에 쓴다
export function htmlToText(html: string): string {
  const decoded = html.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  return decoded
    .replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    // 그린하우스 본문은 두 번 감싼 글이라 태그를 걷은 뒤에도 &gt; 같은 글자가 남는다
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}
