import { useLocation, useNavigate } from 'react-router-dom'
import { Segments } from './ui'

const PAGES = [['/settings', 'Business'], ['/settings/look', 'Look'], ['/settings/app', 'App and alerts']]

export default function SettingsNav() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  return <Segments label="Settings pages" value={pathname} options={PAGES} onChange={to => navigate(to, { replace: true })} className="md:self-start md:min-w-[420px]" />
}
