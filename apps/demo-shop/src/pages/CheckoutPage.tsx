import { useId, useState, type FormEvent } from 'react';
import { applyCoupon, pay } from '../bugs/coupons.ts';
import { createOrder, findShoe, formatPrice, readCart, saveCart } from '../shop.ts';

function TextField({ label, type = 'text' }: { label: string; type?: string }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {/* Off, because nobody should fill in their real address by accident. */}
      <input id={id} type={type} autoComplete="off" />
    </div>
  );
}

export function CheckoutPage() {
  const couponId = useId();
  const [items, setItems] = useState(readCart);
  const [order, setOrder] = useState(() => createOrder(items));
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState('');

  if (done) {
    return (
      <>
        <h1>Thank you, invented customer</h1>
        <p>{done}, but nothing was charged and nothing will arrive.</p>
        <a href="/">Back to the shoes</a>
      </>
    );
  }
  if (items.length === 0) {
    return (
      <>
        <h1>Your cart is empty</h1>
        <a href="/">See all shoes</a>
      </>
    );
  }

  function remove(index: number) {
    const left = items.filter((_, position) => position !== index);
    saveCart(left);
    setItems(left);
    setOrder(createOrder(left));
  }

  function useCoupon(event: FormEvent) {
    event.preventDefault();
    const cheaper = applyCoupon(createOrder(items), code);
    setProblem(cheaper ? '' : 'We do not know this coupon.');
    if (cheaper) setOrder(cheaper);
  }

  function finish() {
    const text = pay(order);
    saveCart([]);
    setDone(text);
  }

  return (
    <>
      <h1>Checkout</h1>
      <div className="checkout">
        <section aria-labelledby="address">
          <h2 id="address">Where should it go?</h2>
          <p className="note">You can leave this empty, or type anything. It is never sent.</p>
          <TextField label="Name" />
          <TextField label="Email" type="email" />
          <TextField label="Address" />
        </section>
        <section aria-labelledby="order" className="order">
          <h2 id="order">Your order</h2>
          <ul>
            {items.map(({ shoeId, size }, index) => {
              const shoe = findShoe(shoeId);
              return (
                shoe && (
                  <li key={index} className="line">
                    <span>
                      {shoe.name}, size {size}{' '}
                      <button type="button" className="link" onClick={() => remove(index)}>
                        Remove
                      </button>
                    </span>
                    <span>{formatPrice(shoe.price)}</span>
                  </li>
                )
              );
            })}
            <li className="line">
              <span>Delivery</span>
              <span>{formatPrice(order.delivery)}</span>
            </li>
          </ul>
          <form onSubmit={useCoupon}>
            <label htmlFor={couponId}>Coupon</label>
            <div className="row">
              <input
                id={couponId}
                value={code}
                autoComplete="off"
                onChange={(event) => setCode(event.target.value)}
              />
              <button type="submit" className="button quiet">
                Use
              </button>
            </div>
            <p role="status" className="problem">
              {problem}
            </p>
          </form>
          <p className="line total">
            <strong>Total</strong>
            {/* Written like this, the missing number becomes visible instead of breaking the page. */}
            <strong>{`€${order.total?.toFixed(2)}`}</strong>
          </p>
          <button type="button" className="button wide" onClick={finish}>
            Pay now
          </button>
        </section>
      </div>
    </>
  );
}
