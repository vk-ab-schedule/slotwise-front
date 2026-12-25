import { Alert, Stack, Typography } from '@mui/material'
import type { Assignment } from './model'

export function UnassignedExplanation({ issues }: { issues: Assignment['issues'] }) {
  const limits = issues.filter(issue => ['CPSAT_DIAGNOSTICS_INCOMPLETE', 'CPSAT_NO_EXPLANATION'].includes(issue.code))
  const suggestions = issues.filter(issue => issue.code.startsWith('CPSAT_') && !limits.includes(issue))
  const reasons = issues.filter(issue => !issue.code.startsWith('CPSAT_'))

  return <Stack component="section" aria-label="Почему событие не назначено" gap={1.5}>
    {limits.length > 0
      ? <Alert severity="warning">{limits.map((issue, index) => <Typography key={index} variant="body2">{issue.message}</Typography>)}</Alert>
      : <Alert severity="info">{issues.length
        ? 'Диагностика ограничена проверенными условиями для этого варианта.'
        : 'Диагностика недоступна. Для события нет подробного объяснения.'}</Alert>}
    {reasons.length > 0 && <IssueList title="Причины" issues={reasons} />}
    {suggestions.length > 0 && <IssueList title="Подсказки" issues={suggestions} />}
  </Stack>
}

function IssueList({ title, issues }: { title: string; issues: Assignment['issues'] }) {
  return <div>
    <Typography variant="subtitle2" component="h3">{title}</Typography>
    <Stack component="ul" gap={0.5} sx={{ my: 0.5, pl: 3 }}>
      {issues.map((issue, index) => <Typography component="li" variant="body2" key={index}>{issue.message}</Typography>)}
    </Stack>
  </div>
}
