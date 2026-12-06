import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { siteIcon, companyIcon, publicHost } from '../src/server/icons.ts'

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

describe('회사 아이콘', () => {
  it('공개 도메인만 받는다', () => {
    expect(publicHost('toss.im')).toBe(true)
    expect(publicHost('www.daangn.com')).toBe(true)
    for (const h of ['localhost', '127.0.0.1', '10.0.0.1', 'nas.local', 'printer', 'intra.corp']) expect(publicHost(h)).toBe(false)
  })

  it('https 가 아니거나 포트가 붙은 홈페이지는 받으러 가지 않는다', async () => {
    const root = mkdtempSync(join(tmpdir(), 'jv-coicon-'))
    expect(await companyIcon(root, 'http://example.com')).toBeNull()
    expect(await companyIcon(root, 'https://example.com:8443/')).toBeNull()
    expect(await companyIcon(root, 'https://127.0.0.1/')).toBeNull()
    expect(await companyIcon(root, null)).toBeNull()
  })

  it('한 번 받아 둔 아이콘은 호스트 이름으로 다시 쓴다(네트워크 없이)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'jv-coicon-'))
    const dir = join(root, '.cache', 'icons', 'companies')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'example.com.png'), Buffer.from([1, 2, 3]))
    const got = await companyIcon(root, 'https://example.com/about')
    expect(got?.type).toBe('image/png')
    expect([...got!.body]).toEqual([1, 2, 3])
  })
})
