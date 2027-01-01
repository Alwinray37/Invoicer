import { Link } from 'react-router-dom'
import { PageHead } from '../components/ui'

export default function NotFound({ what = 'Page', to = '/' }) {
  return (
    <>
      <PageHead title={`${what} not found`} back={['Back', to]} />
      <p>It may have been deleted, or the link may be wrong.</p>
      <Link to={to} className="btn-secondary self-start">Go back</Link>
    </>
  )
}
