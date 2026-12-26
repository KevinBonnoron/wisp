import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// `crypto.randomUUID` only exists over HTTPS, and Wisp may be opened over plain HTTP at home.
export function randomId(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(36)).join('');
}

// Spatial-nav (TV/gamepad) focus indicator. The Hisense/VIDAA TV browser fails
// to render Tailwind's box-shadow `ring`, so focus is shown with a plain border
// (border-color resolves fine there). `border-solid` forces a literal
// border-style; `focus-visible:` overrides the shadcn Button's own border-ring.
// The element must already carry a border width (e.g. `border`/`border-2`).
export const TV_FOCUS = 'border-solid data-[focused=true]:border-sky-400 focus-visible:border-sky-400 data-[focused=true]:outline-none';
