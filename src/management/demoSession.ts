import { api } from '../api/client'
import { loadPages } from '../api/page'
import { scheduleRepository } from '../schedule/repository'
import { createEvents } from './events'
import { allRecords, saveRecord } from './repository'
import { getSelections, saveSelection, sessionDefaults, sessionPayload } from './sessions'
import type { Schema } from './types'

export const profiles = {
  S: { label: 'Быстрый старт', events: 30, groups: 2, weeks: 3 },
  M: { label: 'Сессия факультета', events: 150, groups: 6, weeks: 3 },
  L: { label: 'Большой поток', events: 500, groups: 10, weeks: 3 },
  TIGHT: { label: 'Плотная занятость', events: 150, groups: 6, weeks: 2 },
} satisfies Record<Schema['UniversityDemoDataset'], unknown>

export type Demo = Schema['UniversityDemoDataRequest']

export function demoKey({ dataset, seed }: Demo) {
  return `demo-${dataset.toLowerCase()}-${seed}`
}

export async function demoPlan(demo: Demo) {
  const key = demoKey(demo)
  const [accounts, groups, rooms, teaching, supervision, types] = await Promise.all([
    loadPages(page => api('get', '/api/admin/accounts', { query: { page, size: 100, search: key, role: 'TEACHER' } })),
    allRecords('groups'), allRecords('rooms'), allRecords('teachings'),
    allRecords('supervisions'), allRecords('event-types'),
  ])
  const belongs = (row: { externalId: string | null }) => row.externalId?.startsWith(key + '-')
  const studyGroupIds = groups.filter(belongs).map(group => group.id)
  const roomIds = rooms.filter(belongs).map(room => room.id)
  const teacherIds = accounts.filter(belongs).map(account => account.id)
  const students = new Set(groups.filter(belongs).flatMap(group => group.studentIds))
  const studentIds = supervision.filter(link => students.has(link.studentId)).map(link => link.studentId)
  const courses = teaching.filter(link => studyGroupIds.includes(link.groupId))
  const templates = ['Консультация по дисциплине', 'Экзамен по дисциплине', 'Предзащита', 'Защита']
    .map(name => types.find(type => type.name === name && type.active)?.id)
  const profile = profiles[demo.dataset]
  if (studyGroupIds.length !== profile.groups || !roomIds.length || !teacherIds.length ||
      2 * (courses.length + studentIds.length) !== profile.events || templates.some(id => !id)) {
    throw new Error('Проверьте состав набора и активные шаблоны консультации, экзамена, предзащиты и защиты.')
  }
  return { demo, studyGroupIds, roomIds, teacherIds, studentIds, courses, templates: templates as number[] }
}

export type DemoPlan = Awaited<ReturnType<typeof demoPlan>>

export async function prepareDemo(plan: DemoPlan, progress: (text: string) => void) {
  const { demo, studyGroupIds, roomIds, teacherIds, studentIds, courses, templates } = plan
  const now = Date.now()
  const date = (days: number) => new Date(now + days * 86400000).toISOString().slice(0, 10)
  // The generator places class timetable entries from 14 June 2027.
  const firstDay = date(3) < '2027-06-14' ? '2027-06-14' : date(3)
  const lastDay = new Date(Date.parse(firstDay) + (profiles[demo.dataset].weeks * 7 - 1) * 86400000).toISOString().slice(0, 10)
  const session = await saveRecord('sessions', sessionPayload({
    ...sessionDefaults(), name: `Демо ${demo.dataset} · ${demo.seed}`, firstDay, lastDay,
    workingDayEnd: '19:00', collectionStartsAt: date(-1) + 'T00:00', collectionEndsAt: date(1) + 'T00:00',
  }))
  const id = session.id
  const selection = await getSelections(id)
  const participants = await saveSelection(id, 'participants', { ...selection.participants, studyGroupIds })
  const rooms = await saveSelection(id, 'rooms', { ...selection.rooms, roomIds, sessionVersion: participants.sessionVersion })
  const commission = await saveSelection(id, 'commission', {
    ...selection.commission, sessionVersion: rooms.sessionVersion,
    candidates: teacherIds.map(accountId => ({ accountId, canChair: true })),
  })
  let version = commission.sessionVersion
  let count = 0
  for (const [index, eventTypeId] of templates.entries()) {
    const batches = index < 2
      ? courses.map(({ groupId, disciplineId }) => ({ studyGroupIds: [groupId], disciplineId, studentIds: [] }))
      : [{ studyGroupIds: [], studentIds }]
    for (const batch of batches) {
      progress(`Создаём события · ${count} из ${profiles[demo.dataset].events}`)
      const result = await createEvents(id, { ...batch, eventTypeId, expectedVersion: version })
      if (result.issues.length) throw new Error(result.issues[0].message)
      version = result.sessionVersion
      count += result.events.length
    }
  }
  progress('Проверяем данные и запускаем расчёт')
  const { session: current, rules } = await scheduleRepository.getSession(id)
  const check = await scheduleRepository.precheck(id, current.inputVersion)
  await scheduleRepository.startJob(id, {
    algorithm: demo.dataset === 'L' ? 'GREEDY' : 'TIMEFOLD',
    timeLimitSeconds: demo.dataset === 'L' ? rules.timeLimitSeconds : 10,
    seed: rules.seed,
    expectedInputVersion: check.inputVersion,
  })
  return id
}
