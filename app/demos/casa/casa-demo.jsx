import { useState } from 'react';
import products from './products.json';
import styles from './casa-demo.module.css';

const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });

const CHAT = {
  question: 'Do you ship to Toronto?',
  answer:
    'Yes! We ship across Canada, including Toronto. Orders leave our warehouse within 1 business day and usually arrive in about 3 to 7 business days.',
};

export default function CasaDemo() {
  const [cart, setCart] = useState({});
  const [chatOpen, setChatOpen] = useState(false);

  const entries = Object.entries(cart);
  const count = entries.reduce((sum, [, qty]) => sum + qty, 0);
  const subtotal = entries.reduce(
    (sum, [handle, qty]) => sum + qty * Number(products.find(p => p.handle === handle).price),
    0
  );

  const add = handle => setCart(prev => ({ ...prev, [handle]: (prev[handle] || 0) + 1 }));

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <span className={styles.brand}>Casa Di Lumo</span>
        <span className={styles.tag}>Sculptural lighting</span>
      </header>
      <ul className={styles.grid}>
        {products.map(product => (
          <li key={product.handle} className={styles.card}>
            <img className={styles.photo} src={product.image} alt={product.title} loading="lazy" />
            <h3 className={styles.name}>{product.title}</h3>
            <p className={styles.price}>{money.format(Number(product.price))}</p>
            <button className={styles.add} type="button" onClick={() => add(product.handle)}>
              Add to cart
            </button>
          </li>
        ))}
      </ul>

      {chatOpen && (
        <div className={styles.scrim} onClick={() => setChatOpen(false)} aria-hidden />
      )}
      {chatOpen && (
        <section className={styles.chat} aria-label="Support chat">
          <p className={styles.chatTitle}>Claude support agent</p>
          <p className={styles.user}>{CHAT.question}</p>
          <p className={styles.agent}>{CHAT.answer}</p>
        </section>
      )}
      <button
        className={styles.chatButton}
        type="button"
        aria-expanded={chatOpen}
        aria-label="Support chat"
        data-raised={count > 0}
        onClick={() => setChatOpen(open => !open)}
      >
        {chatOpen ? '×' : '💬'}
      </button>

      <div className={styles.cartBar} data-visible={count > 0} aria-live="polite">
        <span data-testid="cart-count">
          {count} {count === 1 ? 'item' : 'items'}
        </span>
        <strong>{money.format(subtotal)}</strong>
      </div>
    </div>
  );
}
