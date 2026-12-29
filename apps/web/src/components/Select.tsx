import { useId, type SelectHTMLAttributes } from 'react';

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
}

export function Select({ label, children, className = '', ...props }: SelectProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <select
        {...props}
        id={id}
        className="mt-1 h-10 w-full rounded-[7px] border border-field bg-panel px-3"
      >
        {children}
      </select>
    </div>
  );
}
