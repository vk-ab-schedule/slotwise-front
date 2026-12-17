import { Alert, Button, Stack } from '@mui/material'
import DownloadOutlined from '@mui/icons-material/DownloadOutlined'
import { useState } from 'react'
import { readPersonalCalendar } from '../api/client'
import { errorMessage } from '../api/errors'
import { dateRange } from './dates'

export function CalendarExport({ week, timeZone }: { week: string; timeZone: string }) {
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState<{ severity: 'success' | 'info' | 'error'; text: string }>()

  async function download() {
    if (pending) return
    setPending(true)
    setNotice(undefined)
    try {
      const calendar = await readPersonalCalendar(dateRange(week, 7, timeZone))
      if (calendar === null) {
        setNotice({ severity: 'info', text: 'На выбранную неделю нет опубликованных событий для экспорта.' })
        return
      }
      const url = URL.createObjectURL(new Blob([calendar], { type: 'text/calendar;charset=UTF-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'slotwise-schedule.ics'
      try {
        document.body.append(link)
        link.click()
      } finally {
        link.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
      setNotice({ severity: 'success', text: 'Файл передан браузеру для скачивания. После изменений расписания скачайте свежий файл. Поведение при повторном импорте зависит от календаря.' })
    } catch (cause) {
      setNotice({ severity: 'error', text: `Не удалось скачать расписание. ${errorMessage(cause)}` })
    } finally {
      setPending(false)
    }
  }

  return <Stack gap={1} alignItems="flex-start">
    <Button variant="outlined" startIcon={<DownloadOutlined />} disabled={pending} onClick={() => void download()}>
      {pending ? 'Готовим файл…' : 'Скачать неделю (.ics)'}
    </Button>
    {notice && <Alert severity={notice.severity} onClose={() => setNotice(undefined)}>{notice.text}</Alert>}
  </Stack>
}
