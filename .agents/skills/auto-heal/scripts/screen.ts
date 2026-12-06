// 오토힐링의 「화면 확인」: 고장 난 스크립트가 읽던 화면을 열어 지금 구조를 본다(읽기 전용, ego lite).
// 열 수 있는 곳은 최근 14일 실패 기록(.cache/heal/failures.jsonl)에 나온 스킬의 사이트(SKILL.md 의 site)와, 실패한 입력 주소 가운데 그 사이트와 같은 도메인인 곳뿐이다.
//   node .agents/skills/auto-heal/scripts/screen.ts --url <주소> [--selector "<CSS>"] [--max-chars 20000]
// 결과(표준 출력 한 줄 JSON): {"ok":true,"url":"…","title":"…","text":"…","links":[…],"snapshot":"<접근성 트리>","selected":{"count":3,"html":["<div …>"]}}
//   --selector 를 주면 맞는 요소 수와 앞의 세 개의 HTML(각 2000자까지)을 함께 낸다
//   실패: {"ok":false,"status":"login_required"|"blocked"|"failed","message":"…"}
// 누르기, 입력을 하지 않는다. 사이트가 공개로 보여 주는 화면만 본다
import { readFailures } from '../../../../src/core/heal.ts'
import { listSkills } from '../../../../src/core/skills.ts'
import { healAllowedHosts, runReader } from '../../../../src/shared/webRead.ts'

const ROOT = process.cwd()

export function healHosts(repoRoot: string): string[] {
  // 스킬의 사이트는 원본 SKILL.md 기준이다(고친 판의 SKILL.md 는 승인 전이면 믿지 않는다)
  const sites = new Map(listSkills(repoRoot).filter((s) => !s.local).map((s) => [s.name, s.site]))
  return healAllowedHosts(readFailures(repoRoot, { sinceDays: 14 }), (skill) => sites.get(skill) ?? null)
}

if (import.meta.main) {
  const argv = process.argv.slice(2)
  runReader('오토힐링 화면 확인', { hosts: healHosts(ROOT) }, argv.includes('--snapshot') ? argv : [...argv, '--snapshot'])
}
