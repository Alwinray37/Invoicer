const SHAPES = {
  today: <><circle cx="10" cy="10" r="7" /><path d="M10 6v4l3 2" /></>,
  jobs: <><rect x="3" y="4" width="4" height="12" rx="1" /><rect x="9" y="4" width="4" height="8" rx="1" /><path d="M16 4v5" /></>,
  clients: <><circle cx="10" cy="7" r="3.2" /><path d="M3.8 17c.7-3.4 3-5 6.2-5s5.5 1.6 6.2 5" /></>,
  invoice: <><path d="M5 3h10v14l-2.5-1.6L10 17l-2.5-1.6L5 17z" /><path d="M8 7h4M8 10.5h4" /></>,
  settings: <><path d="M3 6h8M15 6h2M3 14h2M9 14h8" /><circle cx="13" cy="6" r="2" /><circle cx="7" cy="14" r="2" /></>,
  plus: <path d="M10 4v12M4 10h12" />,
  back: <path d="M12.5 4.5 7 10l5.5 5.5" />,
  next: <path d="M7.5 4.5 13 10l-5.5 5.5" />,
  send: <path d="M17 3 9 11M17 3l-5 14-3-6-6-3z" />,
  download: <path d="M10 3v10M6 9.5l4 4 4-4M4 17h12" />,
  edit: <path d="M4 16l.8-3.4L13 4.4l2.6 2.6-8.2 8.2z" />,
  coins: <><circle cx="10" cy="10" r="7" /><path d="M12.3 7.8c-.4-.8-1.2-1.2-2.3-1.2-1.3 0-2.3.6-2.3 1.7 0 2.4 4.7 1 4.7 3.4 0 1.1-1 1.7-2.4 1.7-1.2 0-2.1-.5-2.5-1.3M10 5.4v9.2" /></>,
  clock: <><circle cx="10" cy="10.5" r="6.5" /><path d="M10 7v3.5h3M8 2h4" /></>,
  phone: <path d="M6.5 3.5 8.6 7 7 8.8c.9 1.9 2.3 3.3 4.2 4.2L13 11.4l3.5 2.1c-.1 2-1.3 3.1-3.1 3C8 16 4 12 3.500 6.600c-.1-1.800 1-3 3-3.100z" />,
  mail: <><rect x="3" y="5" width="14" height="10.500" rx="1.500" /><path d="m3.500 6.500 6.500 5 6.500-5" /></>,
  bell: <path d="M5 14V9a5 5 0 0 1 10 0v5l1.300 1.300H3.700zM8.500 17.500h3" />,
  check: <path d="m4.500 10.500 3.700 3.700 7.300-8" />,
  palette: <><path d="M10 3a7 7 0 1 0 0 14c1.400 0 1.700-.9 1.300-1.800-.5-1.300.2-2.200 1.500-2.200H14a3 3 0 0 0 3-3c0-3.900-3.100-7-7-7z" /><path d="M7 8.500h.01M10 6.500h.01M13 8.500h.01M6.500 12h.01" /></>,
  share: <path d="M10 12V3M6.800 6 10 2.800 13.200 6M6 9H4.500v8h11V9H14" />,
}

export default function Icon({ name, size = 20 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">{SHAPES[name]}</svg>
  )
}
