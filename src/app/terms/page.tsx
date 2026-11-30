import type { Metadata } from 'next'
import { LegalPage } from '@/components/LegalPage'

export const metadata: Metadata = { title: "Terms of Service · Fill 'Er Up" }

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="November 29, 2026">
      <p>
        Fill &apos;Er Up is a personal, invite-only project offered free of charge to the people its owner invites.
        By signing in, you agree to these terms.
      </p>

      <h2>Accounts</h2>
      <p>
        Accounts are created only from an invite. Keep your sign-in account secure. The owner may disable an account
        at any time, for example if it is misused.
      </p>

      <h2>Your data</h2>
      <p>
        What you enter stays yours. See the <a href="/privacy" className="underline hover:text-white">Privacy Policy</a> for
        how it is handled.
      </p>

      <h2>No warranty</h2>
      <p>
        The app is provided as is, without warranties of any kind. Fuel economy figures, maintenance information and
        vehicle details are estimates. Don&apos;t rely on them for safety decisions; follow your vehicle&apos;s manual.
        The service may change or stop at any time.
      </p>

      <h2>Limitation of liability</h2>
      <p>To the extent the law allows, the owner isn&apos;t liable for any loss arising from your use of the app.</p>
    </LegalPage>
  )
}
