import React from 'react';
import { Layout } from '../components/Layout.tsx';

interface Merchant {
  id: string;
  name: string;
}

interface Transaction {
  id: string; // Invoice ID
  merchantId: string;
  merchantName: string;
  orderId: string;
  gofoodTransactionId?: string;
  baseAmount: number;
  uniqueCode: number;
  totalAmount: number;
  status: 'PAID' | 'PENDING' | 'EXPIRED' | 'UNMATCHED';
  webhookStatus: '200 OK' | '500 ERROR' | 'RETRYING' | 'N/A';
  timestamp: string;
  customerName?: string;
  customerPhone?: string;
}

import { MerchantContext } from '../middleware/auth.ts';
import { SystemSettingsConfig } from '../services/settings.ts';

interface TransactionsPageProps {
  merchants: Merchant[];
  transactions: Transaction[];
  currentUser?: any;
  activeMerchant?: MerchantContext | null;
  accessibleMerchants?: MerchantContext[];
  systemSettings?: SystemSettingsConfig;
}

export function TransactionsPage({ merchants, transactions, currentUser, activeMerchant, accessibleMerchants, systemSettings }: TransactionsPageProps) {
  return (
    <Layout activePath="/transactions" user={currentUser} activeMerchant={activeMerchant} accessibleMerchants={accessibleMerchants} systemSettings={systemSettings}>
      
      {/* ========================================================================= */}
      {/* 1. HEADER */}
      {/* ========================================================================= */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-zinc-50 tracking-tight">
            Live Transaction Monitor
          </h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1">
            Real-time tracking of dynamic QRIS invoice charges, bank mutations, and webhook dispatches.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center gap-2">
          {/* Soundbox Alert Toggle Button */}
          <button
            id="btn-toggle-soundbox"
            type="button"
            className="w-full sm:w-auto h-10 inline-flex items-center justify-center gap-2 bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 font-semibold text-xs px-3.5 rounded-lg border border-slate-200 dark:border-zinc-700 transition-all select-none cursor-pointer active:scale-[0.98]"
            title="Aktifkan atau matikan suara notifikasi saat pembayaran berhasil"
          >
            <span id="soundbox-icon">🔊</span>
            <span id="soundbox-label">Soundbox: ON</span>
          </button>
          {currentUser?.role === 'SUPER_ADMIN' && (
            <button 
              id="btn-clear-all-transactions"
              className="w-full sm:w-auto h-10 inline-flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 text-white font-medium text-sm px-4 rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-red-500 active:scale-[0.98]"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
              Clear All Transactions
            </button>
          )}
          <button 
            id="btn-create-invoice"
            className="w-full sm:w-auto h-10 inline-flex items-center justify-center gap-2 bg-sky-600 hover:bg-sky-700 text-white font-medium text-sm px-4 rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-sky-500 active:scale-[0.98] cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>
            Create QRIS Payment
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. REVENUE RECONCILIATION & SUMMARY */}
      {/* ========================================================================= */}
      <div id="rekap-omzet-card" className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl p-5 mb-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-zinc-800/80">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-zinc-50">
                Revenue Reconciliation
              </h2>
              <span id="sse-live-indicator" className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                SSE Active
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Real-time summary of dynamic QRIS revenue and transaction volume.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Range Filters */}
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-800 p-0.5 bg-slate-50 dark:bg-zinc-950 text-xs">
              <button type="button" data-range="today" className="omzet-range-btn px-2.5 py-1 font-semibold rounded-md transition-colors bg-white dark:bg-zinc-800 text-sky-600 dark:text-sky-400 shadow-xs cursor-pointer">Today</button>
              <button type="button" data-range="7d" className="omzet-range-btn px-2.5 py-1 font-medium rounded-md transition-colors text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer">7 Days</button>
              <button type="button" data-range="month" className="omzet-range-btn px-2.5 py-1 font-medium rounded-md transition-colors text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer">This Month</button>
              <button type="button" data-range="all" className="omzet-range-btn px-2.5 py-1 font-medium rounded-md transition-colors text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer">All Time</button>
            </div>

            {/* Export & Print */}
            <div className="flex items-center gap-1.5">
              <button 
                id="btn-export-csv" 
                type="button"
                className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors shadow-xs cursor-pointer"
                title="Export transactions CSV report"
              >
                <svg className="w-3.5 h-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                <span>Export CSV</span>
              </button>
              <button 
                id="btn-export-json" 
                type="button"
                className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors shadow-xs cursor-pointer"
                title="Export transactions JSON report"
              >
                <svg className="w-3.5 h-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" /></svg>
                <span>Export JSON</span>
              </button>
              <button 
                id="btn-print-rekap" 
                type="button"
                className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors shadow-xs cursor-pointer"
                title="Print revenue summary"
              >
                <svg className="w-3.5 h-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
                <span>Print</span>
              </button>
            </div>
          </div>
        </div>

        {/* 4 Metric Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 pt-4">
          <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-zinc-950/60 border border-slate-100 dark:border-zinc-800/80">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 block">Total Settled Revenue</span>
            <div className="text-lg sm:text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-1" id="metric-total-omzet">
              Rp 0
            </div>
            <span className="text-[10px] text-slate-400 dark:text-zinc-500 mt-0.5 block" id="metric-omzet-subtext">0 settled transactions</span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-zinc-950/60 border border-slate-100 dark:border-zinc-800/80">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 block">Successful Transactions</span>
            <div className="text-lg sm:text-xl font-bold font-mono text-slate-900 dark:text-zinc-100 mt-1" id="metric-paid-count">
              0
            </div>
            <span className="text-[10px] text-slate-400 dark:text-zinc-500 mt-0.5 block" id="metric-paid-subtext">0% of total</span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-zinc-950/60 border border-slate-100 dark:border-zinc-800/80">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 block">Average Order Value (AOV)</span>
            <div className="text-lg sm:text-xl font-bold font-mono text-sky-600 dark:text-sky-400 mt-1" id="metric-aov">
              Rp 0
            </div>
            <span className="text-[10px] text-slate-400 dark:text-zinc-500 mt-0.5 block">Per settled payment</span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-zinc-950/60 border border-slate-100 dark:border-zinc-800/80">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 block">Pending & Expired</span>
            <div className="text-lg sm:text-xl font-bold font-mono text-amber-600 dark:text-amber-400 mt-1" id="metric-pending-expired">
              0
            </div>
            <span className="text-[10px] text-slate-400 dark:text-zinc-500 mt-0.5 block" id="metric-pending-subtext">0 pending, 0 expired</span>
          </div>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{
        __html: `
          @media print {
            body * {
              visibility: hidden;
            }
            #rekap-omzet-card, #rekap-omzet-card *, #desktop-tx-table-container, #desktop-tx-table-container * {
              visibility: visible;
            }
            #rekap-omzet-card {
              position: absolute;
              left: 0;
              top: 0;
              width: 100%;
              border: none !important;
              box-shadow: none !important;
            }
            #desktop-tx-table-container {
              position: absolute;
              left: 0;
              top: 220px;
              width: 100%;
              display: block !important;
              border: none !important;
              box-shadow: none !important;
            }
            .omzet-range-btn, #btn-export-csv, #btn-export-json, #btn-print-rekap, #tx-pagination-bar, .btn-resend-webhook, .btn-copy-payment-link, #btn-clear-all-transactions, #btn-create-invoice, #btn-toggle-soundbox, #filter-search, #filter-status, #filter-merchant {
              display: none !important;
            }
          }
        `
      }} />

      {/* ========================================================================= */}
      {/* 3. FILTER TOOLBAR */}
      {/* ========================================================================= */}
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl p-4 mb-6 shadow-sm">
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          {/* Search Input */}
          <div className="flex-1 flex flex-col gap-1">
            <label htmlFor="filter-search" className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Search Invoice / Order ID
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
              </span>
              <input 
                type="search" 
                id="filter-search" 
                name="search_transactions_query"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                data-form-type="other"
                data-lpignore="true"
                data-1p-ignore="true"
                data-bwignore="true"
                placeholder="Search order ID, invoice ID, or amount..."
                className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-zinc-50 placeholder-slate-400 focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:border-transparent outline-none transition-all"
              />
            </div>
          </div>

          {/* Status Dropdown */}
          <div className="w-full sm:w-44 flex flex-col gap-1">
            <label htmlFor="filter-status" className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Payment Status
            </label>
            <select 
              id="filter-status"
              className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-zinc-50 focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:border-transparent outline-none transition-all cursor-pointer"
            >
              <option value="ALL">All Statuses</option>
              <option value="PAID">PAID</option>
              <option value="PENDING">PENDING</option>
              <option value="EXPIRED">EXPIRED</option>
              <option value="UNMATCHED">UNMATCHED</option>
            </select>
          </div>

          {/* Target Merchant Dropdown */}
          <div className="w-full sm:w-52 flex flex-col gap-1">
            <label htmlFor="filter-merchant" className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Target Merchant
            </label>
            <select 
              id="filter-merchant"
              className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-zinc-50 focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:border-transparent outline-none transition-all cursor-pointer truncate"
            >
              <option value="ALL">All Merchants ({merchants.length})</option>
              {merchants.map(m => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 3. DATA TABLES & MOBILE CARDS LIST */}
      {/* ========================================================================= */}

      {/* A. MOBILE VIEW: STACKED CARD LIST (block sm:hidden) */}
      <div 
        id="mobile-tx-list" 
        className="block sm:hidden space-y-3"
        aria-live="polite"
      >
        <div id="mobile-empty-card" className={`flex-col items-center justify-center py-12 px-4 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl text-center shadow-xs ${transactions.length === 0 ? 'flex' : 'hidden'}`}>
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-slate-400 dark:text-zinc-500 mb-3">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
          </div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">No Invoices Found</h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 max-w-xs">
            No transactions match the current search or filter query.
          </p>
        </div>

        {transactions.map(tx => (
          <div 
            key={tx.id} 
            className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl p-4 shadow-sm flex flex-col gap-3 tx-card"
            data-merchant={tx.merchantId}
            data-merchant-name={tx.merchantName}
            data-status={tx.status}
            data-amount={tx.totalAmount}
            data-timestamp={tx.timestamp}
            data-order-id={tx.orderId}
            data-invoice-id={tx.id}
            data-search-term={`${tx.id} ${tx.orderId} ${tx.totalAmount} ${tx.merchantName} ${tx.customerName || ''} ${tx.customerPhone || ''}`}
          >
            <div className="flex justify-between items-start">
              <div className="flex flex-col">
                <span className="text-[10px] font-mono text-slate-400 dark:text-zinc-500">{tx.timestamp}</span>
                <span className="font-semibold text-xs text-slate-900 dark:text-zinc-100 mt-0.5">{tx.merchantName}</span>
              </div>
              {/* Payment status badge */}
              <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                tx.status === 'PAID' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800' :
                tx.status === 'PENDING' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-400 border border-amber-300 dark:border-amber-800' :
                tx.status === 'EXPIRED' ? 'bg-red-100 text-red-800 dark:bg-red-950/80 dark:text-red-400 border border-red-300 dark:border-red-800' :
                'bg-zinc-100 text-zinc-800 dark:bg-zinc-800/80 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700'
              }`}>
                {tx.status}
              </span>
            </div>

            <div className="border-t border-slate-100 dark:border-zinc-800/60 pt-2.5 flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-[10px] text-slate-400 dark:text-zinc-500">Order & Invoice ID</span>
                <span className="font-mono text-xs text-slate-800 dark:text-zinc-200 mt-0.5">{tx.orderId} <span className="text-slate-400">/</span> {tx.id}</span>
                {tx.customerName && (
                  <span className="text-[10.5px] text-slate-600 dark:text-zinc-400 font-medium mt-0.5">
                    👤 {tx.customerName} {tx.customerPhone ? `(${tx.customerPhone})` : ''}
                  </span>
                )}
                {tx.gofoodTransactionId && (
                  <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5" title={`GoFood Transaction ID: ${tx.gofoodTransactionId}`}>
                    GoFood: {tx.gofoodTransactionId}
                  </span>
                )}
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-400 dark:text-zinc-500 block">Total Amount</span>
                <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                  {(() => {
                    const thousandsPart = Math.floor(tx.totalAmount / 1000).toLocaleString('id-ID');
                    const unitsPart = (tx.totalAmount % 1000).toString().padStart(3, '0');
                    return (
                      <>
                        Rp {thousandsPart}<span className="text-sky-600 dark:text-sky-400 font-bold">.{unitsPart}</span>
                      </>
                    );
                  })()}
                </span>
              </div>
            </div>

            {/* Webhook & Actions */}
            <div className="border-t border-slate-100 dark:border-zinc-800/60 pt-2.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-slate-400 dark:text-zinc-500">Webhook:</span>
                <span className={`text-[10px] font-semibold ${
                  tx.webhookStatus === '200 OK' ? 'text-emerald-600 dark:text-emerald-400' :
                  tx.webhookStatus.includes('ERROR') ? 'text-red-600 dark:text-red-400' :
                  tx.webhookStatus === 'RETRYING' ? 'text-amber-600 dark:text-amber-400' :
                  'text-slate-400'
                }`}>{tx.webhookStatus}</span>
              </div>
              {tx.status === 'PAID' && (
                <button 
                  className="p-1 rounded bg-slate-50 border border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 text-sky-600 dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-zinc-700/60 focus-visible:ring-2 focus-visible:ring-sky-500 btn-resend-webhook"
                  data-id={tx.id}
                  title="Resend webhook success payload"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 7.89H17.75" /></svg>
                </button>
              )}
              {(tx.status === 'PENDING' || tx.status === 'EXPIRED') && (
                <div className="flex gap-1.5">
                  <button 
                    className="p-1 rounded bg-slate-50 border border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 text-emerald-600 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-zinc-700/60 focus-visible:ring-2 focus-visible:ring-emerald-500 btn-reconcile-tx cursor-pointer"
                    data-id={tx.id}
                    data-amount={tx.totalAmount}
                    title="Rekonsiliasi / Konfirmasi Manual (ID GoBiz)"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                  </button>
                  {tx.status === 'PENDING' && (
                    <>
                      <a 
                        href={`/pay/${tx.id}`}
                        target="_blank"
                        className="p-1 rounded bg-slate-50 border border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 text-sky-600 dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-zinc-700/60 focus-visible:ring-2 focus-visible:ring-sky-500"
                        title="Open payment page"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" /></svg>
                      </a>
                      <button 
                        className="p-1 rounded bg-slate-50 border border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-700/60 focus-visible:ring-2 focus-visible:ring-sky-500 btn-copy-payment-link"
                        data-id={tx.id}
                        title="Copy payment link"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* B. DESKTOP VIEW: HIGH-DENSITY TABLE (hidden sm:block) */}
      <div 
        id="desktop-tx-table-container"
        className="hidden sm:block bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-sm"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-zinc-800/40 border-b border-slate-200 dark:border-zinc-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                <th className="py-3.5 px-4">Timestamp</th>
                <th className="py-3.5 px-4">Target Merchant</th>
                <th className="py-3.5 px-4">Order & Invoice ID</th>
                <th className="py-3.5 px-4 text-right">Base Amount</th>
                <th className="py-3.5 px-4 text-right">Total Payable</th>
                <th className="py-3.5 px-4 text-center">Status</th>
                <th className="py-3.5 px-4 text-center">Webhook</th>
                <th className="py-3.5 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody 
              id="desktop-tx-tbody"
              className="divide-y divide-slate-100 dark:divide-zinc-800/60 text-xs text-slate-700 dark:text-zinc-300"
              aria-live="polite"
            >
              <tr id="desktop-empty-row" className={transactions.length === 0 ? '' : 'hidden'}>
                <td colSpan={8} className="py-16 text-center">
                  <div className="flex flex-col items-center justify-center max-w-sm mx-auto">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-slate-400 dark:text-zinc-500 mb-3 shadow-inner">
                      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">No Invoices Found</h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                      No transactions match the current search or filter query.
                    </p>
                  </div>
                </td>
              </tr>
              {transactions.map(tx => (
                <tr 
                  key={tx.id}
                  className="hover:bg-slate-50/50 dark:hover:bg-zinc-800/20 transition-colors tx-row"
                  data-merchant={tx.merchantId}
                  data-merchant-name={tx.merchantName}
                  data-status={tx.status}
                  data-amount={tx.totalAmount}
                  data-timestamp={tx.timestamp}
                  data-order-id={tx.orderId}
                  data-invoice-id={tx.id}
                  data-search-term={`${tx.id} ${tx.orderId} ${tx.totalAmount} ${tx.merchantName} ${tx.customerName || ''} ${tx.customerPhone || ''}`}
                >
                  <td className="py-3 px-4 font-mono text-[10.5px] text-slate-500 dark:text-zinc-400">{tx.timestamp}</td>
                  <td className="py-3 px-4 font-semibold text-slate-900 dark:text-zinc-100">{tx.merchantName}</td>
                  <td className="py-3 px-4">
                    <div className="flex flex-col">
                      <span className="font-semibold text-slate-800 dark:text-zinc-200 font-mono text-[11px]">{tx.orderId}</span>
                      <span className="text-[10px] font-mono text-slate-400 dark:text-zinc-500 mt-0.5">Inv: {tx.id}</span>
                      {tx.customerName && (
                        <span className="text-[10px] text-slate-600 dark:text-zinc-400 font-medium mt-0.5 truncate max-w-[180px]">
                          👤 {tx.customerName} {tx.customerPhone ? `(${tx.customerPhone})` : ''}
                        </span>
                      )}
                      {tx.gofoodTransactionId && (
                        <span className="text-[9.5px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 truncate max-w-[150px]" title={`GoFood Transaction ID: ${tx.gofoodTransactionId}`}>
                          GF: {tx.gofoodTransactionId.length > 16 ? `${tx.gofoodTransactionId.slice(0, 8)}...${tx.gofoodTransactionId.slice(-4)}` : tx.gofoodTransactionId}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-medium text-slate-500">Rp {tx.baseAmount.toLocaleString()}</td>
                  <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 dark:text-zinc-100">
                    {(() => {
                      const thousandsPart = Math.floor(tx.totalAmount / 1000).toLocaleString('id-ID');
                      const unitsPart = (tx.totalAmount % 1000).toString().padStart(3, '0');
                      return (
                        <>
                          Rp {thousandsPart}<span className="text-sky-600 dark:text-sky-400 font-bold">.{unitsPart}</span>
                        </>
                      );
                    })()}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold leading-normal ${
                      tx.status === 'PAID' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800' :
                      tx.status === 'PENDING' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-400 border border-amber-300 dark:border-amber-800' :
                      tx.status === 'EXPIRED' ? 'bg-red-100 text-red-800 dark:bg-red-950/80 dark:text-red-400 border border-red-300 dark:border-red-800' :
                      'bg-zinc-100 text-zinc-800 dark:bg-zinc-800/80 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700'
                    }`}>
                      {tx.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center font-semibold">
                    <span className={`inline-flex px-1.5 py-0.5 rounded text-[9.5px] font-semibold leading-normal ${
                      tx.webhookStatus === '200 OK' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-200/50' :
                      tx.webhookStatus.includes('ERROR') ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400 border border-red-200/50' :
                      tx.webhookStatus === 'RETRYING' ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-200/50' :
                      'bg-slate-50 text-slate-400 border border-slate-200/50 dark:bg-zinc-800 dark:text-zinc-500'
                    }`}>
                      {tx.webhookStatus}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center">
                    {tx.status === 'PAID' && (
                      <button 
                        className="inline-flex items-center justify-center p-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-500 hover:text-sky-600 dark:text-zinc-400 dark:hover:text-sky-400 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors btn-resend-webhook focus-visible:ring-2 focus-visible:ring-sky-500"
                        data-id={tx.id}
                        title="Resend webhook callback payload"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 7.89H17.75" /></svg>
                      </button>
                    )}
                    {(tx.status === 'PENDING' || tx.status === 'EXPIRED') && (
                      <div className="inline-flex items-center justify-center gap-1.5">
                        <button 
                          className="inline-flex items-center justify-center p-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-500 hover:text-emerald-600 dark:text-zinc-400 dark:hover:text-emerald-400 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors btn-reconcile-tx focus-visible:ring-2 focus-visible:ring-emerald-500 cursor-pointer"
                          data-id={tx.id}
                          data-amount={tx.totalAmount}
                          title="Rekonsiliasi / Konfirmasi Manual (ID GoBiz)"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                        </button>
                        {tx.status === 'PENDING' && (
                          <>
                            <a 
                              href={`/pay/${tx.id}`}
                              target="_blank"
                              className="inline-flex items-center justify-center p-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-500 hover:text-sky-600 dark:text-zinc-400 dark:hover:text-sky-400 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors focus-visible:ring-2 focus-visible:ring-sky-500"
                              title="Open payment page"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" /></svg>
                            </a>
                            <button 
                              className="inline-flex items-center justify-center p-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-500 hover:text-sky-600 dark:text-zinc-400 dark:hover:text-sky-400 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors btn-copy-payment-link focus-visible:ring-2 focus-visible:ring-sky-500"
                              data-id={tx.id}
                              title="Copy payment link"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div id="tx-pagination-bar" className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-white dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 text-xs text-slate-500 dark:text-zinc-400">
          <div className="flex items-center gap-2">
            <span>Show</span>
            <select id="tx-page-size" className="bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded px-2 py-1 text-xs text-slate-800 dark:text-zinc-200 outline-none cursor-pointer">
              <option value="10">10</option>
              <option value="25">25</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </select>
            <span>entries per page</span>
          </div>
          <div className="flex items-center gap-3">
            <span id="tx-pagination-info" className="text-xs">Showing 1 to 10 of 20 entries</span>
            <div className="inline-flex items-center gap-1">
              <button id="tx-btn-prev" className="px-2.5 py-1 rounded border border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed font-medium text-xs transition-colors">Prev</button>
              <div id="tx-page-numbers" className="inline-flex items-center gap-1"></div>
              <button id="tx-btn-next" className="px-2.5 py-1 rounded border border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed font-medium text-xs transition-colors">Next</button>
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 4. AUTO-REFRESH & DOM FILTERING SCRIPT */}
      {/* ========================================================================= */}
      <script dangerouslySetInnerHTML={{
        __html: `
          window.__INITIAL_TRANSACTIONS__ = ${JSON.stringify(transactions)};
          (function() {
            function init() {
              const searchInput = document.getElementById('filter-search');
              const statusSelect = document.getElementById('filter-status');
              const merchantSelect = document.getElementById('filter-merchant');
              const desktopEmptyRow = document.getElementById('desktop-empty-row');
              const mobileEmptyCard = document.getElementById('mobile-empty-card');
              const pageSizeSelect = document.getElementById('tx-page-size');
              const paginationInfo = document.getElementById('tx-pagination-info');
              const btnPrev = document.getElementById('tx-btn-prev');
              const btnNext = document.getElementById('tx-btn-next');
              const pageNumbersContainer = document.getElementById('tx-page-numbers');

              let currentPage = 1;
              let pageSize = 10;
              let currentFilteredRows = [];
              let currentTransactionsData = window.__INITIAL_TRANSACTIONS__ || [];
              let activeOmzetRange = 'today';

              // --- A. Rekapitulasi Omzet Controller ---
              function parseDate(ts) {
                if (!ts) return new Date();
                if (ts.includes('T')) return new Date(ts);
                return new Date(ts.replace(' ', 'T') + 'Z');
              }

              function isWithinRange(date, range) {
                const now = new Date();
                if (range === 'today') {
                  return date.getFullYear() === now.getFullYear() &&
                         date.getMonth() === now.getMonth() &&
                         date.getDate() === now.getDate();
                }
                if (range === '7d') {
                  const diff = now.getTime() - date.getTime();
                  return diff >= 0 && diff <= 7 * 24 * 60 * 60 * 1000;
                }
                if (range === 'month') {
                  return date.getFullYear() === now.getFullYear() &&
                         date.getMonth() === now.getMonth();
                }
                return true; // 'all'
              }

              function updateOmzetSummary() {
                const filtered = currentTransactionsData.filter(tx => {
                  const d = parseDate(tx.timestamp);
                  return isWithinRange(d, activeOmzetRange);
                });

                const paidTxs = filtered.filter(tx => tx.status === 'PAID');
                const pendingTxs = filtered.filter(tx => tx.status === 'PENDING');
                const expiredTxs = filtered.filter(tx => tx.status === 'EXPIRED');

                const totalOmzet = paidTxs.reduce((acc, tx) => acc + (Number(tx.totalAmount) || 0), 0);
                const paidCount = paidTxs.length;
                const totalCount = filtered.length;
                const aov = paidCount > 0 ? Math.round(totalOmzet / paidCount) : 0;
                const pendingCount = pendingTxs.length;
                const expiredCount = expiredTxs.length;

                const totalOmzetEl = document.getElementById('metric-total-omzet');
                const omzetSubtextEl = document.getElementById('metric-omzet-subtext');
                const paidCountEl = document.getElementById('metric-paid-count');
                const paidSubtextEl = document.getElementById('metric-paid-subtext');
                const aovEl = document.getElementById('metric-aov');
                const pendingExpiredEl = document.getElementById('metric-pending-expired');
                const pendingSubtextEl = document.getElementById('metric-pending-subtext');

                if (totalOmzetEl) totalOmzetEl.textContent = 'Rp ' + totalOmzet.toLocaleString('id-ID');
                if (omzetSubtextEl) omzetSubtextEl.textContent = paidCount + ' settled transactions';
                if (paidCountEl) paidCountEl.textContent = paidCount.toLocaleString('id-ID');
                if (paidSubtextEl) {
                  const pct = totalCount > 0 ? Math.round((paidCount / totalCount) * 100) : 0;
                  paidSubtextEl.textContent = pct + '% conversion rate (' + totalCount + ' total)';
                }
                if (aovEl) aovEl.textContent = 'Rp ' + aov.toLocaleString('id-ID');
                if (pendingExpiredEl) pendingExpiredEl.textContent = (pendingCount + expiredCount).toLocaleString('id-ID');
                if (pendingSubtextEl) pendingSubtextEl.textContent = pendingCount + ' pending, ' + expiredCount + ' expired';
              }

              // Range buttons
              document.querySelectorAll('.omzet-range-btn').forEach(btn => {
                btn.addEventListener('click', function() {
                  document.querySelectorAll('.omzet-range-btn').forEach(b => {
                    b.classList.remove('bg-white', 'dark:bg-zinc-800', 'text-sky-600', 'dark:text-sky-400', 'shadow-xs', 'font-semibold');
                    b.classList.add('text-slate-600', 'dark:text-zinc-400', 'font-medium');
                  });
                  this.classList.remove('text-slate-600', 'dark:text-zinc-400', 'font-medium');
                  this.classList.add('bg-white', 'dark:bg-zinc-800', 'text-sky-600', 'dark:text-sky-400', 'shadow-xs', 'font-semibold');
                  activeOmzetRange = this.getAttribute('data-range') || 'today';
                  updateOmzetSummary();
                });
              });

              // Export CSV
              const btnExportCsv = document.getElementById('btn-export-csv');
              if (btnExportCsv) {
                btnExportCsv.addEventListener('click', function() {
                  const filtered = currentTransactionsData.filter(tx => {
                    const d = parseDate(tx.timestamp);
                    return isWithinRange(d, activeOmzetRange);
                  });

                  if (filtered.length === 0) {
                    window.showToast({ type: 'warning', title: 'No Data', message: 'No transactions found within the selected time range.' });
                    return;
                  }

                  const headers = ['Timestamp', 'Merchant', 'Order ID', 'Invoice ID', 'Base Amount', 'Unique Code', 'Total Amount', 'Status', 'Webhook'];
                  const rows = filtered.map(tx => [
                    '"' + (tx.timestamp || '').replace(/"/g, '""') + '"',
                    '"' + (tx.merchantName || '').replace(/"/g, '""') + '"',
                    '"' + (tx.orderId || '').replace(/"/g, '""') + '"',
                    '"' + (tx.id || '').replace(/"/g, '""') + '"',
                    tx.baseAmount || 0,
                    tx.uniqueCode || 0,
                    tx.totalAmount || 0,
                    '"' + (tx.status || '') + '"',
                    '"' + (tx.webhookStatus || '') + '"'
                  ]);

                  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\\r\\n');
                  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'revenue_report_' + activeOmzetRange + '_' + new Date().toISOString().slice(0, 10) + '.csv';
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  URL.revokeObjectURL(url);
                  window.showToast({ type: 'success', title: 'Export Completed', message: 'CSV report (' + filtered.length + ' rows) exported successfully.' });
                });
              }

              // Export JSON
              const btnExportJson = document.getElementById('btn-export-json');
              if (btnExportJson) {
                btnExportJson.addEventListener('click', function() {
                  const filtered = currentTransactionsData.filter(tx => {
                    const d = parseDate(tx.timestamp);
                    return isWithinRange(d, activeOmzetRange);
                  });

                  if (filtered.length === 0) {
                    window.showToast({ type: 'warning', title: 'No Data', message: 'No transactions found within the selected time range.' });
                    return;
                  }

                  const jsonContent = JSON.stringify(filtered, null, 2);
                  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'revenue_report_' + activeOmzetRange + '_' + new Date().toISOString().slice(0, 10) + '.json';
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  URL.revokeObjectURL(url);
                  window.showToast({ type: 'success', title: 'Export Completed', message: 'JSON report (' + filtered.length + ' rows) exported successfully.' });
                });
              }

              // Print Rekap
              const btnPrintRekap = document.getElementById('btn-print-rekap');
              if (btnPrintRekap) {
                btnPrintRekap.addEventListener('click', function() {
                  window.print();
                });
              }

              // --- B. Pagination & Filtering Controller ---
              function updatePagination() {
                const total = currentFilteredRows.length;
                const totalPages = Math.max(1, Math.ceil(total / pageSize));
                if (currentPage > totalPages) currentPage = totalPages;
                if (currentPage < 1) currentPage = 1;

                const startIdx = (currentPage - 1) * pageSize;
                const endIdx = Math.min(startIdx + pageSize, total);

                // Show only items in active page
                currentFilteredRows.forEach((item, index) => {
                  if (index >= startIdx && index < endIdx) {
                    if (item.row) item.row.classList.remove('hidden');
                    if (item.card) item.card.classList.remove('hidden');
                  } else {
                    if (item.row) item.row.classList.add('hidden');
                    if (item.card) item.card.classList.add('hidden');
                  }
                });

                // Update Info Label
                if (paginationInfo) {
                  if (total === 0) {
                    paginationInfo.textContent = 'Showing 0 entries';
                  } else {
                    paginationInfo.textContent = 'Showing ' + (startIdx + 1) + ' to ' + endIdx + ' of ' + total + ' entries';
                  }
                }

                // Update Buttons
                if (btnPrev) btnPrev.disabled = currentPage <= 1;
                if (btnNext) btnNext.disabled = currentPage >= totalPages;

                // Render Page Numbers
                if (pageNumbersContainer) {
                  pageNumbersContainer.innerHTML = '';
                  for (let p = 1; p <= totalPages; p++) {
                    if (totalPages > 7 && Math.abs(p - currentPage) > 2 && p !== 1 && p !== totalPages) {
                      if (p === 2 || p === totalPages - 1) {
                        const dots = document.createElement('span');
                        dots.className = 'px-1 text-slate-400';
                        dots.textContent = '...';
                        pageNumbersContainer.appendChild(dots);
                      }
                      continue;
                    }
                    const pBtn = document.createElement('button');
                    pBtn.className = 'px-2.5 py-1 rounded text-xs font-semibold transition-colors ' + 
                      (p === currentPage ? 'bg-sky-600 text-white' : 'border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800');
                    pBtn.textContent = p;
                    pBtn.addEventListener('click', () => {
                      currentPage = p;
                      updatePagination();
                    });
                    pageNumbersContainer.appendChild(pBtn);
                  }
                }
              }

              function applyFilters() {
                const query = (searchInput ? searchInput.value : '').toLowerCase().trim();
                const status = statusSelect ? statusSelect.value : 'ALL';
                const merchant = merchantSelect ? merchantSelect.value : 'ALL';

                const allRows = Array.from(document.querySelectorAll('.tx-row'));
                const allCards = Array.from(document.querySelectorAll('.tx-card'));

                // Hide all initially
                allRows.forEach(r => r.classList.add('hidden'));
                allCards.forEach(c => c.classList.add('hidden'));

                currentFilteredRows = [];
                const count = Math.max(allRows.length, allCards.length);

                for (let i = 0; i < count; i++) {
                  const row = allRows[i];
                  const card = allCards[i];
                  const el = row || card;
                  if (!el) continue;

                  const term = (el.getAttribute('data-search-term') || '').toLowerCase();
                  const rowStatus = el.getAttribute('data-status');
                  const rowMerchant = el.getAttribute('data-merchant');

                  const matchesSearch = term.includes(query);
                  const matchesStatus = status === 'ALL' || rowStatus === status;
                  const matchesMerchant = merchant === 'ALL' || rowMerchant === merchant;

                  if (matchesSearch && matchesStatus && matchesMerchant) {
                    currentFilteredRows.push({ row, card });
                  }
                }

                if (currentFilteredRows.length === 0) {
                  if (desktopEmptyRow) desktopEmptyRow.classList.remove('hidden');
                  if (mobileEmptyCard) {
                    mobileEmptyCard.classList.remove('hidden');
                    mobileEmptyCard.classList.add('flex');
                  }
                } else {
                  if (desktopEmptyRow) desktopEmptyRow.classList.add('hidden');
                  if (mobileEmptyCard) {
                    mobileEmptyCard.classList.add('hidden');
                    mobileEmptyCard.classList.remove('flex');
                  }
                }

                currentPage = 1;
                updatePagination();
              }

              // Clear browser password manager autofill in search input if detected
              if (searchInput) {
                if (searchInput.value && searchInput.value.includes('@')) {
                  searchInput.value = '';
                }
                setTimeout(() => {
                  if (searchInput && searchInput.value && searchInput.value.includes('@')) {
                    searchInput.value = '';
                    applyFilters();
                  }
                }, 150);
              }

              if (searchInput) searchInput.addEventListener('input', applyFilters);
              if (statusSelect) statusSelect.addEventListener('change', applyFilters);
              if (merchantSelect) merchantSelect.addEventListener('change', applyFilters);
              if (pageSizeSelect) {
                pageSizeSelect.addEventListener('change', function() {
                  pageSize = parseInt(this.value, 10) || 10;
                  currentPage = 1;
                  updatePagination();
                });
              }
              if (btnPrev) {
                btnPrev.addEventListener('click', function() {
                  if (currentPage > 1) {
                    currentPage--;
                    updatePagination();
                  }
                });
              }
              if (btnNext) {
                btnNext.addEventListener('click', function() {
                  currentPage++;
                  updatePagination();
                });
              }

              // --- Soundbox Audio Synthesizer (Web Audio API) ---
              let audioCtx = null;
              function getAudioContext() {
                if (!audioCtx) {
                  const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
                  if (AudioCtxClass) {
                    audioCtx = new AudioCtxClass();
                  }
                }
                if (audioCtx && audioCtx.state === 'suspended') {
                  audioCtx.resume();
                }
                return audioCtx;
              }

              function playPaymentSuccessChime() {
                try {
                  const ctx = getAudioContext();
                  if (!ctx) return;

                  // 4-tone cheerful cash register chime: E5 -> G#5 -> B5 -> E6
                  const notes = [
                    { freq: 659.25, start: 0.0, duration: 0.12 },
                    { freq: 830.61, start: 0.1, duration: 0.14 },
                    { freq: 987.77, start: 0.22, duration: 0.16 },
                    { freq: 1318.51, start: 0.35, duration: 0.38 }
                  ];

                  const now = ctx.currentTime;
                  notes.forEach(note => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(note.freq, now + note.start);

                    gain.gain.setValueAtTime(0.001, now + note.start);
                    gain.gain.exponentialRampToValueAtTime(0.28, now + note.start + 0.02);
                    gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);

                    osc.connect(gain);
                    gain.connect(ctx.destination);

                    osc.start(now + note.start);
                    osc.stop(now + note.start + note.duration + 0.05);
                  });
                } catch (_e) {}
              }

              // Soundbox persistence & button controller
              let soundboxEnabled = localStorage.getItem('qbiz_soundbox_enabled') !== 'false';
              const btnToggleSoundbox = document.getElementById('btn-toggle-soundbox');
              const soundboxIcon = document.getElementById('soundbox-icon');
              const soundboxLabel = document.getElementById('soundbox-label');

              function updateSoundboxUI() {
                if (soundboxIcon) soundboxIcon.textContent = soundboxEnabled ? '🔊' : '🔇';
                if (soundboxLabel) soundboxLabel.textContent = soundboxEnabled ? 'Soundbox: ON' : 'Soundbox: OFF';
                if (btnToggleSoundbox) {
                  if (soundboxEnabled) {
                    btnToggleSoundbox.classList.remove('opacity-60', 'line-through');
                  } else {
                    btnToggleSoundbox.classList.add('opacity-60');
                  }
                }
              }

              if (btnToggleSoundbox) {
                updateSoundboxUI();
                btnToggleSoundbox.addEventListener('click', function() {
                  soundboxEnabled = !soundboxEnabled;
                  localStorage.setItem('qbiz_soundbox_enabled', soundboxEnabled ? 'true' : 'false');
                  updateSoundboxUI();
                  if (soundboxEnabled) {
                    playPaymentSuccessChime();
                    window.showToast({ type: 'success', title: 'Soundbox Aktif', message: 'Notifikasi suara pembayaran berhasil diaktifkan.' });
                  } else {
                    window.showToast({ type: 'info', title: 'Soundbox Nonaktif', message: 'Notifikasi suara dimatikan.' });
                  }
                });
              }

              // --- C. Auto-Refresh Logic (Real-Time SSE + Polling Fallback) ---
              function fetchTransactions() {
                fetch('/api/v1/transactions')
                  .then(res => res.json())
                  .then(data => {
                    if (data.success && data.transactions) {
                      currentTransactionsData = data.transactions;
                      updateTableDOM(data.transactions);
                      updateOmzetSummary();
                    }
                  })
                  .catch(() => {});
              }

              // Fallback poll every 15 seconds
              setInterval(fetchTransactions, 15000);

              // Real-Time Server-Sent Events (SSE) Listener
              function connectSSE() {
                try {
                  const sseSource = new EventSource('/api/v1/transactions/sse');
                  sseSource.onopen = function() {
                    const ind = document.getElementById('sse-live-indicator');
                    if (ind) {
                      ind.className = 'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800';
                      ind.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span> SSE Active';
                    }
                  };

                  function handleSSEPayload(payload) {
                    try {
                      const data = typeof payload === 'string' ? JSON.parse(payload) : payload;
                      if (!data || data.type === 'keepalive') return;

                      const ind = document.getElementById('sse-live-indicator');
                      if (ind) {
                        ind.classList.add('ring-2', 'ring-emerald-400');
                        setTimeout(() => ind.classList.remove('ring-2', 'ring-emerald-400'), 800);
                      }

                      // Payment chime soundbox alert if transaction is PAID
                      if (data.status === 'PAID') {
                        if (soundboxEnabled) {
                          playPaymentSuccessChime();
                        }
                        const amountStr = data.amount ? 'Rp ' + Number(data.amount).toLocaleString('id-ID') : '';
                        window.showToast({
                          type: 'success',
                          title: 'Pembayaran Diterima! 💰',
                          message: 'Invoice ' + (data.invoiceId || data.orderId || '') + ' ' + amountStr + ' telah LUNAS.'
                        });
                      }

                      // Instantly refresh transactions table & summary
                      fetchTransactions();
                    } catch (_err) {}
                  }

                  sseSource.addEventListener('transaction', function(event) {
                    handleSSEPayload(event.data);
                  });

                  sseSource.onmessage = function(event) {
                    handleSSEPayload(event.data);
                  };

                  sseSource.onerror = function() {
                    const ind = document.getElementById('sse-live-indicator');
                    if (ind) {
                      ind.className = 'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400 border border-amber-200 dark:border-amber-800';
                      ind.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span> Polling Active';
                    }
                  };
                } catch (_err) {}
              }

              function escapeHtml(val) {
                return String(val == null ? '' : val)
                  .replace(/&/g, '&amp;')
                  .replace(/</g, '&lt;')
                  .replace(/>/g, '&gt;')
                  .replace(/"/g, '&quot;')
                  .replace(/'/g, '&#39;');
              }

              function updateTableDOM(transactions) {
                const tbody = document.getElementById('desktop-tx-tbody');
                const mobileList = document.getElementById('mobile-tx-list');
                if (!tbody || !mobileList) return;

                let tbodyHtml = \`
                  <tr id="desktop-empty-row" class="\${transactions.length === 0 ? '' : 'hidden'}">
                    <td colspan="8" class="py-16 text-center">
                      <div class="flex flex-col items-center justify-center max-w-sm mx-auto">
                        <div class="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-slate-400 dark:text-zinc-500 mb-3 shadow-inner">
                          <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
                        </div>
                        <h3 class="text-sm font-bold text-slate-900 dark:text-zinc-100">No Invoices Found</h3>
                        <p class="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                          No transactions match the current search or filter query.
                        </p>
                      </div>
                    </td>
                  </tr>
                \`;

                let mobileHtml = \`
                  <div id="mobile-empty-card" class="flex-col items-center justify-center py-12 px-4 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl text-center shadow-xs \${transactions.length === 0 ? 'flex' : 'hidden'}">
                    <div class="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-slate-400 dark:text-zinc-500 mb-3">
                      <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
                    </div>
                    <h3 class="text-sm font-bold text-slate-900 dark:text-zinc-100">No Invoices Found</h3>
                    <p class="text-xs text-slate-500 dark:text-zinc-400 mt-1 max-w-xs">
                      No transactions match the current search or filter query.
                    </p>
                  </div>
                \`;

                transactions.forEach(tx => {
                  let statusClass = 'bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300';
                  if (tx.status === 'PAID') statusClass = 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400 border border-emerald-200/50';
                  if (tx.status === 'EXPIRED') statusClass = 'bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400 border border-red-200/50';
                  if (tx.status === 'PENDING') statusClass = 'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400 border border-amber-200/50';

                  const badgeClass = statusClass;
                  const totalVal = Number(tx.totalAmount);
                  const thousandsVal = Math.floor(totalVal / 1000).toLocaleString('id-ID');
                  const unitsVal = String(totalVal % 1000).padStart(3, '0');
                  const safeId = escapeHtml(tx.id);
                  const safeOrderId = escapeHtml(tx.orderId);
                  const safeMerchantId = escapeHtml(tx.merchantId);
                  const safeMerchantName = escapeHtml(tx.merchantName);
                  const safeCustName = escapeHtml(tx.customerName || '');
                  const safeCustPhone = escapeHtml(tx.customerPhone || '');
                  const safeTimestamp = escapeHtml(tx.timestamp);
                  const safeStatus = escapeHtml(tx.status);
                  const safeWebhookStatus = escapeHtml(tx.webhookStatus);
                  const rawGf = tx.gofoodTransactionId ? String(tx.gofoodTransactionId) : '';
                  const safeGfShort = rawGf ? escapeHtml(rawGf.length > 16 ? rawGf.slice(0, 8) + '...' + rawGf.slice(-4) : rawGf) : '';
                  const safeGfFull = rawGf ? escapeHtml(rawGf) : '';

                  tbodyHtml += \`
                    <tr class="hover:bg-slate-50/50 dark:hover:bg-zinc-800/40 transition-colors border-b border-slate-100 dark:border-zinc-800/60 tx-row"
                        data-merchant="\${safeMerchantId}"
                        data-merchant-name="\${safeMerchantName}"
                        data-status="\${safeStatus}"
                        data-amount="\${totalVal}"
                        data-timestamp="\${safeTimestamp}"
                        data-order-id="\${safeOrderId}"
                        data-invoice-id="\${safeId}"
                        data-search-term="\${safeId} \${safeOrderId} \${totalVal} \${safeMerchantName} \${safeCustName} \${safeCustPhone}">
                      <td class="px-4 py-3.5 text-xs text-slate-500 dark:text-zinc-400 font-mono">\${safeTimestamp}</td>
                      <td class="px-4 py-3.5 text-sm font-semibold text-slate-800 dark:text-zinc-200">\${safeMerchantName}</td>
                      <td class="px-4 py-3.5 text-xs text-slate-600 dark:text-zinc-300 font-mono">
                        <div class="flex flex-col">
                          <span class="font-semibold text-slate-800 dark:text-zinc-200 font-mono text-[11px]">\${safeOrderId}</span>
                          <span class="text-[10px] font-mono text-slate-400 dark:text-zinc-500 mt-0.5">Inv: \${safeId}</span>
                          \${safeCustName ? \`<span class="text-[10px] text-slate-600 dark:text-zinc-400 font-medium mt-0.5 truncate max-w-[180px]">👤 \${safeCustName}</span>\` : ''}
                          \${safeGfShort ? \`<span class="text-[9.5px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 truncate max-w-[150px]">GF: \${safeGfShort}</span>\` : ''}
                        </div>
                      </td>
                      <td class="px-4 py-3.5 text-sm text-right text-slate-800 dark:text-zinc-200 font-mono">
                        Rp \${thousandsVal}<span class="text-sky-600 dark:text-sky-400 font-bold">.\${unitsVal}</span>
                      </td>
                      <td class="px-4 py-3.5 text-xs text-center">
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold \${badgeClass}">
                          \${safeStatus}
                        </span>
                      </td>
                      <td class="px-4 py-3.5 text-xs text-center font-mono text-slate-500 dark:text-zinc-400">
                        \${safeWebhookStatus}
                      </td>
                      <td class="px-4 py-3.5 text-xs text-center">
                        \${tx.status === 'PAID' ? \`
                          <button class="p-1 rounded bg-slate-50 border border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 text-sky-600 dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-zinc-700/60 focus-visible:ring-2 focus-visible:ring-sky-500 btn-resend-webhook"
                                  data-id="\${safeId}"
                                  title="Resend webhook success payload">
                            <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 7.89H17.75" /></svg>
                          </button>
                        \` : (tx.status === 'PENDING' || tx.status === 'EXPIRED') ? \`
                          <div class="inline-flex items-center justify-center gap-1.5">
                            <button class="inline-flex items-center justify-center p-1 rounded bg-slate-50 border border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 text-emerald-600 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-zinc-700/60 transition-colors btn-reconcile-tx focus-visible:ring-2 focus-visible:ring-emerald-500 cursor-pointer"
                                    data-id="\${safeId}"
                                    data-amount="\${totalVal}"
                                    title="Rekonsiliasi / Konfirmasi Manual (ID GoBiz)">
                              <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                            </button>
                            \${tx.status === 'PENDING' ? \`
                            <a href="/pay/\${safeId}" target="_blank"
                               class="inline-flex items-center justify-center p-1 rounded bg-slate-50 border border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 text-sky-600 dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-zinc-700/60 focus-visible:ring-2 focus-visible:ring-sky-500"
                               title="Open payment page">
                              <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" /></svg>
                            </a>
                            <button class="inline-flex items-center justify-center p-1 rounded bg-slate-50 border border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 text-slate-500 hover:text-sky-600 dark:text-zinc-400 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-zinc-700/60 transition-colors btn-copy-payment-link focus-visible:ring-2 focus-visible:ring-sky-500"
                                    data-id="\${safeId}"
                                    title="Copy payment link">
                              <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                            </button>
                            \` : ''}
                          </div>
                        \` : '-'}
                      </td>
                    </tr>
                  \`;

                  let mobWebStatusColor = 'text-slate-500';
                  if (tx.webhookStatus.includes('200')) mobWebStatusColor = 'text-emerald-600 dark:text-emerald-400';
                  if (tx.webhookStatus.includes('ERROR')) mobWebStatusColor = 'text-red-600 dark:text-red-400';
                  if (tx.webhookStatus === 'RETRYING') mobWebStatusColor = 'text-amber-600 dark:text-amber-400';

                  mobileHtml += \`
                    <div class="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl p-4 shadow-sm flex flex-col gap-3 tx-card"
                         data-merchant="\${safeMerchantId}"
                         data-merchant-name="\${safeMerchantName}"
                         data-status="\${safeStatus}"
                         data-amount="\${totalVal}"
                         data-timestamp="\${safeTimestamp}"
                         data-order-id="\${safeOrderId}"
                         data-invoice-id="\${safeId}"
                         data-search-term="\${safeId} \${safeOrderId} \${totalVal} \${safeMerchantName} \${safeCustName} \${safeCustPhone}">
                      <div class="flex justify-between items-start">
                        <div class="flex flex-col">
                          <span class="text-[10px] font-mono text-slate-400 dark:text-zinc-500">\${safeTimestamp}</span>
                          <span class="font-semibold text-xs text-slate-900 dark:text-zinc-100 mt-0.5">\${safeMerchantName}</span>
                        </div>
                        <span class="px-2 py-0.5 rounded text-[10px] font-semibold \${badgeClass}">
                          \${safeStatus}
                        </span>
                      </div>

                      <div class="border-t border-slate-100 dark:border-zinc-800/60 pt-2.5 flex items-center justify-between">
                        <div class="flex flex-col">
                          <span class="text-[10px] text-slate-400 dark:text-zinc-500">Order & Invoice ID</span>
                          <span class="font-mono text-xs text-slate-800 dark:text-zinc-200 mt-0.5">\${safeOrderId} <span class="text-slate-400">/</span> \${safeId}</span>
                          \${safeCustName ? \`<span class="text-[10.5px] text-slate-600 dark:text-zinc-400 font-medium mt-0.5">👤 \${safeCustName}</span>\` : ''}
                          \${safeGfFull ? \`<span class="text-[9.5px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">GF: \${safeGfFull}</span>\` : ''}
                        </div>
                        <div class="text-right">
                          <span class="text-[10px] text-slate-400 dark:text-zinc-500 block">Total Amount</span>
                          <span class="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                            Rp \${thousandsVal}<span class="text-sky-600 dark:text-sky-400 font-bold">.\${unitsVal}</span>
                          </span>
                        </div>
                      </div>

                      <div class="border-t border-slate-100 dark:border-zinc-800/60 pt-2.5 flex items-center justify-between text-xs">
                        <div class="flex items-center gap-1.5">
                          <span class="text-[10px] text-slate-400 dark:text-zinc-500">Webhook:</span>
                          <span class="text-[10px] font-semibold \${mobWebStatusColor}">\${safeWebhookStatus}</span>
                        </div>
                        \${tx.status === 'PAID' ? \`
                          <button class="p-1 rounded bg-slate-50 border border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 text-sky-600 dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-zinc-700/60 focus-visible:ring-2 focus-visible:ring-sky-500 btn-resend-webhook"
                                  data-id="\${safeId}"
                                  title="Resend webhook success payload">
                            <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 7.89H17.75" /></svg>
                          </button>
                        \` : (tx.status === 'PENDING' || tx.status === 'EXPIRED') ? \`
                          <div class="flex gap-1.5">
                            <button class="p-1 rounded bg-slate-50 border border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 text-emerald-600 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-zinc-700/60 focus-visible:ring-2 focus-visible:ring-emerald-500 btn-reconcile-tx cursor-pointer"
                                    data-id="\${safeId}"
                                    data-amount="\${totalVal}"
                                    title="Rekonsiliasi / Konfirmasi Manual (ID GoBiz)">
                              <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                            </button>
                            \${tx.status === 'PENDING' ? \`
                            <a href="/pay/\${safeId}" target="_blank"
                               class="p-1 rounded bg-slate-50 border border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 text-sky-600 dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-zinc-700/60 focus-visible:ring-2 focus-visible:ring-sky-500"
                               title="Open payment page">
                              <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" /></svg>
                            </a>
                            <button class="p-1 rounded bg-slate-50 border border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-700/60 focus-visible:ring-2 focus-visible:ring-sky-500 btn-copy-payment-link"
                                    data-id="\${safeId}"
                                    title="Copy payment link">
                              <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                            </button>
                            \` : ''}
                          </div>
                        \` : ''}
                      </div>
                    </div>
                  \`;
                });

                tbody.innerHTML = tbodyHtml;
                mobileList.innerHTML = mobileHtml;

                // Re-bind click events
                bindResendButtons();

                // Re-apply search filters on newly generated DOM elements
                applyFilters();
              }

              // Initialize first render & SSE
              applyFilters();
              updateOmzetSummary();
              connectSSE();

              function bindResendButtons() {
                document.querySelectorAll('.btn-resend-webhook').forEach(btn => {
                  btn.addEventListener('click', function(e) {
                    e.stopPropagation();
                    const txId = this.getAttribute('data-id');
                    this.disabled = true;
                    
                    fetch('/api/v1/transactions/' + txId + '/resend-webhook', { method: 'POST' })
                      .then(res => res.json())
                      .then(data => {
                        this.disabled = false;
                        if (data.success) {
                          window.showToast({ type: 'success', title: 'Webhook Dispatched', message: 'Webhook callback triggered successfully for Invoice: ' + txId });
                        } else {
                          window.showToast({ type: 'error', title: 'Dispatch Failed', message: data.error || 'Failed to resend webhook callback.' });
                        }
                      })
                      .catch(() => {
                        this.disabled = false;
                        window.showToast({ type: 'error', title: 'Network Error', message: 'Network error triggering webhook dispatch' });
                      });
                  });
                });

                document.querySelectorAll('.btn-reconcile-tx').forEach(btn => {
                  btn.addEventListener('click', function(e) {
                    e.stopPropagation();
                    const txId = this.getAttribute('data-id');
                    const amount = this.getAttribute('data-amount') || '';
                    const formatted = amount ? 'Rp ' + Number(amount).toLocaleString('id-ID') : '';
                    
                    const promptMsg = '⚡ Konfirmasi Pembayaran & Rekonsiliasi Manual: Invoice ' + txId + ' (' + formatted + '). Masukkan ID Transaksi GoBiz / GoFood (opsional):';
                    const gofoodId = prompt(promptMsg, '');
                    if (gofoodId === null) return;
                    
                    this.disabled = true;
                    window.showToast({ type: 'info', title: 'Processing', message: 'Merekonsiliasi pembayaran...' });
                    
                    fetch('/api/v1/invoices/' + txId + '/reconcile', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ gofood_transaction_id: gofoodId.trim() || undefined })
                    })
                      .then(res => res.json())
                      .then(data => {
                        this.disabled = false;
                        if (data.success) {
                          window.showToast({ type: 'success', title: 'Berhasil!', message: 'Invoice ' + txId + ' berhasil ditandai LUNAS dan webhook terkirim!' });
                          fetchTransactions();
                        } else {
                          window.showToast({ type: 'error', title: 'Gagal', message: data.error || 'Gagal merekonsiliasi invoice.' });
                        }
                      })
                      .catch(err => {
                        this.disabled = false;
                        window.showToast({ type: 'error', title: 'Network Error', message: err.message });
                      });
                  });
                });

                document.querySelectorAll('.btn-copy-payment-link').forEach(btn => {
                  btn.addEventListener('click', function(e) {
                    e.stopPropagation();
                    const txId = this.getAttribute('data-id');
                    const paymentUrl = window.location.origin + '/pay/' + txId;
                    
                    navigator.clipboard.writeText(paymentUrl)
                      .then(() => {
                        window.showToast({ type: 'success', title: 'Copied', message: 'Payment link copied to clipboard!' });
                        const originalHtml = this.innerHTML;
                        this.innerHTML = '<svg class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" /></svg>';
                        setTimeout(() => {
                          this.innerHTML = originalHtml;
                        }, 2000);
                      })
                      .catch(() => {
                        window.showToast({ type: 'error', title: 'Copy Failed', message: 'Failed to copy link. Please copy manually: ' + paymentUrl });
                      });
                  });
                });
              }

              // --- Sheets Helpers ---
              function openSheet(id) {
                const sheet = document.getElementById(id);
                if (sheet) {
                  sheet.classList.remove('pointer-events-none', 'opacity-0');
                  sheet.classList.add('pointer-events-auto', 'opacity-100');
                  
                  const panel = sheet.querySelector('.sheet-panel');
                  if (panel) {
                    panel.classList.remove('translate-y-full', 'md:translate-x-full');
                    panel.classList.add('translate-x-0', 'translate-y-0');
                  }
                }
              }

              function closeSheet(id) {
                const sheet = document.getElementById(id);
                if (sheet) {
                  sheet.classList.remove('pointer-events-auto', 'opacity-100');
                  sheet.classList.add('pointer-events-none', 'opacity-0');
                  
                  const panel = sheet.querySelector('.sheet-panel');
                  if (panel) {
                    panel.classList.remove('translate-x-0', 'translate-y-0');
                    panel.classList.add('translate-y-full', 'md:translate-x-full');
                  }
                }
              }

              // Close sheet on backdrop click and cancel buttons
              document.querySelectorAll('.sheet-close-trigger').forEach(trigger => {
                trigger.addEventListener('click', function() {
                  const sheet = this.closest('[role="dialog"]');
                  if (sheet) closeSheet(sheet.id);
                });
              });

              // --- 3B. CLEAR ALL TRANSACTIONS (SUPER_ADMIN ONLY) ---
              const btnClearAll = document.getElementById('btn-clear-all-transactions');
              const confirmClearText = document.getElementById('confirm-clear-text');
              const btnConfirmClearSubmit = document.getElementById('btn-confirm-clear-submit');

              if (btnClearAll) {
                btnClearAll.addEventListener('click', function() {
                  if (confirmClearText) confirmClearText.value = '';
                  if (btnConfirmClearSubmit) {
                    btnConfirmClearSubmit.disabled = true;
                    btnConfirmClearSubmit.textContent = 'Permanently Clear All';
                  }
                  openSheet('sheet-clear-transactions');
                });
              }

              if (confirmClearText && btnConfirmClearSubmit) {
                confirmClearText.addEventListener('input', function() {
                  btnConfirmClearSubmit.disabled = (this.value !== 'DELETE ALL');
                });
              }

              if (btnConfirmClearSubmit) {
                btnConfirmClearSubmit.addEventListener('click', function() {
                  this.disabled = true;
                  this.textContent = 'Clearing...';
                  fetch('/api/v1/transactions/clear-all', { method: 'DELETE' })
                    .then(res => res.json())
                    .then(data => {
                      this.disabled = false;
                      this.textContent = 'Permanently Clear All';
                      if (data.success) {
                        closeSheet('sheet-clear-transactions');
                        window.location.reload();
                      } else {
                        window.showToast({ type: 'error', title: 'Clear Failed', message: data.error || 'Unknown error' });
                      }
                    })
                    .catch(() => {
                      this.disabled = false;
                      this.textContent = 'Permanently Clear All';
                      window.showToast({ type: 'error', title: 'Network Error', message: 'Network error clearing transactions' });
                    });
                });
              }

              // --- 3. CREATE INVOICE MODAL FLOW ---
              const btnCreateInvoice = document.getElementById('btn-create-invoice');
              const step1 = document.getElementById('invoice-form-step-1');
              const step2 = document.getElementById('invoice-form-step-2');
              const btnSubmitInvoice = document.getElementById('btn-submit-invoice');
              const invoiceAmount = document.getElementById('invoice-amount');
              const invoiceOrderId = document.getElementById('invoice-order-id');
              const invoiceMerchantId = document.getElementById('invoice-merchant-id');
              const generatedCheckoutUrl = document.getElementById('generated-checkout-url');
              const btnCopyCheckoutUrl = document.getElementById('btn-copy-checkout-url');
              const linkOpenCheckout = document.getElementById('link-open-checkout');

              function openInvoiceModal() {
                // Populate default random order ID
                if (invoiceOrderId) {
                  invoiceOrderId.value = 'QBIZ-POS-' + Date.now().toString().slice(-6) + Math.floor(Math.random() * 100);
                }
                if (invoiceAmount) invoiceAmount.value = '';
                
                step1.classList.remove('hidden');
                step2.classList.add('hidden');

                openSheet('sheet-invoice');
              }

              if (btnCreateInvoice) {
                btnCreateInvoice.addEventListener('click', openInvoiceModal);
              }

              // Submit / Generate Invoice
              if (btnSubmitInvoice) {
                btnSubmitInvoice.addEventListener('click', function() {
                  const merchantId = invoiceMerchantId.value;
                  const amount = Number(invoiceAmount.value);
                  const orderId = invoiceOrderId.value;

                  if (!amount || amount <= 0) {
                    window.showToast({ type: 'warning', title: 'Validation Warning', message: 'Please enter a valid billing amount' });
                    return;
                  }
                  if (!orderId) {
                    window.showToast({ type: 'warning', title: 'Validation Warning', message: 'Please enter an Order ID reference' });
                    return;
                  }

                  this.disabled = true;
                  this.innerHTML = 'Generating...';

                  fetch('/api/v1/invoices', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      merchant_id: merchantId,
                      amount: amount,
                      order_id: orderId
                    })
                  })
                    .then(res => res.json())
                    .then(data => {
                      this.disabled = false;
                      this.innerHTML = 'Generate Checkout Link';

                      if (data.success && data.invoice) {
                        generatedCheckoutUrl.value = data.invoice.checkout_url;
                        linkOpenCheckout.href = data.invoice.checkout_url;

                        step1.classList.add('hidden');
                        step2.classList.remove('hidden');
                        window.showToast({ type: 'success', title: 'Invoice Created', message: 'Dynamic QRIS invoice generated successfully!' });
                      } else {
                        window.showToast({ type: 'error', title: 'Generation Failed', message: data.error || 'Failed to generate dynamic invoice.' });
                      }
                    })
                    .catch(err => {
                      this.disabled = false;
                      this.innerHTML = 'Generate Checkout Link';
                      window.showToast({ type: 'error', title: 'Network Error', message: 'Network error generating invoice' });
                    });
                });
              }

              // Copy Link button
              if (btnCopyCheckoutUrl) {
                btnCopyCheckoutUrl.addEventListener('click', function() {
                  generatedCheckoutUrl.select();
                  navigator.clipboard.writeText(generatedCheckoutUrl.value);
                  const originalText = this.innerHTML;
                  this.innerHTML = 'Copied!';
                  setTimeout(() => {
                    this.innerHTML = originalText;
                  }, 2000);
                });
              }

              // Initial bind
              bindResendButtons();
            }

            if (document.readyState === 'loading') {
              document.addEventListener('DOMContentLoaded', init);
            } else {
              init();
            }
          })();
        `
      }} />

      {/* ========================================================================= */}
      {/* 4. MODALS & SHEETS */}
      {/* ========================================================================= */}

      {/* A. CREATE PAYMENT INVOICE SHEET (SHADCN SHEET COMPONENT STYLE) */}
      <div id="sheet-invoice" className="fixed inset-0 z-50 flex md:items-stretch items-end md:justify-end justify-center opacity-0 pointer-events-none transition-opacity duration-300" role="dialog" aria-modal="true">
        {/* Backdrop */}
        <div className="absolute inset-0 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm sheet-close-trigger cursor-pointer"></div>
        
        {/* Sheet Content Panel */}
        <div className="relative bg-white dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 md:border-l md:border-t-0 shadow-2xl z-10 w-full md:max-w-md h-auto md:h-full max-h-[85vh] md:max-h-full rounded-t-2xl md:rounded-t-none flex flex-col transform transition-transform duration-300 ease-out translate-y-full md:translate-y-0 md:translate-x-full sheet-panel">
          
          {/* Mobile indicator line */}
          <div className="w-12 h-1.5 bg-slate-200 dark:bg-zinc-800 rounded-full mx-auto my-3 md:hidden"></div>

          {/* Header */}
          <div className="p-6 border-b border-slate-100 dark:border-zinc-800/60 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-xl text-slate-900 dark:text-zinc-50">Create QRIS Payment</h3>
              <p className="text-xs text-slate-500 mt-1">Generate a new dynamic QRIS payment request.</p>
            </div>
            <button className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-300 sheet-close-trigger p-1.5 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer" aria-label="Close panel">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>

          {/* Body Scrollable */}
          <div className="p-6 flex-grow overflow-y-auto space-y-5">
            {/* Form */}
            <div id="invoice-form-step-1" className="space-y-4">
              {/* Merchant Select */}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="invoice-merchant-id" className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  Select Target Merchant
                </label>
                <select 
                  id="invoice-merchant-id"
                  className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2.5 text-sm text-slate-900 dark:text-zinc-50 focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:border-transparent outline-none transition-all cursor-pointer"
                >
                  {merchants.map(m => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>

              {/* Base Amount */}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="invoice-amount" className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  Billing Amount (Rupiah)
                </label>
                <input 
                  type="number" 
                  id="invoice-amount" 
                  required 
                  placeholder="e.g. 50000"
                  className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2.5 text-sm text-slate-900 dark:text-zinc-50 placeholder-slate-400 focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:border-transparent outline-none transition-all"
                />
              </div>

              {/* Order ID */}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="invoice-order-id" className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  Order / Reference ID
                </label>
                <input 
                  type="text" 
                  id="invoice-order-id" 
                  required 
                  placeholder="e.g. ORDER-100234"
                  className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2.5 text-sm text-slate-900 dark:text-zinc-50 placeholder-slate-400 focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:border-transparent outline-none transition-all"
                />
              </div>

              {/* Submit button */}
              <div className="pt-3">
                <button 
                  id="btn-submit-invoice"
                  type="button"
                  className="w-full h-10 inline-flex items-center justify-center bg-sky-600 hover:bg-sky-700 text-white font-medium text-sm py-2.5 rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-sky-500 active:scale-[0.98] cursor-pointer"
                >
                  Generate Checkout Link
                </button>
              </div>
            </div>

            {/* Result Output (Initially Hidden) */}
            <div id="invoice-form-step-2" className="space-y-5 hidden">
              <div className="bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/60 rounded-lg p-4 flex gap-3">
                <svg className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                <div className="text-xs text-slate-700 dark:text-zinc-300">
                  <p className="font-semibold text-emerald-800 dark:text-emerald-400">Invoice Generated successfully!</p>
                  <p className="mt-0.5">The dynamic QRIS and checkout gateway links have been generated.</p>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <label htmlFor="generated-checkout-url" className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  Generated Checkout Gateway URL
                </label>
                <input 
                  type="text" 
                  id="generated-checkout-url" 
                  readOnly
                  className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-600 dark:text-zinc-400 outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button 
                  id="btn-copy-checkout-url"
                  className="flex-grow h-10 inline-flex items-center justify-center border border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-xs font-semibold px-3 rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-sky-500 cursor-pointer"
                >
                  Copy Link
                </button>
                <a 
                  id="link-open-checkout"
                  href="#"
                  target="_blank"
                  className="flex-grow h-10 inline-flex items-center justify-center bg-slate-900 hover:bg-slate-800 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-white text-xs font-semibold px-3 rounded-lg transition-colors text-center cursor-pointer"
                >
                  Open Checkout Page
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* B. CONFIRM CLEAR ALL TRANSACTIONS SHEET (SHADCN SHEET COMPONENT STYLE) */}
      <div id="sheet-clear-transactions" className="fixed inset-0 z-50 flex md:items-stretch items-end md:justify-end justify-center opacity-0 pointer-events-none transition-opacity duration-300" role="dialog" aria-modal="true">
        {/* Backdrop */}
        <div className="absolute inset-0 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm sheet-close-trigger cursor-pointer"></div>
        
        {/* Sheet Content Panel */}
        <div className="relative bg-white dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 md:border-l md:border-t-0 shadow-2xl z-10 w-full md:max-w-md h-auto md:h-full max-h-[85vh] md:max-h-full rounded-t-2xl md:rounded-t-none flex flex-col transform transition-transform duration-300 ease-out translate-y-full md:translate-y-0 md:translate-x-full sheet-panel">
          
          {/* Mobile indicator line */}
          <div className="w-12 h-1.5 bg-slate-200 dark:bg-zinc-800 rounded-full mx-auto my-3 md:hidden"></div>

          {/* Header */}
          <div className="p-6 border-b border-slate-100 dark:border-zinc-800/60 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-xl text-red-600 dark:text-red-400">Clear Transaction History</h3>
              <p className="text-xs text-slate-500 mt-1">This action is highly destructive and irreversible.</p>
            </div>
            <button className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-300 sheet-close-trigger p-1.5 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer" aria-label="Close panel">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>

          {/* Body */}
          <div className="p-6 flex-grow overflow-y-auto space-y-6">
            <div className="bg-red-50 dark:bg-red-950/20 border border-red-100 dark:border-red-900/60 rounded-xl p-4 flex gap-3">
              <svg className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
              <div className="text-xs text-red-800 dark:text-red-400 leading-relaxed">
                <p className="font-bold">Are you absolutely sure?</p>
                <p className="mt-1">Permanently clearing all transactions will wipe out all invoices, bank mutations, status logs, and developer callback dispatches. External systems will no longer be able to verify past invoice references.</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="confirm-clear-text" className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  Please type <span className="font-bold font-mono text-red-600 dark:text-red-400">DELETE ALL</span> to confirm
                </label>
                <input 
                  type="text" 
                  id="confirm-clear-text" 
                  placeholder="Type DELETE ALL here" 
                  className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2.5 text-sm text-slate-900 dark:text-zinc-50 placeholder-slate-400 focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:border-transparent outline-none transition-all font-mono"
                />
              </div>
            </div>
          </div>

          {/* Footer buttons */}
          <div className="p-6 border-t border-slate-100 dark:border-zinc-800/60 bg-slate-50/50 dark:bg-zinc-900/30 flex gap-3">
            <button 
              type="button"
              className="flex-grow h-10 inline-flex items-center justify-center border border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-xs font-semibold px-4 rounded-lg transition-colors sheet-close-trigger cursor-pointer"
            >
              Cancel
            </button>
            <button 
              id="btn-confirm-clear-submit"
              type="button"
              disabled
              className="flex-grow h-10 inline-flex items-center justify-center bg-red-600 hover:bg-red-700 disabled:opacity-40 disabled:hover:bg-red-600 disabled:cursor-not-allowed text-white text-xs font-bold px-4 rounded-lg transition-all cursor-pointer"
            >
              Permanently Clear All
            </button>
          </div>
        </div>
      </div>

    </Layout>
  );
}
