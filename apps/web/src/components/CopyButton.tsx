import { useState } from 'react';
import { Button } from './Button.tsx';

export function CopyButton({ label, text }: { label: string; text: string }) {
  const [message, setMessage] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage('Copied');
    } catch {
      setMessage('Could not copy. Select the text and copy it yourself');
    }
  }

  return (
    <>
      <Button onClick={() => void copy()}>{label}</Button>
      <span role="status" className="text-sm text-slate-600">
        {message}
      </span>
    </>
  );
}
