import { useEffect, useRef, useState } from 'react'
import { useAction, useMutation } from 'convex/react'
import { toast } from 'sonner'
import { api } from '../../convex/_generated/api'
import { FONTS, TEMPLATES } from '../../convex/lib/look'
import Paper from '../components/Paper'
import SettingsNav from '../components/SettingsNav'
import { Check, Field, FormError, Mark, MoneyBar, PageHead, Segments, Tag } from '../components/ui'
import { addDays } from '../lib/dates'
import { fontFamily, lookStyle } from '../lib/look'
import { colorsOf, logoFrom, lookFrom } from '../lib/picture'
import { useBook } from '../lib/useBook'
import { useSave } from '../lib/useSave'

const PRESETS = [
  ['Lime', '#c8f04a', '#0e0e0e', '#eef0ea'],
  ['Harbor', '#1f5f8b', '#12324a', '#eef2f5'],
  ['Forest', '#2f6b4f', '#1d3b2f', '#eff2ec'],
  ['Clay', '#d9683c', '#3a2a24', '#f4f0ed'],
  ['Plum', '#6d3b7d', '#2f1b38', '#f3eff4'],
  ['Sun', '#ffc83d', '#22252b', '#f3f2ee'],
  ['Sky', '#8fd0f5', '#16324f', '#eef3f6'],
  ['Rose', '#e98aa5', '#4a1d2c', '#f6f0f1'],
  ['Graphite', '#2c2f33', '#2c2f33', '#f0f0f1'],
]
const FONT_LIST = Object.entries(FONTS)
const MONEY = { price: 4000, paid: 1500, awaiting: 900, ready: 800 }

/** A made-up invoice, from the user's own business. */
function sampleDoc({ settings, today }, look) {
  return {
    look, type: 'invoice', number: '1042', status: 'unpaid', currency: settings.currency, billing_type: 'hourly',
    issued_date: today, due_date: addDays(today, settings.terms_days), total_hours: 20, total_amount: 1900, paid: 0, notes: '',
    items: [['Design and layout', 7, 665], ['Home page build', 8, 760], ['Header and menu', 5, 475]].map(([description, hours, amount], i) => ({ description, hours, amount, date: addDays(today, -3 - i) })),
    from: { name: settings.business_name || 'Your business', email: settings.email, address: settings.address, payment_details: settings.payment_details },
    to: { name: 'Sample Client', contact_name: 'Alex Morgan', address: '18 Wharf Road' },
  }
}

/** Something drawn `width` wide and shrunk to fit. Only to look at. */
function Shrunk({ width, className, children }) {
  const box = useRef(null)
  const [scale, setScale] = useState(0)
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / width))
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [width])
  return (
    <div ref={box} aria-hidden="true" inert="" className={`overflow-hidden ${className}`}>
      <div style={{ width, transform: `scale(${scale})`, transformOrigin: '0 0', visibility: scale ? undefined : 'hidden' }}>{children}</div>
    </div>
  )
}

function AppSample({ look }) {
  return (
    <div style={lookStyle(look)} className="bg-paper text-ink font-body p-6 flex flex-col gap-4">
      <span className="flex items-center justify-between"><span className="font-display font-bold text-[30px]">Today</span><Mark size={34} /></span>
      <div className="bg-accent text-on-accent rounded-card p-5 flex items-end justify-between gap-3">
        <span className="flex flex-col gap-1.5"><span className="font-semibold text-[17px]">Ready to bill</span><span className="money text-[40px]">$1,930.00</span></span>
        <span className="btn-on-accent">Bill this</span>
      </div>
      <div className="bg-white rounded-card p-5 flex flex-col gap-3">
        <span className="flex justify-between"><strong className="font-semibold text-[17px]">Website redesign</strong><Tag>Active</Tag></span>
        <MoneyBar money={MONEY} />
        <span className="flex gap-2.5 pt-1"><span className="btn-secondary flex-1">View job</span><span className="btn-primary flex-1">Log work</span></span>
      </div>
    </div>
  )
}

function Color({ label, hint, value, onChange }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return (
    <div className="flex items-center gap-3">
      <input type="color" aria-label={`${label}, color picker`} value={value} onChange={e => onChange(e.target.value)} className="w-11 h-11 shrink-0 cursor-pointer rounded-full border border-field bg-transparent p-0 overflow-hidden [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:border-0 [&::-moz-color-swatch]:border-0" />
      <span className="flex-1 min-w-0 flex flex-col"><strong className="font-semibold">{label}</strong><span className="text-sm text-muted">{hint}</span></span>
      <input
        aria-label={label} value={text} maxLength={7} spellCheck={false} autoCapitalize="none"
        onChange={e => {
          const typed = e.target.value.trim()
          setText(typed)
          const full = typed.startsWith('#') ? typed : `#${typed}`
          if (/^#[0-9a-f]{6}$/i.test(full)) onChange(full.toLowerCase())
        }}
        onBlur={() => setText(value)} className="input !w-[104px]"
      />
    </div>
  )
}

function FontPick({ label, heading, value, onChange }) {
  const fonts = FONT_LIST.filter(([, font]) => heading || !font.headingOnly)
  return (
    <div>
      <h3 className="label">{label}</h3>
      <div role="group" aria-label={label} className="flex gap-2 overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0 md:flex-wrap pb-1 [scrollbar-width:none]">
        {fonts.map(([id, { name }]) => (
          <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className={`shrink-0 min-h-[64px] px-4 rounded-field border text-left flex flex-col justify-center transition active:scale-[0.97] ${value === id ? 'border-ink ring-1 ring-ink' : 'border-field'}`}>
            <span aria-hidden="true" className="text-[22px] leading-tight" style={{ fontFamily: fontFamily(id), fontWeight: heading ? 700 : 400 }}>{heading ? 'Invoice' : 'Aa 123'}</span>
            <span className="text-[13px] text-muted">{name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function Logo({ onColor }) {
  const { look } = useBook()
  const saveLogo = useAction(api.brand.saveLogo)
  const removeLogo = useMutation(api.brand.removeLogo)
  const { busy, error, save } = useSave()
  const [colors, setColors] = useState([])
  const file = useRef(null)
  useEffect(() => {
    let current = true
    setColors([])
    if (look.logo_url) colorsOf(look.logo_url).then(found => current && setColors(found), err => console.error(err))
    return () => { current = false }
  }, [look.logo_url])
  return (
    <section className="card flex flex-col gap-4">
      <h2>Logo</h2>
      <div className="flex flex-wrap items-center gap-3">
        {look.logo_url && <img src={look.logo_url} alt="Your logo" className="h-14 max-w-[200px] object-contain" />}
        <input
          ref={file} type="file" accept="image/*" aria-label="Logo file" className="sr-only" tabIndex={-1}
          onChange={async e => {
            const [picked] = e.target.files
            e.target.value = ''
            if (picked && await save(async () => saveLogo({ png: await logoFrom(picked) }))) toast('Logo saved')
          }}
        />
        <button type="button" disabled={busy} className="btn-secondary" onClick={() => file.current.click()}>{busy ? 'Saving…' : look.logo_url ? 'Change logo' : 'Add your logo'}</button>
        {look.logo_url && <button type="button" disabled={busy} className="link" onClick={() => save(() => removeLogo())}>Remove</button>}
      </div>
      <p className="text-sm text-muted">{look.logo_url ? 'Changing or removing it also takes it out of emails you have already sent.' : 'Shown on invoices, estimates and emails. A wide picture with a clear background looks best.'}</p>
      {colors.length > 0 && (
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-sm font-semibold">Colors from your logo</span>
          {colors.map(color => <button key={color} type="button" aria-label={`Use ${color}`} onClick={() => onColor(color)} className="w-11 h-11 rounded-full border border-field transition active:scale-90" style={{ background: color }} />)}
        </div>
      )}
      <FormError>{error}</FormError>
    </section>
  )
}

/** Colors, fonts, corners and the invoice template, with a picture of the result. */
export default function LookPage() {
  const book = useBook()
  const { logo_url, ...saved } = book.look
  const saveLook = useMutation(api.brand.save)
  const { busy, error, save } = useSave()
  const [draft, setDraft] = useState(saved)
  const [view, setView] = useState('invoice')
  const changed = JSON.stringify(draft) !== JSON.stringify(saved)
  const change = (fields, show) => {
    setDraft({ ...draft, ...fields })
    if (show) setView(show)
  }
  const look = { ...draft, logo_url }
  const samePreset = ([, accent, button, paper]) => draft.accent === accent && draft.button === button && draft.paper === paper

  return (
    <form
      className="contents"
      onSubmit={async e => {
        e.preventDefault()
        if (await save(() => saveLook({ look: draft }))) toast('Look saved')
      }}
    >
      <PageHead title="Settings" back={['Today', '/']} acts={[{ label: busy ? 'Saving…' : 'Save look', short: 'Save', type: 'submit', disabled: busy || !changed, primary: true }]} />
      <SettingsNav />
      <FormError>{error}</FormError>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:gap-5 items-start lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
        {/* The result stays in view while the choices scroll under it. */}
        <div className="lg:order-2 sticky top-[calc(50px+env(safe-area-inset-top))] md:top-6 z-[5] max-md:-mx-4 max-md:px-4 max-md:bg-paper max-md:pb-3 flex flex-col gap-3">
          <Shrunk width={640} className="rounded-card border border-border bg-white [&_article]:shadow-none h-[176px] md:h-[min(600px,70vh)]">
            {view === 'invoice' ? <Paper doc={sampleDoc(book, look)} /> : <AppSample look={look} />}
          </Shrunk>
          <Segments label="Preview" value={view} onChange={setView} options={[['invoice', 'Your invoice'], ['app', 'Your app']]} />
        </div>

        <div className="flex flex-col gap-4 md:gap-5 min-w-0">
          <section className="card flex flex-col gap-4">
            <h2>Invoice template</h2>
            <div role="group" aria-label="Invoice template" className="flex gap-3 overflow-x-auto -mx-4 px-4 py-1 md:mx-0 md:px-0.5 md:grid md:grid-cols-5 [scrollbar-width:none]">
              {Object.entries(TEMPLATES).map(([id, name]) => (
                <button key={id} type="button" aria-label={name} aria-pressed={draft.template === id} onClick={() => change({ template: id }, 'invoice')} className="w-[104px] md:w-auto shrink-0 flex flex-col gap-1.5 text-left transition active:scale-[0.97]">
                  <Shrunk width={600} className={`w-full aspect-[3/4] rounded border bg-white ${draft.template === id ? 'border-ink ring-2 ring-ink' : 'border-field'}`}>
                    <Paper doc={sampleDoc(book, { ...look, template: id })} />
                  </Shrunk>
                  <span className={`text-sm ${draft.template === id ? 'font-semibold' : 'text-muted'}`}>{name}</span>
                </button>
              ))}
            </div>
            <p className="text-sm text-muted">Used for the page your client opens, the PDF and estimates. Changing it also changes invoices you have already sent.</p>
          </section>

          <Logo onColor={color => change(lookFrom(color))} />

          <section className="card flex flex-col gap-4">
            <h2>Colors</h2>
            <div role="group" aria-label="Ready-made colors" className="flex gap-3 overflow-x-auto -mx-4 px-4 py-1 md:mx-0 md:px-0.5 md:flex-wrap [scrollbar-width:none]">
              {PRESETS.map(preset => {
                const [name, accent, button, paper] = preset
                return (
                  <button key={name} type="button" aria-label={name} aria-pressed={samePreset(preset)} onClick={() => change({ accent, button, paper })} className="shrink-0 w-[62px] flex flex-col items-center gap-1.5 transition active:scale-[0.95]">
                    <span className={`w-[52px] h-[52px] rounded-full overflow-hidden border flex ${samePreset(preset) ? 'border-ink ring-2 ring-ink ring-offset-2' : 'border-field'}`}><span className="flex-1" style={{ background: accent }} /><span className="w-[38%]" style={{ background: button }} /></span>
                    <span className="text-[13px]">{name}</span>
                  </button>
                )
              })}
            </div>
            <Color label="Brand color" hint="Invoice headers and highlights" value={draft.accent} onChange={accent => change({ accent })} />
            <Color label="Buttons" hint="Text uses a dark version of it" value={draft.button} onChange={button => change({ button })} />
            <Color label="Background" hint="Kept light, so text stays readable" value={draft.paper} onChange={paper => change({ paper }, 'app')} />
          </section>

          <section className="card flex flex-col gap-4">
            <h2>Fonts and corners</h2>
            <FontPick label="Headings" heading value={draft.heading} onChange={heading => change({ heading })} />
            <FontPick label="Everything else" value={draft.text} onChange={text => change({ text })} />
            <div>
              <h3 className="label">Corners</h3>
              <Segments label="Corners" value={draft.corners} onChange={corners => change({ corners }, 'app')} options={[['square', 'Square'], ['soft', 'Soft'], ['round', 'Round']]} className="border border-field" />
            </div>
          </section>

          <section className="card flex flex-col gap-4">
            <h2>On the invoice</h2>
            <Field label="Title" maxLength={30} placeholder="Invoice" hint="Some countries need “Tax invoice”." value={draft.invoice_title} onChange={e => change({ invoice_title: e.target.value }, 'invoice')} />
            <Field label="Footer" as="textarea" rows={2} maxLength={300} placeholder="Thank you for your business." value={draft.invoice_footer} onChange={e => change({ invoice_footer: e.target.value }, 'invoice')} />
            <div>
              <Check label="Show hours" checked={draft.show_hours} onChange={e => change({ show_hours: e.target.checked }, 'invoice')} />
              <Check label="Show the date of each piece of work" checked={draft.show_dates} onChange={e => change({ show_dates: e.target.checked }, 'invoice')} />
            </div>
          </section>
        </div>
      </div>
    </form>
  )
}
