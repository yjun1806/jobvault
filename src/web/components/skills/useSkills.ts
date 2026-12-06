// 설치된 스킬 목록을 한 번 읽는다
import { useEffect, useState } from 'react'
import { api, type SkillInfo } from '../../lib/api.ts'

export function useSkills() {
  const [skills, setSkills] = useState<SkillInfo[] | null>(null)
  useEffect(() => {
    let alive = true
    void api.skills().then((s) => alive && setSkills(s))
    return () => { alive = false }
  }, [])
  return skills
}
