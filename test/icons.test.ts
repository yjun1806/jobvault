import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { siteIcon } from '../src/server/icons.ts'

describe('사이트 아이콘', () => {
  it('스킬 폴더에 든 icon 파일을 사이트에 묻지 않고 쓴다', async () => {
    const root = mkdtempSync(join(tmpdir(), 'jv-icon-'))
    mkdirSync(join(root, '.agents', 'skills', 'source-x'), { recursive: true })
    writeFileSync(join(root, '.agents', 'skills', 'source-x', 'icon.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    // 닿을 수 없는 주소: 네트워크로 갔다면 null이 된다
    const got = await siteIcon(root, 'source-x', 'https://invalid.invalid/')
    expect(got?.type).toBe('image/png')
    expect(got?.body.length).toBe(4)
    expect(existsSync(join(root, '.cache'))).toBe(false)
  })

  it('저장소의 사이트 스킬은 모두 아이콘 파일을 갖고 있다', () => {
    const skills = join(process.cwd(), '.agents', 'skills')
    const sites = readdirSync(skills).filter((n) => /^(source|company)-/.test(n) && !['source-career-pages', 'company-public'].includes(n))
    const missing = sites.filter((n) => !readdirSync(join(skills, n)).some((f) => /^icon\.(png|ico|jpg|webp)$/.test(f)))
    expect(missing).toEqual([])
  })
})
