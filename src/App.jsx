import React, { useState, useMemo, useEffect } from "react";
import { supabase } from "./supabaseClient";

/* ---------------------------------------------------------
   GHAR KA KHANA — hyperlocal home-cooked food marketplace
   Design tokens (see inline <style> for the full system):
   bg #FBF6ED · ink #2B1B12 · rust #A63D2E · turmeric #D99B26
   curry #4B6350 · steel #7C8B93 · card #FFFDF8
   Display: Fraunces · Body: IBM Plex Sans · Data: IBM Plex Mono
   Signature element: the "Portion Meter" — a ring of small
   dots standing in for rotis/portions, used everywhere
   capacity is shown, because the whole product is about
   unlocking a few *extra portions* of home cooking.
--------------------------------------------------------- */

// Your backend, running locally (see the backend/README.md you set up).
// If it's not running, the site quietly falls back to demo data below.
// Uses VITE_API_BASE if set (on the live deployed site), otherwise
// falls back to your local backend for everyday development.
const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:4000";

// Stands in for "the logged-in customer" until real sign-in is built.
// Matches the id inserted by backend/sample-data.sql.
const DEMO_CUSTOMER_ID = "11111111-1111-1111-1111-111111111111";

// Turns a database row (from GET /api/cooks) into the shape the
// cards/profile UI already expects.
// Distance between two lat/lng points, in kilometres (Haversine formula).
function distanceKm(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function mapApiCook(row, i, myCoords) {
  const hues = [12, 42, 150, 350, 200];
  const km =
    myCoords &&
    distanceKm(myCoords.lat, myCoords.lng, row.profiles?.latitude, row.profiles?.longitude);
  return {
    id: row.id,
    name: row.profiles?.full_name || "Home Cook",
    initials: (row.profiles?.full_name || "HC")
      .split(" ")
      .map((w) => w[0])
      .slice(0, 2)
      .join("")
      .toUpperCase(),
    hue: hues[i % hues.length],
    distance: km != null ? `${km.toFixed(1)} km` : "distance unknown",
    distanceValue: km, // used for sorting; null sorts last
    rating: row.reviews?.length
      ? row.reviews.reduce((s, r) => s + (r.food || 0), 0) / row.reviews.length
      : null,
    reviews: row.reviews?.length || 0,
    served: row.reviews?.length || 0,
    capacityTotal: row.capacity_total ?? 0,
    capacityUsed: row.capacity_used ?? 0,
    veg: row.veg_type || "veg",
    cuisine: row.cuisine || "Home-style",
    meals: row.meals || [],
    price: row.price_per_month || 0,
    pickup: !!row.pickup_available,
    delivery: !!row.delivery_available,
    badges: [
      row.profiles?.phone_verified && "phone",
      row.profiles?.identity_verified && "identity",
      row.profiles?.address_verified && "address",
      row.hygiene_verified && "hygiene",
    ].filter(Boolean),
    bio: row.bio || "",
    ratingBreak: { food: 4.5, reliability: 4.5, timeliness: 4.5, hygiene: 4.5 },
  };
}

const COOKS = [
  {
    id: 1,
    name: "Sunita Devi",
    initials: "SD",
    hue: 12,
    distance: "0.6 km",
    rating: 4.8,
    reviews: 26,
    served: 32,
    capacityTotal: 4,
    capacityUsed: 2,
    veg: "veg",
    cuisine: "North Indian & Bihari",
    meals: ["lunch", "dinner"],
    price: 2500,
    pickup: true,
    delivery: false,
    badges: ["identity", "phone", "address"],
    bio: "I cook regular vegetarian North Indian and Bihari food at home — dal, sabzi, roti, rice, same as my own family eats. Currently free for 2 more people.",
    ratingBreak: { food: 4.9, reliability: 4.8, timeliness: 4.7, hygiene: 4.9 },
  },
  {
    id: 2,
    name: "Poonam Sharma",
    initials: "PS",
    hue: 42,
    distance: "1.2 km",
    rating: 4.7,
    reviews: 19,
    served: 21,
    capacityTotal: 5,
    capacityUsed: 2,
    veg: "veg",
    cuisine: "Punjabi home-style",
    meals: ["lunch"],
    price: 2200,
    pickup: true,
    delivery: true,
    badges: ["identity", "phone"],
    bio: "Simple ghar ka khana — light on oil, fresh roti every day. Lunch only for now, happy to pack for pickup or send it over.",
    ratingBreak: { food: 4.8, reliability: 4.6, timeliness: 4.7, hygiene: 4.8 },
  },
  {
    id: 3,
    name: "Radhika Kumari",
    initials: "RK",
    hue: 150,
    distance: "0.9 km",
    rating: 4.9,
    reviews: 41,
    served: 48,
    capacityTotal: 3,
    capacityUsed: 3,
    veg: "both",
    cuisine: "Bihari & Bengali",
    meals: ["lunch", "dinner"],
    price: 2800,
    pickup: false,
    delivery: true,
    badges: ["identity", "phone", "address", "hygiene"],
    bio: "Fish curry twice a week, otherwise full vegetarian thali. Fully booked right now — join the list and I'll message when a seat opens.",
    ratingBreak: { food: 5.0, reliability: 4.9, timeliness: 4.8, hygiene: 4.9 },
  },
  {
    id: 4,
    name: "Manju Singh",
    initials: "MS",
    hue: 350,
    distance: "1.8 km",
    rating: 4.6,
    reviews: 12,
    served: 14,
    capacityTotal: 4,
    capacityUsed: 1,
    veg: "veg",
    cuisine: "UP home-style",
    meals: ["dinner"],
    price: 2000,
    pickup: true,
    delivery: false,
    badges: ["phone"],
    bio: "New to this — cooking dinner for my own family of four and can easily stretch to a few more. New provider, still building reviews.",
    ratingBreak: { food: 4.7, reliability: 4.5, timeliness: 4.6, hygiene: 4.6 },
  },
];

const BADGE_LABEL = {
  identity: "Identity verified",
  phone: "Phone verified",
  address: "Address verified",
  hygiene: "Hygiene verified",
};

/* ---------- tiny signature component: Portion Meter ---------- */
function PortionMeter({ total, used, size = 18 }) {
  const free = total - used;
  return (
    <span className="pm-wrap" title={`${free} of ${total} portions free`}>
      {Array.from({ length: total }).map((_, i) => (
        <span
          key={i}
          className={"pm-dot" + (i < used ? " pm-used" : " pm-free")}
          style={{ width: size, height: size }}
        />
      ))}
    </span>
  );
}

function StarRow({ value }) {
  if (value == null) {
    return <span className="star-row muted">New — no reviews yet</span>;
  }
  return (
    <span className="star-row">
      ★ <b>{value.toFixed(1)}</b>
    </span>
  );
}

function Badges({ list }) {
  if (!list?.length) return null;
  return (
    <div className="badge-row">
      {list.map((b) => (
        <span className="badge-chip" key={b}>
          ✓ {BADGE_LABEL[b]}
        </span>
      ))}
    </div>
  );
}

/* ---------------------------- Landing ---------------------------- */
function FeaturedCooks({ onOpenCook }) {
  const [cooks, setCooks] = useState(null);
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    fetch(`${API_BASE}/api/cooks`)
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (Array.isArray(rows) && rows.length > 0) {
          setCooks(rows.slice(0, 3).map((r, i) => mapApiCook(r, i, null)));
          setStatus("live");
        } else {
          setStatus("empty");
        }
      })
      .catch(() => setStatus("empty"));
  }, []);

  if (status === "loading") return null;
  if (status === "empty") {
    return (
      <p className="muted" style={{ marginTop: 16 }}>
        No home cooks have joined yet — be the first from "I want to cook and earn" above.
      </p>
    );
  }

  return (
    <div className="featured-grid">
      {cooks.map((c) => (
        <button className="featured-card" key={c.id} onClick={() => onOpenCook(c)}>
          <span
            className="avatar avatar-lg"
            style={{ background: `hsl(${c.hue} 55% 88%)`, color: `hsl(${c.hue} 45% 30%)` }}
          >
            {c.initials}
          </span>
          <h3>{c.name}</h3>
          <StarRow value={c.rating} />
          <p className="muted small">{c.cuisine}</p>
          <PortionMeter total={c.capacityTotal} used={c.capacityUsed} size={14} />
          <span className="price" style={{ display: "block", marginTop: 8 }}>
            from ₹{c.price.toLocaleString("en-IN")}/mo
          </span>
        </button>
      ))}
    </div>
  );
}

function FAQItem({ q, a }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="faq-item">
      <button className="faq-q" onClick={() => setOpen(!open)}>
        {q}
        <span>{open ? "−" : "+"}</span>
      </button>
      {open && <p className="faq-a">{a}</p>}
    </div>
  );
}

function Landing({ goDiscover, goCook, onOpenCook }) {
  return (
    <div className="page">
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">near you, not near-ish</span>
          <h1>
            Ghar Se Door, <em>Ghar Jaisa Khana</em>
          </h1>
          <p className="lede">
            Connect with people in your neighbourhood who are already cooking
            at home — and have room to cook a little extra, for you.
          </p>
          <div className="hero-ctas">
            <button className="btn btn-rust" onClick={goDiscover}>
              Find someone who can cook
            </button>
            <button className="btn btn-ghost" onClick={goCook}>
              I want to cook and earn
            </button>
          </div>
          <p className="hero-note">
            Not a restaurant. Not a delivery app. Just a neighbour with a
            little extra on the stove.
          </p>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <div className="thali">
            <PortionMeter total={4} used={2} size={30} />
            <span className="thali-caption">2 of 4 portions free today</span>
          </div>
          <div className="steam s1" />
          <div className="steam s2" />
          <div className="steam s3" />
        </div>
      </section>

      <section className="categories">
        <h2>What are you looking for?</h2>
        <div className="category-grid">
          <button className="category-card" onClick={goDiscover}>
            
            Vegetarian
          </button>
          <button className="category-card" onClick={goDiscover}>
            
            Non-veg
          </button>
          <button className="category-card" onClick={goDiscover}>
            
            Lunch
          </button>
          <button className="category-card" onClick={goDiscover}>
            
            Dinner
          </button>
        </div>
      </section>

      <section className="how">
        <h2>Ghar Ka Khana in 3 simple steps</h2>
        <div className="how-grid">
          <div className="how-col">
            <span className="how-tag">for people who need food</span>
            <ol>
              <li>Share your locality</li>
              <li>See who's cooking nearby, and how many portions they have free</li>
              <li>Compare price, ratings and food style</li>
              <li>Request to connect and agree the details together</li>
              <li>Pay through the platform, month to month</li>
            </ol>
          </div>
          <div className="how-col">
            <span className="how-tag">for people who already cook</span>
            <ol>
              <li>Tell us what you already make, for your own family</li>
              <li>Say how many extra portions you can manage</li>
              <li>Get requests from people nearby</li>
              <li>Choose who you serve — decline anytime</li>
              <li>Earn from food you'd be cooking anyway</li>
            </ol>
          </div>
        </div>
      </section>

      <section className="featured">
        <h2>Meet the people behind the taste</h2>
        <p className="lede">Real home cooks, pulled straight from Discover.</p>
        <FeaturedCooks onOpenCook={onOpenCook} />
      </section>

      <section className="trust">
        <h2>Built on trust, not just a menu</h2>
        <div className="trust-grid">
          <div className="trust-card">
            <span className="trust-icon">✓</span>
            <h3>Verified people</h3>
            <p>Phone, identity and address checks — only real badges shown.</p>
          </div>
          <div className="trust-card">
            <span className="trust-icon">✓</span>
            <h3>Hyperlocal only</h3>
            <p>You see distance, not an exact address, until you both agree to connect.</p>
          </div>
          <div className="trust-card">
            <span className="trust-icon">⭐</span>
            <h3>Real reviews</h3>
            <p>Rated on food, reliability, timeliness and hygiene — not a single star.</p>
          </div>
        </div>
      </section>

      <section className="why">
        <h2>Why Ghar Ka Khana?</h2>
        <div className="why-grid">
          <div className="why-item">
            
            <div>
              <h4>Taste of home</h4>
              <p>Real food from a real kitchen nearby, not mass-produced meals.</p>
            </div>
          </div>
          <div className="why-item">
            
            <div>
              <h4>Affordable</h4>
              <p>Cooks price by the month, so it's cheaper than eating out daily.</p>
            </div>
          </div>
          <div className="why-item">
            
            <div>
              <h4>Supports local cooks</h4>
              <p>Every arrangement helps a nearby family earn from food they already make.</p>
            </div>
          </div>
          <div className="why-item">
            
            <div>
              <h4>Flexible, not locked in</h4>
              <p>Agree your own terms directly — pause or end an arrangement anytime.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="testimonials">
        <h2>What people say</h2>
        <p className="muted small" style={{ marginBottom: 16 }}>
          Illustrative quotes — replace with real reviews as they come in.
        </p>
        <div className="testimonial-grid">
          <div className="testimonial-card">
            <p>
              "Living in a hostel, I really missed ghar ka khana. I found an
              aunty nearby who cooks exactly like home."
            </p>
            <b>— Rahul, student</b>
          </div>
          <div className="testimonial-card">
            <p>
              "I don't have time to cook after work. A monthly arrangement
              with someone nearby made things so much easier."
            </p>
            <b>— Priya, working professional</b>
          </div>
          <div className="testimonial-card">
            <p>
              "I already cook for my family every day. Now a few extra
              portions bring in steady extra income."
            </p>
            <b>— Sunita, home cook</b>
          </div>
        </div>
      </section>

      <section className="about">
        <h2>About Ghar Ka Khana</h2>
        <p>
          Being away from home is exciting, but one thing most people miss
          is ghar ka khana. Students move for college, professionals move
          for work — and finding food that's affordable, healthy, and
          feels like home isn't easy. Meanwhile, thousands of home cooks
          make delicious food every day with no simple way to reach
          people nearby who'd love to pay for a few extra portions.
        </p>
        <p>
          <b>No matter where you are, home should never feel too far away.</b>
        </p>
        <div className="values-grid">
          <div className="value-card">
            
            <h4>Home</h4>
            <p>Food should bring comfort, not just calories.</p>
          </div>
          <div className="value-card">
            
            <h4>Community</h4>
            <p>Real neighbours, not an anonymous kitchen.</p>
          </div>
          <div className="value-card">
            
            <h4>Trust</h4>
            <p>Verification and honest reviews, always.</p>
          </div>
          <div className="value-card">
            
            <h4>Empowerment</h4>
            <p>Cooks set their own price, capacity and terms.</p>
          </div>
        </div>
      </section>

      <section className="faq">
        <h2>Frequently asked questions</h2>
        <FAQItem
          q="Is this a food delivery app?"
          a="No. There's no cart or per-dish ordering. You agree monthly (or however-often) arrangements directly with a home cook, including whether pickup or delivery works for you."
        />
        <FAQItem
          q="How does payment work?"
          a="Once you and a cook agree on the details in chat, you set up a service arrangement together and pay through the platform for that period."
        />
        <FAQItem
          q="Can I choose vegetarian or non-vegetarian?"
          a="Yes — Discover lets you filter by veg, non-veg, meal type, price and rating."
        />
        <FAQItem
          q="Can I become a home cook?"
          a="Yes. Sign up as a home cook, set your capacity, cuisine, meals and price on the Cook & earn page, and start receiving requests."
        />
      </section>
    </div>
  );
}

/* ---------------------------- Discover ---------------------------- */
function Discover({ onOpenCook, myCoords }) {
  const [veg, setVeg] = useState("any");
  const [meal, setMeal] = useState("any");
  const [sort, setSort] = useState("nearest");
  const [liveCooks, setLiveCooks] = useState(null); // null = haven't tried yet
  const [status, setStatus] = useState("loading"); // loading | live | demo

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/api/cooks`)
      .then((res) => {
        if (!res.ok) throw new Error("bad response");
        return res.json();
      })
      .then((rows) => {
        if (cancelled) return;
        if (Array.isArray(rows) && rows.length > 0) {
          setLiveCooks(rows.map((r, i) => mapApiCook(r, i, myCoords)));
          setStatus("live");
        } else {
          setStatus("demo"); // backend up, but no cooks saved yet
        }
      })
      .catch(() => {
        if (!cancelled) setStatus("demo"); // backend not running
      });
    return () => {
      cancelled = true;
    };
  }, [myCoords]);

  const sourceCooks = status === "live" && liveCooks ? liveCooks : COOKS;

  const list = useMemo(() => {
    let l = sourceCooks.filter((c) => {
      if (veg !== "any" && c.veg !== "both" && c.veg !== veg) return false;
      if (meal !== "any" && !c.meals.includes(meal)) return false;
      return true;
    });
    if (sort === "nearest") {
      l = [...l].sort((a, b) => {
        const av = a.distanceValue ?? Infinity;
        const bv = b.distanceValue ?? Infinity;
        return av - bv;
      });
    }
    if (sort === "rated") l = [...l].sort((a, b) => b.rating - a.rating);
    if (sort === "price") l = [...l].sort((a, b) => a.price - b.price);
    return l;
  }, [veg, meal, sort, sourceCooks]);

  return (
    <div className="page">
      <div className="discover-head">
        <h1>Home cooks near you</h1>
        <p className="lede">
          {myCoords ? "Sorted by your real location" : "Sonipat · showing 5 km radius"}
        </p>
      </div>

      {!myCoords && status === "live" && (
        <div className="data-banner">
          Turn on location in Edit profile to see real distances and sort by nearest.
        </div>
      )}
      {status !== "live" && (
        <div className="data-banner">
          {status === "loading"
            ? "Checking your backend…"
            : "Showing demo data — start your backend (npm start) and add sample-data.sql to see real listings here."}
        </div>
      )}

      <div className="filters">
        <div className="filter-group">
          <span>Food</span>
          <div className="pill-set">
            {["any", "veg", "nonveg"].map((v) => (
              <button
                key={v}
                className={"pill" + (veg === v ? " pill-active" : "")}
                onClick={() => setVeg(v)}
              >
                {v === "any" ? "Any" : v === "veg" ? "Veg" : "Non-veg"}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group">
          <span>Meal</span>
          <div className="pill-set">
            {["any", "lunch", "dinner"].map((v) => (
              <button
                key={v}
                className={"pill" + (meal === v ? " pill-active" : "")}
                onClick={() => setMeal(v)}
              >
                {v === "any" ? "Any" : v[0].toUpperCase() + v.slice(1)}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group">
          <span>Sort</span>
          <div className="pill-set">
            {[
              ["nearest", "Nearest"],
              ["rated", "Best rated"],
              ["price", "Lowest price"],
            ].map(([v, label]) => (
              <button
                key={v}
                className={"pill" + (sort === v ? " pill-active" : "")}
                onClick={() => setSort(v)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="cook-grid">
        {list.map((c) => {
          const free = c.capacityTotal - c.capacityUsed;
          return (
            <button className="cook-card" key={c.id} onClick={() => onOpenCook(c)}>
              <div className="cook-card-top">
                <span
                  className="avatar"
                  style={{ background: `hsl(${c.hue} 55% 88%)`, color: `hsl(${c.hue} 45% 30%)` }}
                >
                  {c.initials}
                </span>
                <div className="cook-card-id">
                  <h3>{c.name}</h3>
                  <span className="muted">{c.distance} away</span>
                </div>
              </div>
              <div className="cook-card-meta">
                <StarRow value={c.rating} />
                <span className="dot-sep">·</span>
                <span className="muted">{c.cuisine}</span>
              </div>
              <div className="cook-card-cap">
                <PortionMeter total={c.capacityTotal} used={c.capacityUsed} />
                <span className="muted">
                  {free > 0 ? `Can serve ${free} more` : "Fully booked"}
                </span>
              </div>
              <div className="cook-card-foot">
                <span className="meals">
                  {c.meals.includes("lunch") ? "Lunch " : ""}
                  {c.meals.includes("dinner") ? "Dinner" : ""}
                </span>
                <span className="price">from ₹{c.price.toLocaleString("en-IN")}/mo</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------- Profile ---------------------------- */
function Profile({ cook, onBack, onConnect }) {
  const free = cook.capacityTotal - cook.capacityUsed;
  return (
    <div className="page">
      <button className="back-link" onClick={onBack}>
        ← Back to nearby cooks
      </button>

      <div className="profile-head">
        <span
          className="avatar avatar-lg"
          style={{ background: `hsl(${cook.hue} 55% 88%)`, color: `hsl(${cook.hue} 45% 30%)` }}
        >
          {cook.initials}
        </span>
        <div>
          <h1>{cook.name}</h1>
          <span className="muted">{cook.distance} away · {cook.cuisine}</span>
          <Badges list={cook.badges} />
        </div>
      </div>

      <p className="bio">{cook.bio}</p>

      <div className="profile-grid">
        <div className="profile-block">
          <h4>Capacity today</h4>
          <PortionMeter total={cook.capacityTotal} used={cook.capacityUsed} size={22} />
          <p className="muted small">
            {free > 0 ? `${free} of ${cook.capacityTotal} portions free` : "Fully booked — you can still join the waitlist"}
          </p>
        </div>
        <div className="profile-block">
          <h4>Meals & pricing</h4>
          <p className="small">
            {cook.meals.includes("lunch") ? "Lunch  " : ""}
            {cook.meals.includes("dinner") ? "Dinner" : ""}
          </p>
          <p className="small">Starting from <b>₹{cook.price.toLocaleString("en-IN")}/month</b></p>
        </div>
        <div className="profile-block">
          <h4>Pickup & delivery</h4>
          <p className="small">{cook.pickup ? "✓ Pickup available" : "— No pickup"}</p>
          <p className="small">{cook.delivery ? "✓ Delivery available" : "— No delivery"}</p>
        </div>
      </div>

      <div className="rating-block">
        <div className="rating-headline">
          <StarRow value={cook.rating} />
          <span className="muted"> · {cook.reviews} reviews · {cook.served} people served</span>
        </div>
        <div className="rating-bars">
          {Object.entries(cook.ratingBreak).map(([k, v]) => (
            <div className="rating-bar-row" key={k}>
              <span className="rating-label">{k}</span>
              <div className="rating-bar">
                <div className="rating-bar-fill" style={{ width: `${(v / 5) * 100}%` }} />
              </div>
              <span className="rating-val">{v.toFixed(1)}</span>
            </div>
          ))}
        </div>
      </div>

      <button
        className="btn btn-rust btn-block"
        disabled={free <= 0}
        onClick={onConnect}
      >
        {free > 0 ? "Request to connect" : "Join waitlist"}
      </button>
    </div>
  );
}

/* ---------------------------- Connect flow ---------------------------- */
function Connect({ cook, customerId, onBack, onSent, onViewChat }) {
  const [meal, setMeal] = useState("dinner");
  const [people, setPeople] = useState(1);
  const [note, setNote] = useState(
    `I need vegetarian ${cook.meals[0]} for 1 person, most days of the week. My budget is around ₹${cook.price.toLocaleString("en-IN")}/month.`
  );
  const [sent, setSent] = useState(false);
  const [alreadyExisted, setAlreadyExisted] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const sendRequest = () => {
    setSending(true);
    setError("");
    fetch(`${API_BASE}/api/connections`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_id: customerId,
        cook_id: cook.id,
        meal,
        portions: people,
        message: note,
      }),
    })
      .then((res) => {
        if (!res.ok) throw new Error("offline");
        return res.json();
      })
      .then((row) => {
        setSending(false);
        setSent(true);
        setAlreadyExisted(!!row.already_existed);
        onSent(row.id);
      })
      .catch(() => {
        setSending(false);
        setError(
          "Couldn't reach your backend — make sure it's running (npm start) and try again."
        );
      });
  };

  if (sent) {
    return (
      <div className="page center-page">
        <div className="sent-card">
          <span className="sent-check">✓</span>
          <h2>
            {alreadyExisted
              ? `You already reached out to ${cook.name}`
              : `Request sent to ${cook.name}`}
          </h2>
          <p className="muted">
            {alreadyExisted
              ? "You already have an open conversation with her — no need to send another. Pick up where you left off."
              : "She'll get back to you here once she's had a look. You can chat to work out timing, price and pickup before anything is agreed."}
          </p>
          <button className="btn btn-rust" onClick={onViewChat}>
            View this conversation
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <button className="back-link" onClick={onBack}>
        ← Back to profile
      </button>
      <h1>Request to connect with {cook.name}</h1>
      <p className="lede">
        Tell her roughly what you need — you'll agree on the exact details
        together once she responds.
      </p>

      <div className="form-block">
        <label>Which meal?</label>
        <div className="pill-set">
          {cook.meals.map((m) => (
            <button
              key={m}
              className={"pill" + (meal === m ? " pill-active" : "")}
              onClick={() => setMeal(m)}
            >
              {m === "lunch" ? "Lunch" : "Dinner"}
            </button>
          ))}
        </div>
      </div>

      <div className="form-block">
        <label>Portions needed</label>
        <div className="pill-set">
          {[1, 2, 3].map((n) => (
            <button
              key={n}
              className={"pill" + (people === n ? " pill-active" : "")}
              onClick={() => setPeople(n)}
            >
              {n} {n === 1 ? "person" : "people"}
            </button>
          ))}
        </div>
      </div>

      <div className="form-block">
        <label>Message</label>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} />
      </div>

      <button className="btn btn-rust btn-block" onClick={sendRequest} disabled={sending}>
        {sending ? "Sending…" : "Send request"}
      </button>
      {error && <p className="auth-error" style={{ marginTop: 10 }}>{error}</p>}
    </div>
  );
}

/* ---------------------------- Real chat + arrangement ---------------------------- */
function Chat({ requestId, viewerId, onHome }) {
  const [request, setRequest] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [arrangement, setArrangement] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showArrangeForm, setShowArrangeForm] = useState(false);

  // Simple arrangement-creation form state.
  const [meals, setMeals] = useState(["dinner"]);
  const [diet, setDiet] = useState("Vegetarian");
  const [startDate, setStartDate] = useState("");
  const [amount, setAmount] = useState(0);
  const [handover, setHandover] = useState("pickup");

  const loadAll = () => {
    fetch(`${API_BASE}/api/connections/${requestId}`)
      .then((r) => r.json())
      .then((r) => {
        setRequest(r);
        setAmount((a) => a || r.cook_profiles?.price_per_month || 0);
      })
      .catch(() => {});
    fetch(`${API_BASE}/api/connections/${requestId}/messages`)
      .then((r) => r.json())
      .then(setMessages)
      .catch(() => {});
    fetch(`${API_BASE}/api/arrangements/by-request/${requestId}`)
      .then((r) => r.json())
      .then((a) => a && setArrangement(a))
      .catch(() => {});
  };

  useEffect(() => {
    loadAll();
    setLoading(false);
    const interval = setInterval(loadAll, 4000); // simple polling, no websockets yet
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId]);

  const send = () => {
    if (!draft.trim()) return;
    const body = draft;
    setDraft("");
    fetch(`${API_BASE}/api/connections/${requestId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sender_id: viewerId, body }),
    })
      .then(loadAll)
      .catch(() => {});
  };

  const respond = (status) => {
    fetch(`${API_BASE}/api/connections/${requestId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    })
      .then(loadAll)
      .catch(() => {});
  };

  const createArrangement = () => {
    fetch(`${API_BASE}/api/arrangements`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        request_id: requestId,
        customer_id: request.customer_id,
        cook_id: request.cook_id,
        meals,
        diet,
        start_date: startDate || null,
        monthly_amount: amount,
        handover,
      }),
    })
      .then((r) => r.json())
      .then((a) => {
        setArrangement(a);
        setShowArrangeForm(false);
      })
      .catch(() => {});
  };

  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState("");

  const loadRazorpayScript = () =>
    new Promise((resolve) => {
      if (window.Razorpay) return resolve(true);
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });

  const pay = async () => {
    setPaying(true);
    setPayError("");
    const ok = await loadRazorpayScript();
    if (!ok) {
      setPayError("Couldn't load the payment window — check your internet connection.");
      setPaying(false);
      return;
    }

    let order;
    try {
      const res = await fetch(`${API_BASE}/api/payments/create-order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Could not start payment");
      order = await res.json();
    } catch (err) {
      setPayError(err.message || "Could not start payment — is your backend running?");
      setPaying(false);
      return;
    }

    const period = new Date().toLocaleString("en-IN", { month: "long", year: "numeric" });

    const rzp = new window.Razorpay({
      key: order.key_id,
      order_id: order.order_id,
      amount: order.amount,
      currency: "INR",
      name: "Ghar Ka Khana",
      description: `${period} — ${arrangement.diet || ""}`,
      handler: async (response) => {
        try {
          const verifyRes = await fetch(`${API_BASE}/api/payments/verify`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...response,
              arrangement_id: arrangement.id,
              amount,
              period,
            }),
          });
          if (!verifyRes.ok) throw new Error("Payment could not be verified");
          loadAll();
        } catch (err) {
          setPayError(err.message || "Payment succeeded but couldn't be recorded — contact support.");
        }
        setPaying(false);
      },
      modal: { ondismiss: () => setPaying(false) },
      theme: { color: "#A63D2E" },
    });
    rzp.on("payment.failed", () => {
      setPayError("Payment failed or was cancelled.");
      setPaying(false);
    });
    rzp.open();
  };

  if (loading || !request) {
    return (
      <div className="page center-page">
        <p className="muted">Loading conversation…</p>
      </div>
    );
  }

  const isCustomer = viewerId === request.customer_id;
  const otherName = isCustomer
    ? request.cook_profiles?.profiles?.full_name
    : request.customer?.full_name;

  return (
    <div className="page">
      <button className="back-link" onClick={onHome}>
        ← Back to home
      </button>
      <h1>Your conversation with {otherName || "them"}</h1>
      <p className="muted small" style={{ marginBottom: 20 }}>
        Status: <b>{request.status}</b>
        {request.status === "pending" && !isCustomer && " — you haven't responded yet"}
      </p>

      {!isCustomer && request.status === "pending" && (
        <div className="pill-set" style={{ marginBottom: 20 }}>
          <button className="btn-sm btn-ghost" onClick={() => respond("declined")}>
            Decline
          </button>
          <button className="btn-sm btn-rust" onClick={() => respond("accepted")}>
            Accept
          </button>
        </div>
      )}

      <div className="chat-mock">
        {messages.length === 0 && (
          <p className="muted small">
            No messages yet — say hello and work out the details together.
          </p>
        )}
        {messages.map((m) => (
          <div
            className={"chat-bubble " + (m.sender_id === viewerId ? "me" : "them")}
            key={m.id}
          >
            {m.body}
          </div>
        ))}
      </div>

      <div className="form-block" style={{ display: "flex", gap: 8 }}>
        <input
          className="text-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          placeholder="Type a message…"
        />
        <button className="btn btn-rust" onClick={send}>
          Send
        </button>
      </div>

      {request.status === "accepted" && !arrangement && !showArrangeForm && (
        <button
          className="btn btn-ghost btn-block"
          style={{ marginTop: 20 }}
          onClick={() => setShowArrangeForm(true)}
        >
          Set up the service arrangement
        </button>
      )}

      {showArrangeForm && (
        <div className="cook-onboard-card" style={{ marginTop: 20 }}>
          <h3>Agree the details</h3>
          <div className="form-block">
            <label>Meals</label>
            <div className="pill-set">
              {["lunch", "dinner"].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={"pill" + (meals.includes(m) ? " pill-active" : "")}
                  onClick={() =>
                    setMeals((prev) =>
                      prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]
                    )
                  }
                >
                  {m === "lunch" ? "Lunch" : "Dinner"}
                </button>
              ))}
            </div>
          </div>
          <div className="form-block">
            <label>Diet</label>
            <input className="text-input" value={diet} onChange={(e) => setDiet(e.target.value)} />
          </div>
          <div className="form-block">
            <label>Start date</label>
            <input
              className="text-input"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="form-block">
            <label>Monthly amount (₹)</label>
            <input
              className="text-input"
              type="number"
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
            />
          </div>
          <div className="form-block">
            <label>Handover</label>
            <div className="pill-set">
              <button
                type="button"
                className={"pill" + (handover === "pickup" ? " pill-active" : "")}
                onClick={() => setHandover("pickup")}
              >
                Pickup
              </button>
              <button
                type="button"
                className={"pill" + (handover === "delivery" ? " pill-active" : "")}
                onClick={() => setHandover("delivery")}
              >
                Delivery
              </button>
            </div>
          </div>
          <button className="btn btn-rust btn-block" onClick={createArrangement}>
            Confirm arrangement
          </button>
        </div>
      )}

      {arrangement && (
        <div className="arrangement-card" style={{ marginTop: 20 }}>
          <div className="arrangement-status">{arrangement.status?.toUpperCase()}</div>
          <h3>Service arrangement</h3>
          <div className="arr-row"><span>Meals</span><b>{(arrangement.meals || []).join(", ")}</b></div>
          <div className="arr-row"><span>Diet</span><b>{arrangement.diet}</b></div>
          <div className="arr-row"><span>Start date</span><b>{arrangement.start_date || "—"}</b></div>
          <div className="arr-row"><span>Monthly amount</span><b>₹{Number(arrangement.monthly_amount).toLocaleString("en-IN")}</b></div>
          <div className="arr-row"><span>Handover</span><b>{arrangement.handover}</b></div>

          {arrangement.payments?.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <h4 style={{ marginBottom: 8 }}>Payment history</h4>
              {arrangement.payments.map((p) => (
                <div className="arr-row" key={p.id}>
                  <span>{p.period}</span>
                  <b>₹{Number(p.amount).toLocaleString("en-IN")} · {p.status}</b>
                </div>
              ))}
            </div>
          )}

          {isCustomer && (
            <>
              <button
                className="btn btn-rust btn-block"
                style={{ marginTop: 16 }}
                onClick={pay}
                disabled={paying}
              >
                {paying ? "Opening payment window…" : `Pay ₹${Number(arrangement.monthly_amount).toLocaleString("en-IN")}`}
              </button>
              {payError && <p className="auth-error" style={{ marginTop: 10 }}>{payError}</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------------------- My requests (customer) ---------------------------- */
function MyRequests({ customerId, onOpenChat }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${API_BASE}/api/connections/customer/${customerId}`)
      .then((r) => r.json())
      .then((rows) => {
        setRequests(Array.isArray(rows) ? rows : []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [customerId]);

  return (
    <div className="page">
      <h1>Your requests</h1>
      {loading && <p className="muted">Loading…</p>}
      {!loading && requests.length === 0 && (
        <p className="muted">
          You haven't reached out to anyone yet — try Discover to find a home cook nearby.
        </p>
      )}
      <div className="requests-card" style={{ marginTop: 16 }}>
        {requests.map((r) => (
          <div className="req-row" key={r.id}>
            <span
              className="avatar"
              style={{ background: "hsl(30 55% 88%)", color: "hsl(30 45% 30%)" }}
            >
              {(r.cook_profiles?.profiles?.full_name || "??").slice(0, 2).toUpperCase()}
            </span>
            <div className="req-info">
              <b>{r.cook_profiles?.profiles?.full_name || "A home cook"}</b>
              <span className="muted small">
                {r.meal} · {r.portions} {r.portions === 1 ? "person" : "people"} · {r.status}
              </span>
            </div>
            <button className="btn-sm btn-rust" onClick={() => onOpenChat(r.id)}>
              Open
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------- Cook onboarding / dashboard ---------------------------- */
function CookSide({ session, onBack, onNeedLogin, onOpenChat }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [isCook, setIsCook] = useState(true);
  const [requests, setRequests] = useState([]);

  const [live, setLive] = useState(true);
  const [capacityTotal, setCapacityTotal] = useState(4);
  const [capacityUsed, setCapacityUsed] = useState(0);
  const [cuisine, setCuisine] = useState("");
  const [bio, setBio] = useState("");
  const [vegType, setVegType] = useState("veg");
  const [meals, setMeals] = useState([]);
  const [price, setPrice] = useState(2000);
  const [pickup, setPickup] = useState(true);
  const [delivery, setDelivery] = useState(false);

  // Payout / KYC details — private, stored in a separate locked-down
  // table so it never gets exposed alongside public Discover data.
  const [legalName, setLegalName] = useState("");
  const [aadhaar, setAadhaar] = useState("");
  const [bankHolder, setBankHolder] = useState("");
  const [bankAccount, setBankAccount] = useState("");
  const [bankIfsc, setBankIfsc] = useState("");
  const [payoutSaving, setPayoutSaving] = useState(false);
  const [payoutSaved, setPayoutSaved] = useState(false);

  const userId = session?.user?.id;

  useEffect(() => {
    if (!userId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .maybeSingle();
      if (cancelled) return;

      if (profile?.role !== "cook") {
        setIsCook(false);
        setLoading(false);
        return;
      }

      const { data: cp } = await supabase
        .from("cook_profiles")
        .select("*")
        .eq("id", userId)
        .maybeSingle();
      if (!cancelled && cp) {
        setLive(!!cp.accepting_customers);
        setCapacityTotal(cp.capacity_total ?? 4);
        setCapacityUsed(cp.capacity_used ?? 0);
        setCuisine(cp.cuisine || "");
        setBio(cp.bio || "");
        setVegType(cp.veg_type || "veg");
        setMeals(cp.meals || []);
        setPrice(cp.price_per_month || 2000);
        setPickup(!!cp.pickup_available);
        setDelivery(!!cp.delivery_available);
      }
      setLoading(false);

      // Payout/KYC details — separate private table.
      const { data: payout } = await supabase
        .from("cook_payout_details")
        .select("*")
        .eq("cook_id", userId)
        .maybeSingle();
      if (!cancelled && payout) {
        setLegalName(payout.full_legal_name || "");
        setAadhaar(payout.aadhaar_number || "");
        setBankHolder(payout.bank_account_holder || "");
        setBankAccount(payout.bank_account_number || "");
        setBankIfsc(payout.bank_ifsc || "");
      }

      // Real incoming requests, via the backend.
      fetch(`${API_BASE}/api/connections/cook/${userId}`)
        .then((r) => (r.ok ? r.json() : []))
        .then((rows) => !cancelled && setRequests(rows))
        .catch(() => {});
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const toggleMeal = (m) => {
    setMeals((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  };

  const savePayoutDetails = async () => {
    setPayoutSaving(true);
    setPayoutSaved(false);
    await supabase.from("cook_payout_details").upsert({
      cook_id: userId,
      full_legal_name: legalName,
      aadhaar_number: aadhaar,
      bank_account_holder: bankHolder,
      bank_account_number: bankAccount,
      bank_ifsc: bankIfsc,
      updated_at: new Date().toISOString(),
    });
    setPayoutSaving(false);
    setPayoutSaved(true);
    setTimeout(() => setPayoutSaved(false), 2500);
  };

  const save = async () => {
    setSaving(true);
    setSaved(false);
    await supabase
      .from("cook_profiles")
      .update({
        accepting_customers: live,
        capacity_total: capacityTotal,
        capacity_used: capacityUsed,
        cuisine,
        bio,
        veg_type: vegType,
        meals,
        price_per_month: price,
        pickup_available: pickup,
        delivery_available: delivery,
      })
      .eq("id", userId);
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const respond = async (requestId, status) => {
    await fetch(`${API_BASE}/api/connections/${requestId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }).catch(() => {});
    // Declined requests disappear; accepted ones stay so you can still chat.
    setRequests((prev) =>
      status === "declined"
        ? prev.filter((r) => r.id !== requestId)
        : prev.map((r) => (r.id === requestId ? { ...r, status } : r))
    );
  };

  if (!session) {
    return (
      <div className="page center-page">
        <div className="sent-card">
          <h2>Log in to manage your cooking</h2>
          <p className="muted">Create a home-cook account to set your capacity and see requests.</p>
          <button className="btn btn-rust" onClick={onNeedLogin}>
            Log in / Sign up
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="page center-page">
        <p className="muted">Loading your cook profile…</p>
      </div>
    );
  }

  if (!isCook) {
    return (
      <div className="page center-page">
        <div className="sent-card">
          <h2>This account is set up as a customer</h2>
          <p className="muted">
            You signed up looking for food, not cooking it. Create a separate cook account to use
            this page.
          </p>
          <button className="btn btn-ghost" onClick={onBack}>
            ← Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <button className="back-link" onClick={onBack}>
        ← Back
      </button>
      <h1>Cook a little extra. Earn a little extra.</h1>
      <p className="lede">
        You're already making dinner for your family. This is about the
        portions left in the pot.
      </p>

      <div className="cook-onboard-card">
        <div className="live-row">
          <div>
            <h3>Accepting new customers</h3>
            <p className="muted small">Turn this off anytime — no explanation needed.</p>
          </div>
          <button
            className={"toggle" + (live ? " toggle-on" : "")}
            onClick={() => setLive(!live)}
            aria-pressed={live}
          >
            <span className="toggle-dot" />
          </button>
        </div>

        <div className="capacity-editor">
          <h3>How many extra portions can you cook?</h3>
          <div className="capacity-row">
            <PortionMeter total={capacityTotal} used={capacityUsed} size={26} />
            <span className="capacity-num">{capacityTotal - capacityUsed} free</span>
          </div>
          <input
            type="range"
            min={0}
            max={10}
            value={capacityTotal}
            onChange={(e) => setCapacityTotal(Number(e.target.value))}
          />
          <p className="muted small">Total portions you can serve (drag to set).</p>
        </div>

        <div className="form-block">
          <label>Currently taken (of your total)</label>
          <input
            type="range"
            min={0}
            max={capacityTotal}
            value={capacityUsed}
            onChange={(e) => setCapacityUsed(Number(e.target.value))}
          />
        </div>

        <div className="form-block">
          <label>Cuisine / cooking style</label>
          <input
            className="text-input"
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            placeholder="e.g. North Indian & Bihari"
          />
        </div>

        <div className="form-block">
          <label>Short introduction</label>
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={3} />
        </div>

        <div className="form-block">
          <label>Food type</label>
          <div className="pill-set">
            {["veg", "nonveg", "both"].map((v) => (
              <button
                key={v}
                type="button"
                className={"pill" + (vegType === v ? " pill-active" : "")}
                onClick={() => setVegType(v)}
              >
                {v === "veg" ? "Veg" : v === "nonveg" ? "Non-veg" : "Both"}
              </button>
            ))}
          </div>
        </div>

        <div className="form-block">
          <label>Meals you offer</label>
          <div className="pill-set">
            {["lunch", "dinner"].map((m) => (
              <button
                key={m}
                type="button"
                className={"pill" + (meals.includes(m) ? " pill-active" : "")}
                onClick={() => toggleMeal(m)}
              >
                {m === "lunch" ? "Lunch" : "Dinner"}
              </button>
            ))}
          </div>
        </div>

        <div className="form-block">
          <label>Price per month (₹)</label>
          <input
            className="text-input"
            type="number"
            value={price}
            onChange={(e) => setPrice(Number(e.target.value))}
          />
        </div>

        <div className="form-block">
          <label>Handover</label>
          <div className="pill-set">
            <button
              type="button"
              className={"pill" + (pickup ? " pill-active" : "")}
              onClick={() => setPickup(!pickup)}
            >
              Pickup available
            </button>
            <button
              type="button"
              className={"pill" + (delivery ? " pill-active" : "")}
              onClick={() => setDelivery(!delivery)}
            >
              Delivery available
            </button>
          </div>
        </div>

        <button className="btn btn-rust btn-block" onClick={save} disabled={saving}>
          {saving ? "Saving…" : saved ? "Saved ✓" : "Save changes"}
        </button>
      </div>

      <div className="cook-onboard-card payout-card">
        <h3>Payout &amp; identity details</h3>
        <p className="muted small" style={{ marginBottom: 16 }}>
          Private — only you can see this. Needed so we know who we're
          paying and can send your earnings to the right account.
        </p>

        <div className="form-block">
          <label>Full legal name</label>
          <input
            className="text-input"
            value={legalName}
            onChange={(e) => setLegalName(e.target.value)}
            placeholder="As it appears on your ID"
          />
        </div>
        <div className="form-block">
          <label>Aadhaar number</label>
          <input
            className="text-input"
            value={aadhaar}
            onChange={(e) => setAadhaar(e.target.value)}
            placeholder="12-digit Aadhaar number"
            maxLength={12}
            inputMode="numeric"
          />
        </div>
        <div className="form-block">
          <label>Bank account holder name</label>
          <input
            className="text-input"
            value={bankHolder}
            onChange={(e) => setBankHolder(e.target.value)}
            placeholder="As it appears on your bank account"
          />
        </div>
        <div className="form-block">
          <label>Bank account number</label>
          <input
            className="text-input"
            value={bankAccount}
            onChange={(e) => setBankAccount(e.target.value)}
            inputMode="numeric"
          />
        </div>
        <div className="form-block">
          <label>IFSC code</label>
          <input
            className="text-input"
            value={bankIfsc}
            onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
            placeholder="e.g. SBIN0001234"
            maxLength={11}
          />
        </div>

        <button
          className="btn btn-rust btn-block"
          onClick={savePayoutDetails}
          disabled={payoutSaving}
        >
          {payoutSaving ? "Saving…" : payoutSaved ? "Saved ✓" : "Save payout details"}
        </button>
      </div>

      <div className="requests-card">
        <h3>Connection requests</h3>
        {requests.length === 0 && (
          <p className="muted small" style={{ marginTop: 12 }}>
            No pending requests right now.
          </p>
        )}
        {requests.map((r) => (
          <div className="req-row" key={r.id}>
            <span
              className="avatar"
              style={{ background: "hsl(210 55% 88%)", color: "hsl(210 45% 30%)" }}
            >
              {(r.profiles?.full_name || "??").slice(0, 2).toUpperCase()}
            </span>
            <div className="req-info">
              <b>{r.profiles?.full_name || "Someone nearby"}</b>
              <span className="muted small">
                {r.meal} · {r.portions} {r.portions === 1 ? "person" : "people"}
                {r.status === "accepted" ? " · accepted" : ""}
                {r.message ? ` · "${r.message}"` : ""}
              </span>
            </div>
            <div className="req-actions">
              <button className="btn-sm btn-ghost" onClick={() => onOpenChat(r.id)}>
                Chat
              </button>
              {r.status === "pending" && (
                <>
                  <button className="btn-sm btn-ghost" onClick={() => respond(r.id, "declined")}>
                    Decline
                  </button>
                  <button className="btn-sm btn-rust" onClick={() => respond(r.id, "accepted")}>
                    Accept
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------- Auth ---------------------------- */

// After someone signs up, they have a Supabase Auth account but not yet
// a row in our own `profiles` table. This creates it the first time we
// see them signed in, using the name/role they entered at signup.
async function ensureProfile(user) {
  const { data: existing } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();
  if (existing) return;

  const fullName = user.user_metadata?.full_name || "New user";
  const role = user.user_metadata?.role === "cook" ? "cook" : "customer";

  await supabase.from("profiles").insert([{ id: user.id, role, full_name: fullName }]);

  if (role === "cook") {
    await supabase.from("cook_profiles").insert([
      {
        id: user.id,
        bio: "",
        cuisine: "",
        veg_type: "veg",
        meals: [],
        capacity_total: 0,
        capacity_used: 0,
        accepting_customers: false,
      },
    ]);
  }
}

function AuthPage({ onDone }) {
  const [mode, setMode] = useState("login"); // login | signup
  const [role, setRole] = useState("customer");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName, role } },
        });
        if (error) throw error;
        if (data.session) {
          await ensureProfile(data.user);
          onDone();
        } else {
          // Email confirmation is on for this project — they'll get a
          // link before they can log in.
          setCheckEmail(true);
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await ensureProfile(data.user);
        onDone();
      }
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  if (checkEmail) {
    return (
      <div className="page center-page">
        <div className="sent-card">
          <span className="sent-check">✓</span>
          <h2>Check your email</h2>
          <p className="muted">
            We've sent a confirmation link to {email}. Click it, then come back and log in.
          </p>
          <button className="btn btn-rust" onClick={() => setMode("login")}>
            Back to log in
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page center-page">
      <div className="auth-card">
        <div className="pill-set" style={{ marginBottom: 20 }}>
          <button
            className={"pill" + (mode === "login" ? " pill-active" : "")}
            onClick={() => setMode("login")}
            type="button"
          >
            Log in
          </button>
          <button
            className={"pill" + (mode === "signup" ? " pill-active" : "")}
            onClick={() => setMode("signup")}
            type="button"
          >
            Sign up
          </button>
        </div>

        <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>

        <form onSubmit={submit}>
          {mode === "signup" && (
            <>
              <div className="form-block">
                <label>I am...</label>
                <div className="pill-set">
                  <button
                    type="button"
                    className={"pill" + (role === "customer" ? " pill-active" : "")}
                    onClick={() => setRole("customer")}
                  >
                    Looking for food
                  </button>
                  <button
                    type="button"
                    className={"pill" + (role === "cook" ? " pill-active" : "")}
                    onClick={() => setRole("cook")}
                  >
                    A home cook
                  </button>
                </div>
              </div>
              <div className="form-block">
                <label>Full name</label>
                <input
                  className="text-input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
            </>
          )}
          <div className="form-block">
            <label>Email</label>
            <input
              className="text-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="form-block">
            <label>Password</label>
            <input
              className="text-input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
            />
          </div>
          {error && <p className="auth-error">{error}</p>}
          <button className="btn btn-rust btn-block" disabled={busy}>
            {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
          </button>
        </form>
      </div>
    </div>
  );
}

/* ---------------------------- Edit profile ---------------------------- */
function EditProfile({ session, onBack, onLocationSaved }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [locality, setLocality] = useState("");
  const [role, setRole] = useState("");
  const [coords, setCoords] = useState(null); // {lat, lng} once known
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");

  const userId = session?.user?.id;

  useEffect(() => {
    if (!userId) return;
    supabase
      .from("profiles")
      .select("full_name, phone, locality, role, latitude, longitude")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setFullName(data.full_name || "");
          setPhone(data.phone || "");
          setLocality(data.locality || "");
          setRole(data.role || "");
          if (data.latitude != null && data.longitude != null) {
            setCoords({ lat: data.latitude, lng: data.longitude });
          }
        }
        setLoading(false);
      });
  }, [userId]);

  const save = async () => {
    setSaving(true);
    setSaved(false);
    await supabase
      .from("profiles")
      .update({ full_name: fullName, phone, locality })
      .eq("id", userId);
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setLocationError("Your browser doesn't support location access.");
      return;
    }
    setLocating(true);
    setLocationError("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        await supabase.from("profiles").update({ latitude: lat, longitude: lng }).eq("id", userId);
        setCoords({ lat, lng });
        setLocating(false);
        onLocationSaved?.({ lat, lng });
      },
      (err) => {
        setLocating(false);
        setLocationError(
          err.code === err.PERMISSION_DENIED
            ? "Location access was blocked. You can allow it from your browser's site settings."
            : "Couldn't get your location — try again."
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  if (!session) {
    return (
      <div className="page center-page">
        <p className="muted">Log in to edit your profile.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="page center-page">
        <p className="muted">Loading your profile…</p>
      </div>
    );
  }

  return (
    <div className="page">
      <button className="back-link" onClick={onBack}>
        ← Back
      </button>
      <h1>Edit your profile</h1>
      <p className="lede">
        This is what {role === "cook" ? "customers" : "home cooks"} see about you.
      </p>

      <div className="cook-onboard-card" style={{ maxWidth: 480 }}>
        <div className="form-block">
          <label>Full name</label>
          <input
            className="text-input"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </div>
        <div className="form-block">
          <label>Phone number</label>
          <input
            className="text-input"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="e.g. 98765 43210"
          />
        </div>
        <div className="form-block">
          <label>Locality</label>
          <input
            className="text-input"
            value={locality}
            onChange={(e) => setLocality(e.target.value)}
            placeholder="e.g. Model Town, Sonipat"
          />
        </div>
        <div className="form-block">
          <label>Precise location</label>
          <p className="muted small" style={{ marginBottom: 8 }}>
            {coords
              ? `Saved — used to show real distances (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`
              : "Not set yet — needed to show real distances to nearby cooks."}
          </p>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={useMyLocation}
            disabled={locating}
          >
            {locating ? "Getting your location…" : coords ? "Update my location" : "Use my current location"}
          </button>
          {locationError && <p className="auth-error" style={{ marginTop: 10 }}>{locationError}</p>}
        </div>
        <div className="form-block">
          <label>Email</label>
          <input className="text-input" value={session.user.email} disabled />
          <p className="muted small" style={{ marginTop: 6 }}>
            Email can't be changed here.
          </p>
        </div>

        <button className="btn btn-rust btn-block" onClick={save} disabled={saving}>
          {saving ? "Saving…" : saved ? "Saved ✓" : "Save changes"}
        </button>
      </div>
    </div>
  );
}

/* ---------------------------- App shell ---------------------------- */
export default function App() {
  const [view, setView] = useState("landing");
  const [activeCook, setActiveCook] = useState(null);
  const [activeRequestId, setActiveRequestId] = useState(null);
  const [session, setSession] = useState(undefined); // undefined = still checking
  const [role, setRole] = useState(null); // "customer" | "cook" | null (guest)
  const [myCoords, setMyCoords] = useState(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user?.id) {
      setRole(null);
      setMyCoords(null);
      return;
    }
    supabase
      .from("profiles")
      .select("role, latitude, longitude")
      .eq("id", session.user.id)
      .maybeSingle()
      .then(({ data }) => {
        setRole(data?.role || null);
        if (data?.latitude != null && data?.longitude != null) {
          setMyCoords({ lat: data.latitude, lng: data.longitude });
        } else {
          setMyCoords(null);
        }
      });
  }, [session]);

  const customerId = session?.user?.id || DEMO_CUSTOMER_ID;

  // Guests (not logged in) see both — they haven't picked a side yet.
  // Once logged in, each account only sees the side that applies to them.
  const nav = [["landing", "Home"]];
  if (role !== "cook") nav.push(["discover", "Discover"]);
  if (role !== "customer") nav.push(["cook", "Cook & earn"]);
  if (session) nav.push(["myrequests", "My requests"]);
  if (session) nav.push(["editprofile", "Edit profile"]);

  return (
    <div className="app-root">
      <style>{CSS}</style>

      <header className="topbar">
        <button className="brand" onClick={() => setView("landing")}>
          <span className="brand-mark">
            <PortionMeter total={3} used={1} size={9} />
          </span>
          Ghar Ka Khana
        </button>
        <nav className="topnav">
          {nav.map(([v, label]) => (
            <button
              key={v}
              className={"navlink" + (view === v ? " navlink-active" : "")}
              onClick={() => setView(v)}
            >
              {label}
            </button>
          ))}
          {session === undefined ? null : session ? (
            <button
              className="navlink"
              onClick={() => {
                supabase.auth.signOut();
                setView("landing");
              }}
            >
              Log out
            </button>
          ) : (
            <button
              className={"navlink" + (view === "auth" ? " navlink-active" : "")}
              onClick={() => setView("auth")}
            >
              Log in
            </button>
          )}
        </nav>
      </header>

      <main>
        {view === "auth" && <AuthPage onDone={() => setView("landing")} />}
        {view === "landing" && (
          <Landing
            goDiscover={() => setView("discover")}
            goCook={() => setView("cook")}
            onOpenCook={(c) => {
              setActiveCook(c);
              setView("profile");
            }}
          />
        )}
        {view === "discover" && role === "cook" && (
          <div className="page center-page">
            <div className="sent-card">
              <h2>This page is for customers</h2>
              <p className="muted">
                You're logged in as a home cook — customers find you through your
                listing, not the other way around. Head to Cook & earn to manage
                your own profile.
              </p>
              <button className="btn btn-rust" onClick={() => setView("cook")}>
                Go to Cook & earn
              </button>
            </div>
          </div>
        )}
        {view === "discover" && role !== "cook" && (
          <Discover
            myCoords={myCoords}
            onOpenCook={(c) => {
              setActiveCook(c);
              setView("profile");
            }}
          />
        )}
        {view === "profile" && activeCook && (
          <Profile
            cook={activeCook}
            onBack={() => setView("discover")}
            onConnect={() => (session ? setView("connect") : setView("auth"))}
          />
        )}
        {view === "connect" && activeCook && (
          <Connect
            cook={activeCook}
            customerId={customerId}
            onBack={() => setView("profile")}
            onSent={(requestId) => setActiveRequestId(requestId)}
            onViewChat={() => setView("chat")}
          />
        )}
        {view === "myrequests" && session && (
          <MyRequests
            customerId={customerId}
            onOpenChat={(id) => {
              setActiveRequestId(id);
              setView("chat");
            }}
          />
        )}
        {view === "chat" && activeRequestId && (
          <Chat
            requestId={activeRequestId}
            viewerId={session?.user?.id || customerId}
            onHome={() => setView("landing")}
          />
        )}
        {view === "editprofile" && (
          <EditProfile
            session={session}
            onBack={() => setView("landing")}
            onLocationSaved={setMyCoords}
          />
        )}
        {view === "cook" && (
          <CookSide
            session={session}
            onBack={() => setView("landing")}
            onNeedLogin={() => setView("auth")}
            onOpenChat={(id) => {
              setActiveRequestId(id);
              setView("chat");
            }}
          />
        )}
      </main>

      <footer className="foot">
        <div className="foot-grid">
          <div className="foot-brand">
            <h3>Ghar Ka Khana</h3>
            <p className="muted small">
              Connecting you with the warmth and taste of homemade food,
              wherever you are.
            </p>
          </div>
          <div className="foot-col">
            <h4>Quick links</h4>
            <button className="foot-link" onClick={() => setView("landing")}>Home</button>
            <button className="foot-link" onClick={() => setView("discover")}>Discover</button>
            <button className="foot-link" onClick={() => setView("cook")}>Cook &amp; earn</button>
          </div>
          <div className="foot-col">
            <h4>Support</h4>
            <span className="foot-link muted">Help centre</span>
            <span className="foot-link muted">Terms &amp; conditions</span>
            <span className="foot-link muted">Privacy policy</span>
          </div>
        </div>
        <p className="muted small" style={{ marginTop: 24, textAlign: "center" }}>
          Ghar Ka Khana — a trusted network for home-cooked food, one neighbourhood at a time.
        </p>
      </footer>

      {session && (
        <nav className="mobile-nav">
          <button className={view === "landing" ? "active" : ""} onClick={() => setView("landing")}><span>Home</span></button>
          {role !== "cook" && (
            <button className={view === "discover" ? "active" : ""} onClick={() => setView("discover")}><span>Discover</span></button>
          )}
          {role === "cook" && (
            <button className={view === "cook" ? "active" : ""} onClick={() => setView("cook")}><span>Cook</span></button>
          )}
          <button className={view === "myrequests" ? "active" : ""} onClick={() => setView("myrequests")}><span>Requests</span></button>
          <button className={view === "editprofile" ? "active" : ""} onClick={() => setView("editprofile")}><span>Profile</span></button>
        </nav>
      )}
    </div>
  );
}

/* ---------------------------- styles ---------------------------- */
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@500&display=swap');

:root{
  --bg:#FBF6ED; --card:#FFFDF8; --ink:#2B1B12; --ink-soft:#6B584C;
  --rust:#A63D2E; --rust-dark:#832F23; --turmeric:#D99B26; --curry:#4B6350; --steel:#7C8B93;
  --line:#E7DCC8;
}
*{box-sizing:border-box}
.app-root{background:var(--bg); color:var(--ink); font-family:'IBM Plex Sans',sans-serif; min-height:100%; line-height:1.5;}
h1,h2,h3,h4{font-family:'Fraunces',serif; font-weight:600; margin:0 0 8px; letter-spacing:-0.01em;}
h1{font-size:clamp(28px,5vw,40px); line-height:1.08;}
h2{font-size:26px;}
h3{font-size:17px;}
h4{font-size:13px; text-transform:uppercase; letter-spacing:.06em; color:var(--ink-soft); font-family:'IBM Plex Mono',monospace; font-weight:500;}
p{margin:0 0 8px;}
em{font-style:italic; color:var(--rust);}
button{font-family:inherit; cursor:pointer;}
.muted{color:var(--ink-soft);}
.small{font-size:13px;}
.lede{color:var(--ink-soft); font-size:16px; max-width:52ch;}

.topbar{display:flex; align-items:center; justify-content:space-between; padding:16px 20px; border-bottom:1px solid var(--line); position:sticky; top:0; background:rgba(251,246,237,.92); backdrop-filter:blur(6px); z-index:10;}
.brand{display:flex; align-items:center; gap:8px; background:none; border:none; font-family:'Fraunces',serif; font-weight:700; font-size:18px; color:var(--ink);}
.brand-mark{display:inline-flex;}
.topnav{display:flex; gap:4px;}
.navlink{background:none; border:none; padding:8px 12px; border-radius:20px; font-size:14px; color:var(--ink-soft); font-weight:500;}
.navlink-active{background:var(--ink); color:var(--bg);}

.page{max-width:880px; margin:0 auto; padding:28px 20px 64px;}
.center-page{display:flex; align-items:center; justify-content:center; min-height:60vh;}

/* hero */
.hero{display:grid; grid-template-columns:1.2fr .8fr; gap:32px; align-items:center; padding:24px 0 48px;}
.eyebrow{font-family:'IBM Plex Mono',monospace; font-size:12px; letter-spacing:.08em; color:var(--rust); text-transform:uppercase;}
.hero-ctas{display:flex; gap:12px; flex-wrap:wrap; margin:18px 0 10px;}
.hero-note{font-size:13px; color:var(--ink-soft);}
.hero-visual{position:relative; display:flex; align-items:center; justify-content:center; height:220px;}
.thali{width:180px; height:180px; border-radius:50%; background:var(--card); border:3px solid var(--turmeric); display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; box-shadow:0 12px 30px -12px rgba(43,27,18,.25); position:relative; z-index:2;}
.thali-caption{font-family:'IBM Plex Mono',monospace; font-size:11px; color:var(--ink-soft); text-align:center; padding:0 20px;}
.steam{position:absolute; width:8px; height:60px; border-radius:6px; background:linear-gradient(to top, rgba(217,155,38,0), rgba(217,155,38,.35)); top:-30px; animation:rise 3.5s ease-in-out infinite;}
.s1{left:44%; animation-delay:0s;}
.s2{left:50%; animation-delay:1.1s;}
.s3{left:56%; animation-delay:2.1s;}
@keyframes rise{0%{transform:translateY(10px) scaleY(.7); opacity:0;}30%{opacity:.8;}100%{transform:translateY(-40px) scaleY(1.1); opacity:0;}}
@media (prefers-reduced-motion: reduce){.steam{animation:none; display:none;}}

.btn{border-radius:999px; padding:12px 22px; font-weight:600; font-size:15px; border:2px solid transparent; transition:transform .12s ease;}
.btn:active{transform:scale(.97);}
.btn-rust{background:var(--rust); color:#fff;}
.btn-rust:hover{background:var(--rust-dark);}
.btn-rust:disabled{background:var(--steel); cursor:not-allowed;}
.btn-ghost{background:transparent; border-color:var(--ink); color:var(--ink);}
.btn-block{width:100%; text-align:center; display:block;}
.btn-sm{border-radius:999px; padding:7px 14px; font-size:13px; font-weight:600; border:2px solid transparent;}

/* how it works */
.how{padding:36px 0; border-top:1px solid var(--line);}
.how-grid{display:grid; grid-template-columns:1fr 1fr; gap:28px; margin-top:16px;}
.how-tag{font-family:'IBM Plex Mono',monospace; font-size:11px; text-transform:uppercase; letter-spacing:.06em; color:var(--curry);}
.how-col ol{margin:10px 0 0; padding-left:20px;}
.how-col li{margin-bottom:8px; font-size:15px;}

.trust{padding:36px 0; border-top:1px solid var(--line);}
.trust-grid{display:grid; grid-template-columns:repeat(3,1fr); gap:16px; margin-top:16px;}
.trust-card{background:var(--card); border:1px solid var(--line); border-radius:16px; padding:18px;}
.trust-icon{font-size:20px;}

/* portion meter */
.pm-wrap{display:inline-flex; gap:4px; align-items:center;}
.pm-dot{border-radius:50%; display:inline-block; border:2px solid var(--turmeric);}
.pm-free{background:var(--turmeric);}
.pm-used{background:transparent; opacity:.35;}

.star-row{font-size:14px; color:var(--turmeric); font-weight:600;}
.star-row b{color:var(--ink);}

/* discover */
.discover-head{margin-bottom:8px;}
.data-banner{background:rgba(217,155,38,.12); border:1px solid var(--turmeric); color:var(--ink); font-size:13px; padding:10px 14px; border-radius:12px; margin-bottom:16px;}
.filters{display:flex; flex-wrap:wrap; gap:18px; padding:16px; background:var(--card); border:1px solid var(--line); border-radius:16px; margin:16px 0 24px;}
.filter-group{display:flex; flex-direction:column; gap:6px;}
.filter-group>span{font-family:'IBM Plex Mono',monospace; font-size:11px; text-transform:uppercase; color:var(--ink-soft);}
.pill-set{display:flex; gap:6px; flex-wrap:wrap;}
.pill{border-radius:999px; padding:6px 14px; font-size:13px; border:1.5px solid var(--line); background:var(--bg); color:var(--ink-soft); font-weight:500;}
.pill-active{background:var(--ink); border-color:var(--ink); color:var(--bg);}

.cook-grid{display:grid; grid-template-columns:repeat(2,1fr); gap:14px;}
.cook-card{text-align:left; background:var(--card); border:1px solid var(--line); border-radius:18px; padding:16px; display:flex; flex-direction:column; gap:10px;}
.cook-card:hover{border-color:var(--rust);}
.cook-card-top{display:flex; gap:10px; align-items:center;}
.avatar{width:44px; height:44px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-weight:700; font-family:'Fraunces',serif; flex-shrink:0;}
.avatar-lg{width:64px; height:64px; font-size:20px;}
.cook-card-id h3{margin-bottom:2px;}
.cook-card-meta{display:flex; align-items:center; gap:6px; font-size:13px;}
.dot-sep{color:var(--line);}
.cook-card-cap{display:flex; align-items:center; gap:10px; font-size:13px;}
.cook-card-foot{display:flex; justify-content:space-between; align-items:center; border-top:1px dashed var(--line); padding-top:10px; font-size:13px;}
.price{font-family:'IBM Plex Mono',monospace; font-weight:500; color:var(--rust);}

/* profile */
.back-link{background:none; border:none; color:var(--ink-soft); font-size:14px; padding:0; margin-bottom:18px; font-weight:500;}
.profile-head{display:flex; gap:16px; align-items:center; margin-bottom:14px;}
.badge-row{display:flex; flex-wrap:wrap; gap:6px; margin-top:8px;}
.badge-chip{font-family:'IBM Plex Mono',monospace; font-size:11px; background:rgba(75,99,80,.12); color:var(--curry); padding:3px 9px; border-radius:999px;}
.bio{font-size:15px; max-width:65ch; margin:12px 0 20px;}
.profile-grid{display:grid; grid-template-columns:repeat(3,1fr); gap:14px; margin-bottom:24px;}
.profile-block{background:var(--card); border:1px solid var(--line); border-radius:14px; padding:14px;}
.rating-block{background:var(--card); border:1px solid var(--line); border-radius:16px; padding:18px; margin-bottom:22px;}
.rating-headline{margin-bottom:12px; font-size:14px;}
.rating-bar-row{display:grid; grid-template-columns:90px 1fr 32px; align-items:center; gap:10px; margin-bottom:8px; font-size:13px;}
.rating-label{text-transform:capitalize; color:var(--ink-soft);}
.rating-bar{height:6px; background:var(--line); border-radius:4px; overflow:hidden;}
.rating-bar-fill{height:100%; background:var(--turmeric);}
.rating-val{font-family:'IBM Plex Mono',monospace; text-align:right;}

/* connect / form */
.form-block{margin-bottom:18px;}
.form-block>label{display:block; font-family:'IBM Plex Mono',monospace; font-size:12px; text-transform:uppercase; color:var(--ink-soft); margin-bottom:8px;}
.form-block textarea{width:100%; border:1.5px solid var(--line); border-radius:12px; padding:12px; font-family:inherit; font-size:14px; background:var(--card); resize:vertical;}
.sent-card{text-align:center; max-width:420px;}
.auth-card{background:var(--card); border:1px solid var(--line); border-radius:20px; padding:32px; max-width:420px; width:100%;}
.text-input{width:100%; border:1.5px solid var(--line); border-radius:12px; padding:11px 14px; font-family:inherit; font-size:14px; background:var(--bg);}
.text-input:disabled{color:var(--ink-soft); background:var(--line);}
.auth-error{color:var(--rust); font-size:13px; margin:-6px 0 14px;}
.sent-check{display:inline-flex; width:48px; height:48px; border-radius:50%; background:var(--curry); color:#fff; align-items:center; justify-content:center; font-size:22px; margin-bottom:14px;}

/* chat + arrangement */
.chat-mock{display:flex; flex-direction:column; gap:10px; margin-bottom:26px;}
.chat-bubble{max-width:75%; padding:12px 14px; border-radius:16px; font-size:14px;}
.chat-bubble.them{background:var(--card); border:1px solid var(--line); align-self:flex-start; border-bottom-left-radius:4px;}
.chat-bubble.me{background:var(--rust); color:#fff; align-self:flex-end; border-bottom-right-radius:4px;}
.arrangement-card{background:var(--card); border:1px solid var(--line); border-radius:16px; padding:20px;}
.arrangement-status{display:inline-block; font-family:'IBM Plex Mono',monospace; font-size:11px; background:rgba(75,99,80,.15); color:var(--curry); padding:3px 10px; border-radius:999px; margin-bottom:10px; letter-spacing:.05em;}
.arr-row{display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px dashed var(--line); font-size:14px;}
.arr-row:last-of-type{border-bottom:none;}
.arr-row span{color:var(--ink-soft);}

/* cook side */
.cook-onboard-card{background:var(--card); border:1px solid var(--line); border-radius:16px; padding:20px; margin:20px 0;}
.payout-card{border:1.5px dashed var(--steel); background:rgba(124,139,147,.06);}
.live-row{display:flex; justify-content:space-between; align-items:center; padding-bottom:18px; margin-bottom:18px; border-bottom:1px solid var(--line);}
.toggle{width:46px; height:26px; border-radius:999px; background:var(--line); border:none; position:relative; flex-shrink:0;}
.toggle-on{background:var(--curry);}
.toggle-dot{position:absolute; top:3px; left:3px; width:20px; height:20px; border-radius:50%; background:#fff; transition:left .15s ease;}
.toggle-on .toggle-dot{left:23px;}
.capacity-row{display:flex; align-items:center; gap:14px; margin:10px 0;}
.capacity-num{font-family:'IBM Plex Mono',monospace; font-size:18px; font-weight:500;}
.capacity-editor input[type=range]{width:100%; accent-color:var(--rust);}
.requests-card{background:var(--card); border:1px solid var(--line); border-radius:16px; padding:20px;}
.req-row{display:flex; align-items:center; gap:12px; margin-top:12px;}
.req-info{display:flex; flex-direction:column; flex:1;}
.req-actions{display:flex; gap:8px;}

.foot{padding:40px 20px 24px; color:var(--ink-soft); font-size:13px; border-top:1px solid var(--line);}
.foot-grid{max-width:880px; margin:0 auto; display:grid; grid-template-columns:1.4fr 1fr 1fr; gap:32px;}
.foot-brand h3{font-family:'Fraunces',serif; color:var(--ink); margin-bottom:8px;}
.foot-col h4{font-family:'IBM Plex Mono',monospace; font-size:11px; text-transform:uppercase; letter-spacing:.06em; color:var(--ink-soft); margin-bottom:10px;}
.foot-link{display:block; background:none; border:none; text-align:left; padding:4px 0; color:var(--ink); font-size:14px; cursor:pointer;}
.foot-link.muted{cursor:default; color:var(--ink-soft);}

/* categories */
.categories{padding:36px 0; border-top:1px solid var(--line);}
.category-grid{display:grid; grid-template-columns:repeat(4,1fr); gap:12px; margin-top:16px;}
.category-card{background:var(--card); border:1px solid var(--line); border-radius:16px; padding:20px 12px; text-align:center; font-weight:600; font-size:14px; display:flex; flex-direction:column; align-items:center; gap:8px;}
.category-card:hover{border-color:var(--rust);}
.category-icon{font-size:26px;}

/* featured cooks */
.featured{padding:36px 0; border-top:1px solid var(--line);}
.featured-grid{display:grid; grid-template-columns:repeat(3,1fr); gap:16px; margin-top:16px;}
.featured-card{background:var(--card); border:1px solid var(--line); border-radius:18px; padding:20px; text-align:left; display:flex; flex-direction:column; align-items:flex-start; gap:6px;}
.featured-card:hover{border-color:var(--rust);}

/* why choose us */
.why{padding:36px 0; border-top:1px solid var(--line);}
.why-grid{display:grid; grid-template-columns:1fr 1fr; gap:20px; margin-top:16px;}
.why-item{display:flex; gap:14px; align-items:flex-start;}
.why-icon{font-size:22px;}
.why-item h4{margin-bottom:4px; font-family:'Fraunces',serif; font-size:16px;}
.why-item p{font-size:14px; color:var(--ink-soft); margin:0;}

/* testimonials */
.testimonials{padding:36px 0; border-top:1px solid var(--line);}
.testimonial-grid{display:grid; grid-template-columns:repeat(3,1fr); gap:16px;}
.testimonial-card{background:var(--card); border:1px solid var(--line); border-radius:16px; padding:18px;}
.testimonial-card p{font-size:14px; font-style:italic; margin-bottom:10px;}
.testimonial-card b{font-size:13px; color:var(--ink-soft); font-weight:600;}

/* about + values */
.about{padding:36px 0; border-top:1px solid var(--line); max-width:720px;}
.about p{font-size:15px; margin-bottom:14px;}
.values-grid{display:grid; grid-template-columns:repeat(4,1fr); gap:14px; margin-top:20px;}
.value-card{background:var(--card); border:1px solid var(--line); border-radius:14px; padding:16px; text-align:center;}
.value-card span{font-size:22px;}
.value-card h4{font-family:'Fraunces',serif; font-size:14px; margin:8px 0 4px;}
.value-card p{font-size:12px; color:var(--ink-soft); margin:0;}

/* faq */
.faq{padding:36px 0 60px; border-top:1px solid var(--line); max-width:720px;}
.faq-item{border-bottom:1px solid var(--line); padding:14px 0;}
.faq-q{width:100%; display:flex; justify-content:space-between; align-items:center; background:none; border:none; font-family:'Fraunces',serif; font-size:16px; font-weight:600; text-align:left; padding:0;}
.faq-a{margin-top:10px; font-size:14px; color:var(--ink-soft);}

/* mobile bottom nav */
.mobile-nav{display:none;}
@media (max-width:720px){
  .mobile-nav{
    display:flex; position:fixed; bottom:0; left:0; right:0; background:var(--card);
    border-top:1px solid var(--line); padding:8px 4px calc(8px + env(safe-area-inset-bottom));
    justify-content:space-around; z-index:20;
  }
  .mobile-nav button{background:none; border:none; display:flex; flex-direction:column; align-items:center; gap:2px; font-size:18px; color:var(--ink-soft); padding:4px 8px;}
  .mobile-nav button span{font-size:10px; font-family:'IBM Plex Mono',monospace;}
  .mobile-nav button.active{color:var(--rust);}
  .page{padding-bottom:70px;}
  .foot-grid{grid-template-columns:1fr;}
  .category-grid{grid-template-columns:repeat(2,1fr);}
  .featured-grid{grid-template-columns:1fr;}
  .why-grid{grid-template-columns:1fr;}
  .testimonial-grid{grid-template-columns:1fr;}
  .values-grid{grid-template-columns:repeat(2,1fr);}
}

@media (max-width:720px){
  .hero{grid-template-columns:1fr; text-align:left;}
  .hero-visual{order:-1; height:180px;}
  .how-grid{grid-template-columns:1fr;}
  .trust-grid{grid-template-columns:1fr;}
  .cook-grid{grid-template-columns:1fr;}
  .profile-grid{grid-template-columns:1fr;}
  .profile-head{flex-direction:column; align-items:flex-start;}
}
`;
