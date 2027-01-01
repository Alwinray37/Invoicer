import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Mark } from '../components/ui'

export const CONTACT = 'alwinray.dev@gmail.com'
const UPDATED = 'January 1, 2027' // change this whenever the text changes

const Contact = () => <a className="link" href={`mailto:${CONTACT}`}>{CONTACT}</a>
const List = ({ items }) => <ul className="list-disc pl-5 flex flex-col gap-1.5">{items.map((item, i) => <li key={i}>{item}</li>)}</ul>

// Keep this true. Anything new the app stores, or any new service it sends data
// to, has to be added here in the same pull request.
const privacy = {
  title: 'Privacy policy',
  intro: 'Invoicer helps people track their work and invoice their clients. It is a small service run by one person, called "we" here. This page says what it stores, why, and what you can ask us to do with it.',
  parts: [
    ['What we store about you', <>
      <List items={[
        'Your account: your email address and, if you sign in with Google, the name and picture Google shares. Sign-in records such as device, browser, IP address and time are kept by our sign-in provider.',
        'Invitations: the email address of anyone invited to open an account.',
        'Your business details: business name, email, address, and the payment details you choose to print on invoices, such as a bank account.',
        'Your look: the colors, fonts and invoice template you choose, and your logo if you add one.',
        'If you turn on notifications: an address and keys your browser makes so messages can reach that device, and a name such as "Safari on iPhone". Turning them off deletes these.',
        'Your work: clients, jobs, hours, estimates, invoices, payments you log, notes, to-dos, and a history of what was sent.',
      ]} />
      <p>Invoicer never handles payments and never asks for card numbers. Please don't type passwords, card numbers or government ID numbers into it.</p>
    </>],
    ['If you received an invoice or estimate', <>
      <p>The person who sent it typed in your name and contact details so they could bill you. We store them for that person. Ask them first if something is wrong or you want it removed, or write to us and we will pass it on.</p>
      <p>When you open a private link, we record that it was opened, when it was last opened, and about how many times. The sender can see that. They don't see your IP address or location.</p>
    </>],
    ['What we use it for', <p>Only to run Invoicer: to sign you in, show your records, make your invoices, send what you ask it to send, keep it secure and fix problems. We don't sell your data, show ads, or use tools that track you across other sites. We don't use your data to train AI.</p>],
    ['Who else handles it', <>
      <p>These companies process data so that Invoicer can work. They may store it in the United States or other countries.</p>
      <List items={[
        'Convex stores the records you make in Invoicer.',
        'Clerk handles sign-in and accounts.',
        'GitHub hosts the website, and sees the IP address of anyone who visits.',
        'Google confirms who you are if you choose to sign in with Google.',
        'If you turn on notifications, the company behind your browser (Apple, Google, Mozilla or Microsoft) delivers them. The text is encrypted, so it can\'t read it.',
        'Resend delivers emails, when they are sent by Invoicer and not from your own email app.',
      ]} />
      <p>Anyone who has a private link can see that invoice or estimate, so share links with care. You can turn a link off at any time. Your logo has a web address of its own, so that invoices and emails can show it, and anyone who has that address can see it. We would also share data if the law required it.</p>
    </>],
    ['Cookies', <p>Our sign-in provider uses cookies and browser storage to keep you signed in and to stop abuse. Invoicer itself keeps a little in your browser: your colors and fonts, so the app opens in them, whether you said "Not now" to installing it, and a copy of the app's own files so it opens faster. There are no advertising or analytics cookies.</p>],
    ['How long we keep it', <p>We keep your records for as long as you have an account. If you ask us to delete your account, we delete it and its records within 30 days. Copies in backups can last a little longer before they are removed.</p>],
    ['Keeping it safe', <p>Data is encrypted on its way to and from Invoicer, and each account can only reach its own records. The person who runs Invoicer can technically open the database, and does so only to fix a problem, keep the service secure, or answer a request from you. The admin page they use day to day shows only accounts (name, email, when you joined and were last active, and whether the account is suspended), open invitations, and how many emails were sent. It never shows your clients, jobs, invoices, amounts, notes or payment details. No service is perfectly secure. If a breach affects your data, we will tell you.</p>],
    ['Your choices', <>
      <p>You can correct most things in the app. You can also ask us for a copy of your data, to correct it, or to delete it. Write to <Contact /> from the address on your account and we will answer within 30 days. We won't treat you differently for asking.</p>
      <p>Depending on where you live, you may have more rights, including to object to how your data is used or to complain to your local data protection authority.</p>
    </>],
    ['Children', <p>Invoicer is for people running a business. It is not meant for anyone under 18.</p>],
    ['Changes', <p>If we change this policy, we will update the date at the top. If the change is important, we will also tell you by email or in the app before it takes effect.</p>],
    ['Contact', <p>Questions or requests: <Contact /></p>],
  ],
}

const terms = {
  title: 'Terms of use',
  intro: 'These are the rules for using Invoicer, a small service run by one person, called "we" here. By using it you agree to them. If you don\'t agree, please don\'t use it.',
  parts: [
    ['Your account', <p>Invoicer is invite-only for now. You must be at least 18. Keep access to your email account safe, because that is how you sign in, and tell us if you think someone else has got in. You are responsible for what happens in your account.</p>],
    ['Your data', <p>What you put into Invoicer stays yours. You let us store, copy and show it only as needed to run the service for you. You need to have the right to enter it, including your clients' details, and to follow the privacy and email laws that apply to you. The <Link className="link" to="/privacy">Privacy policy</Link> explains how we look after it.</p>],
    ['Your invoices', <p>You are responsible for your invoices, estimates and reminders: that amounts, taxes, payment details and dates are right, and that they go to the right person. Invoicer does the sums but is not an accountant, lawyer or tax adviser. It doesn't collect or hold money. Any deal or dispute is between you and your client. Check what your local law needs on an invoice, and keep your own copies of records you have to keep.</p>],
    ['What you can\'t do', <List items={[
      'Send false invoices, scams, spam, or anything illegal or harmful.',
      'Pretend to be another person or business.',
      'Try to get into other people\'s accounts or data, or get around limits.',
      'Overload, attack or disrupt the service.',
    ]} />],
    ['The service', <p>Invoicer is free and still changing. Features can change, break or go away, and it may be unavailable at times. If we ever plan to close it, we will try to give you at least 30 days to save your data.</p>],
    ['Ending', <p>You can stop at any time, and ask us to delete your account by writing to <Contact />. We can suspend or close an account that breaks these terms or puts others at risk. When we can, we will tell you first and let you get a copy of your data.</p>],
    ['No warranty', <p>Invoicer is provided "as is" and "as available". As far as the law allows, we make no promises about it, including that it will always be available, free of errors, or fit for a particular purpose.</p>],
    ['Limits on what we owe', <p>As far as the law allows, we are not liable for lost profits, lost data, unpaid invoices, or any indirect loss from using Invoicer. Our total liability to you is limited to what you paid us in the last 12 months, or 50 US dollars if that is more. Nothing here limits rights or liability that the law doesn't allow us to limit, and you keep any consumer rights you have where you live.</p>],
    ['Changes', <p>We may update these terms. We will change the date at the top and, if the change is important, tell you by email or in the app before it takes effect. Using Invoicer after that means you accept the new terms.</p>],
    ['Contact', <p>Questions: <Contact /></p>],
  ],
}

/** The privacy policy or the terms. Public, because people read them before signing in. */
export default function LegalPage({ page }) {
  const { title, intro, parts } = page === 'terms' ? terms : privacy
  useEffect(() => {
    document.title = `${title} | Invoicer`
    window.scrollTo?.(0, 0)
  }, [title])
  return (
    <main className="max-w-[720px] mx-auto px-5 py-8 md:py-14 flex flex-col gap-7">
      <Link to="/" className="flex items-center gap-2.5 self-start"><Mark /><span className="font-display font-bold text-[21px]">Invoicer</span></Link>
      <header className="flex flex-col gap-2.5">
        <h1>{title}</h1>
        <p className="text-muted">Last updated {UPDATED}</p>
        <p className="text-base">{intro}</p>
      </header>
      {parts.map(([heading, body]) => (
        <section key={heading} className="flex flex-col gap-2.5 text-base"><h2>{heading}</h2>{body}</section>
      ))}
      <LegalLinks />
    </main>
  )
}

export function LegalLinks({ className = '' }) {
  return (
    <p className={`flex gap-4 text-sm text-muted ${className}`}>
      <Link className="link" to="/privacy">Privacy</Link>
      <Link className="link" to="/terms">Terms</Link>
    </p>
  )
}
