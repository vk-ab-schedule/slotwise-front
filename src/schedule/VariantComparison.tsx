import { Accordion, AccordionDetails, AccordionSummary, Alert, Chip, CircularProgress, Stack, Typography } from '@mui/material'
import ExpandMore from '@mui/icons-material/ExpandMore'
import { useCallback, useState } from 'react'
import { formatInZone } from '../availability/time'
import { DataTable, ErrorNotice, useLoad } from '../management/components'
import { personName, type Schema } from '../management/types'
import { timeRange } from './dates'
import { place, type Variant } from './model'
import { getVariantDiff } from './repository'

type EventDiff = Schema['EventDiff']

const kindLabels = { MOVED: 'Перенесено', ASSIGNED: 'Назначено', UNASSIGNED: 'Снято назначение', UNCHANGED: 'Без изменений' }
const fieldLabels = { TIME: 'Время', ROOM: 'Аудитория', COMMISSION: 'Состав комиссии', CHAIR: 'Председатель', PARTICIPANTS: 'Участники' }

export function VariantComparison({ variant, base, zone }: { variant: Variant; base: number; zone: string }) {
  const [expanded, setExpanded] = useState(variant.baseVariantId === base)
  return <Accordion expanded={expanded} onChange={(_, open) => setExpanded(open)}
    disableGutters elevation={0} sx={{ '&::before': { display: 'none' } }}>
    <AccordionSummary expandIcon={<ExpandMore />} id="variant-comparison-heading" aria-controls="variant-comparison-body">
      <Typography component="span" variant="subtitle1">Сравнение с действующим вариантом №{base}</Typography>
    </AccordionSummary>
    <AccordionDetails>
      {expanded && <ComparisonTable key={variant.version} id={variant.id} base={base} zone={zone} />}
    </AccordionDetails>
  </Accordion>
}

function ComparisonTable({ id, base, zone }: { id: number; base: number; zone: string }) {
  const load = useCallback(() => getVariantDiff(id, base), [id, base])
  const diff = useLoad(load)
  const summary = diff.data?.summary
  return <Stack gap={2}>
    <Typography variant="body2" color="text.secondary">Действующий вариант №{base} и черновик №{id} · {zone}</Typography>
    <ErrorNotice error={diff.error} retry={diff.reload} />
    {diff.loading && <CircularProgress size={24} aria-label="Загрузка сравнения" />}
    {diff.data && summary && <>
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Chip size="small" label={`Перенесено: ${summary.movedEvents}`} />
        <Chip size="small" label={`Назначено: ${summary.newlyAssignedEvents}`} />
        <Chip size="small" label={`Снято назначений: ${summary.unassignedEvents}`} />
        <Chip size="small" label={`Без изменений: ${summary.unchangedEvents}`} />
        <Chip size="small" label={`Затронуто участников: ${summary.affectedPeopleCount}`} />
      </Stack>
      {diff.data.events.length === 0 ? <Alert severity="info">В назначениях нет изменений.</Alert> : <DataTable
        rows={diff.data.events} rowKey={event => String(event.eventId)} columns={[
          { label: 'Событие', render: event => event.title },
          { label: 'Было', render: event => <Placement event={event} snapshot={event.before} zone={zone} /> },
          { label: 'Стало', render: event => <Placement event={event} snapshot={event.after} zone={zone} /> },
          { label: 'Изменения', render: event => <Stack gap={0.75} alignItems="flex-start">
            <Chip size="small" label={kindLabels[event.kind]} color={event.kind === 'UNASSIGNED' ? 'warning' : 'primary'} variant="outlined" />
            {event.changedFields.length > 0 && <Typography variant="body2">{event.changedFields.map(field => fieldLabels[field]).join(', ')}</Typography>}
          </Stack> },
        ]} />}
    </>}
  </Stack>
}

function Placement({ event, snapshot, zone }: { event: EventDiff; snapshot: EventDiff['before']; zone: string }) {
  if (!snapshot) return <Typography variant="body2" color="text.secondary">Нет события</Typography>
  if (snapshot.status === 'UNASSIGNED') return <Typography variant="body2" color="text.secondary">Не назначено</Typography>

  const { startsAt, endsAt, room, commissionMembers, participants } = snapshot
  const weight = (...fields: EventDiff['changedFields']) => fields.some(field => event.changedFields.includes(field)) ? 600 : 400
  const commission = commissionMembers.map(person => `${personName(person)}${person.chair ? ' (председатель)' : ''}`)
  return <Stack gap={0.4} sx={{ minWidth: 140 }}>
    {startsAt && endsAt && <Typography variant="body2" fontWeight={weight('TIME')}>
      {formatInZone(startsAt, zone, { dateStyle: 'medium' })} · {timeRange(startsAt, endsAt, zone)}
    </Typography>}
    <Typography variant="body2" fontWeight={weight('ROOM')}>{place(room, event.format)}</Typography>
    {(commission.length > 0 || event.changedFields.includes('COMMISSION')) && <Typography variant="body2" fontWeight={weight('COMMISSION', 'CHAIR')}>
      {commission.length ? commission.join(', ') : 'Без комиссии'}
    </Typography>}
    {event.changedFields.includes('PARTICIPANTS') && <Typography variant="body2" fontWeight={600}>
      Участники · {participants.map(personName).join(', ') || 'Нет участников'}
    </Typography>}
  </Stack>
}
