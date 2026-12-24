import { expect, test, type Page, type Browser } from '@playwright/test'

const studentEmail = 'demo-s-42-s0011@demo.slotwise.ru'
const group = 'demo-s-42-P3410'
const title = `Консультация по дисциплине · ${group}`
const room = 'Ломоносова 9 · 1201 (demo-s-42)'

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

async function prepare(browser: Browser, baseURL: string | undefined, admin: Page) {
  const organizer = await browser.newPage({ baseURL })
  const student = await browser.newPage({ baseURL })
  const email = process.env.SLOTWISE_ADMIN_EMAIL
  const password = process.env.SLOTWISE_ADMIN_PASSWORD
  if (!email || !password) throw new Error('Укажите SLOTWISE_ADMIN_EMAIL и SLOTWISE_ADMIN_PASSWORD')

  const name = `T4 ${crypto.randomUUID()}`
  const now = new Date(Date.now() + 3 * 3600_000)
  const date = (days: number) => new Date(now.getTime() + days * 86400_000).toISOString().slice(0, 10)
  const day = date(7 - (now.getUTCDay() || 7) + 1)

  await login(admin, email, password)
  await admin.getByRole('link', { name: 'Загрузить JSON' }).click()
  await button(admin, 'Загрузить демо-данные').click()
  await expect(admin.getByText(/Демо-данные S загружены/)).toBeVisible()

  await login(organizer, 'demo-s-42-organizer@demo.slotwise.ru')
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
  await choose(organizer, 'Ресурсы', '1201 (demo-s-42) · 60 мест', true)
  await button(organizer, 'Сохранить аудитории').click()
  await organizer.getByRole('link', { name: 'К событиям сессии' }).click()
  await choose(organizer, 'Тип события', 'Консультация по дисциплине')
  await choose(organizer, 'Группы сессии', group, true)
  await choose(organizer, 'Дисциплина', 'Базы данных (demo-s-42)')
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
  return { name, day, organizer, student }
}

async function publish(page: Page) {
  await button(page, 'Запуск расчёта').click()
  await button(page, 'Проверить данные').click()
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

test('Участник видит опубликованное назначение в Моём расписании', async ({ browser, page, baseURL }) => {
  const { day, organizer, student } = await prepare(browser, baseURL, page)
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
