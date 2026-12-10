'use client';

import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { Package } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useClientAppVersionLabel } from '@/lib/app-version';

export function SplashScreen({
  onFinish,
  reducedMotion,
}: {
  onFinish: () => void;
  reducedMotion: boolean;
}) {
  const versionLabel = useClientAppVersionLabel();
  useEffect(() => {
    const timer = setTimeout(onFinish, reducedMotion ? 900 : 1900);
    return () => clearTimeout(timer);
  }, [onFinish, reducedMotion]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#030A1C] cyber-grid-bg px-6">
      <div className="relative flex items-center justify-center">
        {/* Holographic orbital ring */}
        <motion.div
          animate={reducedMotion ? undefined : { rotate: 360 }}
          transition={{ duration: 8, repeat: Infinity, ease: 'linear' }}
          className="relative h-44 w-44 rounded-full border border-cyan-400/35 flex items-center justify-center"
          style={{
            boxShadow: '0 0 40px rgba(0, 212, 255, 0.2), inset 0 0 24px rgba(37, 99, 235, 0.25)',
          }}
        >
          <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-lg bg-[#0A1D4A] border border-cyan-400/60 p-1.5 shadow-lg">
            <Package className="h-5 w-5 text-amber-300" />
          </div>
        </motion.div>

        <motion.div
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="absolute"
        >
          <BrandLogo size={104} />
        </motion.div>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25, duration: 0.45 }}
        className="mt-8 text-center"
      >
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white text-balance">
          Delivery Management
        </h1>
        <p className="mt-2 text-base font-medium text-cyan-300">
          Turkey Bangla Garments Ltd.
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Smarter Delivery · Stronger Business
        </p>
        <p className="mt-2 font-mono text-[11px] font-semibold text-cyan-400">
          {versionLabel}
        </p>
      </motion.div>

      <button
        type="button"
        onClick={onFinish}
        className="mt-8 px-4 py-2 text-xs font-medium text-cyan-300 hover:text-white border border-cyan-500/30 rounded-lg transition-colors whitespace-nowrap"
      >
        Continue to Login
      </button>
    </div>
  );
}
