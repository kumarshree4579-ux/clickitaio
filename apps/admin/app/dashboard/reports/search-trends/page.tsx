'use client';
import { useEffect, useState } from 'react';
import API from '../../../../lib/api';
import ReportPeriodSelector from '../../../../components/ReportPeriodSelector';

const token = () => localStorage.getItem('token');

interface SearchReportRow {
  _id: string;
  query: string;
  searches: number;
  noResultSearches?: number;
  lastSearched: string;
}

interface SearchReport {
  searches: number;
  noResultSearches: number;
  trends: SearchReportRow[];
  noResults: SearchReportRow[];
}

export default function SearchTrendsPage() {
  const [report, setReport] = useState<SearchReport | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(30);

  useEffect(() => {
    let active = true;
    fetch(`${API}/reports/searches?days=${days}&limit=50`, {
      headers: { Authorization: `Bearer ${token()}` },
    })
      .then(async response => {
        if (!response.ok) throw new Error('Failed to load search trends');
        return response.json();
      })
      .then(data => {
        if (active) {
          setReport(data);
          setError('');
          setLoading(false);
        }
      })
      .catch(requestError => {
        if (active) {
          setReport(null);
          setError(requestError instanceof Error ? requestError.message : 'Failed to load search trends');
          setLoading(false);
        }
      });

    return () => { active = false; };
  }, [days]);

  function changePeriod(period: number) {
    if (period === days) return;
    setError('');
    setLoading(true);
    setDays(period);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Search Trends</h1>
          <p className="mt-1 text-sm text-gray-500">Submitted storefront searches in the selected period.</p>
        </div>
        <ReportPeriodSelector value={days} onChange={changePeriod} />
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : loading || !report ? (
        <div className="rounded-xl border border-gray-100 bg-white px-4 py-12 text-center text-sm text-gray-400">
          Loading search trends...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:max-w-md">
            <div className="rounded-xl bg-white p-4 shadow-sm">
              <p className="text-xs text-gray-500">Submitted searches</p>
              <p className="mt-1 text-xl font-bold text-gray-800">{report.searches}</p>
            </div>
            <div className="rounded-xl bg-white p-4 shadow-sm">
              <p className="text-xs text-gray-500">Searches with no products</p>
              <p className="mt-1 text-xl font-bold text-rose-600">{report.noResultSearches}</p>
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <div className="overflow-hidden rounded-xl bg-white shadow-sm">
              <div className="border-b px-5 py-4">
                <h2 className="font-bold text-gray-800">Most searched queries</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-gray-600">
                    <tr>
                      <th className="px-4 py-3 text-left">Query</th>
                      <th className="px-4 py-3 text-right">Searches</th>
                      <th className="px-4 py-3 text-right">No products</th>
                      <th className="px-4 py-3 text-right">Last searched</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {report.trends.map(row => (
                      <tr key={row._id} className="hover:bg-gray-50">
                        <td className="max-w-48 truncate px-4 py-3 font-medium text-gray-800" title={row.query}>{row.query}</td>
                        <td className="px-4 py-3 text-right text-gray-600">{row.searches}</td>
                        <td className="px-4 py-3 text-right text-rose-600">{row.noResultSearches || 0}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right text-xs text-gray-500">
                          {new Date(row.lastSearched).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                    {report.trends.length === 0 && (
                      <tr><td colSpan={4} className="px-4 py-8 text-center text-gray-400">No submitted searches in this period</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl bg-white shadow-sm">
              <div className="border-b px-5 py-4">
                <h2 className="font-bold text-gray-800">Queries with no products</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-gray-600">
                    <tr>
                      <th className="px-4 py-3 text-left">Query</th>
                      <th className="px-4 py-3 text-right">Searches</th>
                      <th className="px-4 py-3 text-right">Last searched</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {report.noResults.map(row => (
                      <tr key={row._id} className="hover:bg-gray-50">
                        <td className="max-w-48 truncate px-4 py-3 font-medium text-gray-800" title={row.query}>{row.query}</td>
                        <td className="px-4 py-3 text-right text-rose-600">{row.searches}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right text-xs text-gray-500">
                          {new Date(row.lastSearched).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                    {report.noResults.length === 0 && (
                      <tr><td colSpan={3} className="px-4 py-8 text-center text-gray-400">No zero-result searches in this period</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
