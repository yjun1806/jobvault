// examples/data 에 가상 데이터를 만든다. 회사와 사람은 모두 지어낸 것이다.
//   node scripts/seed-examples.ts
import { rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as ops from '../src/core/ops.ts'
import * as s from '../src/shared/schema/index.ts'
import { writeJsonAtomic, nowIso, today } from '../src/core/store.ts'
import { check } from '../src/core/check.ts'

const root = join(process.cwd(), 'examples', 'data')
rmSync(root, { recursive: true, force: true })
ops.initVault(root)

const agent = 'agent:claude-code'
const require_ = (rel: string) => readFileSync(join(root, rel + '.json'), 'utf8')
const user = 'user'
const t = nowIso()
const meta = (by: string) => ({ schemaVersion: 1 as const, createdAt: t, updatedAt: t, updatedBy: by })
const day = (offset: number) => {
  const d = new Date(Date.parse(today()) + offset * 86_400_000)
  return d.toISOString().slice(0, 10)
}

function single(path: string, schema: { parse: (v: unknown) => unknown }, value: unknown) {
  writeJsonAtomic(join(root, path), schema.parse(value))
}

single('profile/me.json', s.me, { ...meta(user), name: '이도윤', stage: 'experienced', years: 2, headline: '프론트엔드 개발 2년 차', skills: ['TypeScript', 'React', 'Next.js', 'CSS', 'Vue'] })
single('profile/career.json', s.career, {
  ...meta(user),
  education: [{ school: '한빛대학교', major: '컴퓨터공학', degree: '학사', period: { start: '2019-03', end: '2023-02' }, status: 'graduated' }],
  experiences: [
    { company: '모래상점', role: '프론트엔드 개발자', period: { start: '2024-12', end: null }, employment: 'full-time', summary: '주문 관리 화면 개발', achievements: ['주문 처리 단계를 5단계에서 3단계로 줄였다', '컴포넌트 40개를 정리하고 문서를 만들었다'], skills: ['React', 'TypeScript', 'Next.js'] },
    { company: '바다소프트', role: '웹 개발자', period: { start: '2023-07', end: '2024-11' }, employment: 'intern', summary: '예약 관리 도구 화면 개발과 유지보수', achievements: [], skills: ['Vue', 'JavaScript'] },
  ],
  projects: [{ name: '동네 도서관 좌석 예약 웹앱', period: { start: '2023-01', end: '2023-06' }, kind: 'personal', summary: '좌석 예약과 알림', achievements: ['월 사용자 300명'], skills: ['React'], url: null }],
  certifications: [],
})
single('profile/preferences.json', s.preferences, {
  ...meta(user),
  roles: ['프론트엔드 개발', '웹 개발'],
  experienceRange: { min: 0, max: 5, includeAny: true },
  skills: ['TypeScript', 'React', 'Next.js'],
  locations: ['서울', '경기 성남'],
  remote: 'prefer',
  employmentTypes: ['full-time'],
  salaryMin: null,
  avoid: [],
  commute: { from: '합정역', fromCoords: { lat: 37.5499338, lng: 126.9145408 }, maxMinutes: 70, mode: 'transit' },
})
single('settings.json', s.settings, { ...meta(user), defaultAgent: 'claude-code', browser: 'ego-lite', mapSite: 'naver', theme: 'system' })

const v = (value: 'good' | 'ok' | 'weak' | 'unknown', why: string, url?: string) => ({ value, why, sourceUrls: url ? [url] : [] })

ops.upsertCompany(root, {
  id: 'soop-medi', name: '숲메디', aliases: ['SoopMedi'], homepage: 'https://example.com/soop-medi', industry: ['헬스케어', 'B2B SaaS'],
  size: { employees: 48, asOf: today() }, funding: '시리즈 B', founded: 2019,
  address: { text: '서울 강남구 역삼로3길 11', coords: { lat: 37.4955, lng: 127.0312 } },
  summary: '동네 병원의 예약과 접수를 웹으로 옮기는 서비스를 만든다.',
  verdicts: { growth: v('good', '2025년 투자 유치, 고객 병원이 1년 새 두 배', 'https://example.com/news/1'), reputation: v('ok', '리뷰 11건, 최근 글에서 야근 언급', 'https://example.com/reviews'), benefits: v('unknown', '') },
  pros: ['동료가 친절하고 코드 리뷰가 꼼꼼하다'], cons: ['출시 직전에 야근이 몰린다'], askInInterview: ['프론트엔드 팀 규모와 코드 리뷰 방식'],
  commute: { minutes: 51, route: '도보 5분, 2호선 37분, 도보 8분', via: 'naver', mode: 'transit', from: '합정역', basis: '평일 오전 출발', measuredAt: today() },
  sources: [{ title: '회사 소개', url: 'https://example.com/soop-medi', accessedAt: today(), skill: 'company-public' }],
  researchedAt: t,
}, agent)

const job = (input: Record<string, unknown>) => ops.addJob(root, input, agent)
const fit = (score: number, reasons: string[], gaps: string[] = []) => ({ score, reasons, gaps, scoredAt: t })

job({ title: '프론트엔드 개발자 (React)', companyId: 'noeul-labs', companyName: '노을랩스', source: { skill: 'source-wanted', site: '원티드', url: 'https://example.com/wanted/wd/100001', postingId: '100001' }, employmentType: 'full-time', experience: { min: 1, max: 4, any: false, newGradOk: false }, location: { text: '서울 성동구', coords: null }, remote: 'hybrid', stack: ['React', 'TypeScript', 'Next.js'], summary: '커머스 운영 도구의 화면 개발', requirements: ['React 실무 1년 이상'], preferred: ['디자인 시스템 경험'], deadline: { date: null, rolling: true }, fit: fit(92, ['React, TypeScript, Next.js가 내 기술과 겹친다', '경력 조건 1~4년에 맞는다']) })
job({ title: '프론트엔드 개발자', companyId: 'noeul-labs', source: { skill: 'source-groupby', site: '그룹바이', url: 'https://example.com/groupby/positions/555', postingId: '555' } })
job({ title: '웹 개발자 (TypeScript)', companyId: 'soop-medi', source: { skill: 'source-groupby', site: '그룹바이', url: 'https://example.com/groupby/positions/777', postingId: '777' }, employmentType: 'full-time', experience: { min: 2, max: null, any: false, newGradOk: false }, location: { text: '서울 강남구', coords: null }, remote: 'hybrid', stack: ['TypeScript', 'React', 'Next.js', 'Node.js'], summary: '병원 예약 웹과 운영 도구 개발', deadline: { date: day(4), rolling: false }, fit: fit(87, ['TypeScript, React, Next.js가 겹친다', '경력 2년 이상 조건에 맞는다', '출퇴근 51분, 한도 안'], ['의료 도메인 우대인데 경험이 없다']) })
job({ title: 'Product Engineer', companyId: 'saebyeok-edu', companyName: '새벽에듀', source: { skill: 'source-career-pages', site: '채용 페이지', url: 'https://example.com/saebyeok/careers/12' }, employmentType: 'full-time', experience: { min: null, max: null, any: true, newGradOk: true }, location: { text: '원격 근무', coords: null }, remote: 'remote', stack: ['React', 'Node.js'], deadline: { date: day(26), rolling: false }, fit: fit(81, ['완전 원격', '경력 무관']) })
job({ title: '신입 프론트엔드 개발자', companyId: 'ongyeol-commerce', companyName: '온결커머스', source: { skill: 'source-saramin', site: '사람인', url: 'https://example.com/saramin/rec/9' }, experience: { min: 0, max: 0, any: false, newGradOk: true }, location: { text: '서울 마포구', coords: null }, deadline: { date: day(10), rolling: false }, fit: fit(74, ['마포구, 출퇴근 12분'], ['신입 공고라 경력을 살리기 어렵다']) })
job({ title: '프론트엔드 엔지니어', companyId: 'haneul-logistics', companyName: '하늘물류', source: { skill: 'source-saramin', site: '사람인', url: 'https://example.com/saramin/rec/10' }, experience: { min: 3, max: 7, any: false, newGradOk: false }, location: { text: '경기 성남시', coords: null }, fit: fit(68, ['React 경험을 원한다'], ['경력 3년 이상인데 나는 2년']) })
const dup = job({ title: 'Frontend Engineer', companyId: 'haneul-logistics', source: { skill: 'source-wanted', site: '원티드', url: 'https://example.com/wanted/wd/100777' }, experience: { min: 3, max: 7, any: false, newGradOk: false } })
job({ title: '풀스택 개발자 (Java, Vue)', companyId: 'haean-system', companyName: '해안시스템', source: { skill: 'source-wanted', site: '원티드', url: 'https://example.com/wanted/wd/100900' }, experience: { min: 5, max: null, any: false, newGradOk: false }, fit: fit(38, ['Vue 경험이 있다'], ['Java 필수인데 경험이 없다', '경력 5년 이상']) })

ops.setJob(root, 'J-0002', { triage: 'interested', note: '포트폴리오에 예약 화면 개선 사례 넣기. 마감 전 주말에 지원.' }, user)
ops.setJob(root, 'J-0007', { triage: 'skipped' }, user)

// 지원
mkdirSync(join(root, 'resumes', 'CV-0001'), { recursive: true })
writeFileSync(join(root, 'resumes', 'CV-0001', 'resume.pdf'), '%PDF-1.4 example\n')
single('resumes/CV-0001/resume.json', s.resume, { ...meta(user), id: 'CV-0001', label: '기본 이력서', date: day(-6), isSource: true, file: 'resume.pdf', note: '' })
mkdirSync(join(root, 'resumes', 'CV-0002'), { recursive: true })
writeFileSync(join(root, 'resumes', 'CV-0002', 'resume.pdf'), '%PDF-1.4 example\n')
single('resumes/CV-0002/resume.json', s.resume, { ...meta(user), id: 'CV-0002', label: '프론트엔드 맞춤 v2', date: day(-18), isSource: false, file: 'resume.pdf', note: '프론트엔드 공고용' })

const app1 = ops.addApplication(root, { companyId: 'noeul-labs', title: '프론트엔드 개발자 (React)', jobId: 'J-0001' }, user)
mkdirSync(join(root, 'applications', app1.id), { recursive: true })
writeFileSync(join(root, 'applications', app1.id, 'resume.pdf'), '%PDF-1.4 example\n')
ops.setApplication(root, app1.id, {
  stage: 'assignment', stageNote: '과제', appliedAt: day(-10), channel: '원티드',
  documents: [{ kind: 'resume', label: '프론트엔드 맞춤 v2', resumeId: 'CV-0002', file: 'resume.pdf', submittedAt: day(-10) }],
  events: [{ at: t, title: '과제 안내', note: 'React 화면 구현, 48시간', tone: 'info' }],
  next: { what: '과제 제출', due: day(5) },
}, user)

const app2 = ops.addApplication(root, { companyId: 'ongyeol-commerce', title: '신입 프론트엔드 개발자', jobId: 'J-0004' }, user)
ops.setApplication(root, app2.id, { stage: 'applied', appliedAt: day(-12), channel: '사람인' }, user)

const app3 = ops.addApplication(root, { companyId: 'haean-system', title: '웹 개발자' }, user)
ops.setApplication(root, app3.id, {
  stage: 'closed', appliedAt: day(-20),
  result: { outcome: 'rejected', at: day(-5), stageReached: 'screening', reason: 'Java 필수 조건', offer: null },
  retro: { worked: [], improve: ['필수 기술을 먼저 확인한다'], lessons: ['필수 기술이 하나라도 없으면 적합도를 크게 깎는다'] },
}, user)

// 지도에 찍을 좌표와 출퇴근(가상 회사, 실제 지역)
const place = (id: string, text: string, lat: number, lng: number, minutes: number, route: string) =>
  ops.upsertCompany(root, { id, name: (JSON.parse(require_('companies/' + id)) as { name: string }).name, address: { text, coords: { lat, lng } }, commute: { minutes, route, via: 'naver', mode: 'transit', from: '합정역', basis: '평일 오전 출발', measuredAt: today() } }, agent)
place('noeul-labs', '서울 성동구 성수이로 113', 37.5446, 127.0557, 32, '2호선 25분, 도보 7분')
place('ongyeol-commerce', '서울 마포구 양화로 45', 37.5520, 126.9190, 12, '6호선 5분, 도보 7분')
place('haneul-logistics', '경기 성남시 분당구 판교역로 235', 37.4021, 127.1086, 63, '6호선 12분, 직행좌석버스 32분, 도보 10분')
place('haean-system', '서울 구로구 디지털로 300', 37.4846, 126.8970, 34, '2호선 25분, 도보 9분')
ops.upsertCompany(root, { id: 'saebyeok-edu', name: '새벽에듀', address: { text: null, coords: null } }, agent)

ops.addWatch(root, { name: '새벽에듀', careersUrl: 'https://example.com/saebyeok/careers', companyId: 'saebyeok-edu' }, user)

const result = check(root)
const errors = result.issues.filter((i) => i.level === 'error')
console.log(`examples/data: 공고 중복 후보 ${dup.action}, 검사 오류 ${errors.length}개, 경고 ${result.issues.length - errors.length}개`)
if (errors.length > 0) {
  console.error(errors)
  process.exit(1)
}
