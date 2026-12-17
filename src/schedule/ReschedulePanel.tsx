import { Alert, Button, Chip, CircularProgress, MenuItem, Stack, TextField, Typography } from '@mui/material'
import { useCallback, useState } from 'react'
import { ErrorNotice, useLoad } from '../management/components'
import { listEvents } from '../management/events'
import type { Schema } from '../management/types'
import { changeRequests } from '../requests/repository'
import { getRescheduleAffected, scheduleRepository } from './repository'

export function ReschedulePanel({ baseId, sessionId, requestId, canLaunch, pending, onLaunch }: {
  baseId: number; sessionId: number; requestId?: number; canLaunch: boolean; pending: boolean
  onLaunch: (body: Pick<Schema['RescheduleRequest'], 'expectedInputVersion' | 'mode' | 'eventIds'>) => Promise<void>
}) {
  const [mode, setMode] = useState<Schema['RescheduleRequest']['mode']>('PARTIAL')
  const load = useCallback(async () => {
    const [base, events, requests] = await Promise.all([
      scheduleRepository.getVariant(baseId),
      listEvents(sessionId),
      requestId === undefined ? [] : changeRequests.list(sessionId),
    ])
    if (base.status !== 'PUBLISHED') throw new Error('Публикация изменилась. Обновите варианты расписания.')
    const request = requests.find(item => item.id === requestId && item.status === 'ACCEPTED')
    const eligible = new Set(events.filter(event => event.complete).map(event => event.id))
    const eventIds = request?.period.affectedEvents.flatMap(({ eventId }) =>
      eventId !== undefined && eligible.has(eventId) ? [eventId] : []) ?? []
    const titles = new Map(base.assignments.map(event => [event.eventId, event.title]))
    events.forEach(event => titles.set(event.id, event.title))
    return { affected: await getRescheduleAffected(baseId, eventIds), eventIds, titles, request, staleBase: base.staleData }
  }, [baseId, sessionId, requestId])
  const preview = useLoad(load)
  const affected = preview.data?.affected
  const hasConflicts = !!affected?.lockedConflicts.length
  const eventTitle = (id: number) => preview.data?.titles.get(id) ?? `Событие №${id}`

  return <Stack gap={2}>
    <Alert severity="info">Действующий вариант №{baseId} сохранится до подтверждения публикации нового черновика.</Alert>
    <ErrorNotice error={preview.error} retry={preview.reload} />
    {preview.loading && <CircularProgress size={24} aria-label="Проверка затронутых событий" />}
    {preview.data && affected && <>
      {preview.data.request && <Chip label={`Принятый запрос №${preview.data.request.id}`} sx={{ alignSelf: 'flex-start' }} />}
      {requestId !== undefined && !preview.data.request && <Alert severity="warning">Принятый запрос не найден. Показаны изменения входных данных сессии.</Alert>}
      <div>
        <Typography variant="subtitle2">Затронутые события</Typography>
        {affected.affectedEventIds.length ? <Stack component="ul" gap={0.5} sx={{ my: 0.5, pl: 3 }}>
          {affected.affectedEventIds.map(id => <Typography component="li" variant="body2" key={id}>{eventTitle(id)}</Typography>)}
        </Stack> : <Typography variant="body2" color="text.secondary">API не обнаружил событий для перестроения.</Typography>}
      </div>
      {affected.issues.length > 0 && <Alert severity="warning">
        {affected.issues.map((issue, index) => <Typography key={index} variant="body2">{issue.message}</Typography>)}
      </Alert>}
      {hasConflicts && <Alert severity="error">
        Фиксация мешает перестроению. Проверьте конфликтующие назначения и условия сессии.
        {affected.lockedConflicts.map((issue, index) => <Typography key={index} variant="body2">
          {issue.eventIds.length > 0 && `${issue.eventIds.map(eventTitle).join(', ')} · `}{issue.message}
        </Typography>)}
      </Alert>}
      <TextField select label="Режим перестроения" value={mode} disabled={pending}
        onChange={event => setMode(event.target.value as typeof mode)} sx={{ alignSelf: 'flex-start', minWidth: 250 }}>
        <MenuItem value="PARTIAL">Только затронутые события</MenuItem>
        <MenuItem value="MIN_CHANGES">Минимум изменений</MenuItem>
      </TextField>
      {mode === 'PARTIAL' && <Typography variant="body2">Останутся на месте: {affected.pinnedEventIds.length}.</Typography>}
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Button onClick={preview.reload} disabled={preview.loading || pending}>Обновить предпросмотр</Button>
        <Button variant="contained" disabled={!canLaunch || preview.loading || pending || hasConflicts ||
          (!affected.affectedEventIds.length && !preview.data.staleBase)}
          onClick={() => void onLaunch({ expectedInputVersion: affected.inputVersion, mode, eventIds: preview.data?.eventIds })}>
          {pending ? 'Запускаем…' : 'Запустить перестроение'}
        </Button>
      </Stack>
    </>}
  </Stack>
}
