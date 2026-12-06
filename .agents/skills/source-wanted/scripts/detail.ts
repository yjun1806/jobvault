// 원티드 공고 하나(https://www.wanted.co.kr/wd/<번호>)를 읽어 jv job add에 쓸 필드를 낸다. 로그인 없이 된다. ego lite(ego-browser)가 필요하다.
//
//   node .agents/skills/source-wanted/scripts/detail.ts --url https://www.wanted.co.kr/wd/401988
//
// 결과(표준 출력 한 줄 JSON):
//   성공: {"ok":true,"url":"…","postingId":"401988","title":"…","company":"…","employmentType":"contract","experienceText":"신입-경력 3년",
//          "experience":{"min":0,"max":3,"any":false,"newGradOk":true},"locationText":"서울 영등포구","address":"서울 영등포구 영등포로 150, …",
//          "remoteHints":[],"salaryText":null,"stack":["React",…],"mainTasks":"…","requirements":[…],"preferred":[…],
//          "hiringText":"서류 > 과제 > 면접","hiringHints":["…"],"deadline":{"date":null,"rolling":true},"datePosted":"2026-12-04","closed":false}
//   실패: {"ok":false,"step":"read-detail","message":"…"}  종료 코드 1
//
// 페이지에 실린 구조화 데이터(schema.org JobPosting)와 화면 글을 함께 읽는다. 원격 근무 여부는 판단하지 않고, 본문에서 재택이나 원격을 말한 줄만 remoteHints로 넘긴다. 전형 절차는 그 구역 글(hiringText)과, 본문에서 전형, 과제, 코딩 테스트, 면접을 말한 줄(hiringHints)을 넘긴다.
// 사이트 화면이 바뀌면 고장 날 수 있다. 고칠 때는 이 파일을 .agents/skills.local/source-wanted/scripts/ 로 복사해 그쪽을 고친다.
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const { values } = parseArgs({ options: { url: { type: 'string' } } })
const id = values.url?.match(/^https:\/\/www\.wanted\.co\.kr\/wd\/(\d+)/)?.[1]
if (!id) {
  console.log(JSON.stringify({ ok: false, step: 'args', message: '--url 에 https://www.wanted.co.kr/wd/<번호> 를 주세요' }))
  process.exit(1)
}
const url = `https://www.wanted.co.kr/wd/${id}`

// ego-browser 스크립트는 바깥 변수와 환경을 못 읽는다. 입력을 JSON으로 박아 넣는다
const input = JSON.stringify({ url, id })

const script = `
const IN = ${input};
const task = await taskSpace("jobvault 원티드 공고 " + Date.now());
const page = task.page("p1");
const done = async (obj) => { try { await task.finish({ keep: [] }); } catch {} console.log("@@RESULT@@" + JSON.stringify(obj)); };

let openError = null;
try {
  await page.goto(IN.url, { timeout: 40000, waitUntil: "domcontentloaded" });
  await page.waitForSelector("main h1", { timeout: 20000 });
} catch (e) {
  if (!String(e.message).includes("committed")) openError = e.message.slice(0, 200);
}
if (openError) { await done({ ok: false, step: "open-detail", message: "공고를 열지 못했습니다. 지워졌거나 주소가 틀렸을 수 있습니다: " + openError }); }
else {
  await page.waitForTimeout(1500);
  // 「상세 정보 더 보기」를 눌러야 우대사항, 혜택이 보인다. 단추가 없으면 이미 다 펼쳐진 것이다
  try { await page.click('loc=role:button[name*="상세 정보 더 보기"]', { label: "상세 정보 펼치기" }); await page.waitForTimeout(800); } catch {}

  const raw = await page.evaluate(() => {
    const main = document.querySelector("main") || document.body;
    let ld = null;
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try { const j = JSON.parse(s.textContent); if (j["@type"] === "JobPosting") ld = j; } catch {}
    }
    const h1 = main.querySelector("h1");
    // 제목 위 한 줄: 「회사∙지역∙경력∙고용 형태」
    const topLine = (h1?.parentElement?.innerText || "").split("\\n").map((s) => s.trim()).find((s) => s.includes("∙")) || "";
    const sections = {};
    for (const h of main.querySelectorAll("h3")) sections[h.innerText.trim()] = (h.nextElementSibling?.innerText || "").trim();
    const side = {};
    for (const h of main.querySelectorAll("h2")) {
      const name = h.innerText.trim();
      const body = (h.parentElement?.innerText || "").trim();
      side[name] = body.startsWith(name) ? body.slice(name.length).trim() : body;
    }
    const text = main.innerText;
    return {
      title: h1?.innerText.trim() || "",
      topLine,
      ld,
      sections,
      side,
      closed: /마감된 포지션|채용이 마감|모집이 마감|마감된 공고/.test(text),
      text: text.slice(0, 20000),
    };
  });

  if (!raw.title) { await done({ ok: false, step: "read-detail", message: "공고 제목을 찾지 못했습니다. 화면이 바뀌었을 수 있습니다" }); }
  else {
    const parts = raw.topLine.split("∙").map((s) => s.trim()).filter(Boolean);
    const ld = raw.ld || {};
    const org = ld.hiringOrganization || {};
    const addr = ld.jobLocation?.address || {};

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
    const EMP = { "정규직": "full-time", "FULL_TIME": "full-time", "계약직": "contract", "CONTRACTOR": "contract", "인턴": "intern", "INTERN": "intern", "파트타임": "part-time", "아르바이트": "part-time", "PART_TIME": "part-time", "프리랜서": "freelance" };
    const empRaw = String(ld.employmentType || parts.find((p) => /정규직|계약직|인턴|파트타임|아르바이트|프리랜서/.test(p)) || "");
    const empKey = Object.keys(EMP).find((k) => empRaw.includes(k));

    const toList = (t) => (t || "").split("\\n")
      .map((s) => s.trim())
      .filter((s) => s && !/^[⊙|]/.test(s) && !/^\\[.*\\]$/.test(s) && !/[:：]$/.test(s))
      .map((s) => s.replace(/^([•ㆍ·∙\\-\\*▪■□◦○●✔✓→>]|\\d+[.)])\\s*/, "").trim())
      .filter((s) => s.length > 1)
      .slice(0, 20);
    const sec = (name) => { const k = Object.keys(raw.sections).find((x) => x.replace(/\\s+/g, "").includes(name)); return k ? raw.sections[k] : ""; };
    const side = (name) => { const k = Object.keys(raw.side).find((x) => x.replace(/\\s+/g, "").includes(name)); return k ? raw.side[k] : ""; };

    const deadlineText = side("마감일");
    const dm = deadlineText.match(/(\\d{4})[.\\-/](\\d{1,2})[.\\-/](\\d{1,2})/);
    const deadline = dm
      ? { date: dm[1] + "-" + dm[2].padStart(2, "0") + "-" + dm[3].padStart(2, "0"), rolling: false }
      : { date: null, rolling: /상시/.test(deadlineText) };

    const stack = side("기술스택").split("\\n").map((s) => s.trim()).filter(Boolean);
    const sal = ld.baseSalary?.value || {};
    const salaryText = Number(sal.minValue) > 0 || Number(sal.maxValue) > 0 ? [sal.minValue, sal.maxValue].filter((v) => Number(v) > 0).join("-") + " " + (ld.baseSalary.currency || "") + "/" + (sal.unitText || "") : null;
    const remoteHints = raw.text.split("\\n").map((s) => s.trim()).filter((s) => /재택|원격|리모트|remote|하이브리드|hybrid/i.test(s) && !/하이브리드\\s*앱|hybrid app/i.test(s)).slice(0, 5);
    const hiringHints = raw.text.split("\\n").map((s) => s.trim()).filter((s) => s.length < 200 && /전형|채용\\s*절차|과제|코딩\\s*테스트|코테|알고리즘|라이브\\s*코딩|인적성|역량\\s*검사|면접|처우\\s*협의|최종\\s*합격/.test(s)).slice(0, 15);
    const expText = parts.find((p) => /신입|경력/.test(p)) || "";

    await done({
      ok: true,
      url: IN.url,
      postingId: IN.id,
      title: raw.title,
      company: org.name || parts[0] || "",
      employmentType: empKey ? EMP[empKey] : "unknown",
      employmentText: empRaw || null,
      experienceText: expText,
      experience: parseExp(expText),
      locationText: [addr.addressRegion, addr.addressLocality].filter(Boolean).join(" ") || parts[1] || "",
      address: addr.streetAddress || side("근무지역") || "",
      remoteHints,
      salaryText,
      stack,
      mainTasks: (sec("주요업무") || ld.description || "").slice(0, 2000),
      requirements: toList(sec("자격요건")),
      preferred: toList(sec("우대사항")),
      hiringText: sec("채용전형") || sec("전형") || side("채용전형") || "",
      hiringHints,
      deadline,
      datePosted: ld.datePosted || null,
      closed: raw.closed || !raw.ld,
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
