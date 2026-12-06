// 사이트가 정해진 읽기 스크립트의 공용 부분. 버튼 실행의 에이전트는 ego lite(ego-browser)를 직접 쓸 수 없고,
// 스킬마다 둔 읽기 스크립트(.agents/skills/<스킬>/scripts/read.ts 등)만 돌린다. 그 스크립트들이 이 파일을 쓴다.
// - 열 수 있는 주소는 스킬마다 정한 도메인과 경로뿐이다. 넘겨받은 주소가 아니면 열지 않는다.
// - 리다이렉트로 다른 도메인에 닿으면 그 페이지의 내용은 버린다.
// - 읽기만 한다. 누르기, 입력, 글쓰기를 하지 않는다. 로그인 화면이 나오면 「로그인 필요」로 끝낸다.
// 순수 함수(주소 검사, 인자 읽기, 결과 다듬기)는 test/webRead.test.ts 가 시험한다. 실제 사이트를 여는 시험은 하지 않는다.
import { spawnSync } from 'node:child_process'

export type ReadRule = {
  hosts: string[] // 정확히 같은 호스트만(하위 도메인을 저절로 허용하지 않는다)
  paths?: RegExp[] // 주어지면 경로가 이 중 하나에 맞아야 한다
  loginButton?: boolean // 머리글에 「로그인」 단추가 보이면 로그인이 필요한 것으로 본다(로그인해야 내용이 보이는 사이트)
}

// 열어서는 안 되는 경로: 열기만 해도 계정에 무언가 남을 수 있는 주소
const DENY_PATH = /\/(logout|log-out|signout|sign-out|withdraw|delete|unsubscribe|apply|write|edit|settings?|offers?)(\/|$)/i

export type UrlCheck = { ok: true; url: string } | { ok: false; message: string }

export function checkUrl(raw: string, rule: ReadRule): UrlCheck {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return { ok: false, message: `주소를 읽지 못했습니다: ${raw.slice(0, 200)}` }
  }
  if (u.protocol !== 'https:') return { ok: false, message: 'https 주소만 엽니다' }
  if (u.username || u.password) return { ok: false, message: '계정 정보가 든 주소는 열지 않습니다' }
  if (u.port) return { ok: false, message: '포트를 지정한 주소는 열지 않습니다' }
  const host = u.hostname.toLowerCase()
  if (!rule.hosts.includes(host)) return { ok: false, message: `이 스크립트가 열 수 있는 사이트가 아닙니다: ${host} (허용: ${rule.hosts.join(', ') || '없음'})` }
  if (DENY_PATH.test(u.pathname)) return { ok: false, message: `계정에 무언가 남을 수 있는 주소라 열지 않습니다: ${u.pathname}` }
  if (rule.paths && !rule.paths.some((re) => re.test(u.pathname))) return { ok: false, message: `이 스크립트가 열 수 있는 경로가 아닙니다: ${u.pathname}` }
  u.hash = ''
  return { ok: true, url: u.toString() }
}

// 주소의 호스트(소문자). 읽지 못하면 null
export function hostOf(raw: string | null | undefined): string | null {
  if (!raw) return null
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.hostname.toLowerCase() : null
  } catch {
    return null
  }
}

export type ReadArgs = { url: string; maxChars: number; selector: string | null; snapshot: boolean }

// 인자: --url <주소> [--max-chars 20000] [--selector <CSS>] [--snapshot]
export function parseReadArgs(argv: string[]): { ok: true; args: ReadArgs } | { ok: false; message: string } {
  let url: string | null = null
  let maxChars = 20_000
  let selector: string | null = null
  let snapshot = false
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const next = () => argv[++i]
    if (a === '--url') url = next() ?? null
    else if (a === '--max-chars') {
      const n = Number(next())
      if (!Number.isInteger(n) || n < 500 || n > 100_000) return { ok: false, message: '--max-chars 는 500에서 100000 사이의 정수입니다' }
      maxChars = n
    } else if (a === '--selector') {
      const s = next() ?? ''
      if (!s || s.length > 300) return { ok: false, message: '--selector 는 300자 안의 CSS 선택자입니다' }
      selector = s
    } else if (a === '--snapshot') snapshot = true
    else return { ok: false, message: `모르는 인자입니다: ${a}` }
  }
  if (!url) return { ok: false, message: '--url <주소> 가 필요합니다' }
  return { ok: true, args: { url, maxChars, selector, snapshot } }
}

// ego-browser nodejs 에 넘길 스크립트. 주소와 선택자는 JSON 글자로만 끼운다(스크립트 문법을 깨지 못하게)
export function buildEgoScript(o: { url: string; label: string; selector: string | null; snapshot: boolean; loginButton: boolean }): string {
  return `
const t = await taskSpace(${JSON.stringify(`jobvault 읽기: ${o.label} ${Date.now()}`)});
const p = t.page("p1");
const out = { finalUrl: "", title: "", text: "", links: [], hasPassword: false, loginButtons: 0, selected: null, snapshot: null, error: null };
try {
  await p.goto(${JSON.stringify(o.url)}, { timeout: 40000 });
  const t0 = Date.now(); let last = -1, same = 0;
  while (Date.now() - t0 < 8000) {
    const n = await p.evaluate(() => document.body ? document.body.innerText.length : 0);
    if (n === last && n > 0) { if (++same >= 3) break; } else same = 0;
    last = n;
    await p.waitForTimeout(400);
  }
  Object.assign(out, await p.evaluate((sel) => {
    const pick = sel ? [...document.querySelectorAll(sel)] : [];
    return {
      finalUrl: location.href,
      title: document.title || "",
      text: document.body ? document.body.innerText : "",
      links: [...document.querySelectorAll("a[href]")].slice(0, 2000).map((a) => ({ text: (a.innerText || "").trim().slice(0, 200), href: a.href })),
      hasPassword: [...document.querySelectorAll("input[type=password]")].some((i) => i.offsetParent !== null),
      loginButtons: [...document.querySelectorAll("a,button")].filter((a) => /^(로그인|로그인\\s*\\/\\s*회원가입|Log ?in|Sign ?in)$/i.test((a.innerText || "").trim())).length,
      selected: sel ? { count: pick.length, html: pick.slice(0, 3).map((e) => e.outerHTML.slice(0, 2000)) } : null,
    };
  }, ${JSON.stringify(o.selector)}));
  ${o.snapshot ? 'out.snapshot = String(await p.snapshot()).slice(0, 30000);' : ''}
} catch (e) { out.error = String(e && e.message || e).slice(0, 300); }
try { await t.finish({ keep: [] }); } catch {}
console.log("@@RESULT@@" + JSON.stringify(out));
`
}

export type RawRead = { finalUrl: string; title: string; text: string; links: { text: string; href: string }[]; hasPassword: boolean; loginButtons: number; selected: { count: number; html: string[] } | null; snapshot: string | null; error: string | null }

export type ReadResult =
  | { ok: true; url: string; title: string; text: string; truncated: boolean; links: { text: string; href: string }[]; selected?: { count: number; html: string[] }; snapshot?: string }
  | { ok: false; status: 'login_required' | 'blocked' | 'failed'; message: string }

// ego 가 돌려준 날것을 결과로 다듬는다. 닿은 주소가 허용 밖이면 내용을 버린다. 링크는 같은 규칙에 맞는 것만 남긴다
export function shapeResult(raw: RawRead, rule: ReadRule, maxChars: number): ReadResult {
  if (raw.error) return { ok: false, status: 'failed', message: `페이지를 읽지 못했습니다: ${raw.error}` }
  const landed = checkUrl(raw.finalUrl, { hosts: rule.hosts })
  if (!landed.ok) return { ok: false, status: 'blocked', message: `허용하지 않은 주소로 옮겨 갔습니다. 내용을 버렸습니다: ${hostOf(raw.finalUrl) ?? raw.finalUrl.slice(0, 100)}` }
  const path = new URL(raw.finalUrl).pathname
  if (raw.hasPassword || /\/(login|signin|sign-in|auth)(\/|$)/i.test(path) || (rule.loginButton && raw.loginButtons > 0)) {
    return { ok: false, status: 'login_required', message: '로그인이 필요합니다. 사람이 ego lite 창에서 로그인해야 합니다' }
  }
  const text = raw.text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  const seen = new Set<string>()
  const links = raw.links.filter((l) => {
    if (seen.has(l.href) || !checkUrl(l.href, rule).ok) return false
    seen.add(l.href)
    return true
  }).slice(0, 300)
  return {
    ok: true,
    url: raw.finalUrl,
    title: raw.title.slice(0, 300),
    text: text.slice(0, maxChars),
    truncated: text.length > maxChars,
    links,
    ...(raw.selected ? { selected: raw.selected } : {}),
    ...(raw.snapshot ? { snapshot: raw.snapshot } : {}),
  }
}

// 스크립트 본체: 인자를 읽고, 주소를 검사하고, ego lite로 읽어 한 줄 JSON을 낸다. 실패면 종료 코드 1
export function runReader(label: string, rule: ReadRule, argv: string[], urlFrom?: (args: string[]) => { ok: true; argv: string[] } | { ok: false; message: string }): never {
  const emit = (r: ReadResult): never => {
    console.log(JSON.stringify(r))
    process.exit(r.ok ? 0 : 1)
  }
  const pre = urlFrom ? urlFrom(argv) : { ok: true as const, argv }
  if (!pre.ok) return emit({ ok: false, status: 'failed', message: pre.message })
  const parsed = parseReadArgs(pre.argv)
  if (!parsed.ok) return emit({ ok: false, status: 'failed', message: parsed.message })
  const target = checkUrl(parsed.args.url, rule)
  if (!target.ok) return emit({ ok: false, status: 'blocked', message: target.message })
  const script = buildEgoScript({ url: target.url, label, selector: parsed.args.selector, snapshot: parsed.args.snapshot, loginButton: Boolean(rule.loginButton) })
  const r = spawnSync('ego-browser', ['nodejs'], { input: script, encoding: 'utf8', timeout: 90_000, maxBuffer: 32 * 1024 * 1024 })
  if (r.error) return emit({ ok: false, status: 'failed', message: `ego-browser를 실행하지 못했습니다: ${r.error.message}` })
  const line = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.split('\n').find((l) => l.startsWith('@@RESULT@@'))
  if (!line) return emit({ ok: false, status: 'failed', message: '결과를 받지 못했습니다' })
  let raw: RawRead
  try {
    raw = JSON.parse(line.slice('@@RESULT@@'.length)) as RawRead
  } catch {
    return emit({ ok: false, status: 'failed', message: '결과를 읽지 못했습니다' })
  }
  return emit(shapeResult(raw, rule, parsed.args.maxChars))
}

// ---------------------------------------------------------------- 도메인이 회사마다 다른 경우

// 여러 회사가 같이 쓰는 채용 사이트: 호스트만 같아서는 안 되고 첫 경로(회사 이름)까지 같아야 한다
const SHARED_ATS = new Set(['job-boards.greenhouse.io', 'boards.greenhouse.io', 'jobs.lever.co'])
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// 이미 기록된 주소들(회사 채용 페이지, 공고 출처, 실패한 입력) 가운데 url 과 같은 곳이 있으면 그곳만 여는 규칙
export function ruleFromRecorded(url: string, recorded: (string | null | undefined)[]): ReadRule | null {
  const host = hostOf(url)
  if (!host) return null
  const first = (raw: string) => new URL(raw).pathname.split('/').filter(Boolean)[0] ?? ''
  const same = recorded.filter((r): r is string => hostOf(r) === host)
  if (same.length === 0) return null
  if (!SHARED_ATS.has(host)) return { hosts: [host] }
  const mine = first(url)
  if (!mine || !same.some((r) => first(r) === mine)) return null
  return { hosts: [host], paths: [new RegExp(`^/${escapeRe(mine)}(/|$)`)] }
}

// 실패 기록의 입력에서 주소만 골라 낸다(목록 실패는 검색 인자 JSON이라 주소가 아니다)
export function urlsIn(inputs: (string | null | undefined)[]): string[] {
  return inputs.filter((x): x is string => typeof x === 'string' && hostOf(x) !== null)
}

// 오토힐링 화면 확인이 열 수 있는 호스트: 실패한 스킬의 사이트, 그리고 실패한 입력 주소 가운데 그 사이트와 같은 도메인인 것.
// 입력 주소는 사이트 목록에서 온 값이라 바깥 주소가 섞일 수 있어, 스킬의 사이트 도메인 밖이면 넣지 않는다
export function healAllowedHosts(failures: { skill: string; input: string | null }[], siteOf: (skill: string) => string | null): string[] {
  const out = new Set<string>()
  for (const f of failures) {
    const site = hostOf(siteOf(f.skill))
    if (!site) continue
    out.add(site)
    const base = site.replace(/^www\./, '')
    const h = hostOf(f.input)
    if (h && (h === base || h.endsWith(`.${base}`))) out.add(h)
  }
  return [...out]
}
