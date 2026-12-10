'use client';

import React, { useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Crosshair,
  ExternalLink,
  MessageCircle,
  PackageCheck,
  Share2,
  Upload,
  X,
} from 'lucide-react';
import { DeliveryOrder, PaymentMethod, UserAccount } from '@/lib/types';
import { formatBDT, formatDateTimeBD } from '@/lib/i18n';
import {
  buildDeliveryDoneWhatsappText,
  buildWhatsappMessageUrl,
} from '@/lib/location-utils';
import { requestBrowserGps } from '@/lib/maps-client';

interface CompleteDeliveryModalProps {
  order: DeliveryOrder;
  user: UserAccount;
  accessToken: string;
  companyName: string;
  defaultWhatsappNumber: string;
  onClose: () => void;
  onCompleted: (updatedOrder: DeliveryOrder) => void;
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

function dataUrlToFile(dataUrl: string, filename: string): File | null {
  try {
    const parts = dataUrl.split(',');
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], filename, { type: mime });
  } catch {
    return null;
  }
}

function openExternalLinkSafe(url: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export function CompleteDeliveryModal({
  order,
  user,
  accessToken,
  companyName,
  defaultWhatsappNumber,
  onClose,
  onCompleted,
}: CompleteDeliveryModalProps) {
  const [photoDataUrl, setPhotoDataUrl] = useState(
    order.proofOfDelivery?.photoDataUrl || ''
  );
  const [receiverName, setReceiverName] = useState(
    order.proofOfDelivery?.receiverName || order.customerName
  );
  const [paymentCollected, setPaymentCollected] = useState(
    String(order.proofOfDelivery?.paymentCollected ?? order.codAmount)
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    order.proofOfDelivery?.paymentMethod || 'Cash'
  );
  const [gpsLocation, setGpsLocation] = useState(
    order.proofOfDelivery?.gpsLocation ||
      (order.customerLocation
        ? `${order.customerLocation.lat}, ${order.customerLocation.lng}`
        : '')
  );
  const [remarks, setRemarks] = useState(
    order.proofOfDelivery?.remarks || 'Delivered safely with proof image'
  );
  const [companyWhatsapp, setCompanyWhatsapp] = useState(
    defaultWhatsappNumber || '+8801711000000'
  );
  const [locatingGps, setLocatingGps] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [completedPayload, setCompletedPayload] = useState<{
    order: DeliveryOrder;
    messageText: string;
    whatsappUrl: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 840;
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setPhotoDataUrl(canvas.toDataURL('image/jpeg', 0.76));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleCaptureGps = async () => {
    setError('');
    setLocatingGps(true);
    try {
      const gps = await requestBrowserGps();
      setGpsLocation(`${gps.lat}, ${gps.lng}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to capture live GPS.');
    } finally {
      setLocatingGps(false);
    }
  };

  const handleCompleteDone = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!photoDataUrl) {
      setError('Please capture or upload a delivery proof image before tapping Done.');
      return;
    }
    if (!receiverName.trim()) {
      setError('Please enter receiver name.');
      return;
    }

    setSubmitting(true);
    try {
      let resolvedGps = gpsLocation.trim();
      if (!resolvedGps && typeof navigator !== 'undefined' && navigator.geolocation) {
        try {
          const gps = await requestBrowserGps();
          resolvedGps = `${gps.lat}, ${gps.lng}`;
          setGpsLocation(resolvedGps);
        } catch {
          // Optional if user declines GPS
        }
      }

      const collectedNum = Math.max(0, Number(paymentCollected) || 0);
      const res = await fetch(`/api/orders/${order.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: 'submit_pod',
          receiverName: receiverName.trim(),
          receiverMobile: order.customerMobile,
          deliveredQuantity: order.quantity,
          paymentCollected: collectedNum,
          paymentMethod,
          gpsLocation: resolvedGps || undefined,
          remarks: remarks.trim() || 'Delivered safely with proof image',
          photoDataUrl,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not complete delivery.');
        return;
      }

      const updatedOrder: DeliveryOrder = data.order;
      onCompleted(updatedOrder);

      const messageText = buildDeliveryDoneWhatsappText({
        companyName,
        order: updatedOrder,
        receiverName: receiverName.trim(),
        deliveredQty: updatedOrder.proofOfDelivery?.deliveredQuantity || updatedOrder.quantity,
        paymentCollected: collectedNum,
        paymentMethod,
        completedBy: user.fullName,
        completedAtLabel: formatDateTimeBD(
          updatedOrder.proofOfDelivery?.deliveredAt || new Date().toISOString()
        ),
        gpsCoordinates: resolvedGps,
        remarks,
        hasProofImage: true,
      });

      const whatsappUrl = buildWhatsappMessageUrl(companyWhatsapp, messageText);
      setCompletedPayload({ order: updatedOrder, messageText, whatsappUrl });

      // Open Company WhatsApp directly with pre-filled delivery completion details
      openExternalLinkSafe(whatsappUrl);
    } catch {
      setError('Network error while completing delivery.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleShareWithImage = async () => {
    if (!completedPayload) return;
    const file = photoDataUrl
      ? dataUrlToFile(photoDataUrl, `${order.deliveryOrderId}-proof.jpg`)
      : null;

    if (navigator.share) {
      try {
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `Delivery Done · ${order.deliveryOrderId}`,
            text: completedPayload.messageText,
            files: [file],
          });
          return;
        }
        await navigator.share({
          title: `Delivery Done · ${order.deliveryOrderId}`,
          text: completedPayload.messageText,
        });
        return;
      } catch {
        // Fallback to WhatsApp link below
      }
    }
    openExternalLinkSafe(completedPayload.whatsappUrl);
  };

  const handleCopyMessage = async () => {
    if (!completedPayload || !navigator.clipboard) return;
    await navigator.clipboard.writeText(completedPayload.messageText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto holo-card-elevated rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-cyan-500/20">
          <div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              <h2 className="font-display text-lg font-bold text-white">
                {completedPayload ? 'Delivery Completed & Reported' : 'Complete Delivery (Done)'}
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-400 font-mono">
              {order.deliveryOrderId} · {order.customerName} · {formatBDT(order.codAmount)} COD
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Done modal"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-800/80 flex items-center justify-center text-slate-300 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {completedPayload ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/40 p-4 flex items-start gap-3">
              <PackageCheck className="h-6 w-6 text-emerald-300 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-bold text-emerald-200 text-sm">
                  Order {completedPayload.order.deliveryOrderId} marked Delivered!
                </p>
                <p className="text-slate-200">
                  Delivery proof photo is saved and Company WhatsApp ({companyWhatsapp}) has been opened with all delivery details.
                </p>
              </div>
            </div>

            {photoDataUrl && (
              <div className="rounded-2xl overflow-hidden border border-cyan-500/30 bg-[#040E28]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photoDataUrl}
                  alt="Saved delivery proof"
                  className="w-full h-44 object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
            )}

            <pre className="rounded-2xl bg-[#030A1C] border border-cyan-500/25 p-3.5 text-[11px] font-mono text-cyan-100 whitespace-pre-wrap max-h-48 overflow-y-auto">
              {completedPayload.messageText}
            </pre>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href={completedPayload.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white inline-flex items-center justify-center gap-2"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Send to Company WhatsApp</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>

              <button
                type="button"
                onClick={handleShareWithImage}
                className="min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-xs font-bold text-white inline-flex items-center justify-center gap-2"
              >
                <Share2 className="h-4 w-4" />
                <span>Share Proof Photo + Text</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={handleCopyMessage}
                className="min-h-[40px] px-4 rounded-xl holo-panel text-xs font-semibold text-cyan-300 hover:text-white inline-flex items-center gap-1.5"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied!' : 'Copy Message'}</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-5 rounded-xl bg-slate-800 text-xs font-semibold text-white hover:bg-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCompleteDone} className="space-y-4">
            {/* Order & Destination Summary */}
            <div className="rounded-2xl bg-[#040E28]/90 border border-cyan-500/20 p-3.5 text-xs space-y-1">
              <p className="font-semibold text-white">{order.productName} ({order.quantity} {order.unit})</p>
              <p className="text-slate-300">{order.deliveryAddress} · {order.areaZone}</p>
              <p className="text-cyan-300 font-mono">Mobile: {order.customerMobile}</p>
            </div>

            {/* Delivery Proof Photo Upload (Primary Required Step) */}
            <div className="rounded-2xl bg-[#040E28]/90 border border-cyan-500/30 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-cyan-300">
                  1. Add Delivery Proof Image *
                </p>
                {photoDataUrl && (
                  <span className="text-[11px] font-semibold text-emerald-300">
                    Proof Photo Ready ✓
                  </span>
                )}
              </div>

              {photoDataUrl ? (
                <div className="relative rounded-xl overflow-hidden border border-emerald-400/40">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photoDataUrl}
                    alt="Delivery proof preview"
                    className="w-full h-44 object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <button
                    type="button"
                    onClick={() => setPhotoDataUrl('')}
                    className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-black/75 text-xs text-white hover:bg-rose-600"
                  >
                    Retake
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-cyan-500/40 bg-[#030A1C]/70 py-6 px-4 text-center space-y-2">
                  <Camera className="h-8 w-8 text-cyan-400 mx-auto" />
                  <p className="text-xs text-slate-300">
                    Take a photo of the delivered parcel or upload from gallery
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <label className="min-h-[42px] px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer">
                  <Camera className="h-4 w-4" />
                  <span>Open Camera</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handlePhotoSelect}
                    className="hidden"
                  />
                </label>

                <label className="min-h-[42px] px-3 rounded-xl holo-panel text-xs font-semibold text-cyan-200 hover:text-white inline-flex items-center justify-center gap-2 cursor-pointer">
                  <Upload className="h-4 w-4" />
                  <span>Choose Image</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoSelect}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Receiver, COD & Company WhatsApp */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Receiver Name *</label>
                <input
                  type="text"
                  required
                  value={receiverName}
                  onChange={(e) => setReceiverName(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Company WhatsApp Number *
                </label>
                <input
                  type="text"
                  required
                  value={companyWhatsapp}
                  onChange={(e) => setCompanyWhatsapp(e.target.value)}
                  placeholder="+8801711000000"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#040E28] border border-emerald-500/40 text-xs font-mono text-emerald-200"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  COD Collected (৳)
                </label>
                <input
                  type="number"
                  min={0}
                  value={paymentCollected}
                  onChange={(e) => setPaymentCollected(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs font-mono text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-300 mb-1">
                  Delivery GPS Coordinates (Auto / Tap GPS)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={gpsLocation}
                    onChange={(e) => setGpsLocation(e.target.value)}
                    placeholder="Auto-captured on Done or tap GPS"
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs font-mono text-white"
                  />
                  <button
                    type="button"
                    disabled={locatingGps}
                    onClick={handleCaptureGps}
                    className="min-h-[40px] px-3 rounded-xl bg-cyan-600/30 border border-cyan-400/40 text-xs font-semibold text-cyan-200 hover:text-white inline-flex items-center gap-1"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>{locatingGps ? '...' : 'GPS'}</span>
                  </button>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-300 mb-1">Delivery Note</label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-950/70 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 rounded-xl holo-panel text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 text-xs font-bold text-white shadow-lg shadow-emerald-500/25 inline-flex items-center gap-2 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{submitting ? 'Completing...' : 'Done & Send to WhatsApp'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
