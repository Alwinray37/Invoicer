import { useNavigate } from 'react-router-dom'

export default function NotFound({ what }) {
  const navigate = useNavigate()
  return (
    <div className="min-h-screen bg-paper flex flex-col items-center justify-center gap-4">
      <p className="font-display font-semibold">{what} not found</p>
      <button onClick={() => navigate('/')} className="btn-secondary text-sm">← Back to jobs</button>
    </div>
  )
}
