/** A drawing of a recorded website for the landing page. The shop is invented. */
function Hidden({ label }: { label: string }) {
  return (
    <span className="block min-w-0 grow basis-0">
      <span className="block text-[#5d6b66]">{label}</span>
      <span className="mt-1 block rounded border border-[#ccd5d1] px-2.5 py-1.5 tracking-widest">
        ****
      </span>
    </span>
  );
}

export function ExampleShop() {
  return (
    <div
      role="img"
      aria-label="A recorded checkout page. Everything typed is hidden, and the total says undefined."
      // Its own colours in both modes, like a real recorded page.
      className="overflow-hidden rounded-lg border border-line bg-paper font-[Arial,sans-serif] text-[13px] text-[#1b2824] select-none"
    >
      <div className="flex items-center justify-between bg-[#1f4d40] px-5 py-3.5 text-[#ffffff] sm:px-8">
        <strong className="text-base">Harbour Shoes</strong>
        <span>Cart (2)</span>
      </div>
      <div className="flex flex-wrap gap-x-11 gap-y-6 px-5 py-6 sm:px-8 sm:py-7">
        <div className="flex min-w-0 grow-[1.25] basis-56 flex-col gap-3.5 max-sm:hidden">
          <strong className="text-[22px]">Checkout</strong>
          <Hidden label="Email" />
          <span className="flex gap-3.5">
            <Hidden label="First name" />
            <Hidden label="Last name" />
          </span>
          <Hidden label="Address" />
          <span className="flex gap-3.5">
            <Hidden label="Postcode" />
            <Hidden label="City" />
          </span>
        </div>
        <div className="grow basis-52 self-start rounded-lg bg-[#f1f5f3] p-5 text-sm">
          <span className="flex items-center gap-3.5">
            <span className="grid h-14 w-18 shrink-0 place-items-center rounded-md bg-[#d9e4df]">
              <svg viewBox="0 0 128 74" className="w-14">
                <path
                  d="M8 50c0-12 4-30 10-34 10 8 22 8 30 2 10 14 26 22 44 24 18 2 28 6 28 16v4H8z"
                  fill="#1f4d40"
                />
                <path d="M8 58h112v8H14c-4 0-6-3-6-8z" fill="#fff" />
              </svg>
            </span>
            <span>
              <strong className="block">Dockside runner</strong>
              <span className="text-[#5d6b66]">Size 42, 2 pairs</span>
            </span>
          </span>
          <span className="mt-4 flex justify-between">
            <span>Shoes</span>
            <span>178.00</span>
          </span>
          <span className="mt-2 flex justify-between">
            <span>Delivery</span>
            <span>4.90</span>
          </span>
          <strong className="mt-3.5 flex justify-between border-t border-[#ccd9d3] pt-3.5 text-lg">
            <span>Total</span>
            <span>undefined</span>
          </strong>
          <strong className="relative mt-4 block rounded-md bg-[#1f4d40] py-3 text-center text-[#ffffff]">
            Pay now
            <span className="absolute top-1/2 left-[78%] size-8 -translate-1/2 rounded-full border-2 border-[#ff6a50]" />
            <svg viewBox="0 0 22 26" className="absolute top-1/2 left-[78%] w-4">
              <path
                d="M2 2v19l5-5 3 8 4-2-3-7h7z"
                fill="#fff"
                stroke="#111"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
            </svg>
          </strong>
        </div>
      </div>
    </div>
  );
}
