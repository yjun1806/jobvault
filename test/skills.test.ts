import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { listSkills, parseFrontmatter } from '../src/core/skills.ts'

const repo = process.cwd()
const dirs = readdirSync(join(repo, '.agents', 'skills'))

describe('스킬 앞머리', () => {
  it('모든 스킬 폴더에 SKILL.md가 있고, name이 폴더 이름과 같다', () => {
    for (const d of dirs) {
      const file = join(repo, '.agents', 'skills', d, 'SKILL.md')
      expect(existsSync(file), `${d}/SKILL.md`).toBe(true)
      const fm = parseFrontmatter(readFileSync(file, 'utf8'))
      expect(fm.name, d).toBe(d)
      expect(String(fm.description ?? '').length, `${d} description`).toBeGreaterThan(20)
    }
  })

  it('목록에 빠짐없이 잡히고, 종류와 이름 규칙을 지킨다', () => {
    const skills = listSkills(repo)
    expect(skills.map((s) => s.name).sort()).toEqual([...dirs].sort())
    for (const s of skills) {
      if (s.name.startsWith('source-')) expect(s.kind, s.name).toBe('source')
      if (s.name.startsWith('company-')) expect(s.kind, s.name).toBe('company')
      if (s.kind !== 'helper') expect(s.label.length, s.name).toBeGreaterThan(0)
    }
  })

  it('로그인이 필요한 스킬은 확인 스크립트와 사이트 주소가 있다', () => {
    for (const s of listSkills(repo).filter((x) => x.needs.includes('login'))) {
      expect(s.loginCheck, s.name).not.toBeNull()
      expect(existsSync(join(s.dir, s.loginCheck!)), `${s.name} ${s.loginCheck}`).toBe(true)
      expect(s.site, s.name).toMatch(/^https:\/\//)
    }
  })

  it('앞머리 파서는 하위 키와 배열을 읽는다', () => {
    const fm = parseFrontmatter('---\nname: a-b\njobvault:\n  kind: source\n  needs: [browser, login]\n---\n')
    expect(fm).toEqual({ name: 'a-b', jobvault: { kind: 'source', needs: ['browser', 'login'] } })
  })
})
