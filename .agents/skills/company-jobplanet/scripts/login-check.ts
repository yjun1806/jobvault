// 잡플래닛에 ego lite로 로그인돼 있는지 확인한다. 로그인을 시도하지 않는다.
// 마지막 줄에 {"status":"ok"} 또는 {"status":"login_required"} 또는 {"status":"unknown","reason":"…"} 를 낸다.
import { spawnSync } from 'node:child_process'

const SITE = 'https://www.jobplanet.co.kr/'
const script = `
const t = await taskSpace("jobvault 로그인 확인 " + Date.now());
const p = t.page("p1");
let status = "unknown", reason = "";
try {
  await p.goto(${JSON.stringify(SITE)}, { timeout: 40000 });
  await p.waitForTimeout(3000);
  const text = await p.evaluate(() => document.body.innerText.replace(/\\s+/g, " "));
  const loginLinks = await p.evaluate(() => [...document.querySelectorAll("a,button")].filter((a) => /^(로그인|로그인\\/회원가입|로그인 \\/ 회원가입|Log ?in|Sign ?in)$/i.test((a.innerText || "").trim())).length);
  if (loginLinks > 0) status = "login_required";
  else if (text.includes('기업 리뷰')) status = "ok";
  else reason = "화면에서 로그인 상태를 알 수 없습니다";
} catch (e) { reason = String(e && e.message || e).slice(0, 200); }
try { await t.finish({ keep: [] }); } catch {}
console.log("@@RESULT@@" + JSON.stringify({ status, reason }));
`
const r = spawnSync('ego-browser', ['nodejs'], { input: script, encoding: 'utf8', timeout: 90_000 })
const line = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.split('\n').find((l) => l.startsWith('@@RESULT@@'))
console.log(line ? line.slice('@@RESULT@@'.length) : JSON.stringify({ status: 'unknown', reason: r.error ? `ego-browser를 실행하지 못했습니다: ${r.error.message}` : '결과를 받지 못했습니다' }))
