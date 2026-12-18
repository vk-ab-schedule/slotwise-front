import { Alert, Box, Button, Chip, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material'
import LockOutlined from '@mui/icons-material/LockOutlined'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { errorMessage, hasStatus } from '../api/errors'
import { isMockMode } from '../api/mode'
import { localDate } from '../availability/time'
import { ErrorNotice, useLoad } from '../management/components'
import { allRecords } from '../management/repository'
import { personName } from '../management/types'
import { isScheduled } from './calendarLayout'
import { EventDetails } from './EventDetails'
import { AssignmentDialog } from './AssignmentDialog'
import { PublishDialog } from './PublishDialog'
import { ScheduleCalendar } from './ScheduleCalendar'
import { ScheduleMetrics } from './ScheduleMetrics'
import { UnlockAssignmentDialog } from './UnlockAssignmentDialog'
import { VariantComparison } from './VariantComparison'
import { listAssignmentCandidates, previewAssignmentPlacement } from './repository'
import { alternativePlacements, candidateStartsByDay, dropStart } from './placementCandidates'
import { algorithmLabels, variantLabels, type Assignment, type AssignmentCandidate, type AssignmentUpdate, type Session, type Variant } from './model'

const teachers = (assignment: Assignment) => [
  ...assignment.participants.filter(person => person.role !== 'STUDENT'),
  ...assignment.commissionMembers,
]

export function VariantView({ variant, session, publishedId, markedEvents, refreshing, onPublished, onAssignmentSaved, onReload }: {
  variant: Variant; session: Session; publishedId?: number; markedEvents: ReadonlySet<number>; refreshing: boolean
  onPublished: (published: Variant) => void; onAssignmentSaved: (result: AssignmentUpdate) => void; onReload: () => void
}) {
  const [room, setRoom] = useState('all')
  const [teacher, setTeacher] = useState('all')
  const [selectedId, setSelectedId] = useState<number>()
  const [editing, setEditing] = useState<{
    assignment: Assignment; variant: Variant; placement?: AssignmentCandidate; initialPreview?: AssignmentUpdate; lock?: boolean
  }>()
  const [showDetails, setShowDetails] = useState(false)
  const [targetRoom, setTargetRoom] = useState<number>()
  const [staleVersion, setStaleVersion] = useState<number>()
  const [publishing, setPublishing] = useState(false)
  const [message, setMessage] = useState('')
  const [dropError, setDropError] = useState('')
  const [checkingDrop, setCheckingDrop] = useState(false)
  const selected = variant.assignments.find(item => item.eventId === selectedId) ?? null
  const canEdit = !isMockMode() && variant.status === 'DRAFT'
  const stale = staleVersion === variant.version
  const canChange = canEdit && !refreshing && !stale
  const canMutate = canChange && !checkingDrop
  const candidateEventId = canChange && selected && !selected.locked ? selected.eventId : undefined
  const options = useCandidateOptions(variant.id, variant.version, candidateEventId)
  const loadRoomCatalog = useCallback(() => canEdit ? allRecords('rooms') : Promise.resolve([]), [canEdit])
  const roomCatalog = useLoad(loadRoomCatalog)
  const rooms = new Map(variant.assignments.flatMap(event => event.room ? [[event.room.id, event.room.name] as const] : []))
  const candidates = useMemo(() => selected && options.candidates ? alternativePlacements(options.candidates, selected) : [], [options.candidates, selected])
  const candidateRooms = [...new Set(candidates.map(candidate => candidate.roomId))]
  const preferredRoom = targetRoom ?? selected?.room?.id
  const roomId = preferredRoom !== undefined && candidateRooms.includes(preferredRoom) ? preferredRoom : candidateRooms[0]
  const roomLabel = (id: number) => {
    const resource = roomCatalog.data?.find(room => room.id === id)
    return resource ? [resource.building, resource.name].filter(Boolean).join(' · ') : rooms.get(id) ?? `Ресурс №${id}`
  }
  const people = new Map(variant.assignments.flatMap(event => teachers(event).map(person => [person.accountId, personName(person)] as const)))
  const visible = variant.assignments.filter(event =>
    (room === 'all' || event.room?.id === Number(room)) && (teacher === 'all' || teachers(event).some(person => person.accountId === Number(teacher))))
  const unassigned = variant.assignments.filter(event => event.status === 'UNASSIGNED')
  const zone = session.timeZone
  const startsByDay = useMemo(() => candidateStartsByDay(candidates, roomId, zone), [candidates, roomId, zone])
  const bounds = { firstDay: localDate(session.startsAt, zone), lastDay: localDate(session.endsAt, zone) }
  for (const event of variant.assignments.filter(isScheduled)) {
    const first = localDate(event.startsAt, zone)
    const last = localDate(new Date(Date.parse(event.endsAt) - 1).toISOString(), zone)
    if (first < bounds.firstDay) bounds.firstDay = first
    if (last > bounds.lastDay) bounds.lastDay = last
  }

  function selectEvent(event: Assignment) {
    if (checkingDrop) return
    setDropError('')
    if (event.eventId !== selectedId) setTargetRoom(undefined)
    setSelectedId(event.eventId)
    setShowDetails(!canEdit)
  }

  function reload() {
    setDropError('')
    setEditing(undefined)
    setSelectedId(undefined)
    setShowDetails(false)
    setStaleVersion(undefined)
    onReload()
  }

  async function checkDrop(day: string, minute: number) {
    if (!canMutate || !selected || !isScheduled(selected) || selected.locked || !selected.room) return
    setDropError('')
    if ((startsByDay.get(day)?.get(minute)?.length ?? 0) > 1) {
      setDropError('Это местное время повторяется. Используйте зелёную отметку с нужным смещением.')
      return
    }
    const startsAt = dropStart(day, minute, zone)
    if (!startsAt) {
      setDropError('Этого местного времени нет в часовом поясе сессии из-за перевода часов.')
      return
    }
    const placement = { startsAt, roomId: roomId ?? selected.room.id }
    if (Date.parse(selected.startsAt) === Date.parse(startsAt) && selected.room.id === placement.roomId) return

    setCheckingDrop(true)
    try {
      const initialPreview = await previewAssignmentPlacement(variant.id, variant.version, selected, placement)
      setEditing({ assignment: selected, variant, placement, initialPreview })
    } catch (cause) {
      if (hasStatus(cause, 409)) setStaleVersion(variant.version)
      setDropError(`Не удалось перенести событие.\n${errorMessage(cause)}`)
    } finally {
      setCheckingDrop(false)
    }
  }

  const assignmentActions = editing && {
    onClose: () => setEditing(undefined),
    onReload: reload,
    onStale: () => setStaleVersion(editing.variant.version),
    onSaved: (result: AssignmentUpdate) => {
      setEditing(undefined)
      if (room !== 'all' && result.assignment.room?.id !== Number(room)) setRoom('all')
      setMessage(result.assignment.locked ? 'Назначение сохранено и зафиксировано.' : editing.assignment.locked ? 'Фиксация снята.' : 'Назначение сохранено.')
      onAssignmentSaved(result)
    },
  }

  return <Stack gap={2}>
    <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} justifyContent="space-between" gap={1.5}>
      <Box>
        <Typography variant="h5" component="h2">{variant.status === 'DRAFT' ? 'Черновик расписания' : 'Вариант расписания'}</Typography>
        <Typography variant="body2" color="text.secondary">Вариант {variant.id} · входные данные v{variant.inputVersion} · {algorithmLabels[variant.algorithm]} · {session.timeZone}</Typography>
      </Box>
      {canEdit && <Button variant="contained" disabled={!canMutate} onClick={() => setPublishing(true)}>Опубликовать</Button>}
    </Stack>
    {message && <Alert severity="success" onClose={() => setMessage('')}>{message}</Alert>}
    {variant.staleData && <Alert severity="warning">Входные данные изменились с версии {variant.inputVersion} до {variant.currentInputVersion}. Запустите новый расчёт для актуального результата.</Alert>}
    {variant.incompleteData && <Alert severity="warning">Вариант рассчитан на неполных данных.{variant.nonRespondentIds.length > 0 && ` Без ответа: ${variant.nonRespondentIds.length}.`}</Alert>}
    {stale && !dropError && <Alert severity="warning" action={<Button color="inherit" onClick={reload}>Обновить вариант</Button>}>
      Черновик изменился. Обновите вариант перед новой правкой.
    </Alert>}
    <ScheduleMetrics variant={variant} />
    {canEdit && publishedId !== undefined && <VariantComparison key={publishedId} variant={variant} base={publishedId} zone={zone} />}
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 255px' }, gap: 2, alignItems: 'start' }}>
      <Stack gap={1.5} sx={{ minWidth: 0 }}>
        {canEdit && selected && <Paper sx={{ p: 1.5 }}>
          <Stack gap={1}>
            <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
              <Typography component="h3" variant="subtitle1">{selected.title}</Typography>
              {selected.locked && <Chip size="small" icon={<LockOutlined />} label="Зафиксировано" />}
            </Stack>
            <Stack direction="row" flexWrap="wrap" gap={1}>
              <Button disabled={checkingDrop} onClick={() => setShowDetails(true)}>{selected.status === 'UNASSIGNED' ? 'Почему?' : 'Детали'}</Button>
              <Button disabled={!canMutate} onClick={() => setEditing({ assignment: selected, variant })}>Изменить назначение</Button>
              {isScheduled(selected) && <Button disabled={!canMutate}
                onClick={() => setEditing({ assignment: selected, variant, lock: !selected.locked })}>
                {selected.locked ? 'Снять фиксацию' : 'Зафиксировать'}
              </Button>}
              <Button disabled={checkingDrop} onClick={() => { setSelectedId(undefined); setDropError('') }}>Снять выбор</Button>
            </Stack>
            {options.loading && <Typography role="status" variant="body2">Загружаем допустимые места…</Typography>}
            <ErrorNotice error={options.error} retry={options.reload} />
            {options.candidates && candidates.length === 0 && <Alert severity="info">Для события нет других допустимых мест.</Alert>}
            {roomId !== undefined && <>
              <TextField select label="Куда перенести" value={roomId} onChange={event => setTargetRoom(Number(event.target.value))}
                disabled={checkingDrop} sx={{ alignSelf: 'flex-start', minWidth: 180 }}>
                {candidateRooms.map(id => <MenuItem key={id} value={id}>{roomLabel(id)}</MenuItem>)}
              </TextField>
              <Typography variant="body2" color="text.secondary">
                {isScheduled(selected) ? 'Перетащите событие на подсвеченное время или нажмите на него.' : 'Нажмите на подсвеченное время, чтобы заполнить форму.'}
              </Typography>
            </>}
            {checkingDrop && <Typography role="status" variant="body2">Проверяем перенос…</Typography>}
            {dropError && <Alert severity="error" sx={{ whiteSpace: 'pre-line' }} onClose={() => setDropError('')}>
              {dropError}
              {stale && <Button color="inherit" onClick={reload}>Обновить вариант</Button>}
            </Alert>}
          </Stack>
        </Paper>}
        <ScheduleCalendar session={session} events={visible} bounds={bounds} onOpen={selectEvent}
          markedEvents={variant.status !== 'SUPERSEDED' ? markedEvents : undefined}
          selectedId={canEdit ? selectedId : undefined} onDragStart={canMutate ? event => {
            if (event.eventId !== selectedId) selectEvent(event)
          } : undefined}
          onDropAt={canMutate ? checkDrop : undefined}
          placement={selected && roomId !== undefined ? {
            eventId: selected.eventId, roomLabel: roomLabel(roomId), startsByDay,
            onChoose: placement => {
              if (!canMutate) return
              setDropError('')
              setEditing({ assignment: selected, variant, placement })
            },
          } : undefined} />
      </Stack>
      <Paper component="aside" sx={{ p: 2 }}>
        <Stack gap={1.5}>
          <Typography variant="h6" component="h3">Проверка результата</Typography>
          <Chip size="small" color={variant.status === 'PUBLISHED' ? 'success' : 'primary'} variant="outlined" label={variantLabels[variant.status]} sx={{ alignSelf: 'flex-start' }} />
          <TextField select label="Аудитория" value={room} onChange={event => setRoom(event.target.value)}>
            <MenuItem value="all">Все аудитории</MenuItem>
            {[...rooms].map(([id, name]) => <MenuItem key={id} value={String(id)}>{name}</MenuItem>)}
          </TextField>
          <TextField select label="Преподаватель" value={teacher} onChange={event => setTeacher(event.target.value)}>
            <MenuItem value="all">Все преподаватели</MenuItem>
            {[...people].map(([id, name]) => <MenuItem key={id} value={String(id)}>{name}</MenuItem>)}
          </TextField>
          <Typography variant="subtitle2" color={unassigned.length ? 'warning.main' : 'text.secondary'}>Неназначенные события: {unassigned.length}</Typography>
          {!!unassigned.length && <Stack sx={{ maxHeight: 260, overflowY: 'auto' }}>
            {unassigned.map(event => <Stack key={event.eventId} direction="row" gap={0.5} alignItems="center">
              <Button onClick={() => selectEvent(event)} sx={{ flex: 1, justifyContent: 'flex-start', textAlign: 'left', overflowWrap: 'anywhere' }}>{event.title}</Button>
              {canEdit && <Button size="small" disabled={checkingDrop} aria-label={`Почему не назначено: ${event.title}`}
                onClick={() => { selectEvent(event); setShowDetails(true) }}>Почему?</Button>}
            </Stack>)}
          </Stack>}
        </Stack>
      </Paper>
    </Box>
    <EventDetails event={showDetails && !editing ? selected : null} zone={session.timeZone}
      onClose={() => setShowDetails(false)}
      onEdit={canChange && selected ? () => { setShowDetails(false); setEditing({ assignment: selected, variant }) } : undefined} />
    {editing && assignmentActions && (editing.lock === false
      ? <UnlockAssignmentDialog variant={editing.variant} assignment={editing.assignment} {...assignmentActions} />
      : <AssignmentDialog {...editing} session={session} {...assignmentActions} />)}
    {canEdit && publishing && <PublishDialog variant={variant} onClose={() => setPublishing(false)}
      onReload={() => { setPublishing(false); onReload() }}
      onPublished={published => { setPublishing(false); setMessage('Расписание опубликовано.'); onPublished(published) }}
    />}
  </Stack>
}

function useCandidateOptions(variantId: number, version: number, eventId: number | undefined) {
  const [attempt, setAttempt] = useState(0)
  const key = eventId === undefined ? undefined : `${variantId}:${version}:${eventId}:${attempt}`
  const [result, setResult] = useState<{ key: string; candidates?: AssignmentCandidate[]; error: string }>()
  useEffect(() => {
    if (!key || eventId === undefined) return
    let active = true
    void listAssignmentCandidates(variantId, eventId).then(
      candidates => { if (active) setResult({ key, candidates, error: '' }) },
      cause => { if (active) setResult({ key, error: errorMessage(cause) }) },
    )
    return () => { active = false }
  }, [eventId, key, variantId])
  const current = key === result?.key ? result : undefined
  return { candidates: current?.candidates, error: current?.error ?? '', loading: !!key && !current, reload: () => setAttempt(value => value + 1) }
}
