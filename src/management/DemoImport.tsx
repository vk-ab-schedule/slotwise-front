import { Alert, Button, Card, CardActionArea, CardContent, CircularProgress, Stack, TextField, Typography } from '@mui/material'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { authStore } from '../auth/authStore'
import { demoKey, demoPlan, prepareDemo, profiles, type Demo } from './demoSession'
import { errorMessage } from './repository'

export function DemoImport() {
  const navigate = useNavigate()
  const [dataset, setDataset] = useState<Demo['dataset']>('S')
  const [seed, setSeed] = useState(() => String(Date.now()))
  const [loaded, setLoaded] = useState<Demo>()
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const valid = seed.trim() !== '' && Number.isSafeInteger(Number(seed))

  async function load() {
    setPending('Загружаем данные вуза…')
    setError('')
    setLoaded(undefined)
    try {
      const demo = { dataset, seed: Number(seed) }
      const { result } = await api('post', '/api/admin/demo-data', { body: demo })
      if (!result.applied || result.summary.rejected) {
        throw new Error('Часть записей отклонена. Выберите новый seed и повторите импорт.')
      }
      setLoaded(demo)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setPending('')
    }
  }

  async function start(demo: Demo) {
    setPending('Проверяем группы, аудитории и шаблоны…')
    setError('')
    try {
      const plan = await demoPlan(demo)
      await authStore.logout()
      if (authStore.isAuthenticated) throw new Error(authStore.error)
      if (await authStore.login(`${demoKey(demo)}-organizer@demo.slotwise.ru`, 'demo-password')) {
        const report = (demoProgress: string, error?: string) =>
          navigate('/organizer/sessions', { replace: true, state: { demoProgress, error } })
        report('Готовим сессию и ресурсы…')
        try {
          const id = await prepareDemo(plan, report)
          navigate(`/organizer/schedule/${id}`, { replace: true })
        } catch (cause) {
          report('Ошибка подготовки', errorMessage(cause))
        }
      }
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setPending('')
    }
  }

  return <Stack gap={2}>
    <Typography variant="h5">Быстрая демонстрация</Typography>
    <Typography color="text.secondary">Выберите набор для тестовой базы. После загрузки можно сразу запустить расчёт или настроить сессию вручную.</Typography>
    <Stack direction={{ xs: 'column', md: 'row' }} gap={1.5}>
      {(Object.keys(profiles) as Demo['dataset'][]).map(key => {
        const profile = profiles[key]
        return <Card key={key} variant="outlined" sx={{ flex: 1, borderColor: key === dataset ? 'primary.main' : 'divider',
          bgcolor: key === dataset ? 'action.selected' : 'background.paper' }}>
          <CardActionArea disabled={!!pending} aria-pressed={key === dataset} onClick={() => {
            setDataset(key)
            setLoaded(undefined)
            setError('')
          }}>
            <CardContent>
              <Typography variant="subtitle2" color="primary">{key} · {profile.label}</Typography>
              <Typography variant="h5">{profile.events} событий</Typography>
              <Typography variant="body2" color="text.secondary">Групп: {profile.groups} · Недель: {profile.weeks}</Typography>
            </CardContent>
          </CardActionArea>
        </Card>
      })}
    </Stack>
    <Stack direction="row" gap={1.5} flexWrap="wrap" alignItems="center">
      <TextField label={`Seed демо-набора ${dataset}`} type="number" value={seed} disabled={!!pending}
        error={!valid} helperText={!valid ? 'Введите целое число' : undefined}
        onChange={event => { setSeed(event.target.value); setError(''); setLoaded(undefined) }} />
      <Button disabled={!!pending} onClick={() => { setSeed(String(Date.now())); setLoaded(undefined); setError('') }}>Новый seed</Button>
      <Button variant="contained" disabled={!!pending || !valid} onClick={() => void load()}>Загрузить демо-данные</Button>
    </Stack>
    {pending && <Stack direction="row" alignItems="center" gap={1} role="status"><CircularProgress size={20} />{pending}</Stack>}
    {error && <Alert severity="error">{error}</Alert>}
    {loaded && <Alert severity="success">
      <Stack gap={1}>
        <Typography>Демо-данные {loaded.dataset} загружены. Организатор: {demoKey(loaded)}-organizer@demo.slotwise.ru</Typography>
        <Typography variant="body2">При запуске расчёта вы выйдете из учётной записи администратора и откроете черновик как демо-организатор. Пароль для ручного входа — demo-password.</Typography>
        <Button variant="contained" sx={{ alignSelf: 'flex-start' }} disabled={!!pending} onClick={() => void start(loaded)}>
          Создать сессию и рассчитать
        </Button>
      </Stack>
    </Alert>}
  </Stack>
}
