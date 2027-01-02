'use client';
import { useCallback, useEffect, useMemo, useState, useRef, Suspense, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { showAlert, showConfirm } from '@ecom/shared/dialog';
import { apiFetch } from '../../../lib/apiFetch';
import { clearAdminSession } from '../../../lib/auth';
import {
  sanitizeSettingsForSave,
  type DeliveryZoneData,
  type StoreSettingsData,
} from '../../../lib/settingsPayload';
import ThemeEditor, { type ThemeUpdatePayload } from './ThemeEditor';
import WebPushControl from './WebPushControl';

const DEFAULT_CENTER = { lat: 20.5937, lng: 78.9629 };

interface SettingsCardProps {
  title: string;
  desc?: string;
  children: ReactNode;
  extra?: ReactNode;
}

interface AdminSession {
  _id: string;
  ip: string;
  userAgent: string;
  createdAt: string;
  isCurrent: boolean;
}

interface NominatimResult {
  lat: string;
  lon: string;
  display_name: string;
}

interface LeafletLayer {
  addTo: (map: LeafletMap) => LeafletLayer;
  bindPopup: (text: string) => LeafletLayer;
  on: (event: string, cb: (e: { target: { getLatLng: () => { lat: number; lng: number } } }) => void) => LeafletLayer;
  setLatLng: (coords: [number, number]) => LeafletLayer;
}

interface LeafletMap {
  setView: (coords: [number, number], zoom: number) => LeafletMap;
  invalidateSize: () => void;
  removeLayer: (layer: LeafletLayer) => void;
  on: (event: string, cb: (e: { latlng: { lat: number; lng: number } }) => void) => void;
}

interface LeafletGlobal {
  map: (el: HTMLElement) => LeafletMap;
  tileLayer: (url: string, opts: { attribution: string }) => LeafletLayer;
  divIcon: (opts: { html: string; className: string; iconSize: [number, number] }) => unknown;
  marker: (coords: [number, number], opts: { icon: unknown; draggable: boolean }) => LeafletLayer;
  polyline: (pts: [number, number][], opts: { color: string; dashArray: string }) => LeafletLayer;
  polygon: (pts: [number, number][], opts: { color: string; fillOpacity: number; weight: number }) => LeafletLayer;
}

function getLeaflet(): LeafletGlobal | undefined {
  return (window as Window & { L?: LeafletGlobal }).L;
}

function formatETA(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h} hr ${m} min` : `${h} hr`;
}

const inp =
  'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 transition-colors';

const Card = ({ title, desc, children, extra }: SettingsCardProps) => (
  <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm shadow-slate-200/40">
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-4 sm:px-6">
      <div>
        <h2 className="text-sm font-bold tracking-tight text-slate-900">{title}</h2>
        {desc && <p className="mt-1 text-xs leading-5 text-slate-500">{desc}</p>}
      </div>
      {extra && <div className="shrink-0">{extra}</div>}
    </div>
    <div className="p-4 sm:p-6">{children}</div>
  </section>
);

function SettingsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [settings, setSettings] = useState<StoreSettingsData | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [settingsError, setSettingsError] = useState('');
  const [settingsRetry, setSettingsRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [sessions, setSessions] = useState<AdminSession[]>([]);
  const [drawingZone, setDrawingZone] = useState(false);
  const [newZoneName, setNewZoneName] = useState('');
  const [drawPointCount, setDrawPointCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<NominatimResult[]>([]);
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<LeafletMap | null>(null);
  const polygonsRef = useRef<LeafletLayer[]>([]);
  const drawingPointsRef = useRef<[number, number][]>([]);
  const drawingPolyRef = useRef<LeafletLayer | null>(null);
  const storeMarkerRef = useRef<LeafletLayer | null>(null);
  const drawingZoneRef = useRef(false);

  const [activeTab, setActiveTab] = useState(() => {
    const tab = searchParams.get('tab');
    return ['delivery', 'general', 'appearance', 'notifications', 'security'].includes(tab || '') ? tab! : 'general';
  });

  useEffect(() => {
    drawingZoneRef.current = drawingZone;
  }, [drawingZone]);

  useEffect(() => {
    let active = true;
    apiFetch('/settings')
      .then(async response => {
        const data = (await response.json().catch(() => ({}))) as StoreSettingsData & { error?: string };
        if (!response.ok) {
          throw new Error(typeof data.error === 'string' ? data.error : 'Could not load store settings.');
        }
        if (!active) return;
        setSettings(data);
        setSavedSnapshot(JSON.stringify(sanitizeSettingsForSave(data)));
        setSettingsError('');
      })
      .catch(error => {
        if (!active) return;
        console.error('Could not load store settings:', error);
        setSettingsError(error instanceof Error ? error.message : 'Could not load store settings.');
      });

    const refreshToken = localStorage.getItem('refreshToken');
    apiFetch(`/auth/sessions${refreshToken ? `?refreshToken=${encodeURIComponent(refreshToken)}` : ''}`)
      .then(async response => {
        const data = await response.json().catch(() => []);
        if (active) setSessions(response.ok && Array.isArray(data) ? (data as AdminSession[]) : []);
      })
      .catch(() => {
        if (active) setSessions([]);
      });

    return () => {
      active = false;
    };
  }, [settingsRetry]);

  const isDirty = useMemo(() => {
    if (!settings || !savedSnapshot) return false;
    return JSON.stringify(sanitizeSettingsForSave(settings)) !== savedSnapshot;
  }, [settings, savedSnapshot]);

  async function revokeSession(id: string) {
    if (!(await showConfirm('Log out this device?', 'Log out?'))) return;
    const refreshToken = localStorage.getItem('refreshToken');
    const query = id === 'current' && refreshToken ? `?refreshToken=${encodeURIComponent(refreshToken)}` : '';
    const res = await apiFetch(`/auth/sessions/${id}${query}`, { method: 'DELETE' });
    if (res.ok) {
      if (id === 'current') {
        clearAdminSession();
        router.replace('/login');
        return;
      }
      setSessions(current => current.filter(session => session._id !== id));
    } else {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      void showAlert(errData.error || 'Could not revoke session.', 'Session error');
    }
  }

  const renderZones = useCallback((map: LeafletMap | null, zones: DeliveryZoneData[]) => {
    const L = getLeaflet();
    if (!L || !map) return;
    polygonsRef.current.forEach(p => map.removeLayer(p));
    polygonsRef.current = [];
    zones.forEach(zone => {
      if (!zone.coordinates?.length) return;
      const latlngs: [number, number][] = zone.coordinates.map(([lo, la]) => [la, lo]);
      const poly = L.polygon(latlngs, {
        color: zone.isActive ? '#6366f1' : '#9ca3af',
        fillOpacity: 0.15,
        weight: 2,
      })
        .addTo(map)
        .bindPopup(zone.name);
      polygonsRef.current.push(poly);
    });
  }, []);

  const initMap = useCallback(
    (loadedSettings: StoreSettingsData) => {
      if (!mapRef.current || mapInstanceRef.current) return;
      const L = getLeaflet();
      if (!L) return;
      const center = loadedSettings.storeLocation || DEFAULT_CENTER;
      const map = L.map(mapRef.current).setView([center.lat, center.lng], 13);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
      }).addTo(map);
      mapInstanceRef.current = map;

      const storeIcon = L.divIcon({ html: '🏪', className: '', iconSize: [30, 30] });
      storeMarkerRef.current = L.marker([center.lat, center.lng], { icon: storeIcon, draggable: true })
        .addTo(map)
        .bindPopup('Store Location')
        .on('dragend', e => {
          const pos = e.target.getLatLng();
          setSettings(s => (s ? { ...s, storeLocation: { lat: pos.lat, lng: pos.lng } } : s));
        });

      renderZones(map, loadedSettings.deliveryZones || []);

      map.on('click', e => {
        if (!drawingZoneRef.current) return;
        const { lat, lng } = e.latlng;
        drawingPointsRef.current.push([lng, lat]);
        setDrawPointCount(drawingPointsRef.current.length);
        if (drawingPolyRef.current) map.removeLayer(drawingPolyRef.current);
        const pts: [number, number][] = drawingPointsRef.current.map(([lo, la]) => [la, lo]);
        drawingPolyRef.current = L.polyline(pts, { color: '#6366f1', dashArray: '6' }).addTo(map);
      });
    },
    [renderZones],
  );

  // Load Leaflet only once settings exist AND delivery tab is visible
  useEffect(() => {
    if (!settings || activeTab !== 'delivery') return;
    if (mapInstanceRef.current) {
      const timer = window.setTimeout(() => {
        mapInstanceRef.current?.invalidateSize();
      }, 60);
      return () => window.clearTimeout(timer);
    }

    const L = getLeaflet();
    if (!L) {
      if (!document.querySelector('link[data-leaflet-css="true"]')) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.dataset.leafletCss = 'true';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }
      const existingScript = document.querySelector<HTMLScriptElement>('script[data-leaflet-js="true"]');
      if (existingScript) {
        const onLoad = () => initMap(settings);
        existingScript.addEventListener('load', onLoad, { once: true });
        return () => existingScript.removeEventListener('load', onLoad);
      }
      const script = document.createElement('script');
      script.dataset.leafletJs = 'true';
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.onload = () => initMap(settings);
      document.head.appendChild(script);
    } else {
      initMap(settings);
    }
  }, [activeTab, settings, initMap]);

  useEffect(() => {
    if (searchQuery.length < 3) {
      const clearTimer = window.setTimeout(() => setSearchResults([]), 0);
      return () => window.clearTimeout(clearTimer);
    }
    const delay = setTimeout(() => {
      fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(searchQuery)}`)
        .then(r => r.json())
        .then(data => setSearchResults(Array.isArray(data) ? (data as NominatimResult[]) : []))
        .catch(() => {});
    }, 600);
    return () => clearTimeout(delay);
  }, [searchQuery]);

  function finishZone() {
    if (!settings) return;
    const pts = drawingPointsRef.current;
    if (pts.length < 3) {
      void showAlert('Draw at least 3 points', 'Location boundary needed');
      return;
    }
    const name = newZoneName.trim() || `Zone ${(settings.deliveryZones?.length || 0) + 1}`;
    const newZone: DeliveryZoneData = { name, coordinates: pts, isActive: true };
    const updated = [...(settings.deliveryZones || []), newZone];
    setSettings(s => (s ? { ...s, deliveryZones: updated } : s));
    drawingPointsRef.current = [];
    setDrawPointCount(0);
    if (drawingPolyRef.current) {
      mapInstanceRef.current?.removeLayer(drawingPolyRef.current);
      drawingPolyRef.current = null;
    }
    setDrawingZone(false);
    setNewZoneName('');
    renderZones(mapInstanceRef.current, updated);
  }

  function cancelDraw() {
    drawingPointsRef.current = [];
    setDrawPointCount(0);
    if (drawingPolyRef.current) {
      mapInstanceRef.current?.removeLayer(drawingPolyRef.current);
      drawingPolyRef.current = null;
    }
    setDrawingZone(false);
  }

  function undoLastPoint() {
    if (drawingPointsRef.current.length === 0) return;
    drawingPointsRef.current.pop();
    setDrawPointCount(drawingPointsRef.current.length);
    const L = getLeaflet();
    if (!L || !mapInstanceRef.current) return;
    if (drawingPolyRef.current) mapInstanceRef.current.removeLayer(drawingPolyRef.current);
    const pts: [number, number][] = drawingPointsRef.current.map(([lo, la]) => [la, lo]);
    if (pts.length > 0) {
      drawingPolyRef.current = L.polyline(pts, { color: '#6366f1', dashArray: '6' }).addTo(mapInstanceRef.current);
    } else {
      drawingPolyRef.current = null;
    }
  }

  function handleSelectResult(r: NominatimResult) {
    const lat = parseFloat(r.lat);
    const lng = parseFloat(r.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    mapInstanceRef.current?.setView([lat, lng], 16);
    storeMarkerRef.current?.setLatLng([lat, lng]);
    setSettings(s => (s ? { ...s, storeLocation: { lat, lng } } : s));
    setSearchQuery(r.display_name);
    setSearchResults([]);
  }

  function useMyLocation() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(pos => {
      const { latitude, longitude } = pos.coords;
      mapInstanceRef.current?.setView([latitude, longitude], 15);
      storeMarkerRef.current?.setLatLng([latitude, longitude]);
      setSettings(s => (s ? { ...s, storeLocation: { lat: latitude, lng: longitude } } : s));
    });
  }

  function removeZone(i: number) {
    if (!settings) return;
    const updated = settings.deliveryZones.filter((_, idx) => idx !== i);
    setSettings(s => (s ? { ...s, deliveryZones: updated } : s));
    renderZones(mapInstanceRef.current, updated);
  }

  function toggleZone(i: number) {
    if (!settings) return;
    const updated = settings.deliveryZones.map((z, idx) => (idx === i ? { ...z, isActive: !z.isActive } : z));
    setSettings(s => (s ? { ...s, deliveryZones: updated } : s));
    renderZones(mapInstanceRef.current, updated);
  }

  const persistSettings = useCallback(async (nextState: StoreSettingsData): Promise<boolean> => {
    const ddp = nextState.distanceDeliveryPricing;
    if (ddp?.enabled) {
      const threshold = ddp.applyBelowOrderAmount ?? ddp.flatFeeAboveOrderAmount ?? 500;
      if (ddp.minFee > ddp.maxFee) {
        setSaveError('Minimum fee cannot exceed maximum fee');
        void showAlert('Minimum fee cannot exceed maximum fee.', 'Invalid delivery pricing');
        return false;
      }
      if (ddp.freeAboveOrderAmount < threshold) {
        setSaveError('Free delivery threshold must be above the flat-fee threshold');
        void showAlert('Free delivery threshold must be equal to or above the flat-fee threshold.', 'Invalid delivery pricing');
        return false;
      }
    }
    setSaving(true);
    setSaveError('');
    try {
      const payload = sanitizeSettingsForSave(nextState);
      const response = await apiFetch('/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => ({}))) as StoreSettingsData & {
        error?: string;
        details?: Array<{ field?: string; message?: string }>;
      };
      if (!response.ok) {
        const detailText = Array.isArray(data.details) && data.details.length
          ? ` (${data.details.map(d => (d.field ? `${d.field}: ${d.message || 'invalid'}` : d.message || 'invalid')).join(', ')})`
          : '';
        throw new Error(`${typeof data.error === 'string' ? data.error : 'Could not save store settings.'}${detailText}`);
      }
      setSettings(data);
      setSavedSnapshot(JSON.stringify(sanitizeSettingsForSave(data)));
      setSaved(true);
      window.dispatchEvent(new Event('admin:settings_updated'));
      setTimeout(() => setSaved(false), 2500);
      return true;
    } catch (error) {
      console.error('Could not save store settings:', error);
      setSaved(false);
      const message = error instanceof Error ? error.message : 'Could not save store settings.';
      setSaveError(message);
      void showAlert(message, 'Could not save settings');
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  const save = useCallback(async () => {
    if (!settings) return;
    await persistSettings(settings);
  }, [persistSettings, settings]);

  const handleThemeSave = useCallback(
    async (themeUpdates: ThemeUpdatePayload): Promise<boolean> => {
      if (!settings) return false;
      const merged: StoreSettingsData = {
        ...settings,
        ...themeUpdates,
      };
      setSettings(merged);
      return persistSettings(merged);
    },
    [persistSettings, settings],
  );

  if (!settings) {
    if (settingsError) {
      return (
        <div className="mx-auto flex min-h-64 max-w-xl flex-col items-center justify-center rounded-2xl border border-red-100 bg-white p-6 text-center shadow-sm sm:p-8">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-xl" aria-hidden="true">!</div>
          <h1 className="text-lg font-bold text-slate-900">Settings could not be loaded</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">{settingsError}</p>
          <button
            type="button"
            onClick={() => setSettingsRetry(value => value + 1)}
            className="mt-5 min-h-11 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700"
          >
            Try again
          </button>
        </div>
      );
    }
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
      </div>
    );
  }

  const ddp = settings.distanceDeliveryPricing;
  const rule1Threshold = ddp?.applyBelowOrderAmount ?? ddp?.flatFeeAboveOrderAmount ?? 500;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 pb-12 sm:space-y-7">
      <header className="overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-white to-indigo-50/70 shadow-sm">
        <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6 lg:p-7">
          <div className="flex min-w-0 items-start gap-3 sm:gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/20 sm:h-12 sm:w-12">
              <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 8V4m0 0L9.5 6.5M12 4l2.5 2.5M5 12h14M7 12v7h10v-7" />
              </svg>
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-600">Systems · Settings</p>
              <h1 className="mt-1 text-xl font-black tracking-tight text-slate-950 sm:text-2xl">Store settings</h1>
              <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500 sm:text-sm">Manage checkout, delivery, appearance, and admin preferences from one place.</p>
            </div>
          </div>
          <div
            className={`inline-flex min-h-10 items-center gap-2 self-start rounded-xl border px-3 py-2 text-xs font-bold sm:self-auto ${
              saving
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : saveError
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : isDirty
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : saved
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-white text-slate-600'
            }`}
            role="status"
            aria-live="polite"
          >
            {saving ? (
              <><div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" /> Saving changes</>
            ) : saveError ? (
              <><span className="h-2 w-2 rounded-full bg-red-500" /> Save failed</>
            ) : isDirty ? (
              <><span className="h-2 w-2 rounded-full bg-amber-500" /> Unsaved changes</>
            ) : (
              <><svg className="h-4 w-4 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="m5 12 4 4L19 6" /></svg> All changes saved</>
            )}
          </div>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!settings || saving}
            className="inline-flex min-h-10 items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </header>

      <nav aria-label="Settings sections" className="-mx-1 overflow-x-auto px-1 pb-1">
        <div className="flex min-w-max gap-2 sm:grid sm:min-w-0 sm:grid-cols-5 sm:gap-3">
          {[
            { id: 'delivery', name: 'Delivery Areas', description: 'Map and service zones', icon: '📍' },
            { id: 'general', name: 'Store Setup', description: 'Payments, status and pricing', icon: '⚙️' },
            { id: 'appearance', name: 'Appearance', description: 'Theme and storefront tabs', icon: '🎨' },
            { id: 'notifications', name: 'Order Alerts', description: 'Sound and duration', icon: '🔔' },
            { id: 'security', name: 'Security', description: 'Signed-in devices', icon: '🔐' },
          ].map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              aria-pressed={activeTab === t.id}
              className={`flex min-h-14 min-w-[154px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all sm:min-h-[76px] sm:min-w-0 sm:gap-3 sm:px-3 sm:py-3 ${
                activeTab === t.id
                  ? 'border-indigo-200 bg-white text-indigo-700 shadow-sm ring-1 ring-indigo-100'
                  : 'border-slate-200 bg-white/80 text-slate-600 hover:border-indigo-200 hover:bg-white'
              }`}
            >
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-base sm:h-10 sm:w-10 sm:rounded-xl sm:text-lg ${activeTab === t.id ? 'bg-indigo-50' : 'bg-slate-100'}`}>{t.icon}</span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-bold sm:text-sm">{t.name}</span>
                <span className="mt-0.5 hidden truncate text-[11px] leading-4 text-slate-500 sm:block">{t.description}</span>
              </span>
            </button>
          ))}
        </div>
      </nav>

      <div className="min-w-0">
        <div className={activeTab === 'delivery' ? 'block' : 'hidden'}>
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 lg:gap-8">
            <div className="xl:col-span-2 space-y-6">
              <div className={`overflow-hidden rounded-2xl border bg-white transition-all duration-300 ${drawingZone ? 'border-indigo-400 shadow-[0_0_0_4px_rgba(99,102,241,0.1)]' : 'border-slate-200 shadow-sm'}`}>
                <div className={`flex flex-col justify-between gap-4 border-b px-4 py-4 sm:flex-row sm:items-center sm:px-6 sm:py-5 ${drawingZone ? 'border-indigo-100 bg-indigo-50/50' : 'border-slate-100 bg-slate-50/50'}`}>
                  <div>
                    <h2 className="font-bold text-gray-900 text-base">{drawingZone ? 'Drawing Mode Active' : 'Service Area Map'}</h2>
                    <p className="text-sm text-gray-500 mt-1">
                      {drawingZone
                        ? 'Click on the map to add points for your delivery boundary. Minimum 3 points.'
                        : 'Manage the physical boundaries where you accept orders.'}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    {!drawingZone ? (
                      <button
                        type="button"
                        onClick={() => setDrawingZone(true)}
                        className="bg-indigo-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-indigo-700 shadow-sm flex items-center gap-2 transition-transform active:scale-95"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" /></svg>
                        Draw New Zone
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-100 bg-white p-1.5 shadow-sm sm:gap-3">
                        <input
                          placeholder="Name this zone..."
                          value={newZoneName}
                          onChange={e => setNewZoneName(e.target.value)}
                          className="border-none bg-gray-50 rounded-lg px-3 py-2 text-sm w-40 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                          autoFocus
                        />
                        <span className="text-xs font-bold text-indigo-400 bg-indigo-50 px-2 py-1 rounded-md">{drawPointCount} pts</span>

                        <div className="w-px h-6 bg-gray-200 mx-1"></div>

                        <button type="button" onClick={undoLastPoint} className="text-gray-500 hover:text-gray-800 p-2 rounded-lg hover:bg-gray-100 transition-colors" title="Undo point">
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg>
                        </button>
                        <button type="button" onClick={finishZone} className="bg-emerald-500 text-white px-4 py-2 rounded-lg text-sm font-bold hover:bg-emerald-600 shadow-sm transition-transform active:scale-95">Save</button>
                        <button type="button" onClick={cancelDraw} className="text-gray-500 font-medium px-3 py-2 rounded-lg hover:bg-gray-100 transition-colors text-sm">Cancel</button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-white px-4 py-3 sm:gap-4 sm:px-6">
                  <button type="button" onClick={useMyLocation} className="flex items-center gap-1.5 px-4 py-2 bg-gray-50 border border-gray-200 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 rounded-xl text-sm font-medium text-gray-700 transition-colors">
                    📍 Set Store Location
                  </button>

                  <div className="relative flex-1 min-w-[200px]">
                    <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
                      <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                    </div>
                    <input
                      type="text"
                      placeholder="Search address to set store location..."
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="w-full border border-gray-200 rounded-xl pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-shadow"
                    />
                    {searchResults.length > 0 && (
                      <div className="absolute top-full mt-2 left-0 w-full bg-white border border-gray-100 shadow-xl rounded-xl max-h-56 overflow-y-auto z-50 py-1">
                        {searchResults.map((r, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => handleSelectResult(r)}
                            className="w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 border-b border-gray-50 truncate flex flex-col gap-0.5 last:border-0"
                          >
                            <span className="font-semibold text-gray-900 truncate">{r.display_name.split(',')[0]}</span>
                            <span className="text-gray-400 text-xs truncate">{r.display_name.split(',').slice(1).join(',')}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div ref={mapRef} style={{ height: 'min(55vh, 500px)', minHeight: 300 }} className="relative z-0 w-full bg-slate-100" />
              </div>
            </div>

            <div className="xl:col-span-1 space-y-6">
              <Card
                title="Store Origin"
                desc="This location is the starting point for distance-based delivery fees"
              >
                <div className="space-y-3">
                  <p className="text-xs leading-5 text-slate-500">
                    Drag the store marker, use Find Me, or search an address to set the origin.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700">Latitude</label>
                      <input
                        type="number"
                        step="any"
                        min="-90"
                        max="90"
                        className={inp}
                        value={settings.storeLocation?.lat ?? DEFAULT_CENTER.lat}
                        onChange={e => {
                          const lat = Number(e.target.value);
                          if (!Number.isFinite(lat) || lat < -90 || lat > 90) return;
                          setSettings(s =>
                            s
                              ? { ...s, storeLocation: { lat, lng: s.storeLocation?.lng ?? DEFAULT_CENTER.lng } }
                              : s,
                          );
                          storeMarkerRef.current?.setLatLng([lat, settings.storeLocation?.lng ?? DEFAULT_CENTER.lng]);
                          mapInstanceRef.current?.setView([lat, settings.storeLocation?.lng ?? DEFAULT_CENTER.lng], 13);
                        }}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700">Longitude</label>
                      <input
                        type="number"
                        step="any"
                        min="-180"
                        max="180"
                        className={inp}
                        value={settings.storeLocation?.lng ?? DEFAULT_CENTER.lng}
                        onChange={e => {
                          const lng = Number(e.target.value);
                          if (!Number.isFinite(lng) || lng < -180 || lng > 180) return;
                          setSettings(s =>
                            s
                              ? { ...s, storeLocation: { lat: s.storeLocation?.lat ?? DEFAULT_CENTER.lat, lng } }
                              : s,
                          );
                          storeMarkerRef.current?.setLatLng([settings.storeLocation?.lat ?? DEFAULT_CENTER.lat, lng]);
                          mapInstanceRef.current?.setView([settings.storeLocation?.lat ?? DEFAULT_CENTER.lat, lng], 13);
                        }}
                      />
                    </div>
                  </div>
                </div>
              </Card>

              <Card
                title="Active Zones"
                desc="Manage your drawn delivery areas"
                extra={<span className="text-xs font-bold bg-indigo-50 text-indigo-600 px-2.5 py-1 rounded-full">{(settings.deliveryZones || []).length} zones</span>}
              >
                <div className="space-y-3 mt-4">
                  {(settings.deliveryZones || []).map((z, i) => (
                    <div key={z._id || i} className={`flex items-center gap-3 p-4 rounded-xl border-2 transition-all ${z.isActive ? 'border-indigo-100 bg-indigo-50/40 shadow-sm' : 'border-gray-100 bg-gray-50/50 opacity-75'}`}>
                      <div className="flex-1 min-w-0">
                        <p className={`text-base font-bold truncate ${z.isActive ? 'text-indigo-900' : 'text-gray-500'}`}>{z.name}</p>
                        <p className="text-xs font-medium text-gray-400 mt-0.5">{z.coordinates?.length || 0} polygon points</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleZone(i)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${z.isActive ? 'bg-indigo-600 text-white hover:bg-indigo-700' : 'bg-gray-200 text-gray-600 hover:bg-gray-300'}`}
                        >
                          {z.isActive ? 'ON' : 'OFF'}
                        </button>
                        <button type="button" onClick={() => removeZone(i)} className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors" title="Delete Zone">
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                        </button>
                      </div>
                    </div>
                  ))}
                  {(settings.deliveryZones || []).length === 0 && (
                    <div className="text-center py-10 text-gray-400 text-sm border-2 border-dashed border-gray-200 rounded-2xl bg-gray-50/50">
                      <div className="text-3xl mb-2">🗺️</div>
                      <p className="font-medium text-gray-600">No zones defined yet</p>
                      <p className="mt-1 text-xs">Draw on the map to define your delivery boundaries.</p>
                    </div>
                  )}
                </div>
              </Card>
            </div>
          </div>
        </div>

        <div className={activeTab === 'general' ? 'block' : 'hidden'}>
          <div className="space-y-5 sm:space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-2">
              <Card title="Store Availability" desc="Pause the customer-facing storefront while you make updates. The Admin panel stays available.">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-4 rounded-lg border border-gray-100 bg-gray-50/50 p-3">
                    <div>
                      <p className="text-sm font-medium text-gray-800">Maintenance Mode</p>
                      <p className="text-xs text-gray-500">Visitors will see a maintenance notice instead of the storefront.</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(settings.maintenanceMode)}
                      aria-label="Maintenance Mode"
                      onClick={() => setSettings(s => (s ? { ...s, maintenanceMode: !s.maintenanceMode } : s))}
                      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent p-0.5 transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2 ${settings.maintenanceMode ? 'bg-red-500' : 'bg-slate-300'}`}
                    >
                      <span className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition duration-200 ${settings.maintenanceMode ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>
                  <div>
                    <label htmlFor="maintenance-message" className="mb-1 block text-xs font-medium text-gray-700">Message shown to visitors</label>
                    <textarea
                      id="maintenance-message"
                      className={inp}
                      rows={3}
                      maxLength={500}
                      value={settings.maintenanceMessage || ''}
                      onChange={e => setSettings(s => (s ? { ...s, maintenanceMessage: e.target.value } : s))}
                      placeholder="We are temporarily unavailable. Please check back soon."
                    />
                  </div>
                </div>
              </Card>

              <Card title="General Setup" desc="Order availability, ETA, and pricing">
                <div className="space-y-4">
                  <div className={`rounded-xl border p-3.5 sm:p-4 ${settings.isOnlinePaymentEnabled === false ? 'border-amber-200 bg-amber-50/70' : 'border-emerald-200 bg-emerald-50/50'}`}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="mt-0.5 text-lg" aria-hidden="true">💳</span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-slate-900">Online Payment Gateway</p>
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${settings.isOnlinePaymentEnabled === false ? 'bg-amber-200 text-amber-900' : 'bg-emerald-200 text-emerald-900'}`}>
                              {settings.isOnlinePaymentEnabled === false ? 'Off' : 'On'}
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-5 text-slate-600">
                            {settings.isOnlinePaymentEnabled === false
                              ? 'Customers can pay using cash on delivery.'
                              : 'Customers can pay online or choose cash on delivery.'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={settings.isOnlinePaymentEnabled !== false}
                        aria-label="Enable online payment gateway"
                        onClick={() =>
                          setSettings(current =>
                            current
                              ? {
                                  ...current,
                                  isOnlinePaymentEnabled: current.isOnlinePaymentEnabled === false ? true : false,
                                }
                              : current,
                          )
                        }
                        className={`relative inline-flex h-9 w-[4.25rem] shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent p-1 transition-colors duration-200 focus:outline-none focus:ring-4 focus:ring-indigo-200 ${settings.isOnlinePaymentEnabled !== false ? 'bg-emerald-600' : 'bg-slate-400'}`}
                      >
                        <span className={`pointer-events-none h-7 w-7 rounded-full bg-white shadow-md transition-transform duration-200 ${settings.isOnlinePaymentEnabled !== false ? 'translate-x-7' : 'translate-x-0'}`} />
                      </button>
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500" role="status" aria-live="polite">
                      {saving
                        ? 'Saving payment settings…'
                        : saved
                          ? 'Payment setting saved.'
                          : isDirty
                            ? 'Click Save Changes above to apply updates.'
                            : 'Toggle and click Save Changes to update checkout payment options.'}
                    </p>
                    {saveError && <p className="mt-1 text-xs font-semibold text-red-700" role="alert">{saveError}</p>}
                  </div>

                  <div className="flex items-center justify-between p-3 rounded-lg border border-gray-100 bg-gray-50/50">
                    <div>
                      <p className="text-sm font-medium text-gray-800">Accept Deliveries</p>
                      <p className="text-xs text-gray-500">Toggle to pause ordering globally</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(settings.isDeliveryEnabled)}
                      aria-label="Accept deliveries"
                      onClick={() => setSettings(s => (s ? { ...s, isDeliveryEnabled: !s.isDeliveryEnabled } : s))}
                      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent p-0.5 transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2 ${settings.isDeliveryEnabled ? 'bg-emerald-500' : 'bg-slate-300'}`}
                    >
                      <span className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${settings.isDeliveryEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-700 mb-1 block">Estimated ETA (minutes)</label>
                    <input
                      type="number"
                      className={inp}
                      min={1}
                      value={settings.estimatedDeliveryMinutes || 45}
                      onChange={e => setSettings(s => (s ? { ...s, estimatedDeliveryMinutes: Number(e.target.value) } : s))}
                    />
                    <p className="text-xs text-gray-500 mt-1.5">
                      Displayed as: <span className="font-semibold text-indigo-600">{formatETA(settings.estimatedDeliveryMinutes || 45)}</span>
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-3 border-t border-gray-100 pt-2 sm:grid-cols-2">
                    <div>
                      <label className="text-xs font-medium text-gray-700 mb-1 block">Delivery Fee (₹)</label>
                      <input
                        type="number"
                        disabled={Boolean(settings.distanceDeliveryPricing?.enabled)}
                        className={`${inp} disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400`}
                        value={settings.deliveryCharge ?? 49}
                        onChange={e => setSettings(s => (s ? { ...s, deliveryCharge: Number(e.target.value) } : s))}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-700 mb-1 block">Free Above (₹)</label>
                      <input
                        type="number"
                        disabled={Boolean(settings.distanceDeliveryPricing?.enabled)}
                        className={`${inp} disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400`}
                        value={settings.freeDeliveryAbove ?? 500}
                        onChange={e => setSettings(s => (s ? { ...s, freeDeliveryAbove: Number(e.target.value) } : s))}
                      />
                    </div>
                    {settings.distanceDeliveryPricing?.enabled && (
                      <div className="sm:col-span-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                        Flat delivery pricing is paused while Distance-Based Delivery Pricing is enabled. Use the settings below instead.
                      </div>
                    )}
                    <div className="sm:col-span-2">
                      <label className="text-xs font-medium text-gray-700 mb-1 block">Minimum Order Amount (₹)</label>
                      <input
                        type="number"
                        className={inp}
                        value={settings.minOrderAmount ?? 0}
                        onChange={e => setSettings(s => (s ? { ...s, minOrderAmount: Number(e.target.value) } : s))}
                      />
                    </div>
                  </div>
                </div>
              </Card>

              <div className="xl:col-span-2">
                <Card title="Distance-Based Delivery Pricing" desc="Charge delivery fee based on customer distance from your store. Overrides flat fee for low-value orders.">
                  <div className="space-y-5">
                    <div className="flex items-center justify-between p-3 rounded-lg border border-gray-100 bg-gray-50/50">
                      <div>
                        <p className="text-sm font-medium text-gray-800">Enable Distance Pricing</p>
                        <p className="text-xs text-gray-500">Calculate delivery fee based on km from store</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(ddp?.enabled)}
                        onClick={() =>
                          setSettings(s =>
                            s
                              ? {
                                  ...s,
                                  distanceDeliveryPricing: {
                                    enabled: !s.distanceDeliveryPricing?.enabled,
                                    ratePerKm: s.distanceDeliveryPricing?.ratePerKm ?? 10,
                                    minFee: s.distanceDeliveryPricing?.minFee ?? 20,
                                    maxFee: s.distanceDeliveryPricing?.maxFee ?? 100,
                                    applyBelowOrderAmount: s.distanceDeliveryPricing?.applyBelowOrderAmount ?? 500,
                                    flatFeeAboveOrderAmount: s.distanceDeliveryPricing?.flatFeeAboveOrderAmount ?? 500,
                                    flatFee: s.distanceDeliveryPricing?.flatFee ?? 0,
                                    freeAboveOrderAmount: s.distanceDeliveryPricing?.freeAboveOrderAmount ?? 1000,
                                  },
                                }
                              : s,
                          )
                        }
                        className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent p-0.5 transition-colors ${
                          ddp?.enabled ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition duration-200 ${
                            ddp?.enabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {ddp?.enabled && (
                      <>
                        <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 text-xs text-indigo-800 space-y-1">
                          <p className="font-bold text-sm text-indigo-900">How it works</p>
                          <p>• Order &lt; <strong>Rule 1 threshold</strong> → distance fee (₹/km × distance, clamped to min/max)</p>
                          <p>• Order ≥ <strong>Rule 1 threshold</strong> → flat fee</p>
                          <p>• Order ≥ <strong>Free delivery threshold</strong> → free</p>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                          <div>
                            <label className="text-xs font-medium text-gray-700 mb-1 block">Rate per km (₹)</label>
                            <input
                              type="number"
                              min="0"
                              className={inp}
                              value={ddp.ratePerKm ?? 10}
                              onChange={e =>
                                setSettings(s =>
                                  s
                                    ? {
                                        ...s,
                                        distanceDeliveryPricing: { ...ddp, ratePerKm: Number(e.target.value) },
                                      }
                                    : s,
                                )
                              }
                            />
                          </div>
                          <div>
                            <label className="text-xs font-medium text-gray-700 mb-1 block">Min fee (₹)</label>
                            <input
                              type="number"
                              min="0"
                              className={inp}
                              value={ddp.minFee ?? 20}
                              onChange={e =>
                                setSettings(s =>
                                  s
                                    ? {
                                        ...s,
                                        distanceDeliveryPricing: { ...ddp, minFee: Number(e.target.value) },
                                      }
                                    : s,
                                )
                              }
                            />
                          </div>
                          <div>
                            <label className="text-xs font-medium text-gray-700 mb-1 block">Max fee (₹)</label>
                            <input
                              type="number"
                              min="0"
                              className={inp}
                              value={ddp.maxFee ?? 100}
                              onChange={e =>
                                setSettings(s =>
                                  s
                                    ? {
                                        ...s,
                                        distanceDeliveryPricing: { ...ddp, maxFee: Number(e.target.value) },
                                      }
                                    : s,
                                )
                              }
                            />
                          </div>
                        </div>

                        <div className="border-t border-gray-100 pt-4 space-y-1">
                          <p className="text-xs font-bold text-gray-700 mb-3">Rule 1 — Apply distance pricing when order is below:</p>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label className="text-xs font-medium text-gray-700 mb-1 block">Order threshold (₹)</label>
                              <input
                                type="number"
                                min="0"
                                className={inp}
                                value={rule1Threshold}
                                onChange={e => {
                                  const nextVal = Number(e.target.value);
                                  setSettings(s =>
                                    s
                                      ? {
                                          ...s,
                                          distanceDeliveryPricing: {
                                            ...ddp,
                                            applyBelowOrderAmount: nextVal,
                                            flatFeeAboveOrderAmount: nextVal,
                                          },
                                        }
                                      : s,
                                  );
                                }}
                              />
                              <p className="text-[11px] text-gray-400 mt-1">Orders below this → distance fee</p>
                            </div>
                            <div>
                              <label className="text-xs font-medium text-gray-700 mb-1 block">Flat fee above threshold (₹)</label>
                              <input
                                type="number"
                                min="0"
                                className={inp}
                                value={ddp.flatFee ?? 0}
                                onChange={e =>
                                  setSettings(s =>
                                    s
                                      ? {
                                          ...s,
                                          distanceDeliveryPricing: { ...ddp, flatFee: Number(e.target.value) },
                                        }
                                      : s,
                                  )
                                }
                              />
                              <p className="text-[11px] text-gray-400 mt-1">Set 0 for free above threshold</p>
                            </div>
                          </div>
                        </div>

                        <div className="border-t border-gray-100 pt-4">
                          <p className="text-xs font-bold text-gray-700 mb-3">Rule 2 — Free delivery when order is above:</p>
                          <div className="max-w-xs">
                            <label className="text-xs font-medium text-gray-700 mb-1 block">Free delivery threshold (₹)</label>
                            <input
                              type="number"
                              min="0"
                              className={inp}
                              value={ddp.freeAboveOrderAmount ?? 1000}
                              onChange={e =>
                                setSettings(s =>
                                  s
                                    ? {
                                        ...s,
                                        distanceDeliveryPricing: { ...ddp, freeAboveOrderAmount: Number(e.target.value) },
                                      }
                                    : s,
                                )
                              }
                            />
                          </div>
                        </div>

                        <div className="rounded-xl bg-gray-50 border border-gray-200 p-4 text-xs text-gray-600">
                          <p className="font-bold text-gray-800 mb-2">Preview (example: 3 km away)</p>
                          {(() => {
                            const exampleKm = 3;
                            const rawFee = Math.round(exampleKm * (ddp.ratePerKm || 10));
                            const distFee = Math.min(Math.max(rawFee, ddp.minFee || 20), ddp.maxFee || 100);
                            return (
                              <div className="space-y-1">
                                <p>Order ₹200 → <strong>₹{distFee} delivery</strong> (distance: {exampleKm}km × ₹{ddp.ratePerKm || 10}/km)</p>
                                <p>Order ₹{rule1Threshold} → <strong>₹{ddp.flatFee || 0} delivery</strong> (flat fee)</p>
                                <p>Order ₹{ddp.freeAboveOrderAmount || 1000} → <strong>Free delivery</strong></p>
                              </div>
                            );
                          })()}
                        </div>
                      </>
                    )}
                  </div>
                </Card>
              </div>

              <div className="xl:col-span-2">
                <Card title="Customer Messaging" desc="Custom alerts shown to users">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <label className="text-xs font-medium text-gray-700 mb-1 block">
                        Delivery Message <span className="text-gray-400 font-normal">(use {'{time}'} for ETA)</span>
                      </label>
                      <textarea
                        className={inp}
                        rows={2}
                        value={settings.deliveryMessage || ''}
                        onChange={e => setSettings(s => (s ? { ...s, deliveryMessage: e.target.value } : s))}
                      />
                      <p className="text-xs text-gray-500 mt-1.5 bg-gray-50 p-2 rounded border border-gray-100">
                        Preview: {(settings.deliveryMessage || '').replace('{time}', formatETA(settings.estimatedDeliveryMinutes || 45))}
                      </p>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-700 mb-1 block">Unserviceable Area Error</label>
                      <textarea
                        className={inp}
                        rows={2}
                        value={settings.unserviceableMessage || ''}
                        onChange={e => setSettings(s => (s ? { ...s, unserviceableMessage: e.target.value } : s))}
                      />
                    </div>
                  </div>
                </Card>
              </div>
            </div>
          </div>
        </div>

        <div className={activeTab === 'appearance' ? 'block' : 'hidden'}>
          <div className="max-w-5xl space-y-6">
            <Card title="App Theme" desc="Customize colors and the storefront background.">
              <ThemeEditor
                initialTheme={settings.appTheme}
                initialBgImage={settings.backgroundImage}
                savedThemes={settings.savedThemes}
                onSave={handleThemeSave}
              />
            </Card>
          </div>
        </div>

        <div className={activeTab === 'notifications' ? 'block' : 'hidden'}>
          <div className="max-w-3xl space-y-6">
            <Card title="Background Mobile Alerts" desc="Receive new-order alerts on this device when the Admin page is closed.">
              <WebPushControl />
            </Card>
            <Card title="Order Alert Settings" desc="Configure sound and duration for new order notifications.">
              <div className="space-y-5">
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-2">Alert Sound</label>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {[
                      { id: 'beep', label: 'Beep', icon: '🔊' },
                      { id: 'chime', label: 'Chime', icon: '🎵' },
                      { id: 'bell', label: 'Bell', icon: '🔔' },
                      { id: 'urgent', label: 'Urgent', icon: '🚨' },
                      { id: 'none', label: 'None', icon: '🔇' },
                    ].map(s => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() =>
                          setSettings(prev =>
                            prev ? { ...prev, orderAlertSound: s.id as StoreSettingsData['orderAlertSound'] } : prev,
                          )
                        }
                        className={`p-3 rounded-xl border text-center transition-all ${
                          settings.orderAlertSound === s.id || (!settings.orderAlertSound && s.id === 'beep')
                            ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500/20'
                            : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        <span className="text-xl block mb-1">{s.icon}</span>
                        <span className="text-xs font-semibold text-gray-700">{s.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-2">Alert Duration</label>
                  <div className="flex items-center gap-4">
                    <input
                      type="range"
                      min="3"
                      max="30"
                      step="1"
                      value={settings.orderAlertDuration || 30}
                      onChange={e =>
                        setSettings(prev =>
                          prev ? { ...prev, orderAlertDuration: parseInt(e.target.value, 10) } : prev,
                        )
                      }
                      className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                    />
                    <span className="text-sm font-bold text-gray-900 bg-gray-100 px-3 py-1.5 rounded-lg min-w-[48px] text-center">
                      {settings.orderAlertDuration || 30}s
                    </span>
                  </div>
                  <p className="text-xs text-gray-400 mt-1.5">How long the alert sound plays and auto-accept timer runs</p>
                </div>

                <div className="pt-2 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => {
                      const sound = settings.orderAlertSound || 'beep';
                      if (sound === 'none') return;
                      try {
                        const AudioCtx =
                          window.AudioContext ||
                          (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
                        if (!AudioCtx) return;
                        const ctx = new AudioCtx();
                        const gain = ctx.createGain();
                        gain.connect(ctx.destination);
                        let t = ctx.currentTime;
                        gain.gain.setValueAtTime(0, t);
                        const freq = sound === 'chime' ? 523 : sound === 'bell' ? 1400 : sound === 'urgent' ? 1000 : 880;
                        for (let i = 0; i < 3; i++) {
                          const osc = ctx.createOscillator();
                          osc.connect(gain);
                          osc.type = sound === 'urgent' ? 'sawtooth' : sound === 'chime' ? 'sine' : 'square';
                          osc.frequency.setValueAtTime(freq, t);
                          gain.gain.setValueAtTime(0.4, t);
                          gain.gain.exponentialRampToValueAtTime(0.01, t + 0.15);
                          osc.start(t);
                          osc.stop(t + 0.15);
                          t += 0.25;
                        }
                        setTimeout(() => void ctx.close(), 2000);
                      } catch {}
                    }}
                    className="flex items-center gap-2 text-sm font-semibold text-indigo-600 bg-indigo-50 px-4 py-2.5 rounded-lg hover:bg-indigo-100 transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" /></svg>
                    Preview Sound (3s)
                  </button>
                </div>
              </div>
            </Card>
          </div>
        </div>

        <div className={activeTab === 'security' ? 'block' : 'hidden'}>
          <div className="max-w-3xl">
            <Card title="Active Devices" desc="Manage devices currently logged into your admin account.">
              <div className="space-y-4">
                {sessions.map(s => (
                  <div key={s._id} className="border border-gray-200 rounded-xl p-4 flex items-center justify-between bg-white shadow-sm">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-full flex items-center justify-center text-xl shrink-0">
                        {s.isCurrent ? '📱' : '💻'}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-gray-900">{s.ip}</p>
                          {s.isCurrent && <span className="bg-emerald-100 text-emerald-700 text-[10px] font-bold px-2 py-0.5 rounded-full">CURRENT</span>}
                        </div>
                        <p className="text-xs text-gray-500 mt-0.5 truncate max-w-sm">{s.userAgent}</p>
                        <p className="text-xs text-gray-400 mt-1">Started: {new Date(s.createdAt).toLocaleString('en-IN')}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void revokeSession(s.isCurrent ? 'current' : s._id)}
                      className="bg-red-50 text-red-600 px-4 py-2 rounded-xl text-sm font-bold hover:bg-red-100 transition-colors border border-red-100"
                    >
                      Log out
                    </button>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="flex h-64 items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" /></div>}>
      <SettingsPageContent />
    </Suspense>
  );
}
