import { useState } from 'react';
import { isInStock } from '../bugs/sizes.ts';
import { ShoePicture } from '../components/ShoePicture.tsx';
import { findShoe, formatPrice, readCart, saveCart, SIZES } from '../shop.ts';

export function ShoePage() {
  const shoe = findShoe(new URLSearchParams(window.location.search).get('id'));
  const [size, setSize] = useState<string>();
  const [hint, setHint] = useState('');

  if (!shoe) {
    return (
      <>
        <h1>We do not have this shoe</h1>
        <a href="/">See all shoes</a>
      </>
    );
  }

  function choose(next: string) {
    setHint(isInStock(next) ? '' : 'This size is sold out.');
    setSize(next);
  }

  function addToCart(shoeId: string) {
    if (!size) {
      setHint('Choose a size first.');
      return;
    }
    saveCart([...readCart(), { shoeId, size }]);
    window.location.assign('/checkout/');
  }

  return (
    <article className="shoe">
      <ShoePicture shoe={shoe} label={`Drawing of the ${shoe.name}`} />
      <div>
        <h1>{shoe.name}</h1>
        <p className="price">{formatPrice(shoe.price)}</p>
        <p>{shoe.text}</p>
        <fieldset>
          <legend>Size</legend>
          <div className="sizes">
            {SIZES.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={size === value}
                onClick={() => choose(value)}
              >
                {value}
              </button>
            ))}
          </div>
        </fieldset>
        <p role="status" className="problem">
          {hint}
        </p>
        <button type="button" className="button" onClick={() => addToCart(shoe.id)}>
          Add to cart
        </button>
      </div>
    </article>
  );
}
