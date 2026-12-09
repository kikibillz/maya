import React, { useState } from 'react';

export const GENERATED_ASSETS = {
  heroAuditDesk: '/src/assets/images/hero_audit_desk_1796737979642.jpg',
  bitmojiWelcome: '/src/assets/images/bitmoji_coach_welcome_1796737979402.jpg',
  bitmojiDetective: '/src/assets/images/bitmoji_detective_alert_1796737980213.jpg',
  bitmojiCelebrate: '/src/assets/images/bitmoji_celebrate_saved_1796737980776.jpg',
  gmailReceipts: '/src/assets/images/illustration_gmail_receipts_1796737981384.jpg',
} as const;

interface EditorialAssetProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  fallbackVariant?: 'hero' | 'bitmoji' | 'receipts';
}

export const EditorialAsset: React.FC<EditorialAssetProps> = ({
  src,
  alt,
  className = 'h-full w-full object-cover',
  fallbackTitle,
  fallbackVariant = 'hero',
}) => {
  const [hasError, setHasError] = useState(false);

  if (hasError) {
    return (
      <div
        role="img"
        aria-label={alt}
        className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-100 via-blue-50 to-emerald-50 p-4 text-center dark:from-slate-800 dark:via-slate-900 dark:to-blue-950"
      >
        <svg
          width="36"
          height="36"
          viewBox="0 0 36 36"
          fill="none"
          aria-hidden="true"
          className="text-blue-700 dark:text-blue-400"
        >
          {fallbackVariant === 'bitmoji' ? (
            <>
              <circle cx="18" cy="18" r="16" stroke="currentColor" strokeWidth="1.75" />
              <circle cx="13" cy="15" r="1.5" fill="currentColor" />
              <circle cx="23" cy="15" r="1.5" fill="currentColor" />
              <path
                d="M12.5 21.5C14 23.5 16 24.5 18 24.5C20 24.5 22 23.5 23.5 21.5"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </>
          ) : (
            <>
              <rect
                x="5"
                y="6"
                width="26"
                height="24"
                rx="4"
                stroke="currentColor"
                strokeWidth="1.75"
              />
              <path
                d="M10 14H26M10 19H21M10 24H17"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </>
          )}
        </svg>
        {fallbackTitle && (
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
            {fallbackTitle}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
};
