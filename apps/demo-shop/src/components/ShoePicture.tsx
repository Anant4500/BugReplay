import type { Shoe } from '../shop.ts';

const shapes = {
  runner: {
    body: 'M14 92c-2-18 2-46 10-54 16 12 38 10 52 0 14 22 40 36 72 42 26 4 40 10 42 26v6H16z',
    details: ['M84 48l13-9M96 59l13-9M110 69l13-8M126 77l12-8', 'M20 78c40 12 90 14 128 6'],
  },
  boot: {
    body: 'M30 8h66c-2 22 0 40 8 52 16 12 40 16 62 20 16 4 24 12 24 26v6H28c2-34 4-70 2-104z',
    details: ['M94 30l-18 2M96 44l-18 3M102 58l-17 5M112 68l-14 8', 'M30 24h66'],
  },
  loafer: {
    body: 'M16 96c-2-20 0-36 8-46 18 10 36 12 54 6 24 10 46 20 78 24 22 4 32 10 34 24v8H18z',
    details: ['M82 60c10 10 26 18 44 20l8-14', 'M24 60c14 10 34 14 54 10'],
  },
};

/** A drawing, so the shop needs no photos of real products. Without a label, it is only for the eye. */
export function ShoePicture({ shoe, label }: { shoe: Shoe; label?: string }) {
  const { body, details } = shapes[shoe.shape];
  return (
    <svg
      viewBox="0 0 208 128"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <path d={body} fill={shoe.color} />
      {details.map((path) => (
        <path key={path} d={path} className="stitch" />
      ))}
      <path d="M14 106h178v8c0 5-3 8-8 8H24c-6 0-10-4-10-10z" className="sole" />
    </svg>
  );
}
