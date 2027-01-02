'use client';
import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import DeliveryMap from '../../components/DeliveryMap';

import API from '../../lib/api';
import { apiFetch } from '../../lib/apiFetch';
import { showAlert } from '@ecom/shared/dialog';

interface CartItem { _id: string; name: string; price: number; image?: string; qty: number; variantSku?: string; }
interface Address { _id?: string; name: string; phone: string; line1: string; line2?: string; city: string; state: string; pincode: string; country: string; location?: { lat: number; lng: number }; isDefault?: boolean }

const emptyAddress: Address = { name: '', phone: '', line1: '', line2: '', city: '', state: '', pincode: '', country: 'India' };
const fmt = (n: number) => n.toLocaleString('en-IN');

export default function CheckoutPage() {
  const router = useRouter();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddr, setSelectedAddr] = useState<Address | null>(null);
  const [newAddr, setNewAddr] = useState<Address>(emptyAddress);
  const [showAddressSheet, setShowAddressSheet] = useState(false);
  const [showNewAddrSheet, setShowNewAddrSheet] = useState(false);
  const [bookingForOther, setBookingForOther] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [paymentMethod, setPaymentMethod] = useState<'razorpay' | 'cod'>('cod');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showMap, setShowMap] = useState(false);
  const [storeSettings, setStoreSettings] = useState<any>(null);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const onlinePaymentEnabled = storeSettings?.isOnlinePaymentEnabled === true;
  const [coupon, setCoupon] = useState<any>(null);
  const [deliveryFee, setDeliveryFee] = useState<number | null>(null);
  // Tracks a pending Razorpay order so we never create a duplicate while payment is in-flight
  const pendingOrderRef = useRef<{ orderId: string; razorpayOrderId: string; razorpayKeyId: string; total: number } | null>(null);
  const [paymentFailed, setPaymentFailed] = useState(false);
  const [paymentInFlight, setPaymentInFlight] = useState(false);

  useEffect(() => {
    const c = JSON.parse(localStorage.getItem('cart') || '[]');
    setCart(c);
    if (!c.length) { router.push('/cart'); return; }
    // Validate cart on checkout load — redirect back to cart if any item is inactive
    apiFetch('/carts/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: c }),
    })
      .then(r => r.ok ? r.json() : { unavailable: [] })
      .then((data: { unavailable: string[] }) => {
        if (data.unavailable?.length) router.push('/cart');
      })
      .catch(() => {});
    const user = localStorage.getItem('user');
    if (!user) { router.push('/login'); return; }

    const parsedUser = JSON.parse(user);
    setCurrentUser(parsedUser);
    setNewAddr(prev => ({ ...prev, name: parsedUser.name || '', phone: parsedUser.mobile || '' }));

    const saved = localStorage.getItem('coupon');
    if (saved) setCoupon(JSON.parse(saved));
    
    apiFetch('/addresses')
      .then(async r => {
        if (!r.ok) throw new Error('Failed to fetch addresses');
        return r.json();
      })
      .then(data => {
        if (Array.isArray(data)) {
          setAddresses(data);
          if (data.length) setSelectedAddr(data.find((a: any) => a.isDefault) || data[0]);
          else setShowNewAddrSheet(true);
        } else {
          setAddresses([]);
          setShowNewAddrSheet(true);
        }
      }).catch(() => {
        setAddresses([]);
        setShowNewAddrSheet(true);
      });
      
    fetch(`${API}/settings/public`)
      .then(r => {
        if (!r.ok) throw new Error('Could not load payment settings.');
        return r.json();
      })
      .then((settings) => {
        setStoreSettings(settings);
        setPaymentMethod(settings.isOnlinePaymentEnabled === true ? 'razorpay' : 'cod');
        setSettingsLoaded(true);
      })
      .catch((settingsError: unknown) => {
        console.error('Could not load checkout settings:', settingsError);
        setStoreSettings({ isOnlinePaymentEnabled: false });
        setPaymentMethod('cod');
        setSettingsLoaded(true);
      });
  }, [router]);

  const subtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
  const discount = coupon?.discount || 0;
  const freeShipping = coupon?.coupon?.type === 'free_shipping';

  // Recalculate delivery fee when address or subtotal changes
  useEffect(() => {
    if (!storeSettings) return;
    const loc = selectedAddr?.location;
    if (loc && storeSettings.distanceDeliveryPricing?.enabled) {
      fetch(`${API}/settings/calculate-delivery-fee`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat: loc.lat, lng: loc.lng, orderAmount: subtotal }),
      }).then(r => r.json()).then(d => setDeliveryFee(d.fee ?? 0)).catch(() => setDeliveryFee(null));
    } else {
      setDeliveryFee(null);
    }
  }, [selectedAddr, subtotal, storeSettings]);

  const baseShipping = deliveryFee !== null
    ? deliveryFee
    : storeSettings
      ? (subtotal >= storeSettings.freeDeliveryAbove ? 0 : storeSettings.deliveryCharge)
      : (subtotal >= 500 ? 0 : 49);
  const shipping = freeShipping ? 0 : baseShipping;
  const total = subtotal + shipping - discount;

  async function saveNewAddress() {
    if (!newAddr.location) {
      void showAlert('Please select a map location before saving your address.', 'Location required');
      return;
    }
    const isEdit = !!newAddr._id;
    const res = await apiFetch(isEdit ? `/addresses/${newAddr._id}` : '/addresses', {
      method: isEdit ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newAddr),
    });
    const saved = await res.json();
    if (!res.ok) {
      void showAlert(saved.error || "We couldn't save your address. Please try again.", 'Could not save address');
      return;
    }
    if (isEdit) {
      setAddresses(a => a.map(addr => addr._id === saved._id ? saved : addr));
    } else {
      setAddresses(a => [...a, saved]);
    }
    setSelectedAddr(saved);
    setShowNewAddrSheet(false);
    setShowAddressSheet(false);
    setNewAddr({ ...emptyAddress, name: currentUser?.name || '', phone: currentUser?.mobile || '' });
  }

  function handleMapConfirm(result: any) {
    setShowMap(false);
    setNewAddr(prev => ({
      ...prev,
      ...(result.addressData || {}),
      location: { lat: result.lat, lng: result.lng }
    }));
  }

  async function placeOrder() {
    if (!selectedAddr) {
      setError('Please select a delivery address.');
      setShowAddressSheet(true);
      return;
    }
    if (storeSettings?.hasZones && !selectedAddr.location) {
      setError('Please add a delivery location to this address before placing your order.');
      return;
    }
    // If a Razorpay order already exists (e.g. user dismissed modal), reopen it instead of creating a new one
    if (pendingOrderRef.current && paymentMethod === 'razorpay') {
      openRazorpayModal(pendingOrderRef.current);
      return;
    }
    setLoading(true); setError(''); setPaymentFailed(false);
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 15000);
      const res = await apiFetch('/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          items: cart, address: selectedAddr, paymentMethod,
          couponCode: coupon?.coupon?.code,
          deliveryLocation: selectedAddr.location,
        }),
      });
      window.clearTimeout(timeout);
      const data = await res.json();
      if (!res.ok) { setError(data.error || "We couldn't place your order. Please try again."); setLoading(false); return; }

      if (paymentMethod === 'cod') {
        localStorage.removeItem('cart');
        localStorage.removeItem('coupon');
        window.dispatchEvent(new Event('cart-updated'));
        router.push(`/orders/${data.order._id}?success=1`);
        return;
      }

      // Store pending order so we can reuse it on retry without creating a duplicate
      pendingOrderRef.current = {
        orderId: data.order._id,
        razorpayOrderId: data.razorpayOrderId,
        razorpayKeyId: data.razorpayKeyId,
        total: data.order.total,
      };
      openRazorpayModal(pendingOrderRef.current);
    } catch (placeError) {
      if (placeError instanceof DOMException && placeError.name === 'AbortError') {
        setError('The order request took too long. Please check My Orders before retrying.');
      } else {
        setError("We couldn't place your order. Please try again.");
      }
      setLoading(false);
    }
  }

  function openRazorpayModal(pending: { orderId: string; razorpayOrderId: string; razorpayKeyId: string; total: number }) {
    if (paymentInFlight) return; // prevent double-open
    setPaymentInFlight(true);
    // Guard: once handler fires successfully, ignore any subsequent payment.failed event
    let paymentSucceeded = false;
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onerror = () => {
      script.remove();
      setError("We couldn't load the payment form. Your cart is saved; please try again.");
      setLoading(false);
      setPaymentInFlight(false);
    };
    document.body.appendChild(script);
    const scriptTimeout = window.setTimeout(() => {
      if (!script.dataset.loaded) {
        script.remove();
        setError("Payment form took too long to load. Please try again.");
        setLoading(false);
        setPaymentInFlight(false);
      }
    }, 12000);
    script.onload = () => {
      script.dataset.loaded = 'true';
      window.clearTimeout(scriptTimeout);
      const options = {
        key: pending.razorpayKeyId,
        amount: Number(pending.total) * 100,
        currency: 'INR',
        name: 'Clickit',
        order_id: pending.razorpayOrderId,
        handler: async (response: any) => {
          paymentSucceeded = true;
          setPaymentFailed(false);
          try {
            const verifyController = new AbortController();
            const verifyTimeout = window.setTimeout(() => verifyController.abort(), 15000);
            const verifyRes = await apiFetch('/orders/verify-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: verifyController.signal,
              body: JSON.stringify({
                orderId: pending.orderId,
                razorpayOrderId: pending.razorpayOrderId,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              }),
            });
            window.clearTimeout(verifyTimeout);
            if (!verifyRes.ok) {
              setError("We couldn't verify the payment. If your account was charged, please contact support.");
              setLoading(false);
              setPaymentInFlight(false);
              return;
            }
            pendingOrderRef.current = null;
            localStorage.removeItem('cart');
            localStorage.removeItem('coupon');
            window.dispatchEvent(new Event('cart-updated'));
            router.push(`/orders/${pending.orderId}?success=1`);
          } catch {
            setError("We couldn't verify the payment. If your account was charged, please contact support.");
          } finally {
            setLoading(false);
            setPaymentInFlight(false);
          }
        },
        modal: {
          ondismiss: () => {
            if (paymentSucceeded) return;
            setError('Payment was cancelled. Tap "Pay & Complete" to try again without creating a new order.');
            setLoading(false);
            setPaymentInFlight(false);
          },
        },
        prefill: { name: selectedAddr?.name, contact: selectedAddr?.phone },
        theme: { color: '#4f46e5' },
      };
      // @ts-ignore
      const payment = new window.Razorpay(options);
      payment.on('payment.failed', (_response: any) => {
        if (paymentSucceeded) return;
        setPaymentFailed(true);
        setError('');
        setLoading(false);
        setPaymentInFlight(false);
      });
      payment.open();
    };
  }

  // Payment Failed screen — shown after Razorpay payment.failed event
  if (paymentFailed && pendingOrderRef.current) {
    const pending = pendingOrderRef.current;
    return (
      <main className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4 py-12">
        <div className="max-w-sm w-full bg-white rounded-3xl shadow-lg p-8 text-center space-y-5">
          <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center text-4xl mx-auto">❌</div>
          <h1 className="text-2xl font-black text-gray-900">Payment Failed</h1>
          <p className="text-gray-500 text-sm">Your payment could not be processed. Your order is saved — you can retry or pay cash on delivery.</p>
          <button
            onClick={() => { setPaymentFailed(false); openRazorpayModal(pending); }}
            disabled={paymentInFlight}
            className="w-full bg-primary text-white py-3.5 rounded-xl font-bold hover:bg-primary-dark transition-all disabled:opacity-60"
          >
            {paymentInFlight ? 'Opening...' : 'Retry Payment'}
          </button>
          <button
            onClick={async () => {
              setLoading(true);
              const res = await apiFetch(`/orders/${pending.orderId}/switch-to-cod`, { method: 'POST' });
              if (res.ok) {
                pendingOrderRef.current = null;
                localStorage.removeItem('cart');
                localStorage.removeItem('coupon');
                window.dispatchEvent(new Event('cart-updated'));
                router.push(`/orders/${pending.orderId}?success=1`);
              } else {
                const d = await res.json();
                setError(d.error || 'Could not switch to COD.');
                setPaymentFailed(false);
                setLoading(false);
              }
            }}
            disabled={loading}
            className="w-full border-2 border-gray-200 text-gray-700 py-3.5 rounded-xl font-bold hover:bg-gray-50 transition-all disabled:opacity-60"
          >
            {loading ? 'Switching...' : 'Pay Cash on Delivery Instead'}
          </button>
          {error && <p className="text-red-500 text-sm font-medium">{error}</p>}
        </div>
      </main>
    );
  }

  return (
    <>
      {showMap && <DeliveryMap onConfirm={handleMapConfirm} onClose={() => setShowMap(false)} />}

      <main className="bg-gray-50 min-h-screen pb-[calc(7.5rem+env(safe-area-inset-bottom))] sm:pb-28">
        <div className="max-w-2xl mx-auto">
        {/* Sticky Title */}
        <div className="sticky top-0 z-40 bg-white border-b border-gray-100 px-4 py-3.5 flex items-center gap-3 shadow-sm" style={{ paddingTop: 'max(14px, env(safe-area-inset-top))' }}>
          <Link href="/cart" className="text-gray-400 hover:text-gray-600 transition-colors">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
          </Link>
          <h1 className="text-[17px] font-bold text-gray-900 tracking-tight">Checkout</h1>
        </div>

        {error && (
          <div className="max-w-2xl mx-auto px-4 mt-4">
            <div className="bg-red-50 text-red-600 px-4 py-3 rounded-xl text-sm font-semibold border border-red-100 flex items-center gap-2">
              <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              {error}
            </div>
          </div>
        )}

        <div className="max-w-2xl mx-auto p-4 space-y-4">
          
          {/* Address Dropdown Row */}
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100/80">
            <h2 className="text-[12px] font-extrabold text-gray-400 uppercase tracking-widest mb-3">Delivery Address</h2>
            <button onClick={() => setShowAddressSheet(true)} className="w-full flex items-center justify-between bg-gray-50 hover:bg-gray-100 p-3.5 rounded-xl border border-gray-200 transition-colors text-left group">
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 bg-primary-light text-primary rounded-full flex items-center justify-center text-lg shadow-inner">📍</div>
                <div className="flex-1 min-w-0">
                  {selectedAddr ? (
                    <>
                      <p className="font-bold text-gray-900 text-[15px] truncate">{selectedAddr.name}</p>
                      <p className="text-[13px] text-gray-500 truncate mt-0.5">{selectedAddr.line1}, {selectedAddr.city}</p>
                    </>
                  ) : (
                    <p className="font-bold text-primary text-[15px]">Select Delivery Address</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 text-primary">
                <span className="text-xl font-medium leading-none">+</span>
                <svg className="w-5 h-5 group-hover:translate-y-0.5 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" /></svg>
              </div>
            </button>
          </div>

          {/* Payment Method */}
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100/80">
            <h2 className="text-[12px] font-extrabold text-gray-400 uppercase tracking-widest mb-3">Payment Method</h2>
            <div className="space-y-2.5">
              {[
                ...(onlinePaymentEnabled ? [
                  { value: 'razorpay', label: 'Online Payment', sub: 'UPI, Cards, Net Banking, Wallets', icon: '💳' },
                ] : []),
                { value: 'cod', label: 'Cash on Delivery', sub: 'Pay when your order arrives', icon: '💵' },
              ].map(opt => (
                <label key={opt.value} className={`flex items-center justify-between p-3.5 border rounded-xl cursor-pointer transition-colors ${paymentMethod === opt.value ? 'border-indigo-400 bg-primary-light/50 shadow-sm' : 'border-gray-200 hover:bg-gray-50'}`}>
                  <div className="flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center text-lg ${paymentMethod === opt.value ? 'bg-primary-light' : 'bg-gray-100'}`}>{opt.icon}</div>
                    <div>
                      <p className={`font-bold text-[14px] ${paymentMethod === opt.value ? 'text-indigo-900' : 'text-gray-800'}`}>{opt.label}</p>
                      <p className="text-[12px] text-gray-500 mt-0.5">{opt.sub}</p>
                    </div>
                  </div>
                  <input type="radio" name="payment" value={opt.value} checked={paymentMethod === opt.value}
                    onChange={() => setPaymentMethod(opt.value as any)} className="w-5 h-5 accent-primary" />
                </label>
              ))}
            </div>
          </div>
          
        </div>

        {/* Bottom Pay Bar */}
        <div className="fixed bottom-14 sm:bottom-0 left-0 right-0 z-40 bg-white border-t border-gray-200 px-4 py-3 shadow-[0_-10px_30px_rgba(0,0,0,0.06)] pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <div className="max-w-2xl mx-auto flex items-center justify-between gap-4">
            <div className="shrink-0 flex flex-col justify-center">
              <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider mb-0.5">Total Payable</span>
              <span className="text-[18px] font-black text-gray-900 leading-none">₹{fmt(total)}</span>
            </div>
            <button onClick={placeOrder} disabled={loading || !settingsLoaded}
              className="flex-1 bg-primary text-white py-3.5 rounded-xl font-bold hover:bg-primary-dark active:scale-95 transition-all shadow-md shadow-indigo-200/50 flex items-center justify-center gap-2 text-[15px] disabled:opacity-70">
              {loading ? 'Processing...' : !settingsLoaded ? 'Loading payment options...' : paymentMethod === 'cod' ? 'Complete Order' : 'Pay & Complete'}
              {!loading && settingsLoaded && <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>}
            </button>
          </div>
        </div>
        </div>
      </main>

      {/* Address Selection Bottom Sheet */}
      {showAddressSheet && !showNewAddrSheet && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm transition-opacity" onClick={() => setShowAddressSheet(false)} />
          <div className="relative bg-white rounded-t-3xl h-[65vh] flex flex-col shadow-2xl animate-in slide-in-from-bottom max-w-2xl mx-auto w-full">
            <div className="p-4 border-b border-gray-100 flex items-center justify-between shrink-0 bg-white rounded-t-3xl">
              <h3 className="font-bold text-lg text-gray-900">Select Delivery Address</h3>
              <button onClick={() => setShowAddressSheet(false)} className="w-8 h-8 flex items-center justify-center bg-gray-100 rounded-full text-gray-500 hover:bg-gray-200 font-bold text-lg leading-none transition-colors">&times;</button>
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-3 bg-gray-50">
              
              {/* Add New Address Button */}
              <button onClick={() => { 
                setNewAddr({ ...emptyAddress, name: currentUser?.name || '', phone: currentUser?.mobile || '' }); 
                setShowNewAddrSheet(true); 
              }} 
                className="w-full flex items-center gap-4 bg-white border border-indigo-200 border-dashed shadow-sm p-4 rounded-2xl hover:bg-primary-light transition-colors text-left group">
                 <div className="w-10 h-10 rounded-full bg-primary-light text-primary flex items-center justify-center text-xl font-light group-hover:scale-110 transition-transform">+</div>
                 <span className="font-bold text-primary-dark text-[15px]">Add New Address</span>
              </button>

              {/* Existing Addresses */}
              {addresses.map(a => (
                 <label key={a._id} className={`flex items-start gap-4 p-4 bg-white border rounded-2xl cursor-pointer transition-all ${selectedAddr?._id === a._id ? 'border-indigo-500 shadow-md ring-1 ring-indigo-500/20' : 'border-gray-200 hover:border-gray-300 shadow-sm'}`}>
                   <input type="radio" name="address" checked={selectedAddr?._id === a._id} onChange={() => { setSelectedAddr(a); setShowAddressSheet(false); }} className="mt-1 w-5 h-5 accent-primary cursor-pointer shrink-0" />
                   <div className="flex-1 min-w-0">
                     <p className="font-bold text-gray-900 text-[15px] flex items-center gap-2">
                       {a.name}
                       {a.isDefault && <span className="text-[9px] font-extrabold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded uppercase tracking-wider">Default</span>}
                     </p>
                     <p className="text-gray-500 text-[13px] font-medium mt-1">{a.phone}</p>
                     <p className="text-gray-500 text-[13px] mt-1.5 leading-relaxed pr-2">{a.line1}{a.line2 ? `, ${a.line2}` : ''}, {a.city}, {a.state} - <span className="font-semibold text-gray-700">{a.pincode}</span></p>
                   </div>
                 </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Add New Address Overlay */}
      {showNewAddrSheet && !showMap && (
        <div className="fixed inset-0 z-50 bg-white flex flex-col animate-in fade-in slide-in-from-bottom-4" style={{ paddingTop: 'env(safe-area-inset-top, 24px)' }}>
          <div className="h-14 border-b border-gray-100 flex items-center justify-between px-4 shrink-0 shadow-sm">
            <h3 className="font-bold text-lg text-gray-900 flex items-center gap-2">
              <button onClick={() => setShowNewAddrSheet(false)} className="mr-2 text-gray-400 hover:text-gray-700"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg></button>
              {newAddr._id ? 'Edit Address' : 'Add New Address'}
            </h3>
          </div>
          
          <div className="flex-1 overflow-y-auto p-4 max-w-2xl mx-auto w-full space-y-4">
            <div className="bg-gray-50 rounded-2xl p-4 border border-gray-100">
              <label className="flex items-center gap-2 text-[13px] font-bold text-gray-700 cursor-pointer">
                <input type="checkbox" checked={bookingForOther} onChange={e => {
                  setBookingForOther(e.target.checked);
                  if (e.target.checked) setNewAddr(a => ({ ...a, name: '', phone: '' }));
                  else if (currentUser) setNewAddr(a => ({ ...a, name: currentUser.name || '', phone: currentUser.mobile || '' }));
                }} className="w-4 h-4 accent-primary rounded" />
                Booking for someone else?
              </label>
            </div>

            <div className="space-y-4">
              {newAddr.location ? (
                <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
                  <span className="text-2xl">📍</span>
                  <div className="flex-1">
                    <p className="text-[14px] font-bold text-emerald-800">Map location selected</p>
                  </div>
                  <button onClick={() => setShowMap(true)} className="text-[13px] text-primary font-bold bg-white px-3 py-1.5 rounded-lg border border-primary-light shadow-sm hover:bg-primary-light">Change</button>
                </div>
              ) : (
                <button onClick={() => setShowMap(true)} className="w-full flex items-center justify-between border-2 border-dashed border-indigo-200 bg-primary-light/30 hover:bg-primary-light rounded-2xl p-4 text-left transition-colors group">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-primary-light rounded-full flex items-center justify-center text-xl shadow-sm group-hover:scale-110 transition-transform">📍</div>
                    <div>
                      <p className="text-[15px] font-bold text-indigo-900">Drop pin on map</p>
                      <p className="text-[11px] text-rose-500 font-bold uppercase tracking-wider mt-0.5">Required for delivery</p>
                    </div>
                  </div>
                  <span className="bg-primary text-white text-[13px] px-4 py-2 rounded-xl font-bold shadow-sm">Select</span>
                </button>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(['name', 'phone', 'line1', 'line2', 'city', 'state', 'pincode'] as const).map(f => (
                  <input key={f} placeholder={f.charAt(0).toUpperCase() + f.slice(1)} value={newAddr[f] || ''}
                    onChange={e => setNewAddr(a => ({ ...a, [f]: e.target.value }))}
                    className={`border-gray-200 border rounded-xl px-4 py-3.5 text-[14px] font-medium focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 bg-gray-50/50 shadow-sm transition-all ${f === 'line1' ? 'sm:col-span-2' : ''}`} />
                ))}
              </div>
            </div>
          </div>
          
          <div className="p-4 border-t border-gray-100 shrink-0 max-w-2xl mx-auto w-full" style={{ paddingBottom: 'max(60px, env(safe-area-inset-bottom))' }}>
            <button onClick={saveNewAddress} className="w-full bg-primary text-white py-4 rounded-xl text-[15px] font-bold hover:bg-primary-dark shadow-md transition-all active:scale-95">
              Save Address
            </button>
          </div>
        </div>
      )}
    </>
  );
}
