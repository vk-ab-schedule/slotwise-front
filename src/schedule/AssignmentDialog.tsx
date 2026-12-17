import { Alert, Box, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, Typography } from '@mui/material'
import { useCallback, useState } from 'react'
import { errorMessage, hasStatus } from '../api/errors'
import { localDateTime, parseLocalDateTime } from '../availability/time'
import { ErrorNotice, FormFields, useLoad, type Field } from '../management/components'
import { allRecords } from '../management/repository'
import { getSelections } from '../management/sessions'
import { personName, type Schema } from '../management/types'
import { publicPeople } from '../management/university'
import type { Assignment, AssignmentCandidate, AssignmentUpdate, Session, Variant } from './model'
import { getAssignmentEvent, updateAssignment } from './repository'

async function loadResources(sessionId: number, eventId: number | undefined) {
  const [selection, rooms, people, event] = await Promise.all([
    getSelections(sessionId), allRecords('rooms'), publicPeople(),
    eventId === undefined ? undefined : getAssignmentEvent(sessionId, eventId),
  ])
  return {
    rooms: rooms.filter(room => selection.rooms.roomIds.includes(room.id)),
    candidates: selection.commission.candidates,
    people,
    event,
  }
}

export function AssignmentDialog({ variant, assignment, session, placement, initialPreview, lock, onClose, onSaved, onStale, onReload }: {
  variant: Variant; assignment: Assignment; session: Session
  placement?: AssignmentCandidate; initialPreview?: AssignmentUpdate; lock?: boolean
  onClose: () => void; onSaved: (result: AssignmentUpdate) => void; onStale: () => void; onReload: () => void
}) {
  const eventId = placement && assignment.commissionMembers.length === 0 ? assignment.eventId : undefined
  const load = useCallback(() => loadResources(session.id, eventId), [session.id, eventId])
  const resources = useLoad(load)
  const initialInstant = placement?.startsAt ?? assignment.startsAt
  const initialStart = initialInstant ? localDateTime(initialInstant, session.timeZone) : ''
  const [start, setStart] = useState(initialStart)
  const [room, setRoom] = useState<number | ''>(placement?.roomId ?? assignment.room?.id ?? '')
  const [members, setMembers] = useState(() => assignment.commissionMembers.map(member => member.accountId))
  const [chair, setChair] = useState<number | ''>(assignment.commissionMembers.find(member => member.chair)?.accountId ?? '')
  const [assigned, setAssigned] = useState(true)
  const [locked, setLocked] = useState(lock ?? assignment.locked)
  const [preview, setPreview] = useState(initialPreview)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [stale, setStale] = useState(false)
  const requirements = assigned ? resources.data?.event : undefined
  const membersError = requirements && members.length !== requirements.commissionSize
    ? `Требуемый состав комиссии — ${requirements.commissionSize} чел.`
    : ''
  const chairError = requirements?.requiresChair && chair === '' ? 'Выберите председателя из состава комиссии.' : ''

  const personLabel = (id: number) => {
    const person = resources.data?.people.find(item => item.id === id)
    return person ? personName(person) : `Участник №${id}`
  }
  const fields: Field[] = [
    { name: 'start', label: 'Начало', type: 'datetime-local', required: true },
    { name: 'room', label: 'Ресурс', type: 'select', required: true, options: (resources.data?.rooms ?? [])
      .map(item => ({ value: item.id, label: [item.building, item.name].filter(Boolean).join(' · ') })) },
    { name: 'members', label: 'Комиссия', type: 'multiple', options: (resources.data?.candidates ?? [])
      .map(item => ({ value: item.accountId, label: personLabel(item.accountId) })) },
    { name: 'chair', label: 'Председатель', type: 'select', options: [
      { value: '', label: 'Без председателя' },
      ...(resources.data?.candidates ?? []).filter(item => item.canChair && members.includes(item.accountId))
        .map(item => ({ value: item.accountId, label: personLabel(item.accountId) })),
    ] },
  ]

  function invalidatePreview() {
    setPreview(undefined)
    setError('')
  }

  async function submit(dryRun: boolean) {
    if (!resources.data || pending || stale || membersError || chairError || (!dryRun && !preview)) return
    const startsAt = assigned
      ? start === initialStart && initialInstant ? initialInstant : parseLocalDateTime(start, session.timeZone)
      : null
    if (assigned && (!startsAt || room === '')) {
      setError('Укажите корректное время начала и ресурс.')
      return
    }
    const endsAt = startsAt && new Date(Date.parse(startsAt) + assignment.durationMinutes * 60_000).toISOString()
    const body: Schema['AssignmentUpdateRequest'] = {
      expectedVariantVersion: variant.version, expectedAssignmentVersion: assignment.version,
      status: assigned ? 'ASSIGNED' : 'UNASSIGNED', startsAt, endsAt, roomId: assigned && room !== '' ? room : null,
      locked: assigned && locked,
      commissionMembers: assigned ? members.map(accountId => ({ accountId, chair: chair === accountId })) : [],
    }
    setPending(true)
    invalidatePreview()
    try {
      const result = await updateAssignment(variant.id, assignment.eventId, body, dryRun)
      if (dryRun) setPreview(result)
      else onSaved(result)
    } catch (cause) {
      setError(errorMessage(cause))
      if (hasStatus(cause, 409)) {
        setStale(true)
        onStale()
      }
    } finally {
      setPending(false)
    }
  }

  return <Dialog open fullWidth maxWidth="sm" onClose={pending ? undefined : onClose}>
    <Box component="form" onSubmit={event => { event.preventDefault(); void submit(true) }}>
      <DialogTitle>{placement ? 'Перенести назначение' : lock ? 'Зафиксировать назначение' : 'Изменить назначение'}</DialogTitle>
      <DialogContent dividers>
        <Stack gap={2.5}>
          <Box>
            <Typography>{assignment.title}</Typography>
            <Typography variant="body2" color="text.secondary">{assignment.durationMinutes} мин · {session.timeZone}</Typography>
          </Box>
          <ErrorNotice error={resources.error} retry={resources.reload} />
          {resources.loading && <CircularProgress size={22} aria-label="Загрузка ресурсов" />}
          {resources.data && <>
            <FormControlLabel label="Назначено" control={<Checkbox checked={assigned} disabled={pending || stale}
              onChange={(_, checked) => { setAssigned(checked); invalidatePreview() }} />} />
            {assigned && <>
              {requirements && requirements.commissionSize > 0 && <Alert severity="info">
                Для этого слота выберите комиссию перед проверкой назначения.
              </Alert>}
              <FormFields fields={fields} values={{ start, room, members, chair }} errors={{ members: membersError, chair: chairError }}
                disabled={pending || stale} onChange={(name, value) => {
                  invalidatePreview()
                  if (name === 'start') setStart(String(value))
                  if (name === 'room') setRoom(value === '' ? '' : Number(value))
                  if (name === 'chair') setChair(value === '' ? '' : Number(value))
                  if (name === 'members') {
                    const ids = value as number[]
                    setMembers(ids)
                    if (chair !== '' && !ids.includes(chair)) setChair('')
                  }
                }} />
              <FormControlLabel label="Зафиксировать назначение" control={<Checkbox checked={locked} disabled={pending || stale}
                onChange={(_, checked) => { setLocked(checked); invalidatePreview() }} />} />
            </>}
          </>}
          <ErrorNotice error={error} />
          {preview && <Stack gap={1}>
            <Alert severity={preview.issues.length ? 'warning' : 'success'}>
              {preview.issues.length ? 'Правка допустима. В других назначениях есть нарушения.' : 'Правка прошла проверку.'}
            </Alert>
            <Typography variant="body2">Неназначенные события: {preview.metrics.unassignedEvents}. Штраф: {preview.metrics.penalty ?? '—'}.</Typography>
            {!!preview.affectedAccountIds.length && <Typography variant="body2">Затронуты {preview.affectedAccountIds.map(personLabel).join(', ')}.</Typography>}
            {preview.issues.map((issue, index) => <Typography key={index} variant="body2">{issue.message}</Typography>)}
          </Stack>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={pending}>Отмена</Button>
        {stale && <Button onClick={onReload}>Обновить вариант</Button>}
        <Button type="submit" disabled={!resources.data || pending || stale || !!membersError || !!chairError}>Проверить правку</Button>
        <Button variant="contained" disabled={!resources.data || !preview || pending || stale || !!membersError || !!chairError}
          onClick={() => void submit(false)}>Сохранить назначение</Button>
      </DialogActions>
    </Box>
  </Dialog>
}
