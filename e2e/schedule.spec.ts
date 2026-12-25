import { expect, test as base, type Page } from '@playwright/test'

function button(page: Page, name: string | RegExp) {
  return page.getByRole('button', { name, exact: true })
}

async function login(page: Page, email: string, password = 'demo-password') {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Пароль').fill(password)
  await button(page, 'Войти').click()
  await expect(button(page, 'Выйти')).toBeVisible()
}

async function choose(page: Page, field: string, option: string, multiple = false) {
  await page.getByRole('combobox', { name: field }).click()
  await page.getByRole('option', { name: option, exact: true }).click()
  if (multiple) await page.keyboard.press('Escape')
}

async function loginAdmin(admin: Page) {
  const email = process.env.SLOTWISE_ADMIN_EMAIL
  const password = process.env.SLOTWISE_ADMIN_PASSWORD
  if (!email || !password) throw new Error('Укажите SLOTWISE_ADMIN_EMAIL и SLOTWISE_ADMIN_PASSWORD')

  await login(admin, email, password)
  await admin.getByRole('link', { name: 'Быстрая демонстрация' }).click()
}

async function prepare(admin: Page, organizer: Page, student: Page) {
  const seed = String(Date.now())
  const dataset = `demo-s-${seed}`
  const group = `${dataset}-P3410`
  const title = `Консультация по дисциплине · ${group}`
  const studentEmail = `${dataset}-s0011@demo.slotwise.ru`
  const name = `T4 ${seed}`
  const now = new Date(Date.now() + 3 * 3600_000)
  const date = (days: number) => new Date(now.getTime() + days * 86400_000).toISOString().slice(0, 10)
  const day = date(8 - (now.getUTCDay() || 7))

  await loginAdmin(admin)
  await admin.getByLabel('Seed демо-набора S').fill(seed)
  await button(admin, 'Загрузить демо-данные').click()
  await expect(admin.getByText(/Демо-данные S загружены/)).toBeVisible()

  await login(organizer, `${dataset}-organizer@demo.slotwise.ru`)
  await organizer.getByRole('link', { name: 'Новая сессия' }).click()
  for (const [label, value] of Object.entries({
    Название: name,
    'Первый день периода': day,
    'Последний день периода': day,
    'Конец рабочего дня': '10:00',
    'Начало сбора занятости': `${date(-1)}T00:00`,
    'Конец сбора занятости': `${date(1)}T00:00`,
  })) await organizer.getByLabel(label).fill(value)
  await button(organizer, 'Создать и продолжить').click()
  await choose(organizer, 'Группы', group, true)
  await button(organizer, 'Сохранить участников').click()
  await choose(organizer, 'Ресурсы', `1201 (${dataset}) · 60 мест`, true)
  await button(organizer, 'Сохранить аудитории').click()
  await organizer.getByRole('link', { name: 'К событиям сессии' }).click()
  await choose(organizer, 'Тип события', 'Консультация по дисциплине')
  await choose(organizer, 'Группы сессии', group, true)
  await choose(organizer, 'Дисциплина', `Базы данных (${dataset})`)
  await button(organizer, 'Создать события').click()
  await expect(organizer.getByRole('row').filter({ hasText: title })).toBeVisible()

  await login(student, studentEmail)
  await choose(student, 'Сессия', name)
  await button(student, 'Отправить занятость').click()
  await expect(student.getByText('Отправлено', { exact: true })).toBeVisible()
  await organizer.getByRole('tab', { name: 'Сбор занятости' }).click()
  await expect(organizer.getByText(/Ответили 1 из/)).toBeVisible()
  await button(organizer, 'Закрыть сбор').click()
  await button(organizer, 'Подтвердить закрытие').click()
  await expect(organizer.getByText('Сбор закрыт', { exact: true })).toBeVisible()
  await organizer.getByRole('link', { name: 'Расписание и расчёт' }).click()
  return { name, day, title, studentEmail, room: `Ломоносова 9 · 1201 (${dataset})` }
}

async function publish(page: Page) {
  await button(page, 'Запуск расчёта').click()
  const precheck = button(page, 'Проверить данные')
  await expect(precheck).toBeEnabled()
  await precheck.press('Enter')
  await expect(page.getByText(/Предпроверка завершена|Замечаний предпроверки/)).toBeVisible()
  await button(page, /^Запустить (расчёт|с предупреждениями)$/).click()
  await expect(page.getByText('Расчёт завершён', { exact: true })).toBeVisible({ timeout: 60_000 })
  await button(page, 'Открыть вариант').click()
  await expect(page.getByText('Неназначенные события: 0')).toBeVisible()
  const variant = await page.getByText(/^Вариант \d+ ·/).innerText()
  await button(page, 'Опубликовать').click()
  await button(page, 'Подтвердить публикацию').click()
  await expect(page.getByText('Расписание опубликовано.')).toBeVisible()
  return variant
}

const test = base.extend<{ organizer: Page; student: Page }>({
  organizer: async ({ browser, baseURL }, provide) => {
    const page = await browser.newPage({ baseURL })
    await provide(page)
    await page.close()
  },
  student: async ({ browser, baseURL }, provide) => {
    const page = await browser.newPage({ baseURL })
    await provide(page)
    await page.close()
  },
})

test('Участник видит опубликованное назначение в Моём расписании', async ({ page, organizer, student }) => {
  const { day, title, studentEmail, room } = await prepare(page, organizer, student)
  await publish(organizer)
  await button(student, 'Выйти').click()
  await login(student, studentEmail)
  await student.getByRole('link', { name: 'Моё расписание' }).click()
  await button(student, 'Следующая неделя').click()
  const row = student.getByRole('row').filter({ hasText: title })
  const date = new Date(day).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
  await expect(row.getByRole('cell', { name: `${date} · 09:00–10:00` })).toBeVisible()
  await expect(row.getByRole('cell', { name: room })).toBeVisible()
})

test('После смены публикации запрос требует нового предпросмотра', async ({ page, organizer, student }) => {
  const { name, title } = await prepare(page, organizer, student)
  const firstVariant = await publish(organizer)
  await student.getByRole('link', { name: 'Мои запросы' }).click()
  await choose(student, 'Сессия', name)
  await student.getByLabel('Причина').fill('Нужен перенос консультации')
  const check = button(student, 'Проверить затронутые события')
  const send = button(student, 'Отправить запрос')
  const preview = student.getByRole('alert').filter({ hasText: title })
  await check.click()
  await expect(preview).toBeVisible()
  await expect(send).toBeEnabled()

  await organizer.reload()
  expect(await publish(organizer)).not.toBe(firstVariant)
  const response = student.waitForResponse(res =>
    res.request().method() === 'POST' && res.url().endsWith('/change-requests'))
  await send.click()
  const conflict = await response
  expect(conflict.status()).toBe(409)
  expect(await conflict.json()).toMatchObject({ code: 'PUBLICATION_CHANGED' })
  await expect(preview).toHaveCount(0)
  await expect(send).toHaveCount(0)
  await expect(check).toBeEnabled()
  await check.click()
  await expect(preview).toBeVisible()
  await expect(send).toBeEnabled()
})

test('Быстрая демонстрация готовит черновик из набора S', async ({ page }) => {
  await loginAdmin(page)
  await button(page, /^M ·/).click()
  await expect(page.getByLabel('Seed демо-набора M')).toBeVisible()
  await button(page, /^S ·/).click()
  await button(page, 'Загрузить демо-данные').click()
  await button(page, 'Создать сессию и рассчитать').click()
  await expect(page.getByText('Расчёт завершён', { exact: true })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText('Черновик расписания')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Метрики расписания' })).toContainText('/ 30')
  await expect(button(page, 'Опубликовать')).toBeEnabled()
})
