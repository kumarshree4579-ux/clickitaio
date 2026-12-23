'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch } from '../../lib/apiFetch';
import GenderPicker from '../../components/GenderPicker';
import { showConfirm } from '@ecom/shared/dialog';

export default function AccountPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [gender, setGender] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const data = localStorage.getItem('user');
    if (!data) {
      router.push('/login');
      return;
    }
    const parsed = JSON.parse(data);
    setUser(parsed);
    setName(parsed.name || '');
    setMobile(parsed.mobile || '');
    setGender(parsed.gender || '');
    setDateOfBirth(parsed.dateOfBirth || '');

    void apiFetch('/auth/me')
      .then(async response => {
        const profile = await response.json();
        if (!response.ok) throw new Error(profile.error || 'Could not load your profile.');
        setUser(profile);
        setName(profile.name || '');
        setMobile(profile.mobile || '');
        setGender(profile.gender || '');
        setDateOfBirth(profile.dateOfBirth || '');
        localStorage.setItem('user', JSON.stringify(profile));
      })
      .catch(profileError => {
        console.error('Could not refresh customer profile:', profileError);
        setError(profileError instanceof Error ? profileError.message : 'Could not load your profile.');
      });
  }, [router]);

  async function saveProfile() {
    setSaving(true);
    setError('');
    try {
      const res = await apiFetch('/auth/me', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, mobile, gender: gender || undefined, dateOfBirth: dateOfBirth || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "We couldn't update your profile. Please try again.");

      setUser(data);
      localStorage.setItem('user', JSON.stringify(data));
      setEditing(false);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    router.push('/login');
  }

  async function deleteAccount() {
    if (await showConfirm('Are you sure you want to delete your account? This action cannot be undone.', 'Delete account?')) {
      // In a real app, call API to delete account
      logout();
    }
  }

  if (!user) return (
    <div className="bg-gray-50 min-h-screen pb-[calc(4rem+env(safe-area-inset-bottom))] sm:pb-12">
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="h-14 bg-gray-200 rounded-xl animate-pulse mb-6" />
        <div className="h-24 bg-gray-200 rounded-2xl animate-pulse" />
        <div className="space-y-3 pt-4">
          {[1, 2, 3, 4, 5].map(i => <div key={i} className="h-14 bg-gray-200 rounded-xl animate-pulse" />)}
        </div>
      </main>
    </div>
  );

  const menuItems = [
    { href: '/orders', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2', label: 'My Orders' },
    { href: '/wishlist', icon: 'M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z', label: 'Wishlist' },
    { href: '/account/addresses', icon: 'M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z M15 11a3 3 0 11-6 0 3 3 0 016 0z', label: 'My Address' },
    { href: '/pages/about', icon: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z', label: 'About' },
    { href: '/pages/contact', icon: 'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z', label: 'Contact Us' },
    { href: '/pages/terms', icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z', label: 'Terms' },
    { href: '/pages/privacy', icon: 'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z', label: 'Privacy Policy' },
    { href: '/pages/refund', icon: 'M16 15v-1a4 4 0 00-4-4H8m0 0l3 3m-3-3l3-3m9 14V5a2 2 0 00-2-2H6a2 2 0 00-2 2v16l4-2 4 2 4-2 4 2z', label: 'Refund Policy' },
    { href: '/support', icon: 'M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0z', label: 'Support' },
  ];

  const genderLabel: Record<string, string> = { female: 'Female', male: 'Male', non_binary: 'Non-binary', prefer_not_to_say: 'Prefer not to say' };

  // Shared profile card (used in both mobile and desktop sidebar)
  const profileCard = (
    <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-4">
      <div className="w-16 h-16 rounded-full bg-primary-light flex items-center justify-center text-primary text-2xl font-bold shrink-0">
        {(user.name || user.email || 'C')[0].toUpperCase()}
      </div>
      <div className="flex-1 min-w-0">
        <h2 className="text-[16px] font-bold text-gray-900 truncate">{user.name || 'Customer'}</h2>
        <p className="text-gray-500 text-[13px] font-medium truncate mt-0.5">{user.email}</p>
        {user.mobile && <p className="text-primary-dark text-[12px] mt-1.5 font-semibold bg-primary-light inline-block px-2 py-0.5 rounded-md">{user.mobile}</p>}
        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
          <div>
            <p className="text-gray-400">Gender</p>
            <p className="mt-0.5 font-semibold text-gray-700">{user.gender ? genderLabel[user.gender] || 'Not provided' : 'Not provided'}</p>
          </div>
          <div>
            <p className="text-gray-400">Date of birth</p>
            <p className="mt-0.5 font-semibold text-gray-700">{user.dateOfBirth ? new Date(`${user.dateOfBirth}T00:00:00`).toLocaleDateString() : 'Not provided'}</p>
          </div>
        </div>
      </div>
    </div>
  );

  // Shared edit form
  const editForm = (
    <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm space-y-3">
      <h3 className="font-bold text-gray-900 text-[15px]">Edit Profile</h3>
      {error && <div role="alert" className="text-red-700 text-xs font-medium bg-red-50 border border-red-100 p-3 rounded-lg">{error}</div>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <input
          aria-label="Full name" placeholder="Full Name" value={name}
          onChange={e => setName(e.target.value)}
          className="w-full rounded-xl border border-gray-200 px-4 py-3 text-[15px] text-gray-900 transition-all focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-light sm:col-span-2"
        />
        <input
          aria-label="Mobile number" placeholder="Mobile Number" value={mobile}
          onChange={e => setMobile(e.target.value)}
          className="w-full rounded-xl border border-gray-200 px-4 py-3 text-[15px] text-gray-900 transition-all focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-light sm:col-span-2"
        />
        <div>
          <GenderPicker id="profile-gender" value={gender} onChange={setGender} />
        </div>
        <div>
          <label htmlFor="profile-date-of-birth" className="mb-1.5 block text-xs font-semibold text-gray-600">Date of birth</label>
          <input
            id="profile-date-of-birth" type="date" value={dateOfBirth}
            onChange={e => setDateOfBirth(e.target.value)}
            max={new Date().toISOString().slice(0, 10)}
            className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-light"
          />
        </div>
      </div>
      <div className="flex gap-2 pt-2">
        <button onClick={saveProfile} disabled={saving} className="flex-1 bg-primary text-white py-3 rounded-xl text-sm font-bold hover:bg-primary-dark active:scale-[0.98] transition-all disabled:opacity-50">
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
        <button onClick={() => setEditing(false)} className="flex-1 bg-white text-gray-700 py-3 rounded-xl text-sm font-semibold hover:bg-gray-50 active:scale-[0.98] transition-all border border-gray-200">
          Cancel
        </button>
      </div>
    </div>
  );

  // Shared menu list
  const menuList = (
    <div className="space-y-2">
      <h4 className="text-[11px] font-bold text-gray-400 uppercase tracking-wider px-1 mb-2">Preferences & Info</h4>
      {menuItems.map(item => (
        <Link key={item.label} href={item.href} className="flex items-center justify-between p-4 bg-white rounded-xl border border-gray-100 shadow-sm hover:border-primary-light transition-colors group">
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 bg-primary-light text-primary rounded-lg flex items-center justify-center group-hover:bg-primary group-hover:text-white transition-colors">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={item.icon} /></svg>
            </div>
            <span className="font-semibold text-gray-800 text-[14px]">{item.label}</span>
          </div>
          <svg className="w-4 h-4 text-gray-400 group-hover:text-primary transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" /></svg>
        </Link>
      ))}
      <h4 className="text-[11px] font-bold text-gray-400 uppercase tracking-wider px-1 mt-6 mb-2">Account Actions</h4>
      <button onClick={logout} className="w-full flex items-center justify-between p-4 bg-white rounded-xl border border-gray-100 shadow-sm hover:border-red-200 hover:bg-red-50 transition-colors group">
        <div className="flex items-center gap-3.5">
          <div className="w-9 h-9 bg-red-50 text-red-500 rounded-lg flex items-center justify-center group-hover:bg-red-100 transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
          </div>
          <span className="font-semibold text-red-600 text-[14px]">Logout</span>
        </div>
      </button>
      <button onClick={deleteAccount} className="w-full flex items-center justify-between p-4 bg-white rounded-xl border border-gray-100 shadow-sm hover:border-gray-200 transition-colors group mt-2">
        <div className="flex items-center gap-3.5">
          <div className="w-9 h-9 bg-gray-100 text-gray-500 rounded-lg flex items-center justify-center group-hover:bg-gray-200 transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
          </div>
          <span className="font-semibold text-gray-600 text-[14px]">Delete Account</span>
        </div>
      </button>
    </div>
  );

  return (
    <div className="bg-gray-50 min-h-screen pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-12">

      {/* ── Mobile layout (< lg) ── */}
      <main className="lg:hidden max-w-2xl mx-auto">
        {/* Sticky Top Bar */}
        <div className="sticky top-0 z-40 bg-white border-b border-gray-100 h-14 px-4 flex items-center justify-between shadow-sm">
          <h1 className="text-[17px] font-bold text-gray-900 tracking-tight">Account</h1>
          {!editing && (
            <button onClick={() => setEditing(true)} className="text-xs text-primary-dark bg-primary-light px-3 py-1.5 rounded-lg hover:bg-primary hover:text-white transition-colors font-bold">
              Edit Profile
            </button>
          )}
        </div>
        <div className="p-3">
          {error && !editing && <div role="alert" className="mb-3 rounded-lg border border-red-100 bg-red-50 p-3 text-xs font-medium text-red-700">{error}</div>}
          {editing ? editForm : profileCard}
          <div className="mt-4">{menuList}</div>
        </div>
      </main>

      {/* ── Desktop layout (>= lg) ── */}
      <main className="hidden lg:block max-w-5xl mx-auto px-6 py-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-6">My Account</h1>
        <div className="flex gap-6 items-start">

          {/* Left sidebar */}
          <aside className="w-80 shrink-0 space-y-4">
            {profileCard}
            {!editing && (
              <button onClick={() => setEditing(true)} className="w-full text-sm text-primary-dark bg-primary-light px-4 py-2.5 rounded-xl hover:bg-primary hover:text-white transition-colors font-bold">
                Edit Profile
              </button>
            )}
            {error && !editing && <div role="alert" className="rounded-lg border border-red-100 bg-red-50 p-3 text-xs font-medium text-red-700">{error}</div>}
            {menuList}
          </aside>

          {/* Right panel */}
          <div className="flex-1 min-w-0">
            {editing ? editForm : (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8 flex flex-col items-center justify-center text-center min-h-64">
                <div className="w-16 h-16 rounded-full bg-primary-light flex items-center justify-center text-primary text-2xl font-bold mb-4">
                  {(user.name || user.email || 'C')[0].toUpperCase()}
                </div>
                <h2 className="text-lg font-bold text-gray-900">Welcome, {user.name || 'Customer'}!</h2>
                <p className="text-sm text-gray-500 mt-1 mb-5">Manage your profile, orders, and preferences from the menu.</p>
                <button onClick={() => setEditing(true)} className="bg-primary text-white px-6 py-2.5 rounded-xl text-sm font-bold hover:bg-primary-dark transition-colors">
                  Edit Profile
                </button>
              </div>
            )}
          </div>

        </div>
      </main>
    </div>
  );
}