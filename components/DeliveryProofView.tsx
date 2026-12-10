'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eraser,
  MapPin,
  PackageCheck,
  Save,
  Share2,
} from 'lucide-react';
import { DeliveryOrder, Language, PaymentMethod } from '@/lib/types';
import { formatBDT, formatDateTimeBD, t } from '@/lib/i18n';
import { enqueueOfflineTransaction } from '@/lib/offline-sync';

interface DeliveryProofViewProps {
  lang: Language;
  accessToken: string;
  orders: DeliveryOrder[];
  initialOrderId?: string;
  isOnline: boolean;
  onOrderUpdated: (updated: DeliveryOrder) => void;
}

const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'bKash',
  'Nagad',
  'Rocket',
  'Bank',
  'Card',
  'Bangla QR',
];

export function DeliveryProofView({
  lang,
  accessToken,
  orders,
  initialOrderId,
  isOnline,
  onOrderUpdated,
}: DeliveryProofViewProps) {
  const [selectedOrderId, setSelectedOrderId] = useState(
    initialOrderId || orders[0]?.id || ''
  );
  const selectedOrder =
    orders.find((o) => o.id === selectedOrderId) || orders[0];

  const [receiverName, setReceiverName] = useState(
    selectedOrder?.customerName || ''
  );
  const [receiverMobile, setReceiverMobile] = useState(
    selectedOrder?.customerMobile || ''
  );
  const [deliveredQuantity, setDeliveredQuantity] = useState(
    String(selectedOrder?.quantity || 1)
  );
  const [paymentCollected, setPaymentCollected] = useState(
    String(selectedOrder?.codAmount || 0)
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [gpsLocation, setGpsLocation] = useState('');
  const [remarks, setRemarks] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [hasSignature, setHasSignature] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);

  const handleSelectOrderChange = (newId: string) => {
    setSelectedOrderId(newId);
    const nextOrd = orders.find((o) => o.id === newId);
    if (nextOrd) {
      setReceiverName(nextOrd.customerName);
      setReceiverMobile(nextOrd.customerMobile);
      setDeliveredQuantity(String(nextOrd.quantity));
      setPaymentCollected(String(nextOrd.codAmount));
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, [selectedOrderId]);

  const getPointerPos = (
    e: React.PointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPointerPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    drawingRef.current = true;
    setHasSignature(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPointerPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
  };

  // Compress captured camera photo for mid-range Android bandwidth
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 720;
        const scale = Math.min(1, maxW / img.width);
        const off = document.createElement('canvas');
        off.width = Math.round(img.width * scale);
        off.height = Math.round(img.height * scale);
        const ctx = off.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, off.width, off.height);
          setPhotoDataUrl(off.toDataURL('image/jpeg', 0.72));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      setStatusMessage('Geolocation is not supported by this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLocation(
          `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`
        );
      },
      () => {
        setStatusMessage('Location permission denied or unavailable.');
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleSavePod = async () => {
    if (!selectedOrder) return;
    if (!receiverName.trim()) {
      setStatusMessage('Please enter receiver name.');
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || !hasSignature) {
      setStatusMessage('Please draw customer signature before saving.');
      return;
    }
    const signatureDataUrl = canvas.toDataURL('image/png');
    setSaving(true);
    setStatusMessage('');

    try {
      if (!isOnline) {
        await enqueueOfflineTransaction('PROOF_OF_DELIVERY', {
          orderId: selectedOrder.id,
          deliveryOrderId: selectedOrder.deliveryOrderId,
          receiverName,
          receiverMobile,
          deliveredQuantity: Number(deliveredQuantity) || selectedOrder.quantity,
          paymentCollected: Number(paymentCollected) || 0,
          paymentMethod,
          gpsLocation,
          remarks,
        });
        setStatusMessage(
          'Offline mode: Delivery Proof stored securely in offline sync queue.'
        );
        setSaving(false);
        return;
      }

      const res = await fetch(`/api/orders/${selectedOrder.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: 'submit_pod',
          receiverName,
          receiverMobile,
          deliveredQuantity: Number(deliveredQuantity) || selectedOrder.quantity,
          paymentCollected: Number(paymentCollected) || 0,
          paymentMethod,
          gpsLocation,
          remarks,
          signatureDataUrl,
          photoDataUrl: photoDataUrl || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage(data.error || 'Failed to save Proof of Delivery');
      } else {
        onOrderUpdated(data.order);
        setStatusMessage('Delivered Successfully! Proof of Delivery saved.');
      }
    } catch {
      setStatusMessage('Network error saving Proof of Delivery.');
    } finally {
      setSaving(false);
    }
  };

  const handleShareReceipt = async () => {
    if (!selectedOrder) return;
    const summary = `Delivery Management — Turkey Bangla Garments Ltd.\nOrder: ${selectedOrder.deliveryOrderId}\nTracking: ${selectedOrder.trackingNumber}\nReceiver: ${receiverName}\nCollected: ${formatBDT(Number(paymentCollected) || 0)} (${paymentMethod})\nTime: ${formatDateTimeBD(new Date().toISOString())}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Delivery Management Receipt', text: summary });
      } catch {
        // User cancelled share
      }
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(summary);
      setStatusMessage('Delivery receipt summary copied to clipboard.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            {t(lang, 'deliveryProof')}
          </h1>
          <p className="text-xs text-slate-400">
            Capture delivery photo, receiver signature & COD payment
          </p>
        </div>

        <select
          value={selectedOrder?.id || ''}
          onChange={(e) => handleSelectOrderChange(e.target.value)}
          aria-label="Select Delivery Order for POD"
          className="min-h-[42px] px-3.5 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs font-mono text-white"
        >
          {orders.length === 0 ? (
            <option value="">No delivery orders yet</option>
          ) : (
            orders.map((o) => (
              <option key={o.id} value={o.id}>
                {o.deliveryOrderId} · {o.customerName}
              </option>
            ))
          )}
        </select>
      </div>

      {!selectedOrder && (
        <div className="holo-panel rounded-2xl p-8 text-center space-y-2">
          <PackageCheck className="h-9 w-9 text-cyan-400 mx-auto" />
          <p className="text-sm font-semibold text-white">No delivery orders available</p>
          <p className="text-xs text-slate-400">
            Create a delivery order first to capture receiver signature, photo proof, and COD payment.
          </p>
        </div>
      )}

      {selectedOrder && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Photo Capture + Confirmation Card matching Reference */}
          <div className="lg:col-span-5 holo-card-elevated rounded-3xl overflow-hidden flex flex-col justify-between">
            <div className="relative bg-gradient-to-br from-[#0A2259] to-[#05102E] p-5 min-h-[220px] flex flex-col items-center justify-center border-b border-cyan-500/20">
              {photoDataUrl || selectedOrder.proofOfDelivery?.photoDataUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={photoDataUrl || selectedOrder.proofOfDelivery?.photoDataUrl}
                  alt="Delivery proof parcel handoff"
                  className="w-full h-48 object-cover rounded-2xl border border-cyan-400/30"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="text-center space-y-2 py-6">
                  <div className="h-16 w-16 mx-auto rounded-2xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center">
                    <PackageCheck className="h-8 w-8 text-cyan-300" />
                  </div>
                  <p className="text-sm font-semibold text-white">
                    TB Parcel Verification Photo
                  </p>
                  <p className="text-xs text-slate-400 max-w-xs">
                    Private customer delivery photo (never exposed publicly)
                  </p>
                </div>
              )}

              <label className="mt-3 min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600/80 hover:bg-blue-500 text-xs font-semibold text-white cursor-pointer transition-colors">
                <Camera className="h-4 w-4" />
                <span>Capture / Upload Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="p-5 bg-white text-slate-900 space-y-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-emerald-500 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="h-6 w-6 text-white" />
                </div>
                <div>
                  <p className="font-display text-base font-bold text-slate-900">
                    {t(lang, 'deliveredSuccessfully')}
                  </p>
                  <p className="text-xs text-slate-600 font-mono tabular-nums">
                    {formatDateTimeBD(
                      selectedOrder.proofOfDelivery?.deliveredAt ||
                        new Date().toISOString()
                    )}
                  </p>
                </div>
              </div>

              {/* Signature Pad matching Reference White Box */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-slate-700">
                    Customer Signature (Draw below)
                  </span>
                  <button
                    type="button"
                    onClick={clearSignature}
                    className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    <span>Clear</span>
                  </button>
                </div>
                <canvas
                  ref={canvasRef}
                  width={420}
                  height={130}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="w-full h-32 rounded-xl border-2 border-slate-200 bg-slate-50 touch-none cursor-crosshair"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSavePod}
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-bold text-white transition-colors"
                >
                  <Save className="h-4 w-4" />
                  <span>{saving ? 'Saving...' : t(lang, 'save')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleShareReceipt}
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-sm font-bold text-white transition-colors"
                >
                  <Share2 className="h-4 w-4" />
                  <span>{t(lang, 'share')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right: Receiver, COD & GPS Form */}
          <div className="lg:col-span-7 holo-panel rounded-3xl p-5 space-y-4">
            <h2 className="font-display text-base font-bold text-white pb-2 border-b border-cyan-500/20">
              Receiver & COD Verification ({selectedOrder.deliveryOrderId})
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Receiver Name *
                </label>
                <input
                  type="text"
                  value={receiverName}
                  onChange={(e) => setReceiverName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#040E28] border border-cyan-500/30 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Receiver Mobile
                </label>
                <input
                  type="text"
                  value={receiverMobile}
                  onChange={(e) => setReceiverMobile(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#040E28] border border-cyan-500/30 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Delivered Quantity ({selectedOrder.unit})
                </label>
                <input
                  type="number"
                  min={1}
                  max={selectedOrder.quantity}
                  value={deliveredQuantity}
                  onChange={(e) => setDeliveredQuantity(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#040E28] border border-cyan-500/30 text-sm text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Payment Collected (৳) — Expected {formatBDT(selectedOrder.codAmount)}
                </label>
                <input
                  type="number"
                  min={0}
                  value={paymentCollected}
                  onChange={(e) => setPaymentCollected(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#040E28] border border-cyan-500/30 text-sm text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#040E28] border border-cyan-500/30 text-sm text-white"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  GPS Coordinates (Optional with Permission)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={gpsLocation}
                    onChange={(e) => setGpsLocation(e.target.value)}
                    placeholder="Not attached"
                    className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleCaptureGps}
                    className="min-h-[44px] px-3 rounded-xl bg-cyan-600/30 border border-cyan-400/40 text-xs font-semibold text-cyan-200 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    <span>GPS</span>
                  </button>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-300 mb-1">Remarks</label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Condition notes or partial delivery explanation..."
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#040E28] border border-cyan-500/30 text-sm text-white"
                />
              </div>
            </div>

            {statusMessage && (
              <div className="rounded-xl bg-cyan-950/70 border border-cyan-400/40 px-4 py-3 text-xs text-cyan-200">
                {statusMessage}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
