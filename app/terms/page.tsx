import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata = {
  title: "Terms & Conditions | Oversite.ng",
  description: "Terms and Conditions governing use of the Oversite platform.",
};

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-body)] text-[var(--text-body)] py-10 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-6 sm:p-10 space-y-6 shadow-xs">
        <div className="flex items-center justify-between gap-4 border-b border-[var(--border-color)] pb-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-heading)]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </Link>
          <span className="text-[11px] text-[var(--text-muted)]">Draft · Last updated December 2026</span>
        </div>

        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[var(--text-heading)]">Terms &amp; Conditions</h1>
          <p className="text-xs text-[var(--text-muted)]">
            Oversite Technologies Nigeria Limited (&ldquo;Oversite&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;)
          </p>
        </div>

        <div className="space-y-5 text-sm leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-base font-bold text-[var(--text-heading)]">1. Acceptance of Terms</h2>
            <p>
              By creating an account or using Oversite&rsquo;s web or mobile applications, you agree to these Terms &amp; Conditions. If you do not agree, do not use the platform.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[var(--text-heading)]">2. Services Provided</h2>
            <p>
              Oversite provides property monitoring, project oversight, due diligence, document processing, legal advisory coordination, quick errands, and related field verification services through vetted personnel and internal staff.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[var(--text-heading)]">3. Subscriptions &amp; Credits</h2>
            <p>
              Customer plans are billed annually. Service requests are priced and deducted in Credits. Additional Credit Packs may be purchased at any time and expire 12 months from purchase unless stated otherwise. If a submitted task requires a different service scope, Oversite may send a revised Credit quote for your approval. If you decline a revised quote before assignment, 100% of reserved Credits for that task are returned to your balance.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[var(--text-heading)]">4. Cancellation &amp; Refund Policy</h2>
            <p>
              Pre-assignment cancellations receive a full Credit refund. Cancellations after an operative has been assigned or mobilized may be subject to partial or zero Credit refunds in accordance with the published schedule in your billing area.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[var(--text-heading)]">5. Confidentiality &amp; Anonymity</h2>
            <p>
              To protect both parties, customers and field agents communicate exclusively through Oversite using anonymized identifiers (such as #OS codes). Direct solicitation or bypassing the platform is prohibited.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[var(--text-heading)]">6. Agent Payouts</h2>
            <p>
              Field agents are paid in Nigerian Naira (NGN) solely after task deliverables and reports are reviewed and approved by Oversite. Customers do not directly release or approve agent payouts.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[var(--text-heading)]">7. Limitation of Liability</h2>
            <p>
              Reports and findings reflect field observations and available records at the time of inspection. Oversite is not liable for indirect losses, undisclosed third-party disputes, or changes occurring after the inspection date.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[var(--text-heading)]">8. Governing Law &amp; Contact</h2>
            <p>
              These Terms are governed by the laws of the Federal Republic of Nigeria. Questions may be sent to{" "}
              <a href="mailto:support@oversite.ng" className="text-[var(--primary)] underline">
                support@oversite.ng
              </a>
              .
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
