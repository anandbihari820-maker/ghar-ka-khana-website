import { authenticatedFetch } from "./supabaseClient";
import { useEffect, useState } from "react";
import {
  ArrowRight, BadgeCheck, BriefcaseBusiness, ChefHat, ClipboardList, CookingPot,
  Flag, HeartPulse, Link2, Mail, MapPin, Menu, MessageCircle, Plus, Star, Venus, X,
} from "lucide-react";

const contactEmail = import.meta.env.VITE_SUPPORT_EMAIL;
const publicSite = "https://gharka-khana.in";

const food = [
  { file: "paneer.jpg", alt: "Paneer curry in a serving bowl" },
  { file: "meal.jpg", alt: "Rice and curries served together" },
  { file: "curry.jpg", alt: "Home-style curry garnished with herbs" },
];

const steps = [
  [MapPin, "Find a cook near you", "Browse local cooks and see what they make, when they cook, and what they charge."],
  [MessageCircle, "Request to Connect", "Tell a cook what you’re looking for. If they have room, you can start a conversation."],
  [ClipboardList, "Agree on the details", "Decide together on the meals, price, timing and pickup before committing."],
];

const safety = [
  [BadgeCheck, "Verification you can see", "Cook profiles show which verification checks have been completed. Look for the identity badge when browsing."],
  [Star, "Ratings and reviews", "Read available reviews to get a sense of the food and the cook’s reliability."],
  [Flag, "Help with a concern", "If something goes wrong, keep the conversation and arrangement details handy. Include them when contacting support."],
];

const scenarios = [
  ["Student away from home", "I’d like familiar food after class, with a pickup time that works around my timetable."],
  ["PG resident", "I’d rather agree on a regular lunch plan than decide what to eat every afternoon."],
  ["Working professional", "By the time I get home, I want dinner sorted. A cook nearby would make that easier."],
];

const questions = [
  ["How do I get started?", "Select Find a cook and log in or sign up. Then choose a cook’s profile and select Request to Connect."],
  ["Does Ghar Ka Khana deliver meals?", "Ghar Ka Khana introduces you to cooks nearby. Ask the cook about pickup and any delivery options they offer."],
  ["How much do meals cost?", "Cooks set their own prices. Check the price shown on their profile and agree on what it covers before committing."],
  ["Can I ask about allergies or dietary needs?", "Yes. Discuss ingredients, preparation and dietary needs with the cook before making an arrangement."],
  ["How do I become a home cook?", "Choose I’m a home cook to get started. Tell people what you make, which meals you offer, and how many extra portions you can cook."],
];

function MarketplaceBrand({ onClick }) {
  return (
    <button type="button" className="market-brand" aria-label="Ghar Ka Khana home" onClick={onClick}>
      <img src="/branding/ghar-ka-khana.webp" alt="" width="1254" height="1254" />
    </button>
  );
}

export function MarketplaceHeader({ view, nav, auth, onNavigate, onHow }) {
  const [open, setOpen] = useState(false);
  const links = nav.filter(([id]) => id !== "landing");

  return (
    <header className="market-header" onKeyDown={(event) => {
      if (open && event.key === "Escape") {
        setOpen(false);
        event.currentTarget.querySelector(".market-menu")?.focus();
      }
    }}>
      <div className="market-wrap market-header-inner">
        <MarketplaceBrand onClick={() => { setOpen(false); onNavigate("landing"); }} />
        <button className="market-menu" aria-label={open ? "Close navigation" : "Open navigation"}
          aria-expanded={open} aria-controls="market-nav" onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
        <nav id="market-nav" aria-label="Main navigation" className={`market-nav ${open ? "is-open" : ""}`}>
          <button onClick={() => { setOpen(false); onHow(); }}>How it works</button>
          {links.map(([id, label]) => (
            <button key={id} aria-current={view === id ? "page" : undefined}
              onClick={() => { setOpen(false); onNavigate(id); }}>{label}</button>
          ))}
          {auth && <button className="market-button market-primary" onClick={() => { setOpen(false); auth.action(); }}>{auth.label}</button>}
        </nav>
      </div>
    </header>
  );
}

export function useMarketReveal() {
  useEffect(() => {
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("market-revealed");
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.12 });

    for (const section of document.querySelectorAll("[data-market-reveal]")) observer.observe(section);
    return () => observer.disconnect();
  }, []);
}

function SectionTitle({ id, title, children }) {
  return (
    <div className="market-section-title">
      <h2 id={id}>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  );
}

function IconCards({ items }) {
  return (
    <div className="market-grid grid gap-4 md:grid-cols-3">
      {items.map(([Icon, title, description]) => (
        <article className="market-info-card" key={title}>
          <span className="market-icon"><Icon size={24} aria-hidden="true" /></span>
          <h3>{title}</h3>
          <p>{description}</p>
        </article>
      ))}
    </div>
  );
}

function FeaturedCooks({ apiBase, mapCook, onOpenCook }) {
  const [result, setResult] = useState({ state: "loading", cooks: [] });

  useEffect(() => {
    const controller = new AbortController();
    authenticatedFetch(`${apiBase}/api/cooks`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Unable to load cooks");
        return response.json();
      })
      .then((rows) => {
        if (!Array.isArray(rows)) throw new Error("Unexpected cook data");
        setResult({ state: "ready", cooks: rows.slice(0, 3).map((row, i) => ({
          ...mapCook(row, i, null),
          locality: row.profiles?.locality || row.profiles?.city,
          menu: typeof row.sample_menu === "string" ? row.sample_menu : null,
          mealPrice: Number(row.price_per_meal) || null,
        })) });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setResult({ state: "error", cooks: [] });
      });
    return () => controller.abort();
  }, [apiBase, mapCook]);

  if (!result.cooks.length) {
    const messages = {
      loading: "Loading home cooks…",
      ready: "There are no featured cooks right now.",
      error: "We couldn’t load the featured cooks. Try Find a cook in a moment.",
    };
    return <p className="market-listing-status" role="status">{messages[result.state]}</p>;
  }

  return (
    <div className="market-grid grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {result.cooks.map((cook, index) => {
        const photo = food[index];
        const firstName = cook.name === "Home Cook" ? cook.name : cook.name.trim().split(/\s+/)[0];
        return (
          <article className="market-cook-card" key={cook.id}>
            <figure className="market-cook-photo">
              <img src={`/food/${photo.file}`} alt={photo.alt} loading="lazy" width="800" height="500" />
              <figcaption>Illustrative food photo</figcaption>
            </figure>
            <div className="market-cook-content">
              <div className="market-cook-heading">
                <h3>{firstName}</h3>
                {cook.badges.includes("identity") && <span className="market-verified"><BadgeCheck size={16} aria-hidden="true" /> Verified</span>}
              </div>
              {cook.locality && <p className="market-cook-meta"><MapPin size={16} aria-hidden="true" />{cook.locality}</p>}
              <p>{cook.cuisine}</p>
              <p className="market-cook-meta">{cook.menu ? `Sample menu: ${cook.menu}` : "Ask the cook for a sample menu"}</p>
              {cook.meals.length > 0 && <p className="market-cook-meta capitalize">{cook.meals.join(" · ")}</p>}
              <div className="market-cook-facts">
                <span>{cook.mealPrice ? `₹${cook.mealPrice.toLocaleString("en-IN")} / meal` :
                  cook.price > 0 ? `₹${Number(cook.price).toLocaleString("en-IN")} / month` : "Ask for pricing"}</span>
                <span><Star size={16} aria-hidden="true" /> {cook.rating == null ? "No reviews yet" : `${cook.rating.toFixed(1)} (${cook.reviews})`}</span>
              </div>
              {onOpenCook && (
                <button className="market-button market-secondary" onClick={() => onOpenCook(cook)}>View cook profile</button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function MarketplaceHome({ goSearch, goDiscover, goCook, goRequests, customerRequests, onOpenCook, apiBase, mapCook }) {
  const isCook = Boolean(customerRequests);
  const [showTrial, setShowTrial] = useState(false);
  useMarketReveal();

  return (
    <div className="market-home">
      {!isCook ? (
        <section className="meal-finder" aria-labelledby="finder-title">
          <div className="market-wrap finder-layout">
            <div>
              <h1 id="finder-title">Home-cooked meals<br /><em>near you.</em></h1>
              <p>Local cooks prepare meals in their own homes. Browse their menus and contact a cook directly to arrange lunch or dinner.</p>
              <form id="home-cook-search" className="finder-fields" onSubmit={(event) => {
                event.preventDefault();
                const filters = Object.fromEntries(new FormData(event.currentTarget));
                goSearch(filters);
              }}>
                <label><span><MapPin size={16} /> Location</span>
                  <input name="pincode" placeholder="Enter PIN code" inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} title="Enter a valid six-digit PIN code" />
                </label>
                <label><span><CookingPot size={16} /> Food preference</span>
                  <select name="veg">
                    <option value="any">Any food</option>
                    <option value="veg">Vegetarian</option>
                    <option value="nonveg">Non-vegetarian</option>
                  </select>
                </label>
                <label><span>Meal</span>
                  <select name="meal">
                    <option value="any">Any meal</option>
                    <option value="lunch">Lunch</option>
                    <option value="dinner">Dinner</option>
                  </select>
                </label>
                <button className="market-button market-primary">Find a cook <ArrowRight size={18} /></button>
              </form>
              {!onOpenCook && <small>Sign in to see matching cooks and prices.</small>}
              <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "0.5rem 1.5rem", marginTop: "1rem" }}>
                <button type="button" className="market-button market-primary" aria-expanded={showTrial}
                  aria-controls="trial-info" onClick={() => setShowTrial(open => !open)}>
                  Book a Trial <CookingPot size={18} aria-hidden="true" />
                </button>
                <button className="finder-join" style={{ marginTop: 0 }} onClick={goCook}><ChefHat size={21} /> Register as a cook <ArrowRight size={16} /></button>
              </div>
              <div id="trial-info" hidden={!showTrial} style={{ marginTop: "1rem", padding: "1rem", background: "white", borderRadius: "1rem" }}>
                <strong>Try a meal from a local cook’s kitchen.</strong>
                <p style={{ margin: "0.6rem 0 1rem", fontSize: "1rem" }}>
                  Select “Book a paid trial” on a cook’s profile to request one meal. Agree on the price and pickup time or ask if the cook offers delivery. Pay the cook directly when you receive your meal.
                </p>
                <button type="submit" form="home-cook-search" className="market-button market-secondary">
                  {onOpenCook ? "Choose a cook" : "Sign in to choose a cook"} <ArrowRight size={16} />
                </button>
              </div>
            </div>
            <img src="/food/home-cook.webp" alt="Home cook holding a thali of dal, rice, sabzi and roti" width="850" height="850" fetchPriority="high" />
          </div>
        </section>
      ) : (
      <section className="market-hero" aria-labelledby="market-hero-title">
        <div className="market-wrap market-hero-inner">
          <h1 id="market-hero-title">Home-cooked food.<br /><span>Closer to home.</span></h1>
          <div className="market-hero-panel market-hero-find">
            <p>{isCook ? "See who wants meals from your kitchen and reply to their requests." : "Find a home cook nearby and arrange regular meals that fit your day."}</p>
            <button className="market-button market-primary" onClick={isCook ? goRequests : goDiscover}>{isCook ? "View requests" : "Find a cook"} <ArrowRight size={18} aria-hidden="true" /></button>
          </div>
          <figure className="market-hero-photo">
            <img src="/food/home-cook.webp" alt="A smiling home cook holding a thali with dal, rice, sabzi and roti" width="850" height="850" fetchPriority="high" />
          </figure>
          <div className="market-hero-panel market-hero-cook">
            <p>{isCook ? "Update your menu, prices and available portions." : "Already cooking at home? Share extra portions with your neighbours."}</p>
            <button className="market-button market-secondary" onClick={goCook}>{isCook ? "Manage my listing" : "I’m a home cook"} <ArrowRight size={18} aria-hidden="true" /></button>
          </div>
        </div>
      </section>
      )}

      <section className="market-wrap market-section market-how" id="how-it-works" aria-labelledby="market-how" data-market-reveal>
        <div>
          <SectionTitle id="market-how" title="How it works" />
          <IconCards items={steps} />
        </div>
        <img
          className="market-how-photo"
          src="/food/how-it-works.jpg"
          alt="Indian thali with flatbread, rice, and vegetable curries on a steel plate"
          width="625"
          height="350"
          loading="lazy"
          decoding="async"
        />
      </section>

      <section className="market-wrap market-section" aria-labelledby="market-cooks" data-market-reveal>
        {isCook ? (
          <>
            <SectionTitle id="market-cooks" title="Customer requests">Customers who contacted you about meals.</SectionTitle>
            {customerRequests}
          </>
        ) : (
          <>
            <div className="market-heading-row">
              <SectionTitle id="market-cooks" title={onOpenCook ? "Featured home cooks" : "Find a cook near you"}>
                {onOpenCook ? "Get a feel for what’s cooking in your neighbourhood." : "Sign in to see local cooks, their menus and prices."}
              </SectionTitle>
              <button className="market-button market-secondary" onClick={goDiscover}>Find a cook</button>
            </div>
            {onOpenCook && <FeaturedCooks apiBase={apiBase} mapCook={mapCook} onOpenCook={onOpenCook} />}
          </>
        )}
      </section>

      <section className="market-band market-safety" aria-labelledby="market-safety" data-market-reveal>
        <div className="market-wrap market-section">
          <SectionTitle id="market-safety" title="Know who’s cooking">Take a moment to check the details before making an arrangement.</SectionTitle>
          <IconCards items={safety} />
        </div>
      </section>

      <section className="market-wrap market-section" aria-labelledby="market-earn" data-market-reveal hidden={isCook}>
        <div className="market-earn grid md:grid-cols-2">
          <img src="/food/curry.jpg" alt="A pan of freshly cooked curry with herbs" width="800" height="500" loading="lazy" />
          <div className="market-earn-copy">
            <ChefHat size={30} aria-hidden="true" />
            <h2 id="market-earn">Earn from your kitchen</h2>
            <p>Already cooking for your family? Share a few extra portions with neighbours. You choose what to cook, how much you can make, and what to charge.</p>
            <button className="market-button market-primary" onClick={goCook}>Become a cook</button>
          </div>
        </div>
      </section>

      <section className="market-band" aria-labelledby="market-stories" data-market-reveal>
        <div className="market-wrap market-section">
          <SectionTitle id="market-stories" title="What regular meals could look like">Illustrative stories from everyday situations.</SectionTitle>
          <div className="market-grid grid gap-4 md:grid-cols-3">
            {scenarios.map(([label, quote]) => (
              <figure className="market-info-card market-story" key={label}>
                <blockquote>{quote}</blockquote>
                <figcaption>{label}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section className="market-wrap market-section market-faq" id="faq" aria-labelledby="market-faq-title" data-market-reveal>
        <SectionTitle id="market-faq-title" title="Frequently asked questions" />
        {questions.map(([question, answer]) => (
          <details key={question}>
            <summary>{question}<Plus size={21} aria-hidden="true" /></summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
    </div>
  );
}

export function MarketplaceAbout({ onHow }) {
  return (
    <article className="market-wrap market-section market-about" aria-labelledby="market-about-title">
      <div className="market-about-intro">
        <div>
          <h1 id="market-about-title">Who We Are</h1>
          <p>Ghar Ka Khana connects people looking for regular home-cooked meals with home cooks in their neighbourhood.</p>
          <p>We want it to be easier to find a familiar meal when you’re living away from home or juggling a busy schedule. We also help people who already cook at home earn by offering a few extra portions.</p>
        </div>
        <img src="/food/home-cook.webp" alt="A home cook holding a thali with dal, rice, sabzi and roti"
          width="850" height="850" />
      </div>
      <div className="market-about-details grid gap-4 md:grid-cols-2">
        <section className="market-info-card">
          <h2>For people looking for meals</h2>
          <p>Browse nearby cooks, see what they make, and request to connect. You can agree with the cook on meals, price, timing, and pickup or delivery options.</p>
        </section>
        <section className="market-info-card">
          <h2>For home cooks</h2>
          <p>Share the food you already make with people nearby. You decide what to offer, how many portions you can make, and what to charge.</p>
        </section>
      </div>
      <button className="market-button market-secondary" onClick={onHow}>
        How it works <ArrowRight size={18} aria-hidden="true" />
      </button>
    </article>
  );
}

const missionGoals = [
  [CookingPot, "Connect people through food", "Help people looking for regular home-cooked meals find nearby cooks who can prepare and serve them. Give both sides a place to agree on meals, timing, and price.", 2, "Zero Hunger"],
  [BriefcaseBusiness, "Create earning opportunities", "Help home cooks earn from skills they already have. Cooks decide what to offer, how many portions they can prepare, and what to charge.", 8, "Decent Work and Economic Growth"],
  [Venus, "Empower women", "Women make up nearly half of India’s population. Our long-term ambition is to expand access to paid work for women across the country, with more control over their schedules and earnings.", 5, "Gender Equality"],
  [HeartPulse, "Teach nutrition and healthy living", "We want to make practical, evidence-based food education accessible across India. That includes balanced meals, safe food handling, and everyday habits that support good health.", 3, "Good Health and Well-Being"],
];

export function MarketplaceMission() {
  return (
    <article className="market-wrap market-section market-mission" aria-labelledby="market-mission-title">
      <div className="market-mission-intro">
        <h1 id="market-mission-title">Our Mission</h1>
        <p>Connect people who want home-cooked meals with the people who prepare them, create more ways for women to earn, and help communities across India eat well and live healthier lives.</p>
      </div>
      <div className="market-grid grid gap-4 md:grid-cols-2">
        {missionGoals.map(([Icon, title, description, goal, goalName]) => (
          <section className="market-info-card" key={goal}>
            <span className="market-icon"><Icon size={24} aria-hidden="true" /></span>
            <h2>{title}</h2>
            <p>{description}</p>
            <a href={`https://sdgs.un.org/goals/goal${goal}`}>UN Goal {goal} · {goalName}</a>
          </section>
        ))}
      </div>
      <section className="market-mission-resources" aria-labelledby="market-mission-resources">
        <h2 id="market-mission-resources">Nutrition resources</h2>
        <a href="https://www.nin.res.in/dietaryguidelines/pdfjs/locale/DGI_2024.pdf">Dietary Guidelines for Indians (ICMR–National Institute of Nutrition)</a>
      </section>
    </article>
  );
}

export function MarketplaceFooter({ onNavigate, onHow, onHelp }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: "Ghar Ka Khana", url: publicSite });
        return;
      }
      await navigator.clipboard.writeText(publicSite);
      setCopied(true);
    } catch (error) {
      if (error.name !== "AbortError") setCopied(false);
    }
  }

  return (
    <footer className="market-footer">
      <div className="market-wrap market-footer-grid grid gap-8 sm:grid-cols-3">
        <div>
          <MarketplaceBrand onClick={() => onNavigate("landing")} />
          <p>Home-cooked food, one neighbourhood at a time.</p>
        </div>
        <nav aria-label="Footer navigation">
          <h2>Explore</h2>
          <button onClick={() => onNavigate("about")}>Who We Are</button>
          <button onClick={() => onNavigate("mission")}>Our Mission</button>
          <button onClick={onHow}>How it works</button>
        </nav>
        <div>
          <h2>Help &amp; sharing</h2>
          <button className="market-footer-action" onClick={onHelp}><MessageCircle size={17} aria-hidden="true" /> Help and FAQs</button>
          <a className="market-footer-action" href="/privacy.html">Privacy Policy</a>
          <button className="market-footer-action" onClick={share}><Link2 size={17} aria-hidden="true" /> Share this site</button>
          {contactEmail && <a className="market-footer-action" href={`mailto:${contactEmail}`}><Mail size={17} aria-hidden="true" /> Contact support</a>}
          <a className="market-footer-action" href={`https://wa.me/?text=${encodeURIComponent(publicSite)}`}><MessageCircle size={17} aria-hidden="true" /> Share on WhatsApp</a>
          {copied && <p role="status">Link copied.</p>}
        </div>
      </div>
    </footer>
  );
}
