// 리멤버 커리어에 로그인돼 있는지만 확인한다. 로그인을 시도하지 않는다. ego lite(ego-browser)가 필요하다.
//
//   node .agents/skills/source-remember/scripts/login-check.ts
//
// 결과(마지막 줄 한 줄 JSON. jobvault 서버의 checkLogin 이 읽는다):
//   {"status":"ok"}               로그인된 화면이다
//   {"status":"login_required"}   로그인 단추가 보이거나, 로그인 화면으로 넘어갔거나, 로그인된 표시를 찾지 못했다
//   {"status":"unknown","message":"…"}   ego-browser를 실행하지 못했다. 화면은 이것을 「모름」으로 보여 준다
//
// 판단 기준(2026-12-05에 로그인된 화면으로 확인):
//   로그인된 화면은 머리글에 「저장한 공고」 아이콘(profile.rememberapp.co.kr/bookmarks/saved-postings)과
//   이름 단추가 있고, 첫 화면에 「○○님을 위한 Top 추천 공고」가 나온다.
//   로그아웃된 화면은 직접 확인하지 못했다. 사이트 스크립트에 「로그인」, 「회원가입」 단추 글이 있어 그 글로 판단한다.
// --url 은 시험할 때 다른 화면을 넣어 보려고 둔다. 화면에서 부를 때는 쓰지 않는다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-remember/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const { values } = parseArgs({ options: { url: { type: 'string', default: 'https://career.rememberapp.co.kr/job/postings' } } })
const input = JSON.stringify({ url: values.url })

const script = `
const IN = ${input};
const task = await taskSpace("jobvault 리멤버 로그인 확인 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };
try {
  await page.goto(IN.url, { timeout: 40000 });
  // 머리글은 화면이 뜬 뒤 그려진다. 로그인 단추나 로그인된 표시 중 하나가 나올 때까지 기다린다
  try {
    await page.waitForFunction(() => {
      const t = (document.querySelector("header") || document.body).innerText;
      return /로그인|회원가입/.test(t) || !!document.querySelector('a[href*="/bookmarks/saved-postings"]');
    }, undefined, { timeout: 15000 });
  } catch {}
  const s = await page.evaluate(() => {
    const header = document.querySelector("header");
    const buttons = [...(header || document).querySelectorAll("a, button")].map((e) => e.innerText.replace(/\\s+/g, " ").trim());
    return {
      url: location.href,
      loginButton: buttons.some((t) => /^(로그인|회원가입|로그인\\s?\\/\\s?회원가입|로그인 또는 회원가입)$/.test(t)),
      savedPostings: !!(header && header.querySelector('a[href*="/bookmarks/saved-postings"]')),
      personal: /님을 위한/.test(document.body.innerText),
    };
  });
  const u = new URL(s.url);
  const onLoginPage = /(^|\\.)(login|auth|accounts?)\\./i.test(u.hostname) || /\\/(login|signin|sign_in|auth)(\\/|$)/i.test(u.pathname);
  const status = onLoginPage || s.loginButton ? "login_required" : s.savedPostings || s.personal ? "ok" : "login_required";
  await done({ status });
} catch (e) {
  await done({ status: "unknown", message: String(e && e.message || e).slice(0, 300) });
}
`

const r = spawnSync('ego-browser', ['nodejs'], { input: script, encoding: 'utf8', timeout: 80_000 })
if (r.error) {
  console.log(JSON.stringify({ status: 'unknown', message: `ego-browser를 실행하지 못했습니다: ${r.error.message}` }))
  process.exit(1)
}
// ego-browser는 스크립트의 출력을 표준 오류로 내보내기도 한다. 둘 다 본다
const line = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.split('\n').find((l) => l.startsWith('@@RESULT@@'))
if (!line) {
  console.log(JSON.stringify({ status: 'unknown', message: '결과를 받지 못했습니다', stderr: (r.stderr ?? '').slice(-300) }))
  process.exit(1)
}
const result = JSON.parse(line.slice('@@RESULT@@'.length)) as { status: string; message?: string }
console.log(JSON.stringify(result))
process.exit(result.status === 'unknown' ? 1 : 0)
