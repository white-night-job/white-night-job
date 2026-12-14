"use client";

import { getDisplayJobFaqs } from "@/lib/job-db";
import type { Job } from "@/types/job";

export function JobFaqSection({ job }: { job: Job }) {
  const faqs = getDisplayJobFaqs(job);
  if (faqs.length === 0) return null;

  return (
    <section className="jd-section jd-section--faq">
      <h2 className="jd-section-title">
        <span className="jd-section-title-mark" aria-hidden>
          ◆
        </span>
        よくある質問
      </h2>
      <div className="jd-faq-list">
        {faqs.map((faq, index) => (
          <details
            key={`${index}:${faq.question}`}
            className="jd-faq-item group"
          >
            <summary className="jd-faq-summary">
              <span className="min-w-0 flex-1 leading-snug">{faq.question}</span>
              <span
                className="shrink-0 text-gold-dark transition group-open:rotate-180"
                aria-hidden
              >
                ▾
              </span>
            </summary>
            <p className="jd-faq-answer">{faq.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
