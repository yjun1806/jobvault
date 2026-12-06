// 점핏 공고 하나(https://jumpit.saramin.co.kr/position/<번호>)를 읽어 jv job add에 쓸 필드를 낸다. 로그인 없이 된다. ego lite(ego-browser)가 필요하다.
//
//   node .agents/skills/source-jumpit/scripts/detail.ts --url https://jumpit.saramin.co.kr/position/55708441
//
// 결과(표준 출력 한 줄 JSON):
//   성공: {"ok":true,"url":"…","postingId":"55708441","title":"…","company":"…","employmentType":"unknown","employmentHints":[],
//          "experienceText":"경력 2~4년","experience":{"min":2,"max":4,"any":false,"newGradOk":false},"locationText":"서울 강동구",
//          "address":"서울 강동구 성안로7-13, 2층","remoteHints":[],"salaryText":null,"stack":["GraphQL",…],"mainTasks":"…",
//          "requirements":[…],"preferred":[…],"deadline":{"date":"2026-12-29","rolling":false},"closed":false}
//   실패: {"ok":false,"step":"read-detail","message":"…"}  종료 코드 1
//
// 점핏 상세는 「기술스택, 주요업무, 자격요건, 우대사항, 복지 및 혜택, 경력, 학력, 마감일, 근무지역」을 이름표(dt)와 값(dd) 쌍으로 보여 준다.
// 고용 형태 칸은 따로 없다. 본문에서 정규직, 계약직, 인턴을 말한 줄만 employmentHints로 넘기고 판단은 에이전트가 한다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-jumpit/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const { values } = parseArgs({ options: { url: { type: 'string' } } })
const id = values.url?.match(/^https:\/\/jumpit\.saramin\.co\.kr\/position\/(\d+)/)?.[1]
if (!id) {
  console.log(JSON.stringify({ ok: false, step: 'args', message: '--url 에 https://jumpit.saramin.co.kr/position/<번호> 를 주세요' }))
  process.exit(1)
}
const url = `https://jumpit.saramin.co.kr/position/${id}`

// ego-browser 스크립트는 바깥 변수와 환경을 못 읽는다. 입력을 JSON으로 박아 넣는다
const input = JSON.stringify({ url, id })

const script = `
const IN = ${input};
const task = await taskSpace("jobvault 점핏 공고 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };

let openError = null;
try {
  await page.goto(IN.url, { timeout: 40000, waitUntil: "domcontentloaded" });
  await page.waitForSelector("h1", { timeout: 20000 });
} catch (e) {
  if (!String(e.message).includes("committed")) openError = e.message.slice(0, 200);
}
if (openError) { await done({ ok: false, step: "open-detail", message: "공고를 열지 못했습니다. 지워졌거나 주소가 틀렸을 수 있습니다: " + openError }); }
else {
  // 고정 1.5초 대신 이름표(dt) 칸이 그려질 때까지 기다린다. 5초가 넘으면 그대로 읽는다
  try { await page.waitForSelector("dl dt", { timeout: 5000 }); } catch {}
  const raw = await page.evaluate(() => {
    const h1 = document.querySelector("h1");
    const fields = {};
    for (const dl of document.querySelectorAll("dl")) {
      const dt = dl.querySelector("dt");
      const dd = dl.querySelector("dd");
      if (dt && dd) fields[dt.innerText.trim()] = dd.innerText.trim();
    }
    const companyEl = h1?.parentElement?.querySelector('a[href*="/company/"]');
    const text = (document.querySelector("main") || document.body).innerText;
    return {
      title: h1?.innerText.trim() || "",
      company: companyEl?.innerText.trim() || "",
      fields,
      closed: /마감된 포지션|채용이 마감|모집이 마감|마감된 공고|지원이 마감/.test(text),
      text: text.slice(0, 20000),
    };
  });

  if (!raw.title) { await done({ ok: false, step: "read-detail", message: "공고 제목을 찾지 못했습니다. 화면이 바뀌었을 수 있습니다" }); }
  else {
    const f = (name) => { const k = Object.keys(raw.fields).find((x) => x.replace(/\\s+/g, "").startsWith(name)); return k ? raw.fields[k] : ""; };
    const parseExp = (t) => {
      const s = (t || "").replace(/\\s+/g, " ");
      const r = { min: null, max: null, any: false, newGradOk: false };
      if (!s) return r;
      if (/무관/.test(s)) { r.any = true; return r; }
      if (/신입/.test(s)) { r.newGradOk = true; r.min = 0; }
      const range = s.match(/(\\d+)\\s*[-~]\\s*(\\d+)\\s*년/);
      const atLeast = s.match(/(\\d+)\\s*년\\s*이상/);
      const plain = s.match(/(\\d+)\\s*년/);
      if (range) { if (!r.newGradOk) r.min = Number(range[1]); r.max = Number(range[2]); }
      else if (atLeast) { if (!r.newGradOk) r.min = Number(atLeast[1]); }
      else if (plain) { if (r.newGradOk) r.max = Number(plain[1]); else r.min = Number(plain[1]); }
      return r;
    };
    const toList = (t) => (t || "").split("\\n")
      .map((s) => s.trim())
      .filter((s) => s && !/^[⊙|]/.test(s) && !/^\\[.*\\]$/.test(s) && !/[:：]$/.test(s))
      .map((s) => s.replace(/^([•ㆍ·∙\\-\\*▪■□◦○●✔✓→>]|\\d+[.)])\\s*/, "").trim())
      .filter((s) => s.length > 1)
      .slice(0, 20);

    const deadlineText = f("마감일");
    const dm = deadlineText.match(/(\\d{4})[.\\-/](\\d{1,2})[.\\-/](\\d{1,2})/);
    const deadline = dm
      ? { date: dm[1] + "-" + dm[2].padStart(2, "0") + "-" + dm[3].padStart(2, "0"), rolling: false }
      : { date: null, rolling: /상시|채용\\s*시/.test(deadlineText) };

    // 근무지역 값 끝에 「지도보기」「주소복사」 단추 글이 붙는다
    const address = f("근무지역").split("\\n").map((s) => s.trim()).filter((s) => s && !/^(지도보기|주소복사)/.test(s))[0] || "";
    const lines = raw.text.split("\\n").map((s) => s.trim());
    const remoteHints = lines.filter((s) => /재택|원격|리모트|remote|하이브리드|hybrid/i.test(s) && !/하이브리드\\s*앱|hybrid app/i.test(s)).slice(0, 5);
    const employmentHints = lines.filter((s) => /정규직|계약직|인턴|파견|프리랜서|아르바이트/.test(s)).slice(0, 5);
    const salaryHints = lines.filter((s) => /연봉|만원/.test(s) && /\\d/.test(s) && !/취업축하금|연봉상승률/.test(s)).slice(0, 3);
    const hiringHints = raw.text.split("\\n").map((s) => s.trim()).filter((s) => s.length < 200 && /전형|채용\\s*절차|과제|코딩\\s*테스트|코테|알고리즘|라이브\\s*코딩|인적성|역량\\s*검사|면접|처우\\s*협의|최종\\s*합격/.test(s)).slice(0, 15);
    const expText = f("경력");

    await done({
      ok: true,
      url: IN.url,
      postingId: IN.id,
      title: raw.title,
      company: raw.company,
      employmentType: "unknown",
      employmentHints,
      experienceText: expText,
      experience: parseExp(expText),
      locationText: address.split(" ").slice(0, 2).join(" "),
      address,
      remoteHints,
      salaryText: null,
      salaryHints,
      stack: f("기술스택").split("\\n").map((s) => s.trim()).filter(Boolean),
      mainTasks: f("주요업무").slice(0, 2000),
      requirements: toList(f("자격요건")),
      preferred: toList(f("우대사항")),
      hiringText: f("채용절차") || f("전형절차") || "",
      hiringHints,
      deadline,
      closed: raw.closed,
    });
  }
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
