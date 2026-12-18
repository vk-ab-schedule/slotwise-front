import { Box, Button, IconButton, Paper, Stack, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material'
import ChevronLeft from '@mui/icons-material/ChevronLeft'
import ChevronRight from '@mui/icons-material/ChevronRight'
import LockOutlined from '@mui/icons-material/LockOutlined'
import PendingActionsOutlined from '@mui/icons-material/PendingActionsOutlined'
import { useState } from 'react'
import { formatInZone, localDate, localTime } from '../availability/time'
import { colors } from '../theme'
import { isScheduled, layoutDay, minutes } from './calendarLayout'
import { addDays, dayLabel, timeRange, weekStart } from './dates'
import type { Assignment, AssignmentCandidate, Session } from './model'
import { dropMinute } from './placementCandidates'

const assignmentDragType = 'application/x-slotwise-assignment'
type Placement = {
  eventId: number
  roomLabel: string
  startsByDay: ReadonlyMap<string, ReadonlyMap<number, AssignmentCandidate[]>>
  onChoose: (candidate: AssignmentCandidate) => void
}

export function ScheduleCalendar({ session, events, bounds, onOpen, selectedId, placement, onDragStart, onDropAt, markedEvents }: {
  session: Session; events: Assignment[]; bounds: { firstDay: string; lastDay: string }; onOpen: (event: Assignment) => void
  placement?: Placement
  selectedId?: number
  onDragStart?: (event: Assignment) => void
  onDropAt?: (day: string, minute: number) => void
  markedEvents?: ReadonlySet<number>
}) {
  const zone = session.timeZone
  const { firstDay, lastDay } = bounds
  const [focus, setFocus] = useState(firstDay)
  const [mode, setMode] = useState<'week' | 'day'>('week')
  const [hoveredTarget, setHoveredTarget] = useState<string>()
  const first = mode === 'week' ? weekStart(focus) : focus
  const last = mode === 'week' ? addDays(first, 6) : first
  const dayCount = mode === 'week' ? 7 : 1
  const scheduled = events.filter(isScheduled)
  const columns = Array.from({ length: dayCount }, (_, offset) => {
    const day = addDays(first, offset)
    return { day, points: layoutDay(scheduled, day, zone), starts: placement?.startsByDay.get(day) }
  })
  const points = columns.flatMap(column => column.points)
  const starts = columns.flatMap(column => column.starts ? [...column.starts.keys()] : [])
  const hourHeight = starts.length ? 120 : 56
  const workingStart = minutes(session.workingDayStart)
  const workingEnd = minutes(session.workingDayEnd)
  const hourStart = Math.floor(Math.min(workingStart, ...points.map(point => point.start), ...starts) / 60)
  const hourEnd = Math.ceil(Math.max(workingEnd, ...points.map(point => point.end), ...starts.map(start => start + 5)) / 60)
  const hours = Array.from({ length: hourEnd - hourStart }, (_, offset) => hourStart + offset)
  const height = hours.length * hourHeight
  const fullDay = { day: 'numeric', month: 'long', year: 'numeric' } as const
  const move = (direction: number) => {
    const next = addDays(first, direction * dayCount)
    setFocus(next < firstDay ? firstDay : next)
  }

  return <Paper sx={{ minWidth: 0, overflow: 'hidden' }}>
    <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1} sx={{ p: 1.5 }}>
      <IconButton aria-label={mode === 'week' ? 'Предыдущая неделя' : 'Предыдущий день'} disabled={first <= firstDay} onClick={() => move(-1)}><ChevronLeft /></IconButton>
      <Typography variant="body2" sx={{ fontWeight: 500 }}>{first === last ? dayLabel(first, fullDay) : `${dayLabel(first, { day: 'numeric', month: 'short' })} – ${dayLabel(last, fullDay)}`}</Typography>
      <IconButton aria-label={mode === 'week' ? 'Следующая неделя' : 'Следующий день'} disabled={last >= lastDay} onClick={() => move(1)}><ChevronRight /></IconButton>
      <ToggleButtonGroup exclusive size="small" value={mode} onChange={(_, next: typeof mode | null) => { if (next) setMode(next) }} aria-label="Вид календаря" sx={{ ml: 'auto', '& .MuiToggleButton-root': { textTransform: 'none' } }}>
        <ToggleButton value="week">Неделя</ToggleButton>
        <ToggleButton value="day">День</ToggleButton>
      </ToggleButtonGroup>
    </Stack>
    {points.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ px: 2, pb: 1.5 }}>В этом периоде нет назначений по выбранным фильтрам.</Typography>}
    {!!placement?.startsByDay.size && !starts.length && <Typography role="status" variant="body2" color="text.secondary" sx={{ px: 2, pb: 1.5 }}>
      В этом периоде нет допустимых мест для выбранного ресурса.
    </Typography>}
    <Box sx={{ overflowX: 'auto' }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: `48px repeat(${dayCount}, minmax(${dayCount === 1 ? 0 : 84}px, 1fr))` }}>
        <Box />
        {columns.map(({ day }) => <Button key={day} disabled={day < firstDay || day > lastDay} onClick={() => { setFocus(day); setMode('day') }} sx={{ borderRadius: 0, borderLeft: 1, borderColor: 'divider', justifyContent: 'flex-start', px: 1 }} aria-label={dayLabel(day, { ...fullDay, weekday: 'long' })}>{dayLabel(day, { day: 'numeric', weekday: 'short' })}</Button>)}
        <Box sx={{ borderTop: 1, borderColor: 'divider' }}>
          {hours.map(hour => <Typography key={hour} variant="caption" color="text.secondary" component="div" sx={{ height: hourHeight, pl: 0.75 }}>{String(hour).padStart(2, '0')}:00</Typography>)}
        </Box>
        {columns.map(({ day, points, starts }) => <Box key={day}
          onDragOver={drag => {
            if (!onDropAt || !drag.dataTransfer.types.includes(assignmentDragType)) return
            drag.preventDefault()
            drag.dataTransfer.dropEffect = 'move'
          }}
          onDrop={drag => {
            if (!onDropAt || selectedId === undefined || drag.dataTransfer.getData(assignmentDragType) !== String(selectedId)) return
            drag.preventDefault()
            setHoveredTarget(undefined)
            const column = drag.currentTarget
            const offset = drag.clientY - column.getBoundingClientRect().top - column.clientTop
            const minute = dropMinute(offset, hourHeight, hourStart, hourEnd)
            const candidates = starts?.get(minute)
            if (placement && candidates?.length === 1) placement.onChoose(candidates[0])
            else onDropAt(day, minute)
          }} sx={{
          height, position: 'relative', borderLeft: 1, borderTop: 1, borderColor: 'divider',
          backgroundColor: day < firstDay || day > lastDay ? 'background.default' : 'background.paper',
          backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${hourHeight - 1}px, ${colors.border} ${hourHeight - 1}px, ${colors.border} ${hourHeight}px)`,
        }}>
          <Box sx={{ position: 'absolute', inset: `0 ${starts?.size ? 26 : 0}px 0 0` }}>
          {points.map(({ event, start, end, lane, lanes }) => {
            const pendingRequest = markedEvents?.has(event.eventId)
            const label = `${timeRange(event.startsAt, event.endsAt, zone)} · ${event.title}${event.locked ? ' · Зафиксировано' : ''}${pendingRequest ? ' · Запрос на перенос на рассмотрении' : ''}`
            const draggable = !!onDragStart && !event.locked && event.room !== null
            return <Tooltip key={event.eventId} title={label} describeChild>
              <Box component="button" type="button" aria-label={label} aria-pressed={selectedId === undefined ? undefined : selectedId === event.eventId} onClick={() => onOpen(event)}
                draggable={draggable} onDragStart={drag => {
                  if (!draggable) return
                  drag.dataTransfer.effectAllowed = 'move'
                  drag.dataTransfer.setData(assignmentDragType, String(event.eventId))
                  onDragStart?.(event)
                }} onDragEnd={() => setHoveredTarget(undefined)} sx={{
                position: 'absolute', top: (start / 60 - hourStart) * hourHeight,
                left: `calc(${lane * 100 / lanes}% + 2px)`, width: `calc(${100 / lanes}% - 4px)`,
                height: (end - start) / 60 * hourHeight, px: 0.5, border: 0, borderRadius: 0.75, cursor: draggable ? 'grab' : 'pointer',
                boxShadow: selectedId === event.eventId ? `inset 0 0 0 2px ${colors.blue}` : undefined,
                bgcolor: pendingRequest ? colors.amberBg : event.format === 'ONLINE' ? colors.greenBg : colors.light,
                color: pendingRequest ? colors.amber : event.format === 'ONLINE' ? colors.green : colors.blue,
                font: 'inherit', fontSize: 11, textAlign: 'left', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', zIndex: 1 },
              }}>
                {pendingRequest && <PendingActionsOutlined sx={{ fontSize: 13, verticalAlign: 'text-bottom', mr: 0.25 }} />}
                {event.locked && <LockOutlined sx={{ fontSize: 13, verticalAlign: 'text-bottom', mr: 0.25 }} />}
                {localDate(event.startsAt, zone) === day ? localTime(event.startsAt, zone) : '00:00'} · {event.title}
              </Box>
            </Tooltip>
          })}
          </Box>
          {placement && starts && [...starts].flatMap(([start, candidates]) => candidates.map((candidate, index) => {
            const label = `${formatInZone(candidate.startsAt, zone, {
              day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
              ...(candidates.length > 1 && { timeZoneName: 'shortOffset' }),
            })} · ${placement.roomLabel}`
            return <Box key={candidate.startsAt} component="button" type="button" tabIndex={-1}
              aria-label={label} title={label} onClick={() => placement.onChoose(candidate)}
              onDragOver={drag => {
                if (!drag.dataTransfer.types.includes(assignmentDragType)) return
                drag.preventDefault()
                drag.dataTransfer.dropEffect = 'move'
                setHoveredTarget(candidate.startsAt)
              }}
              onDragLeave={() => setHoveredTarget(undefined)}
              onDrop={drag => {
                drag.preventDefault()
                drag.stopPropagation()
                setHoveredTarget(undefined)
                if (drag.dataTransfer.getData(assignmentDragType) === String(placement.eventId)) placement.onChoose(candidate)
              }}
              sx={{
                position: 'absolute', right: 2 + (candidates.length - 1 - index) * 22 / candidates.length,
                width: 22 / candidates.length, top: (start / 60 - hourStart) * hourHeight, height: hourHeight / 12,
                border: 0, borderBottom: '1px solid', borderColor: 'background.paper', borderRadius: 0.5,
                bgcolor: hoveredTarget === candidate.startsAt ? 'success.main' : colors.greenBg, p: 0, cursor: 'pointer',
                '&:hover': { bgcolor: 'success.main' },
                '&:hover > span': { display: 'block' },
              }}>
                <Box component="span" sx={{
                  display: hoveredTarget === candidate.startsAt ? 'block' : 'none',
                  position: 'absolute', right: '100%', top: 0, zIndex: 2, pointerEvents: 'none',
                  px: 0.75, py: 0.25, borderRadius: 0.75, whiteSpace: 'nowrap',
                  bgcolor: 'success.main', color: 'success.contrastText', fontSize: 11,
                }}>{label}</Box>
              </Box>
          }))}
        </Box>)}
      </Box>
    </Box>
  </Paper>
}
