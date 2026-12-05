// 조사 사이트 아이콘. 서버가 처음 한 번 사이트에서 받아 둔 파비콘을 보이고, 없으면 첫 글자를 보인다
import { useEffect, useState } from 'react'
import { api, type SkillInfo } from '../lib/api.ts'

let skillsOnce: Promise<SkillInfo[]> | null = null
function useSkillList(): SkillInfo[] {
  const [list, setList] = useState<SkillInfo[]>([])
  useEffect(() => {
    let alive = true
    skillsOnce ??= api.skills().catch(() => [])
    void skillsOnce.then((s) => { if (alive) setList(s) })
    return () => { alive = false }
  }, [])
  return list
}

export function SiteLogo({ skill, label }: { skill: Pick<SkillInfo, 'name' | 'icon'> | null; label: string }) {
  const [broken, setBroken] = useState(false)
  if (!skill?.icon || broken) return <span className="app-src__logo" aria-hidden>{label.slice(0, 1)}</span>
  return (
    <span className="app-src__logo app-src__logo--img" aria-hidden>
      <img src={`/api/skills/${skill.name}/icon`} alt="" width={20} height={20} onError={() => setBroken(true)} />
    </span>
  )
}

// 공고의 출처 표시(원티드, 사람인 …). 출처 이름이 스킬 이름표와 같으면 아이콘을 붙인다
export function SourceTag({ site }: { site: string }) {
  const skill = useSkillList().find((s) => s.label === site && s.icon) ?? null
  const [broken, setBroken] = useState(false)
  return (
    <span className="ui-tag app-srctag">
      {skill && !broken ? <img src={`/api/skills/${skill.name}/icon`} alt="" width={14} height={14} onError={() => setBroken(true)} /> : null}
      {site}
    </span>
  )
}
