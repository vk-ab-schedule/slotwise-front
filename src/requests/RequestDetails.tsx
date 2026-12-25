import { Chip, Stack, Typography } from '@mui/material'
import { formatInZone, localDate } from '../availability/time'
import type { Schema } from '../management/types'
import { timeRange } from '../schedule/dates'
import type { ChangeRequest } from './repository'

export function requestPeriod(start: string, end: string, zone: string) {
  const date = formatInZone(start, zone, { day: 'numeric', month: 'long', year: 'numeric' })
  if (localDate(start, zone) === localDate(end, zone)) return `${date} · ${timeRange(start, end, zone)}`
  const format = (instant: string) => formatInZone(instant, zone, { dateStyle: 'medium', timeStyle: 'short' })
  return `${format(start)} — ${format(end)}`
}

const statuses = {
  PENDING: { label: 'На рассмотрении', color: 'warning' },
  ACCEPTED: { label: 'Принят', color: 'success' },
  REJECTED: { label: 'Отклонён', color: 'default' },
} as const

export function RequestStatus({ status }: { status: ChangeRequest['status'] }) {
  return <Chip size="small" variant="outlined" {...statuses[status]} />
}

export function AffectedEvents({ events, zone }: { events: Schema['AffectedEvent'][]; zone: string }) {
  return <div>
    <Typography variant="subtitle2">Затронутые события</Typography>
    {events.length ? <Stack component="ul" gap={0.5} sx={{ my: 0.5, pl: 3 }}>
      {events.map(event => <Typography variant="body2" component="li" key={event.eventId ?? `${event.title}-${event.startsAt}`}>
        {event.title} · {requestPeriod(event.startsAt, event.endsAt, zone)}
      </Typography>)}
    </Stack> : <Typography variant="body2" color="text.secondary">В действующем расписании затронутых событий нет.</Typography>}
  </div>
}
