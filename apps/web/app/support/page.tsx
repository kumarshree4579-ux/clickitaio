'use client';
import { useState } from 'react';
import Link from 'next/link';

const faqs = [
  {
    question: 'Where can I track my order?',
    answer: 'Open My Orders from your account to see the latest status and delivery details for each purchase.',
  },
  {
    question: 'Can I cancel an order?',
    answer: 'Open the order details page. If cancellation is available for its current status, you will see the cancellation action there.',
  },
  {
    question: 'How do I check delivery availability?',
    answer: 'Add or select your delivery address at checkout. The store will show whether delivery is available for that location.',
  },
  {
    question: 'Where can I find return and refund information?',
    answer: 'Please review the store return and refund policy. If you need help with a particular purchase, include your order number when contacting support.',
  },
  {
    question: 'How do I update my account or address?',
    answer: 'Use the Account page to edit your profile, manage saved addresses, and review your other account options.',
  },
];

export default function SupportPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [openQuestion, setOpenQuestion] = useState<string | null>(null);
  const query = searchQuery.trim().toLowerCase();
  const filteredFaqs = faqs.filter(faq =>
    faq.question.toLowerCase().includes(query) || faq.answer.toLowerCase().includes(query)
  );

  return (
    <div className="min-h-screen bg-gray-50 pb-[calc(4rem+env(safe-area-inset-bottom))] sm:pb-12">
      <main className="mx-auto max-w-3xl space-y-5 px-3 py-4 sm:space-y-6 sm:px-6 sm:py-8">
        <section className="overflow-hidden rounded-2xl bg-primary p-5 text-white shadow-sm sm:rounded-3xl sm:p-8">
          <nav aria-label="Breadcrumb" className="mb-5 flex items-center gap-2 text-xs text-white/75">
            <Link href="/" className="hover:text-white">Home</Link>
            <span aria-hidden="true">/</span>
            <span className="text-white">Help & Support</span>
          </nav>
          <div className="flex items-start gap-3 sm:gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 sm:h-14 sm:w-14">
              <svg className="h-6 w-6 sm:h-7 sm:w-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 10h8m-8 4h5m-8 6l-3 1 1-4a9 9 0 1110 4H5z" />
              </svg>
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight sm:text-3xl">How can we help?</h1>
              <p className="mt-1 text-sm text-white/80 sm:mt-2 sm:text-base">
                Find answers about orders, delivery, returns, and your account.
              </p>
            </div>
          </div>
          <label className="relative mt-5 block sm:mt-6">
            <span className="sr-only">Search support answers</span>
            <svg className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="search"
              placeholder="Search for an answer..."
              value={searchQuery}
              onChange={event => setSearchQuery(event.target.value)}
              className="w-full rounded-xl border border-white/30 bg-white py-3 pl-10 pr-4 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:ring-2 focus:ring-white/60 sm:py-3.5"
            />
          </label>
        </section>

        <section aria-label="Support shortcuts" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            {
              href: '/orders',
              title: 'Track an order',
              description: 'Check order status and delivery updates.',
              icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2',
            },
            {
              href: '/account/addresses',
              title: 'Manage addresses',
              description: 'Review or update a saved address.',
              icon: 'M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z M15 11a3 3 0 11-6 0 3 3 0 016 0z',
            },
            {
              href: '/pages/refund',
              title: 'Returns & refunds',
              description: 'Read the store policy and next steps.',
              icon: 'M9 14l-4-4 4-4M5 10h9a5 5 0 010 10h-1',
            },
          ].map(item => (
            <Link key={item.title} href={item.href} className="group flex items-start gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition-colors hover:border-primary-light">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary group-hover:bg-primary group-hover:text-white">
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d={item.icon} />
                </svg>
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold text-gray-900">{item.title}</span>
                <span className="mt-1 block text-xs leading-relaxed text-gray-500">{item.description}</span>
              </span>
            </Link>
          ))}
        </section>

        <section className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
          <div className="border-b border-gray-100 px-4 py-4 sm:px-6">
            <h2 className="text-base font-bold text-gray-900 sm:text-lg">Frequently asked questions</h2>
            <p className="mt-1 text-xs text-gray-500">Quick answers to common questions.</p>
          </div>
          <div className="divide-y divide-gray-100 px-4 sm:px-6">
            {filteredFaqs.length ? filteredFaqs.map(faq => {
              const isOpen = openQuestion === faq.question;
              const answerId = `support-answer-${faqs.indexOf(faq)}`;
              return (
                <div key={faq.question}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={answerId}
                    onClick={() => setOpenQuestion(isOpen ? null : faq.question)}
                    className="flex w-full items-center justify-between gap-4 py-4 text-left"
                  >
                    <span className={`text-sm font-semibold ${isOpen ? 'text-primary-dark' : 'text-gray-800'}`}>{faq.question}</span>
                    <svg className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>
                  {isOpen && (
                    <p id={answerId} className="pb-4 pr-6 text-sm leading-relaxed text-gray-600">{faq.answer}</p>
                  )}
                </div>
              );
            }) : (
              <div className="py-8 text-center">
                <p className="text-sm font-medium text-gray-700">No answers found for “{searchQuery}”.</p>
                <button type="button" onClick={() => setSearchQuery('')} className="mt-2 text-sm font-semibold text-primary-dark hover:underline">
                  Clear search
                </button>
              </div>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-4">
            <h2 className="text-base font-bold text-gray-900 sm:text-lg">Still need help?</h2>
            <p className="mt-1 text-sm text-gray-500">Contact our team and include your order number if your question is about a purchase.</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <a href="mailto:muazzam05021989@gmail.com" className="flex min-w-0 items-center gap-3 rounded-xl border border-gray-100 bg-gray-50 p-3.5 hover:border-primary-light hover:bg-primary-light/50">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-medium text-gray-500">Email support</span>
                <span className="block truncate text-sm font-semibold text-gray-900">muazzam05021989@gmail.com</span>
              </span>
            </a>
            <a href="tel:+917652094002" className="flex items-center gap-3 rounded-xl border border-gray-100 bg-gray-50 p-3.5 hover:border-primary-light hover:bg-primary-light/50">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 5a2 2 0 012-2h3.28a1 1 0 011.9 1.1l1.5 4.5a1 1 0 01-.5 1.2l-2.3 1.1a11 11 0 005.5 5.5l1.1-2.3a1 1 0 011.2-.5l4.5 1.5a1 1 0 01.7 1V19a2 2 0 01-2 2h-1C9.7 21 3 14.3 3 6V5z" />
                </svg>
              </span>
              <span>
                <span className="block text-xs font-medium text-gray-500">Call support</span>
                <span className="block text-sm font-semibold text-gray-900">+91 76520 94002</span>
              </span>
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}
