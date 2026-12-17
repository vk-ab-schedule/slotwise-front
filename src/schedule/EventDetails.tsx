import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material'
import { Link } from 'react-router-dom'
import { isMockMode } from '../api/mode'
import { formatInZone, localDate } from '../availability/time'
import { timeRange } from './dates'
import { personName } from '../management/types'
import { formatLabels, place, roleLabels, type Assignment, type ScheduleEvent } from './model'
import { UnassignedExplanation } from './UnassignedExplanation'

export function EventDetails({ event, zone, onClose, onEdit }: {
  event: Assignment | ScheduleEvent | null; zone: string; onClose: () => void; onEdit?: () => void
}) {
  const unassigned = event && 'issues' in event && event.status === 'UNASSIGNED'
  return <Dialog open={event !== null} onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="schedule-event-title">
    {event && <>
      <DialogTitle id="schedule-event-title">{unassigned ? 'Почему событие не назначено' : event.title}</DialogTitle>
      <DialogContent dividers>
        <Stack gap={2}>
          {unassigned && <Typography variant="subtitle1">{event.title}</Typography>}
          {'sessionName' in event && <Typography color="text.secondary">{event.sessionName}</Typography>}
          {event.startsAt && event.endsAt && <Typography>
            {formatInZone(event.startsAt, zone, { day: 'numeric', month: 'long', year: 'numeric' })}
            {' · '}{timeRange(event.startsAt, event.endsAt, zone)} ({zone})
          </Typography>}
          <Typography>{formatLabels[event.format]}{event.room && ` · ${place(event.room, event.format)}`}</Typography>
          {'changed' in event && event.changed && <Alert severity="info">Назначение изменилось относительно предыдущей публикации.</Alert>}
          {'locked' in event && event.locked && <Alert severity="info">Назначение зафиксировано.</Alert>}
          {unassigned && <UnassignedExplanation issues={event.issues} />}
          {!!event.participants.length && <Stack gap={0.5}>
            <Typography component="h3" variant="subtitle2">Участники</Typography>
            {event.participants.map(person => <Typography key={`${person.accountId}-${person.role}`} variant="body2">{personName(person)} · {roleLabels[person.role]}</Typography>)}
          </Stack>}
          {!!event.commissionMembers.length && <Stack gap={0.5}>
            <Typography component="h3" variant="subtitle2">Комиссия</Typography>
            {event.commissionMembers.map(person => <Typography key={person.accountId} variant="body2">{personName(person)}{person.chair && ' · Председатель'}</Typography>)}
          </Stack>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Закрыть</Button>
        {event && 'sessionId' in event && !isMockMode() && Date.parse(event.startsAt) > Date.now() &&
          <Button component={Link} variant="outlined"
            to={`/requests?session=${event.sessionId}&event=${event.eventId}&day=${localDate(event.startsAt, zone)}`}>
            Запросить перенос
          </Button>}
        {onEdit && <Button variant="contained" onClick={onEdit}>Изменить назначение</Button>}
      </DialogActions>
    </>}
  </Dialog>
}
