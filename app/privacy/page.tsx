import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata = {
  title: "Privacy Policy | Oversite.ng",
  description: "How Oversite collects, protects, and uses your data.",
};

export default function PrivacyPage() {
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
          <h1 className="text-2xl font-bold text-[var(--text-heading)]">Privacy Policy</h1>
          <p className="text-xs text-[var(--text-muted)]">
            Oversite Technologies Nigeria Limited (&ldquo;Oversite&rdquo;)
          </p>
        </div>

        <div className="space-y-5 text-sm leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-base font-bold text-[var(--text-heading)]">1. Information We Collect</h2>
            <p>
              We collect account information (name, email, phone number), property details, task instructions, field media uploaded for your requests, and payment reference metadata processed securely via Paystack. We do not collect NIN or BVN numbers in Due Diligence requests.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[var(--text-heading)]">2. How We Use Information</h2>
            <p>
              Your data is used to deliver requested inspections and reports, verify account security (including OTP/2FA), manage your Credit balance and subscriptions, prevent fraud, and improve platform reliability.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[var(--text-heading)]">3. Identity Protection &amp; Sharing</h2>
            <p>
              Customer and agent real names, phone numbers, and emails are never shared directly between one another in task threads. Data is shared only with authorized Oversite operations staff, payment/infrastructure processors, or where required by Nigerian law.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[var(--text-heading)]">4. Security &amp; Retention</h2>
            <p>
              All documents and media are stored with access controls and transmitted over encrypted HTTPS connections. We retain account and report records for as long as your account is active or as required for legal and audit obligations.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[var(--text-heading)]">5. Your Rights</h2>
            <p>
              Under the Nigeria Data Protection Act (NDPA), you may request access to, correction of, or deletion of your personal data, and you may manage email/notification preferences from Settings. Contact us at{" "}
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
