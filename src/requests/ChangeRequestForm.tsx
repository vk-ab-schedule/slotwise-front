import { Alert, Button, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material'
import { useState } from 'react'
import { errorMessage, hasStatus } from '../api/errors'
import { parseLocalDateTime } from '../availability/time'
import { ErrorNotice } from '../management/components'
import type { Schema } from '../management/types'
import type { ScheduleEvent } from '../schedule/model'
import { AffectedEvents, requestPeriod } from './RequestDetails'
import { changeRequests, type ChangeRequest } from './repository'

export function ChangeRequestForm({ sessionId, events, initialEventId, zone, onSent, onRefreshEvents }: {
  sessionId: number; events: ScheduleEvent[]; initialEventId?: number; zone: string
  onSent: (request: ChangeRequest) => void; onRefreshEvents: () => void
}) {
  const [eventId, setEventId] = useState(initialEventId ?? events[0]?.eventId)
  const [mode, setMode] = useState(events.length ? 'event' : 'period')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [reason, setReason] = useState('')
  const [preview, setPreview] = useState<{ input: Schema['ChangeRequestInput']; result: Schema['PublishedChangeRequestPreview'] }>()
  const [pending, setPending] = useState<'preview' | 'submit'>()
  const [error, setError] = useState('')
  const selectedEventId = events.some(event => event.eventId === eventId) ? eventId : undefined

  function invalidate() {
    setPreview(undefined)
    setError('')
  }

  async function check() {
    const text = reason.trim()
    if (!text || pending) return
    let input: Schema['ChangeRequestInput']
    if (mode === 'event') {
      if (selectedEventId === undefined) {
        setError('Выберите предстоящее опубликованное событие.')
        return
      }
      input = { eventId: selectedEventId, reason: text }
    } else {
      const startsAt = parseLocalDateTime(start, zone)
      const endsAt = parseLocalDateTime(end, zone)
      if (!startsAt || !endsAt || Date.parse(startsAt) >= Date.parse(endsAt)) {
        setError('Укажите корректные даты и время. Конец периода должен быть позже начала.')
        return
      }
      input = { startsAt, endsAt, reason: text }
    }
    invalidate()
    setPending('preview')
    try {
      setPreview({ input, result: await changeRequests.preview(sessionId, input) })
    } catch (cause) {
      setError(errorMessage(cause))
      if (mode === 'event' && (hasStatus(cause, 404) || hasStatus(cause, 409))) onRefreshEvents()
    } finally {
      setPending(undefined)
    }
  }

  async function send() {
    if (!preview || pending) return
    setPending('submit')
    setError('')
    try {
      const request = await changeRequests.create(sessionId, {
        ...preview.input, expectedPublishedVariantId: preview.result.publishedVariantId,
      })
      setReason('')
      setPreview(undefined)
      onSent(request)
    } catch (cause) {
      if (hasStatus(cause, 409) || hasStatus(cause, 404)) {
        setPreview(undefined)
        onRefreshEvents()
      }
      setError(errorMessage(cause))
    } finally {
      setPending(undefined)
    }
  }

  return <Paper sx={{ p: 2 }}>
    <Stack gap={2} component="form" onSubmit={event => { event.preventDefault(); void check() }}>
      <Typography variant="h6" component="h2">Новый запрос на перенос</Typography>
      <TextField select label="Что указать" value={mode} disabled={!!pending}
        onChange={event => { setMode(event.target.value); invalidate() }}>
        <MenuItem value="event" disabled={!events.length}>Событие</MenuItem>
        <MenuItem value="period">Период недоступности</MenuItem>
      </TextField>
      {mode === 'event' ? <TextField select label="Событие" value={selectedEventId ?? ''} disabled={!!pending}
        onChange={event => { setEventId(Number(event.target.value)); invalidate() }}>
        {events.map(event => <MenuItem key={event.eventId} value={event.eventId} sx={{ whiteSpace: 'normal' }}>
          {event.title} · {requestPeriod(event.startsAt, event.endsAt, zone)}
        </MenuItem>)}
      </TextField> : <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}>
        <TextField label="Начало недоступности" type="datetime-local" fullWidth required value={start}
          disabled={!!pending} slotProps={{ inputLabel: { shrink: true } }}
          onChange={event => { setStart(event.target.value); invalidate() }} />
        <TextField label="Конец недоступности" type="datetime-local" fullWidth required value={end}
          disabled={!!pending} slotProps={{ inputLabel: { shrink: true } }}
          onChange={event => { setEnd(event.target.value); invalidate() }} />
      </Stack>}
      <TextField label="Причина" multiline minRows={2} required value={reason} disabled={!!pending}
        slotProps={{ htmlInput: { maxLength: 2000 } }} onChange={event => { setReason(event.target.value); invalidate() }} />
      <ErrorNotice error={error} />
      {preview && <Alert severity="info">
        <Typography variant="body2">{requestPeriod(preview.result.startsAt, preview.result.endsAt, zone)}</Typography>
        <AffectedEvents events={preview.result.affectedEvents} zone={zone} />
      </Alert>}
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Button type="submit" variant={preview ? 'outlined' : 'contained'} disabled={!!pending || !reason.trim()}>
          {pending === 'preview' ? 'Проверяем…' : 'Проверить затронутые события'}
        </Button>
        {preview && <Button variant="contained" disabled={!!pending} onClick={() => void send()}>
          {pending === 'submit' ? 'Отправляем…' : 'Отправить запрос'}
        </Button>}
      </Stack>
    </Stack>
  </Paper>
}
