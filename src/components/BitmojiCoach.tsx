import React from 'react';
import { EditorialAsset, GENERATED_ASSETS } from './EditorialAsset';

export type BitmojiMood = 'welcome' | 'detective' | 'celebrate';
export type BitmojiPersonaId = 'maya' | 'leo' | 'claire';

export const BITMOJI_PERSONAS: Array<{
  id: BitmojiPersonaId;
  name: string;
  role: string;
  defaultMood: BitmojiMood;
  image: string;
}> = [
  {
    id: 'maya',
    name: 'Maya',
    role: 'Money Coach',
    defaultMood: 'welcome',
    image: GENERATED_ASSETS.bitmojiWelcome,
  },
  {
    id: 'leo',
    name: 'Leo',
    role: 'Fee Detective',
    defaultMood: 'detective',
    image: GENERATED_ASSETS.bitmojiDetective,
  },
  {
    id: 'claire',
    name: 'Claire',
    role: 'Savings Lead',
    defaultMood: 'celebrate',
    image: GENERATED_ASSETS.bitmojiCelebrate,
  },
];

interface BitmojiAvatarProps {
  mood?: BitmojiMood;
  persona?: BitmojiPersonaId;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  alt?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BitmojiAvatarProps['size']>, string> = {
  sm: 'h-9 w-9 rounded-xl',
  md: 'h-12 w-12 rounded-2xl',
  lg: 'h-16 w-16 rounded-2xl',
  xl: 'h-20 w-20 rounded-3xl',
};

const MOOD_IMAGES: Record<BitmojiMood, string> = {
  welcome: GENERATED_ASSETS.bitmojiWelcome,
  detective: GENERATED_ASSETS.bitmojiDetective,
  celebrate: GENERATED_ASSETS.bitmojiCelebrate,
};

const MOOD_RINGS: Record<BitmojiMood, string> = {
  welcome: 'border-slate-200 dark:border-slate-700',
  detective: 'border-amber-300 dark:border-amber-700/70',
  celebrate: 'border-emerald-300 dark:border-emerald-700/70',
};

export const BitmojiAvatar: React.FC<BitmojiAvatarProps> = ({
  mood,
  persona,
  size = 'md',
  alt = 'Meridian financial coach bitmoji avatar',
  className = '',
}) => {
  const resolvedSrc = persona
    ? BITMOJI_PERSONAS.find((p) => p.id === persona)?.image ??
      GENERATED_ASSETS.bitmojiWelcome
    : MOOD_IMAGES[mood ?? 'welcome'];

  const ringClass = MOOD_RINGS[mood ?? 'welcome'];

  return (
    <div
      className={`shrink-0 overflow-hidden border bg-slate-100 dark:bg-slate-800 ${SIZE_CLASSES[size]} ${ringClass} ${className}`}
    >
      <EditorialAsset
        src={resolvedSrc}
        alt={alt}
        fallbackVariant="bitmoji"
        className="h-full w-full object-cover"
      />
    </div>
  );
};

interface BitmojiStickerProps {
  kind: 'duplicate' | 'fee' | 'subscription' | 'receipt' | 'savings';
  size?: number;
}

export const BitmojiSticker: React.FC<BitmojiStickerProps> = ({
  kind,
  size = 28,
}) => {
  if (kind === 'duplicate') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="10" className="fill-red-100 dark:fill-red-950/80" />
        <rect
          x="8"
          y="10"
          width="11"
          height="13"
          rx="2.5"
          className="fill-white stroke-red-500 dark:fill-slate-900 dark:stroke-red-400"
          strokeWidth="1.6"
        />
        <rect
          x="13"
          y="7"
          width="11"
          height="13"
          rx="2.5"
          className="fill-red-50 stroke-red-600 dark:fill-red-900/60 dark:stroke-red-400"
          strokeWidth="1.6"
        />
        <path
          d="M16.5 11.5L20.5 15.5M20.5 11.5L16.5 15.5"
          className="stroke-red-600 dark:stroke-red-300"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (kind === 'fee') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="10" className="fill-amber-100 dark:fill-amber-950/80" />
        <circle
          cx="16"
          cy="16"
          r="8.5"
          className="fill-white stroke-amber-600 dark:fill-slate-900 dark:stroke-amber-400"
          strokeWidth="1.6"
        />
        <path
          d="M16 11.5V20.5M18.3 13.5C18.3 12.6 17.3 12 16 12C14.7 12 13.8 12.6 13.8 13.5C13.8 14.5 14.7 15 16 15.4C17.3 15.8 18.4 16.3 18.4 17.5C18.4 18.5 17.4 19.1 16 19.1C14.6 19.1 13.7 18.4 13.7 17.5"
          className="stroke-amber-700 dark:stroke-amber-300"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (kind === 'subscription') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="10" className="fill-blue-100 dark:fill-blue-950/80" />
        <path
          d="M10.5 19.5L15 15L18 18L22.5 12.5"
          className="stroke-blue-700 dark:stroke-blue-300"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M19 12.5H22.5V16"
          className="stroke-blue-700 dark:stroke-blue-300"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (kind === 'receipt') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="10" className="fill-emerald-100 dark:fill-emerald-950/80" />
        <path
          d="M10 8.5H22V23.5L19.5 21.8L17 23.5L14.5 21.8L12 23.5L10 22V8.5Z"
          className="fill-white stroke-emerald-600 dark:fill-slate-900 dark:stroke-emerald-400"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M13 13.5H19M13 17H17"
          className="stroke-emerald-700 dark:stroke-emerald-300"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="10" className="fill-emerald-100 dark:fill-emerald-950/80" />
      <path
        d="M10.5 16.5L14.2 20.2L21.5 12"
        className="stroke-emerald-700 dark:stroke-emerald-300"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
