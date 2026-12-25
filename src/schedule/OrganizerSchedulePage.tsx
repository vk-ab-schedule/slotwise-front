import { Alert, Button, CircularProgress, MenuItem, Stack, TextField } from '@mui/material'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ErrorNotice, PageHeading, useLoad } from '../management/components'
import { CalculationPanel } from './CalculationPanel'
import { dayLabel } from './dates'
import { scheduleRepository } from './repository'
import { algorithmLabels, variantLabels, type Session } from './model'
import { VariantView } from './VariantView'
import { localDate } from '../availability/time'
import { isMockMode } from '../api/mode'
import { pendingRequestEventIds } from '../requests/pendingEvents'
import { changeRequests } from '../requests/repository'

const path = '/organizer/schedule'

export function OrganizerSchedulePage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const load = useCallback(() => scheduleRepository.listSessions(), [])
  const sessions = useLoad(load)
  const session = id === undefined ? sessions.data?.[0] : sessions.data?.find(session => String(session.id) === id)
  return <>
    <PageHeading title="Расписание" subtitle="Расчёт и проверка вариантов по сессиям планирования" />
    <Stack gap={2}>
      <ErrorNotice error={sessions.error} retry={sessions.reload} />
      {sessions.loading && <CircularProgress aria-label="Загрузка сессий" />}
      {sessions.data && (
        sessions.data.length === 0 ? <Alert severity="info" action={<Button component={Link} to="/organizer/sessions/new">Создать сессию</Button>}>У вас пока нет сессий планирования.</Alert> :
          <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} alignItems={{ sm: 'center' }}>
            <TextField select label="Сессия" value={session?.id ?? ''} sx={{ minWidth: 240 }} onChange={event => navigate(`${path}/${event.target.value}`)}>
              {sessions.data.map(session => <MenuItem key={session.id} value={session.id}>{session.name}</MenuItem>)}
            </TextField>
            {session && <Button component={Link} to={`/organizer/sessions/${session.id}/rules`}>Правила сессии</Button>}
            {session && <Button component={Link} to={`/organizer/requests?session=${session.id}`}>Запросы на перенос</Button>}
          </Stack>
      )}
      {!session && sessions.data && id !== undefined && <Alert severity="error">Сессия не найдена или недоступна.</Alert>}
      {session && <ScheduleWorkspace key={session.id} session={session} />}
    </Stack>
  </>
}

function ScheduleWorkspace({ session }: { session: Session }) {
  const [params] = useSearchParams()
  const request = Number(params.get('request'))
  const requestId = Number.isSafeInteger(request) && request > 0 ? request : undefined
  const loadConfig = useCallback(() => loadWorkspaceConfig(session.id), [session.id])
  const configuration = useLoad(loadConfig)
  const loadRequests = useCallback(() => isMockMode() ? Promise.resolve([]) : changeRequests.list(session.id), [session.id])
  const requests = useLoad(loadRequests, true)
  const refreshRequests = requests.reload
  const markedEvents = useMemo(() => pendingRequestEventIds(requests.data), [requests.data])
  useEffect(() => {
    if (isMockMode()) return
    window.addEventListener('focus', refreshRequests)
    return () => window.removeEventListener('focus', refreshRequests)
  }, [refreshRequests])
  const [selected, setSelected] = useState<number>()
  const load = useCallback(() => scheduleRepository.listVariants(session.id), [session.id])
  const variants = useLoad(load, true)
  const refreshVariants = variants.reload
  const selectResult = useCallback((id: number) => {
    setSelected(id)
    refreshVariants()
  }, [refreshVariants])
  const variant = variants.data?.find(variant => variant.id === selected) ?? variants.data?.[0]
  const variantId = variant?.id
  const publishedId = variants.data?.find(item => item.status === 'PUBLISHED')?.id
  const reload = () => {
    configuration.reload()
    refreshVariants()
    refreshRequests()
  }
  const config = configuration.data
  const currentSession = config?.session ?? session
  return <>
    <ErrorNotice error={configuration.error && `Расчёт: ${configuration.error}`} retry={configuration.reload} />
    {configuration.loading && <CircularProgress aria-label="Загрузка параметров расчёта" />}
    {config && <CalculationPanel session={config.session} rules={config.rules} solvers={config.solvers} initialJob={config.job}
      baseVariantId={variant?.status === 'DRAFT' ? variant.id : undefined} variantsLoading={variants.loading || !!variants.error}
      publishedId={publishedId} requestId={requestId} requests={requests.data}
      requestsLoading={requests.loading || !!requests.error}
      onResult={selectResult} />}
    <ErrorNotice error={requests.error && `Запросы на перенос: ${requests.error}`} retry={requests.reload} />
    <ErrorNotice error={variants.error && `Варианты расписания: ${variants.error}`} retry={variants.reload} />
    {variants.loading && <CircularProgress aria-label="Загрузка вариантов расписания" />}
    {variants.data && (variants.data.length ? <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}>
      <TextField select label="Вариант" value={variantId ?? ''} onChange={event => setSelected(Number(event.target.value))} sx={{ minWidth: 260 }}>
        {variants.data.map(variant => <MenuItem key={variant.id} value={variant.id}>
          №{variant.id} · {variantLabels[variant.status]} · {algorithmLabels[variant.algorithm]} · {dayLabel(localDate(variant.createdAt, currentSession.timeZone), { day: 'numeric', month: 'short' })}
        </MenuItem>)}
      </TextField>
      <Button onClick={reload}>Обновить данные</Button>
    </Stack> : <Alert severity="info" action={<Button onClick={reload}>Обновить</Button>}>У сессии ещё нет вариантов. Проверьте данные и запустите расчёт.</Alert>)}
    {variantId !== undefined && <LoadedVariant key={variantId} id={variantId} session={currentSession}
      publishedId={variants.error || variants.loading ? undefined : publishedId} markedEvents={markedEvents}
      onUpdated={refreshVariants} onPublished={refreshRequests} />}
  </>
}

async function loadWorkspaceConfig(id: number) {
  const [config, solvers, job] = await Promise.all([scheduleRepository.getSession(id), scheduleRepository.listSolvers(), scheduleRepository.latestJob(id)])
  return { ...config, solvers, job }
}

function LoadedVariant({ id, session, publishedId, markedEvents, onUpdated, onPublished }: {
  id: number; session: Session; publishedId?: number; markedEvents: ReadonlySet<number>; onUpdated: () => void; onPublished: () => void
}) {
  const load = useCallback(() => scheduleRepository.getVariant(id), [id])
  const state = useLoad(load, true)
  return <>
    <ErrorNotice error={state.error} retry={state.reload} />
    {state.loading && <CircularProgress aria-label="Загрузка назначений" />}
    {state.data && <VariantView variant={state.data} session={session} publishedId={publishedId} markedEvents={markedEvents}
      refreshing={state.loading || !!state.error}
      onReload={state.reload}
      onPublished={published => { state.setData(published); onUpdated(); onPublished() }}
      onAssignmentSaved={result => {
        state.setData(current => current && current.version < result.variantVersion ? {
          ...current,
          version: result.variantVersion,
          assignments: current.assignments.map(assignment => assignment.eventId === result.assignment.eventId ? result.assignment : assignment),
          metrics: result.metrics,
          issues: result.issues,
        } : current)
        state.reload()
        onUpdated()
      }}
    />}
  </>
}
