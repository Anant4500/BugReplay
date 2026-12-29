import type { ButtonHTMLAttributes } from 'react';

const styles = {
  primary: 'border-action bg-action text-on-action hover:border-action-hover hover:bg-action-hover',
  secondary: 'border-line bg-panel text-ink hover:border-field',
  danger: 'border-danger bg-danger text-page hover:opacity-90',
};

export type ButtonLook = keyof typeof styles;

/** Also for links that look like buttons. */
export const buttonClass = (look: ButtonLook = 'secondary') =>
  `inline-flex min-h-10 shrink-0 items-center justify-center rounded-[7px] border px-4 text-[15px] font-semibold ${styles[look]}`;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: ButtonLook;
}

export function Button({ look = 'secondary', className = '', ...props }: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={`${buttonClass(look)} disabled:opacity-60 ${className}`}
    />
  );
}
