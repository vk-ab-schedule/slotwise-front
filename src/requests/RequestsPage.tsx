import { Alert, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from '@mui/material'
import { observer } from 'mobx-react-lite'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { errorMessage, hasStatus } from '../api/errors'
import { authStore } from '../auth/authStore'
import { listParticipantSessions } from '../availability/repository'
import { parseLocalDateTime } from '../availability/time'
import { DataTable, ErrorNotice, PageHeading, useLoad } from '../management/components'
import type { Schema } from '../management/types'
import { dateRange } from '../schedule/dates'
import type { Session } from '../schedule/model'
import { scheduleRepository } from '../schedule/repository'
import { ChangeRequestForm } from './ChangeRequestForm'
import { AffectedEvents, RequestStatus, requestPeriod } from './RequestDetails'
import { changeRequests, type ChangeRequest } from './repository'
import { readRequestSessions, saveRequestSession } from './requestSessions'

export const RequestsPage = observer(function RequestsPage({ organizer = false }: { organizer?: boolean }) {
  const user = authStore.user
  if (!user || (organizer ? user.role !== 'ORGANIZER' : user.role !== 'STUDENT' && user.role !== 'TEACHER')) {
    return <Alert severity="error">У вас нет доступа к этому разделу.</Alert>
  }
  return <RequestsWorkspace key={user.id} accountId={user.id} organizer={organizer} zone={user.timeZone} />
})

function RequestsWorkspace({ accountId, organizer, zone }: { accountId: number; organizer: boolean; zone: string }) {
  const [params, setParams] = useSearchParams()
  const sessions = useLoad(organizer ? scheduleRepository.listSessions : listParticipantSessions)
  const [history, setHistory] = useState(() => organizer ? new Map<number, string>() : readRequestSessions(accountId))
  const sessionParam = Number(params.get('session'))
  const requestedSession = Number.isSafeInteger(sessionParam) && sessionParam > 0 ? sessionParam : undefined
  const requestedEvent = Number(params.get('event'))
  const requestedDay = params.get('day') ?? ''
  const fromPublishedEvent = !organizer && requestedSession !== undefined &&
    Number.isSafeInteger(requestedEvent) && requestedEvent > 0 && !!parseLocalDateTime(`${requestedDay}T12:00`, zone)
  const options = new Map((sessions.data ?? []).map(session => [session.id, session.name]))
  for (const [id, name] of history) {
    if (!options.has(id)) options.set(id, name || `Сессия №${id}`)
  }
  // The API checks access even when the session is known only from a bookmarked link.
  if (!organizer && requestedSession !== undefined && !options.has(requestedSession)) {
    options.set(requestedSession, `Сессия №${requestedSession}`)
  }
  const sessionId = requestedSession === undefined
    ? (sessions.loading ? undefined : options.keys().next().value)
    : (options.has(requestedSession) ? requestedSession : undefined)
  const session = sessions.data?.find(item => item.id === sessionId)
  const rememberSession = useCallback((id: number, name?: string) => {
    const savedName = name || history.get(id) || ''
    if (history.get(id) === savedName) return
    saveRequestSession(accountId, id, savedName)
    setHistory(current => new Map(current).set(id, savedName))
  }, [accountId, history])
  return <>
    <PageHeading title={organizer ? 'Запросы на перенос' : 'Мои запросы'} subtitle={organizer
      ? 'Новая недоступность участников и действующие назначения' : `Запросы на перенос и решения организатора · ${zone}`} />
    <Stack gap={2}>
      <ErrorNotice error={sessions.error} retry={sessions.reload} />
      {sessions.loading && <CircularProgress size={24} aria-label="Загрузка сессий" />}
      {options.size > 0 && <TextField select label="Сессия"
        value={sessionId ?? ''} sx={{ alignSelf: 'flex-start', minWidth: 240 }}
        onChange={event => setParams({ session: event.target.value })}>
        {[...options].map(([id, name]) => <MenuItem key={id} value={id}>{name}</MenuItem>)}
      </TextField>}
      {sessions.data && !sessionId && <Alert severity="info">
        {requestedSession ? 'Сессия не найдена или недоступна.' : 'У вас пока нет сессий планирования.'}
      </Alert>}
      {sessionId !== undefined && <SessionRequests key={`${sessionId}:${requestedEvent}`} id={sessionId}
        session={session} zone={organizer && session ? session.timeZone : zone} organizer={organizer}
        initialEventId={fromPublishedEvent ? requestedEvent : undefined}
        day={fromPublishedEvent && !sessions.loading ? requestedDay : undefined}
        rememberSession={rememberSession} />}
    </Stack>
  </>
}

function SessionRequests({ id, session, organizer, zone, initialEventId, day, rememberSession }: {
  id: number; session?: Session; organizer: boolean; zone: string; initialEventId?: number; day?: string
  rememberSession: (id: number, name?: string) => void
}) {
  const load = useCallback(() => changeRequests.list(id), [id])
  const requests = useLoad(load, true)
  const [selectedId, setSelectedId] = useState<number>()
  const [notice, setNotice] = useState('')
  const selected = requests.data?.find(request => request.id === selectedId)
  const rows = requests.data ?? []
  const sessionName = session?.name
  useEffect(() => {
    if (!organizer && requests.data?.length) rememberSession(id, sessionName)
  }, [id, organizer, rememberSession, requests.data, sessionName])

  function update(request: ChangeRequest) {
    requests.setData(current => [request, ...(current ?? []).filter(item => item.id !== request.id)]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id))
    requests.reload()
  }

  return <Stack gap={2}>
    {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}
    <Stack direction="row" gap={1} flexWrap="wrap">
      <Button onClick={requests.reload} disabled={requests.loading}>Обновить запросы</Button>
      <Button component={Link} to={organizer ? `/organizer/schedule/${id}` : '/schedule'}>
        {organizer ? 'К расписанию сессии' : 'Моё расписание'}
      </Button>
    </Stack>
    <ErrorNotice error={requests.error} retry={requests.reload} />
    {requests.loading && <CircularProgress size={24} aria-label="Загрузка запросов" />}
    {requests.data && (rows.length === 0 ? <Alert severity="info">В этой сессии пока нет запросов на перенос.</Alert> :
      <DataTable rows={rows} rowKey={request => String(request.id)} columns={[
        { label: 'Запрос', render: request => <Button onClick={() => setSelectedId(request.id)}>№{request.id}</Button> },
        ...(organizer ? [{ label: 'Участник', render: (request: ChangeRequest) => request.requesterName }] : []),
        { label: 'Недоступность', render: request => requestPeriod(request.period.startsAt, request.period.endsAt, zone) },
        { label: 'События', render: request => request.period.affectedEvents.map(event => event.title).join(', ') || 'Нет в публикации' },
        { label: 'Статус', render: request => <RequestStatus status={request.status} /> },
      ]} />)}
    {!organizer && requests.data && (session || day) && <NewRequest sessionId={id} session={session}
      zone={zone} initialEventId={initialEventId} day={day}
      onSent={(request, name) => {
        rememberSession(id, name)
        update(request)
        setNotice(`Запрос №${request.id} на рассмотрении. До новой публикации действует текущее расписание.`)
        setSelectedId(request.id)
      }} />}
    {selected && <RequestDialog key={selected.id} request={selected} organizer={organizer} zone={zone}
      onClose={() => setSelectedId(undefined)} onReload={() => { setSelectedId(undefined); requests.reload() }}
      onDecided={request => {
        update(request)
        setNotice(request.status === 'ACCEPTED' ? 'Запрос принят. Можно перейти к перестроению.' : 'Запрос отклонён.')
      }} />}
  </Stack>
}

function NewRequest({ sessionId, session, zone, initialEventId, day, onSent }: {
  sessionId: number; session?: Session; zone: string; initialEventId?: number; day?: string
  onSent: (request: ChangeRequest, sessionName?: string) => void
}) {
  const startsAt = session?.startsAt
  const endsAt = session?.endsAt
  const closed = !session || session.collectionStatus === 'CLOSED' || Date.parse(session.collectionEndsAt) <= Date.now()
  const load = useCallback(async () => {
    if (!closed) return []
    const now = new Date().toISOString()
    const range = startsAt && endsAt ? { from: new Date(Math.max(Date.parse(now), Date.parse(startsAt))).toISOString(), to: endsAt }
      : day ? dateRange(day, 1, zone) : undefined
    if (!range || Date.parse(range.from) >= Date.parse(range.to)) return []
    const schedule = await scheduleRepository.personalSchedule(range.from, range.to)
    return schedule.events.filter(event => event.sessionId === sessionId && Date.parse(event.startsAt) > Date.now())
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
  }, [closed, day, startsAt, endsAt, sessionId, zone])
  const events = useLoad(load, true)
  if (!closed) return <Alert severity="info">Новый запрос можно отправить после закрытия сбора занятости.</Alert>
  if (events.loading && !events.data) return <CircularProgress size={24} aria-label="Загрузка опубликованных событий" />
  if (events.error && !events.data) return <ErrorNotice error={events.error} retry={events.reload} />
  if (!events.data?.length) return <Alert severity="info">Нет предстоящих опубликованных событий для запроса на перенос.</Alert>
  const eventExists = events.data.some(event => event.eventId === initialEventId)
  const sessionName = session?.name ?? events.data[0].sessionName
  return <>
    {initialEventId !== undefined && !eventExists && <Alert severity="warning">Выбранное событие уже началось или исчезло из текущей публикации. Выберите другое событие или период.</Alert>}
    <ErrorNotice error={events.error} retry={events.reload} />
    <ChangeRequestForm sessionId={sessionId} events={events.data} initialEventId={eventExists ? initialEventId : undefined}
      zone={zone} onSent={request => onSent(request, sessionName)} onRefreshEvents={events.reload} />
  </>
}

function RequestDialog({ request, organizer, zone, onClose, onReload, onDecided }: {
  request: ChangeRequest; organizer: boolean; zone: string; onClose: () => void; onReload: () => void
  onDecided: (request: ChangeRequest) => void
}) {
  const [comment, setComment] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [stale, setStale] = useState(false)
  const canDecide = organizer && request.status === 'PENDING'

  async function decide(status: Schema['ChangeRequestDecision']['status']) {
    if (!canDecide || pending || stale || !comment.trim()) return
    setPending(true)
    setError('')
    try {
      onDecided(await changeRequests.decide(request.sessionId, request.id, {
        status, comment: comment.trim(), expectedVersion: request.version,
      }))
    } catch (cause) {
      setError(errorMessage(cause))
      setStale(hasStatus(cause, 409))
    } finally {
      setPending(false)
    }
  }

  return <Dialog open fullWidth maxWidth="sm" onClose={pending ? undefined : onClose} aria-labelledby="change-request-title">
    <DialogTitle id="change-request-title">Запрос на перенос №{request.id}</DialogTitle>
    <DialogContent dividers>
      <Stack gap={2} alignItems="flex-start">
        <RequestStatus status={request.status} />
        {organizer && <Typography>{request.requesterName}</Typography>}
        <Typography>{requestPeriod(request.period.startsAt, request.period.endsAt, zone)} ({zone})</Typography>
        <div><Typography variant="subtitle2">Причина</Typography>
          <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{request.reason}</Typography></div>
        <AffectedEvents events={request.period.affectedEvents} zone={zone} />
        {request.decisionComment && <div><Typography variant="subtitle2">Комментарий организатора</Typography>
          <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{request.decisionComment}</Typography></div>}
        {request.status === 'PENDING' && <Alert severity="info">До новой публикации действует текущее расписание.</Alert>}
        {canDecide && <TextField label="Комментарий к решению" value={comment} disabled={pending || stale}
          fullWidth multiline required minRows={2} slotProps={{ htmlInput: { maxLength: 2000 } }}
          onChange={event => setComment(event.target.value)} />}
        <ErrorNotice error={error} />
      </Stack>
    </DialogContent>
    <DialogActions sx={{ flexWrap: 'wrap' }}>
      <Button onClick={onClose} disabled={pending}>Закрыть</Button>
      {stale && <Button onClick={onReload}>Обновить запрос</Button>}
      {canDecide && <>
        <Button color="error" disabled={pending || stale || !comment.trim()} onClick={() => void decide('REJECTED')}>Отклонить</Button>
        <Button variant="contained" disabled={pending || stale || !comment.trim()} onClick={() => void decide('ACCEPTED')}>Принять</Button>
      </>}
      {organizer && request.status === 'ACCEPTED' && <Button component={Link} variant="contained"
        to={`/organizer/schedule/${request.sessionId}?request=${request.id}`}>К перестроению</Button>}
    </DialogActions>
  </Dialog>
}
