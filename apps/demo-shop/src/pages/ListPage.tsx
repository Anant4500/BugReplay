import { ShoePicture } from '../components/ShoePicture.tsx';
import { formatPrice, shoes } from '../shop.ts';

export function ListPage() {
  return (
    <>
      <h1>Shoes for people who live by the water</h1>
      <ul className="shoes">
        {shoes.map((shoe) => (
          <li key={shoe.id}>
            <a href={`/shoe/?id=${shoe.id}`}>
              <ShoePicture shoe={shoe} />
              <span className="line">
                <strong>{shoe.name}</strong>
                <span>{formatPrice(shoe.price)}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
