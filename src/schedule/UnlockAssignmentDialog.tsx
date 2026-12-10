import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material'
import { useState } from 'react'
import { errorMessage, hasStatus } from '../api/errors'
import { ErrorNotice } from '../management/components'
import type { Assignment, AssignmentUpdate, Variant } from './model'
import { unlockAssignment } from './repository'

export function UnlockAssignmentDialog({ variant, assignment, onClose, onSaved, onStale, onReload }: {
  variant: Variant; assignment: Assignment
  onClose: () => void; onSaved: (result: AssignmentUpdate) => void; onStale: () => void; onReload: () => void
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [stale, setStale] = useState(false)

  async function submit() {
    if (pending || stale) return
    setPending(true)
    setError('')
    try {
      onSaved(await unlockAssignment(variant.id, variant.version, assignment))
    } catch (cause) {
      const reason = errorMessage(cause)
      setError(hasStatus(cause, 422) ? `Сервер отклонил снятие фиксации.\n${reason}` : reason)
      if (hasStatus(cause, 409)) {
        setStale(true)
        onStale()
      }
    } finally {
      setPending(false)
    }
  }

  return <Dialog open fullWidth maxWidth="sm" onClose={pending ? undefined : onClose} aria-labelledby="unlock-assignment-title">
    <DialogTitle id="unlock-assignment-title">Снять фиксацию назначения</DialogTitle>
    <DialogContent dividers>
      <Stack gap={1.5}>
        <Typography>{assignment.title}</Typography>
        <Typography variant="body2">После снятия фиксации следующий расчёт сможет перенести событие.</Typography>
        <ErrorNotice error={error} />
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button onClick={onClose} disabled={pending}>Отмена</Button>
      {stale && <Button onClick={onReload}>Обновить вариант</Button>}
      <Button variant="contained" disabled={pending || stale} onClick={() => void submit()}>
        {pending ? 'Снимаем фиксацию…' : 'Снять фиксацию'}
      </Button>
    </DialogActions>
  </Dialog>
}
