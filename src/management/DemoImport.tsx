import { Alert, Button, Stack, TextField } from '@mui/material'
import { useState } from 'react'
import { api } from '../api/client'
import { errorMessage } from './repository'

export function DemoImport() {
  const [seed, setSeed] = useState('42')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const valid = seed.trim() !== '' && Number.isSafeInteger(Number(seed))

  async function load() {
    setPending(true)
    setError('')
    setSuccess('')
    try {
      const { result } = await api('post', '/api/admin/demo-data', { body: { dataset: 'S', seed: Number(seed) } })
      if (result.applied && !result.summary.rejected) {
        setSuccess(`Демо-данные S загружены. Организатор: demo-s-${Number(seed)}-organizer@demo.slotwise.ru`)
      } else {
        setError('Проверьте данные вуза. Не удалось импортировать весь демо-набор.')
      }
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  return <Stack gap={1.5}>
    <Stack direction="row" gap={2} alignItems="center">
      <TextField label="Seed демо-набора S" type="number" value={seed} disabled={pending}
        error={!valid} helperText={!valid ? 'Введите целое число' : undefined}
        onChange={event => { setSeed(event.target.value); setError(''); setSuccess('') }} />
      <Button variant="outlined" disabled={pending || !valid} onClick={() => void load()}>
        {pending ? 'Загрузка…' : 'Загрузить демо-данные'}
      </Button>
    </Stack>
    {error && <Alert severity="error">{error}</Alert>}
    {success && <Alert severity="success">{success}</Alert>}
  </Stack>
}
