import type { Metadata } from 'next'
import { LegalPage } from '@/components/LegalPage'

export const metadata: Metadata = { title: "Privacy Policy · Fill 'Er Up" }

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="November 29, 2026">
      <p>
        Fill &apos;Er Up is a small, invite-only fuel and maintenance log. This page explains what it stores and why.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>From your sign-in provider</strong> (GitHub or Google): your name, email address and the
          provider&apos;s account ID. We ask only for basic profile and email access. We never see your password.
        </li>
        <li>
          <strong>What you enter:</strong> vehicles (make, model, year and details such as oil and tire size),
          fill-ups, maintenance records and, if you add one, your license plate, which is stored encrypted.
        </li>
        <li>
          <strong>Sign-in records:</strong> which providers are linked to your account and when you last signed in.
        </li>
      </ul>

      <h2>How it is used</h2>
      <p>
        Only to run the app for you: to sign you in, keep your data separate from other users, and calculate fuel
        economy and track maintenance. We don&apos;t sell or share your data, show ads, or use analytics or
        tracking cookies.
      </p>

      <h2>Cookies</h2>
      <p>
        We use only the cookies needed to keep you signed in and to complete an invite or sign-in. There are no
        advertising or third-party tracking cookies.
      </p>

      <h2>Services we rely on</h2>
      <ul>
        <li>GitHub and Google, to sign you in.</li>
        <li>Railway, which hosts the app and its database.</li>
        <li>
          Vehicle lookup services (CarAPI and fueleconomy.gov), which receive a vehicle&apos;s year, make and model
          when you look one up. They don&apos;t receive your name or email.
        </li>
      </ul>

      <h2>Your choices</h2>
      <p>
        You can export your fill-up data from each vehicle as CSV at any time. To have your account disabled or
        your data removed, contact the person who invited you, who runs this app.
      </p>

      <h2>Changes</h2>
      <p>If this policy changes, the date at the top of this page will change too.</p>
    </LegalPage>
  )
}
