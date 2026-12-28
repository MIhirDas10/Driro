import picture from '../assets/care.webp';

export function Hero() {
  return (
    <section className="hero">
      <div className="hero-text">
        <h1>
          Know your serial <em>before you leave home.</em>
        </h1>
        <p>
          Find a doctor who is available, book a free slot and follow the queue live from your
          phone.
        </p>
      </div>
      <img className="hero-picture" src={picture} alt="" width="1200" height="675" />
    </section>
  );
}
