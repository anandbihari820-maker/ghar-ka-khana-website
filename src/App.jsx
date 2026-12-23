import { useState, useMemo, useEffect } from "react";
import { isGoogleSignInEnabled, supabase, authenticatedFetch } from "./supabaseClient";
import CookPhotos from "./CookPhotos";
import ArrangementReview, { CookReviews } from "./ArrangementReview";
import { MarketplaceAbout, MarketplaceFooter, MarketplaceHeader, MarketplaceHome, MarketplaceMission } from "./Marketplace";
import districtsByState from "./india-districts.json";
import "./marketplace.css";

// Your backend, running locally (see the backend/README.md you set up).
// Uses VITE_API_BASE if set (on the live deployed site), otherwise
// falls back to your local backend for everyday development.
const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:4000";
const PINCODE_PATTERN = /^[1-9]\d{5}$/;
const INDIA_STATES = Object.keys(districtsByState);
const EMPTY_SEARCH_AREA = { state: "", district: "", pincode: "" };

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
    distance: km != null ? (km < 1 ? "under 1 km" : `about ${Math.round(km)} km`) : "distance unknown",
    distanceValue: km, // used for sorting; null sorts last
    area: [...new Set([
      row.profiles?.locality,
      row.profiles?.district,
      row.profiles?.state,
      row.profiles?.pincode,
    ].filter(Boolean))].join(", "),
    rating: row.reviews?.length
      ? row.reviews.reduce((s, r) => s + (r.food || 0), 0) / row.reviews.length
      : null,
    reviews: row.reviews?.length || 0,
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
  };
}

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

function StateDistrictFields({ idPrefix, state, district, onChange, profile = false, required = false, disabled = false }) {
  const districtOptions = Object.hasOwn(districtsByState, state) ? districtsByState[state] : [];
  return (
    <>
      <div className="form-block">
        <label htmlFor={`${idPrefix}-state`}>State</label>
        <select id={`${idPrefix}-state`} className="text-input" autoComplete={profile ? "address-level1" : undefined}
          value={state} required={required} disabled={disabled} onChange={(event) => onChange(event.target.value, "")}>
          <option value="">{profile ? "Select a state or union territory" : "All states and union territories"}</option>
          {state && !INDIA_STATES.includes(state) && <option value={state}>{state} (saved)</option>}
          {INDIA_STATES.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </div>
      <div className="form-block">
        <label htmlFor={`${idPrefix}-district`}>District</label>
        <select id={`${idPrefix}-district`} className="text-input" autoComplete={profile ? "address-level2" : undefined}
          value={district} required={required} disabled={disabled || !districtOptions.length} onChange={(event) => onChange(state, event.target.value)}>
          <option value="">{districtOptions.length
            ? (profile ? "Select a district" : "All districts")
            : "Choose a state to see districts"}</option>
          {district && !districtOptions.includes(district) && <option value={district}>{district} (saved)</option>}
          {districtOptions.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </div>
    </>
  );
}

/* ---------------------------- Discover ---------------------------- */
function Discover({ onOpenCook, myCoords, area, onAreaChange, filters }) {
  const { state, district, pincode } = area;
  const [veg, setVeg] = useState(filters?.veg ?? "any");
  const [meal, setMeal] = useState(filters?.meal ?? "any");
  const [sort, setSort] = useState("nearest");
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState(area);
  const [pincodeError, setPincodeError] = useState("");

  useEffect(() => setDraft({ state, district, pincode }), [state, district, pincode]);

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");

    async function loadCooks() {
      try {
        const url = new URL(`${API_BASE}/api/cooks`, window.location.origin);
        if (state) url.searchParams.set("state", state);
        if (district) url.searchParams.set("district", district);
        if (pincode) url.searchParams.set("pincode", pincode);
        const response = await authenticatedFetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error("Could not load cooks");
        const cooks = await response.json();
        if (!Array.isArray(cooks)) throw new Error("Unexpected cook data");
        if (controller.signal.aborted) return;
        setRows(cooks);
        setStatus("live");
      } catch {
        if (!controller.signal.aborted) setStatus("error");
      }
    }

    loadCooks();
    return () => controller.abort();
  }, [attempt, state, district, pincode]);

  function applyArea(nextArea) {
    setPincodeError("");
    setDraft(nextArea);
    if (nextArea.state === state && nextArea.district === district && nextArea.pincode === pincode) return;
    setStatus("loading");
    setRows([]);
    onAreaChange(nextArea);
  }

  function searchArea(event) {
    event.preventDefault();
    const postalCode = draft.pincode.trim();
    if (postalCode && !PINCODE_PATTERN.test(postalCode)) {
      setPincodeError("Enter a valid 6-digit PIN code.");
      return;
    }
    applyArea({ ...draft, pincode: postalCode });
  }

  const areaLabel = [district, state, pincode && `PIN code ${pincode}`].filter(Boolean).join(", ");

  const sourceCooks = useMemo(
    () => rows.map((row, index) => mapApiCook(row, index, myCoords)),
    [rows, myCoords],
  );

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
          {!myCoords
            ? "Browse available home cooks."
            : sort === "nearest"
              ? "Nearby cooks first when distance is available."
              : "Approximate distances are shown when available."}
        </p>
      </div>

      <form className="area-search" aria-label="Search cooks by location" onSubmit={searchArea}>
        <StateDistrictFields idPrefix="discover" state={draft.state} district={draft.district}
          onChange={(nextState, nextDistrict) => setDraft((current) => ({ ...current, state: nextState, district: nextDistrict }))} />
        <div className="form-block">
          <label htmlFor="discover-pincode">Search by PIN code</label>
          <input id="discover-pincode" className="text-input" inputMode="numeric" maxLength={6}
            value={draft.pincode} placeholder="e.g. 110001"
            aria-invalid={pincodeError ? true : undefined}
            aria-describedby={pincodeError ? "discover-pincode-error" : undefined}
            onChange={(event) => { setDraft({ ...draft, pincode: event.target.value }); setPincodeError(""); }} />
        </div>
        {pincodeError && <p id="discover-pincode-error" className="auth-error" role="alert">{pincodeError}</p>}
        {draft.state && draft.pincode && <p className="muted small">Clear the PIN code to search the whole state or district.</p>}
        <div className="area-search-actions">
          <button className="btn btn-rust">Search</button>
          {(areaLabel || draft.state || draft.pincode) && (
            <button type="button" className="btn btn-ghost" onClick={() => applyArea(EMPTY_SEARCH_AREA)}>Clear location filters</button>
          )}
        </div>
      </form>
      {areaLabel && <p className="muted small" aria-live="polite">Showing cooks in {areaLabel}</p>}

      {!myCoords && status === "live" && rows.length > 0 && (
        <div className="data-banner">
          Set your location in Edit profile to see approximate distances and sort by nearest.
        </div>
      )}
      {status === "loading" && (
        <p className="data-banner" role="status">Loading home cooks…</p>
      )}
      {status === "error" && (
        <div className="data-banner">
          <p role="alert">We couldn’t load home cooks. Please try again.</p>
          <button className="btn btn-ghost" onClick={() => {
            setStatus("loading");
            setAttempt((previous) => previous + 1);
          }}>
            Try again
          </button>
        </div>
      )}
      {status === "live" && list.length === 0 && (
        <p className="data-banner" role="status">
          {rows.length === 0
            ? (areaLabel ? `No available cooks are listed in ${areaLabel}.` : "There are no home cooks listed right now.")
            : "No home cooks match your filters. Try changing your selections."}
        </p>
      )}

      <div className="filters">
        <div className="filter-group" role="group" aria-label="Food">
          <span>Food</span>
          <div className="pill-set">
            {["any", "veg", "nonveg"].map((v) => (
              <button
                key={v}
                className={"pill" + (veg === v ? " pill-active" : "")}
                aria-pressed={veg === v}
                onClick={() => setVeg(v)}
              >
                {v === "any" ? "Any" : v === "veg" ? "Veg" : "Non-veg"}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group" role="group" aria-label="Meal">
          <span>Meal</span>
          <div className="pill-set">
            {["any", "lunch", "dinner"].map((v) => (
              <button
                key={v}
                className={"pill" + (meal === v ? " pill-active" : "")}
                aria-pressed={meal === v}
                onClick={() => setMeal(v)}
              >
                {v === "any" ? "Any" : v[0].toUpperCase() + v.slice(1)}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group" role="group" aria-label="Sort">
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
                aria-pressed={sort === v}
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
                  <span className="muted">{c.distanceValue == null ? c.distance : `${c.distance} away`}</span>
                  {c.area && <p className="muted small">{c.area}</p>}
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
function Profile({ cook, onBack, onConnect, existingRequest, requestStatus, onRetryRequests, onOpenChat }) {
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
          <span className="muted">{cook.distanceValue == null ? cook.distance : `${cook.distance} away`} · {cook.cuisine}</span>
          {cook.area && <p className="muted small">{cook.area}</p>}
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

      <CookPhotos apiBase={API_BASE} cookId={cook.id} />
      <CookReviews apiBase={API_BASE} cookId={cook.id} />

      {existingRequest ? (
        <button className="btn btn-rust btn-block" onClick={() => onOpenChat(existingRequest.id)}>
          View conversation
        </button>
      ) : requestStatus === "error" ? (
        <>
          <p className="auth-error" role="alert">We couldn’t check your existing requests.</p>
          <button className="btn btn-ghost btn-block" onClick={onRetryRequests}>Retry</button>
        </>
      ) : (
        <>
          {free > 0 && cook.meals.length > 0 && (
            <div className="arrangement-card" style={{ marginBottom: 16 }}>
              <h3>Try one meal first</h3>
              <p>Suggest a date and a one-time price before deciding on a monthly plan.</p>
              <button className="btn btn-rust btn-block" disabled={requestStatus === "loading"} onClick={() => onConnect(true)}>Book a paid trial</button>
            </div>
          )}
          <button className="btn btn-ghost btn-block" disabled={free <= 0 || requestStatus === "loading"} onClick={() => onConnect(false)}>
          {requestStatus === "loading" ? "Checking your requests…" : free > 0 ? "Request to connect" : "Join waitlist"}
          </button>
        </>
      )}
    </div>
  );
}

/* ---------------------------- Connect flow ---------------------------- */
function indiaToday() {
  return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
}

const trialPrefix = "Paid trial · ";

function Connect({ cook, trial, customerId, onBack, onSent, onViewChat }) {
  const [date, setDate] = useState("");
  const [fee, setFee] = useState("");
  const [meal, setMeal] = useState(cook.meals.includes("dinner") ? "dinner" : cook.meals[0]);
  const [people, setPeople] = useState(1);
  const [note, setNote] = useState(
    trial ? "" : `I need vegetarian ${cook.meals[0]} for 1 person, most days of the week. My budget is around ₹${cook.price.toLocaleString("en-IN")}/month.`
  );
  const [sent, setSent] = useState(false);
  const [alreadyExisted, setAlreadyExisted] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const sendRequest = () => {
    if (sending) return;
    if (trial && (!date || date < indiaToday() || !Number.isSafeInteger(Number(fee)) || Number(fee) <= 0 ||
        !cook.meals.includes(meal) || people > cook.capacityTotal - cook.capacityUsed)) {
      setError("Choose an available meal, a date from today onwards and a positive whole-rupee total.");
      return;
    }
    setSending(true);
    setError("");
    authenticatedFetch(`${API_BASE}/api/connections`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_id: customerId,
        cook_id: cook.id,
        meal,
        portions: people,
        message: trial
          ? trialPrefix + [date, meal, people + (people === 1 ? " portion" : " portions"), "₹" + Number(fee) + " total", note.trim()].filter(Boolean).join(" · ")
          : note,
      }),
    })
      .then((res) => {
        if (!res.ok) throw new Error("Could not save request");
        return res.json();
      })
      .then((row) => {
        if (!row?.id) throw new Error("Missing request details");
        setSending(false);
        setSent(true);
        setAlreadyExisted(!!row.already_existed);
        onSent(row);
      })
      .catch(() => {
        setSending(false);
        setError("We couldn’t confirm your request. Please try again.");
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
              : trial ? `Trial requested with ${cook.name}` : `Request sent to ${cook.name}`}
          </h2>
          <p className="muted">
            {alreadyExisted
              ? "You already have an open conversation. Send any new details to the cook there."
              : trial ? "Wait for the cook to accept. Confirm the time and handover in chat. No payment has been taken."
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
      <h1>{trial ? "Book a paid trial with" : "Request to connect with"} {cook.name}</h1>
      {trial ? (
        <>
          <p className="lede">The cook can accept or decline your offer. Confirm timing in chat and pay the cook directly at handover. No monthly commitment.</p>
          <div className="form-block">
            <label htmlFor="trial-date">Trial date (India)</label>
            <input className="text-input" id="trial-date" type="date" min={indiaToday()} value={date} onChange={e => setDate(e.target.value)} required />
          </div>
          <div className="form-block">
            <label htmlFor="trial-fee">Your offer for all portions (₹)</label>
            <input className="text-input" id="trial-fee" type="number" min="1" step="1" value={fee} onChange={e => setFee(e.target.value)} required />
          </div>
        </>
      ) : <p className="lede">Tell the cook what you need and agree on the details together.</p>}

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
          {[1, 2, 3].filter(n => !trial || n <= cook.capacityTotal - cook.capacityUsed).map((n) => (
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
        <label>{trial ? "Food preferences or pickup time (optional)" : "Message"}</label>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} />
      </div>

      <button className="btn btn-rust btn-block" onClick={sendRequest} disabled={sending}>
        {sending ? "Sending…" : trial ? "Send trial request" : "Send request"}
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
    authenticatedFetch(`${API_BASE}/api/connections/${requestId}`)
      .then((r) => r.json())
      .then((r) => {
        setRequest(r);
        setAmount((a) => a || r.cook_profiles?.price_per_month || 0);
      })
      .catch(() => {});
    authenticatedFetch(`${API_BASE}/api/connections/${requestId}/messages`)
      .then((r) => r.json())
      .then(setMessages)
      .catch(() => {});
    authenticatedFetch(`${API_BASE}/api/arrangements/by-request/${requestId}`)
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
    authenticatedFetch(`${API_BASE}/api/connections/${requestId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sender_id: viewerId, body }),
    })
      .then(loadAll)
      .catch(() => {});
  };

  const respond = (status) => {
    authenticatedFetch(`${API_BASE}/api/connections/${requestId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    })
      .then(loadAll)
      .catch(() => {});
  };

  const createArrangement = () => {
    authenticatedFetch(`${API_BASE}/api/arrangements`, {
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
  const [pendingVerification, setPendingVerification] = useState(null);

  const loadRazorpayScript = () =>
    new Promise((resolve) => {
      if (window.Razorpay) return resolve(true);
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => resolve(Boolean(window.Razorpay));
      script.onerror = () => {
        script.remove();
        resolve(false);
      };
      document.body.appendChild(script);
    });

  async function paymentRequest(path, body) {
    const { data } = await supabase.auth.getSession();
    if (!data?.session?.access_token) throw new Error("Sign in again to continue with payment.");
    const response = await fetch(`${API_BASE}/api/payments/${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${data.session.access_token}`,
      },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not process the payment request.");
    return result;
  }

  async function verifyPayment(payment) {
    setPaying(true);
    setPayError("");
    try {
      const result = await paymentRequest("verify", payment);
      if (!result.success) throw new Error("Payment verification was not confirmed.");
      setPendingVerification(null);
      loadAll();
    } catch (error) {
      setPayError(error.message || "We couldn’t confirm payment. Retry verification before paying again.");
    } finally {
      setPaying(false);
    }
  }

  const pay = async () => {
    if (pendingVerification) {
      await verifyPayment(pendingVerification);
      return;
    }
    setPaying(true);
    setPayError("");
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded) throw new Error("Couldn't load the payment window. Check your internet connection.");
      const order = await paymentRequest("create-order", {
        arrangement_id: arrangement.id,
        amount: Math.round(Number(arrangement.monthly_amount) * 100),
        currency: "INR",
      });
      let submitted = false;
      let failed = false;
      const rzp = new window.Razorpay({
        key: order.key_id,
        order_id: order.order_id,
        amount: order.amount,
        currency: order.currency,
        name: "Ghar Ka Khana",
        description: "Monthly meal arrangement",
        handler: ({ razorpay_payment_id, razorpay_order_id, razorpay_signature }) => {
          if (submitted) return;
          submitted = true;
          const payment = { razorpay_payment_id, razorpay_order_id, razorpay_signature };
          setPendingVerification(payment);
          verifyPayment(payment);
        },
        modal: {
          ondismiss: () => {
            if (submitted) return;
            if (!failed) setPayError("Payment window closed. You can reopen it when you’re ready.");
            setPaying(false);
          },
        },
        theme: { color: "#A63D2E" },
      });
      rzp.on("payment.failed", () => {
        failed = true;
        setPayError("Razorpay couldn’t complete the payment. You can retry in the payment window.");
      });
      rzp.open();
    } catch (err) {
      setPayError(err.message || "Could not start payment. Try again.");
      setPaying(false);
    }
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

      {request.message?.startsWith(trialPrefix) && (
        <div className="arrangement-card" style={{ marginBottom: 16, overflowWrap: "anywhere" }}>
          <b>{request.message}</b>
          <p>One meal only. Confirm timing in chat and settle directly at handover. Monthly service is separate.</p>
        </div>
      )}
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
          Set up a monthly arrangement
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
                {pendingVerification
                  ? (paying ? "Verifying payment…" : "Retry payment verification")
                  : (paying ? "Opening payment window…" : `Pay ₹${Number(arrangement.monthly_amount).toLocaleString("en-IN")}`)}
              </button>
              {payError && <p className="auth-error" role="alert" style={{ marginTop: 10 }}>{payError}</p>}
            </>
          )}
        </div>
      )}
      {isCustomer && request.status === "accepted" && arrangement?.customer_id === viewerId
        && ["active", "paused", "ended"].includes(arrangement.status) && (
          <ArrangementReview key={arrangement.id} arrangementId={arrangement.id} customerId={viewerId} />
        )}
    </div>
  );
}

/* ---------------------------- My requests (customer) ---------------------------- */
function MyRequests({ requests, status, onRetry, onOpenChat }) {
  return (
    <div className="page">
      <h1>Your requests</h1>
      {status === "loading" && <p className="muted" role="status">Loading…</p>}
      {status === "error" && (
        <>
          <p className="auth-error" role="alert">We couldn’t load your requests.</p>
          <button className="btn btn-ghost" onClick={onRetry}>Retry</button>
        </>
      )}
      {status === "ready" && requests.length === 0 && (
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
                {r.message?.startsWith(trialPrefix) && <>{r.message}<br /></>}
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
function profileErrorReference(error) {
  return /^[A-Z0-9]{4,12}$/.test(error?.code ?? "") ? error.code : "connection";
}

function CustomerRequests({ userId, onOpenChat }) {
  const [requests, setRequests] = useState([]);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    authenticatedFetch(`${API_BASE}/api/connections/cook/${userId}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then((rows) => {
        if (!Array.isArray(rows)) throw new Error();
        if (!controller.signal.aborted) setRequests(rows);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("We couldn’t load customer requests.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [userId, attempt]);

  async function respond(requestId, status) {
    setError("");
    try {
      const response = await authenticatedFetch(`${API_BASE}/api/connections/${requestId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) throw new Error();
      setRequests((rows) => status === "declined"
        ? rows.filter((row) => row.id !== requestId)
        : rows.map((row) => row.id === requestId ? { ...row, status } : row));
    } catch {
      setError("We couldn’t update the request. Reload your requests and try again.");
    }
  }

  return (
    <div className="requests-card">
      {loading && <p role="status">Loading requests…</p>}
      {error && <p className="auth-error" role="alert">{error} <button className="btn-sm btn-ghost" onClick={() => setAttempt((n) => n + 1)}>Retry</button></p>}
      {!loading && !error && requests.length === 0 && (
        <p className="muted small" style={{ marginTop: 12 }}>
          When a customer contacts you, their request will appear here.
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
  );
}

function CookSide({ session, role, onBack, onBecomeCook, onOpenChat, onPincodeSaved }) {
  const [area, setArea] = useState(EMPTY_SEARCH_AREA);
  const [savedArea, setSavedArea] = useState(EMPTY_SEARCH_AREA);
  const [loading, setLoading] = useState(true);
  const [listingError, setListingError] = useState("");
  const [listingAttempt, setListingAttempt] = useState(0);
  const [hasListing, setHasListing] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [settingUpCook, setSettingUpCook] = useState(false);
  const [cookSetupError, setCookSetupError] = useState("");

  const [live, setLive] = useState(false);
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
    if (!userId || role !== "cook") return;
    setLoading(true);
    setListingError("");
    let cancelled = false;
    (async () => {
      const { data: cp, error } = await supabase
        .from("cook_profiles")
        .select("*")
        .eq("id", userId)
        .maybeSingle();
      if (cancelled) return;
      if (error) throw error;
      const { data: profile, error: areaError } = await supabase.from("profiles")
        .select("state, district, pincode").eq("id", userId).single();
      if (cancelled) return;
      if (areaError) throw areaError;
      const location = {
        state: profile.state ?? "",
        district: profile.district ?? "",
        pincode: profile.pincode ?? "",
      };
      setArea(location);
      setSavedArea(location);
      setHasListing(Boolean(cp));
      if (cp) {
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

    })().catch((error) => {
      if (!cancelled) {
        setListingError(profileErrorReference(error));
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId, role, listingAttempt]);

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
    setSaveError("");
    try {
      const postalCode = area.pincode.trim();
      if (postalCode && !PINCODE_PATTERN.test(postalCode)) {
        setSaveError("Enter a valid 6-digit PIN code.");
        return;
      }
      if (area.state !== savedArea.state || area.district !== savedArea.district || postalCode !== savedArea.pincode) {
        const { error } = await supabase.from("profiles")
          .update({ state: area.state || null, district: area.district || null, pincode: postalCode || null })
          .eq("id", userId).select("id").single();
        if (error) {
          setSaveError("We couldn’t save your location. Please try again.");
          return;
        }
        setSavedArea({ ...area, pincode: postalCode });
        onPincodeSaved(postalCode);
      }
      const listing = {
        accepting_customers: live,
        capacity_total: capacityTotal,
        capacity_used: Math.min(capacityUsed, capacityTotal),
        cuisine,
        bio,
        veg_type: vegType,
        meals,
        price_per_month: price,
        pickup_available: pickup,
        delivery_available: delivery,
      };
      const table = supabase.from("cook_profiles");
      const request = hasListing
        ? table.update(listing).eq("id", userId)
        : table.insert({ id: userId, ...listing });
      const { error } = await request.select("id").single();
      if (error) throw error;
      setHasListing(true);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (error) {
      setSaveError(error?.code === "23505"
        ? "A cook listing already exists. Reload the page to open it."
        : `We couldn’t save your listing. Try again. Reference: listing-${profileErrorReference(error)}.`);
    } finally {
      setSaving(false);
    }
  };

  if (role === "customer") {
    return (
      <div className="page center-page">
        <div className="sent-card">
          <h2>This account is set up as a customer</h2>
          <p className="muted">
            To offer meals, set up a cook profile on this account. After switching, you’ll see incoming customer requests and lose access to browsing cooks and your sent requests.
          </p>
          {cookSetupError && <p role="alert">{cookSetupError}</p>}
          <div className="auth-code-actions">
            <button className="btn btn-rust" disabled={settingUpCook} onClick={async () => {
              setSettingUpCook(true);
              setCookSetupError("");
              try {
                await onBecomeCook();
              } catch {
                setCookSetupError("We couldn’t set up your cook profile. Please try again.");
              } finally {
                setSettingUpCook(false);
              }
            }}>
              {settingUpCook ? "Setting up…" : "Set up my cook profile"}
            </button>
            <button className="btn btn-ghost" onClick={onBack}>← Back</button>
          </div>
        </div>
      </div>
    );
  }

  if (!role || loading) {
    return (
      <div className="page center-page">
        <p className="muted">Loading your cook profile…</p>
      </div>
    );
  }

  if (listingError) {
    return (
      <div className="page center-page">
        <div className="sent-card">
          <h2>Cook listing unavailable</h2>
          <p role="alert">We couldn’t load your cook listing. Reference: listing-{listingError}.</p>
          <button className="btn btn-rust" onClick={() => setListingAttempt((attempt) => attempt + 1)}>
            Retry cook listing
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
        {!hasListing && <p className="muted">Add your meal details and save to create your cook listing.</p>}
        <fieldset disabled={saving} className="mb-6">
          <legend>Kitchen location</legend>
          <p className="muted small">This updates your profile and helps customers find your listing by area.</p>
          <StateDistrictFields idPrefix="cook" profile state={area.state} district={area.district}
            onChange={(state, district) => setArea({ ...area, state, district })} />
          <div className="form-block">
            <label htmlFor="cook-pincode">PIN code</label>
            <input id="cook-pincode" className="text-input" inputMode="numeric" autoComplete="postal-code"
              maxLength={6} value={area.pincode} onChange={(event) => setArea({ ...area, pincode: event.target.value })} />
          </div>
        </fieldset>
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

        {saveError && <p className="auth-error" role="alert">{saveError}</p>}
        <button className="btn btn-rust btn-block" onClick={save} disabled={saving}>
          {saving ? "Saving…" : saved ? "Saved ✓" : hasListing ? "Save changes" : "Create cook listing"}
        </button>
      </div>

      {hasListing && <CookPhotos key={userId} apiBase={API_BASE} cookId={userId} accessToken={session.access_token} />}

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

      <h2>Customer requests</h2>
      <CustomerRequests key={userId} userId={userId} onOpenChat={onOpenChat} />
    </div>
  );
}

/* ---------------------------- Auth ---------------------------- */

const GOOGLE_RETURN_PARAM = "google-sign-in";
const GOOGLE_INTENT_KEY = "gharka-khana.google-intent";

function getGoogleIntent() {
  const intent = new URLSearchParams(window.location.search).get(GOOGLE_RETURN_PARAM);
  if (intent) return intent;

  try {
    const saved = JSON.parse(sessionStorage.getItem(GOOGLE_INTENT_KEY));
    if (saved?.expiresAt > Date.now()) return saved.intent;
  } catch {
    // The redirect URL can still carry the intent if browser storage is unavailable.
  }
  return null;
}

function clearGoogleReturn() {
  const intent = getGoogleIntent();
  try {
    sessionStorage.removeItem(GOOGLE_INTENT_KEY);
  } catch {
    // Browser storage can be unavailable.
  }
  const url = new URL(window.location.href);
  if (!intent) return;

  for (const key of [GOOGLE_RETURN_PARAM, "error", "error_code", "error_description"]) {
    url.searchParams.delete(key);
  }
  const fragment = new URLSearchParams(url.hash.slice(1));
  if (!url.hash || fragment.has("error") || fragment.has("error_code")) url.hash = "";
  window.history.replaceState(window.history.state, "", url);
}

const emptySignupContact = { phone: "", locality: "", ...EMPTY_SEARCH_AREA };
const signupContactError = "Enter a valid contact number, locality or city, state, district and 6-digit PIN code.";

function signupContact(contact) {
  const phone = typeof contact.phone === "string" ? contact.phone.replace(/[\s().-]/g, "") : "";
  const locality = typeof contact.locality === "string" ? contact.locality.trim() : "";
  if (!/^\+?\d{7,15}$/.test(phone) || !locality || locality.length > 120) return null;
  const { state, district } = contact;
  const pincode = typeof contact.pincode === "string" ? contact.pincode.trim() : "";
  if (!INDIA_STATES.includes(state) || !districtsByState[state].includes(district)
    || !PINCODE_PATTERN.test(pincode)) return null;
  return { phone, locality, state, district, pincode };
}

function SignupContactFields({ contact, onChange, disabled }) {
  return (
    <>
      <div className="form-block">
        <label htmlFor="signup-phone">Contact number</label>
        <input
          id="signup-phone"
          className="text-input"
          type="tel"
          autoComplete="tel"
          value={contact.phone}
          onChange={(event) => onChange({ ...contact, phone: event.target.value })}
          disabled={disabled}
          required
        />
      </div>
      <div className="form-block">
        <label htmlFor="signup-locality">Locality or city</label>
        <input
          id="signup-locality"
          className="text-input"
          autoComplete="address-level3"
          placeholder="Locality or city"
          maxLength={120}
          value={contact.locality}
          onChange={(event) => onChange({ ...contact, locality: event.target.value })}
          disabled={disabled}
          required
        />
      </div>
      <StateDistrictFields idPrefix="signup" profile required disabled={disabled}
        state={contact.state} district={contact.district}
        onChange={(state, district) => onChange({ ...contact, state, district })} />
      <div className="form-block">
        <label htmlFor="signup-pincode">PIN code</label>
        <input
          id="signup-pincode"
          className="text-input"
          inputMode="numeric"
          autoComplete="postal-code"
          pattern="[1-9][0-9]{5}"
          title="Enter a 6-digit PIN code starting with 1–9."
          maxLength={6}
          placeholder="e.g. 110001"
          value={contact.pincode}
          onChange={(event) => onChange({ ...contact, pincode: event.target.value })}
          disabled={disabled}
          required
        />
      </div>
    </>
  );
}

async function ensureProfile(user, googleIntent, details) {
  const profileQuery = () => supabase
    .from("profiles")
    .select("role, latitude, longitude, pincode")
    .eq("id", user.id);
  const { data: existing, error: readError } = await profileQuery().maybeSingle();
  if (readError) throw readError;
  if (existing) return existing;

  if (!user.email) throw new Error("Missing account email");
  const contact = signupContact(details ?? {});
  const latitude = details?.latitude;
  const longitude = details?.longitude;
  if (!contact || !Number.isFinite(latitude) || Math.abs(latitude) > 90
    || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null;

  const preferredRole = user.user_metadata?.role ?? (googleIntent === "cook" ? "cook" : "customer");
  const { error } = await supabase.from("profiles").upsert(
    {
      id: user.id,
      role: preferredRole === "cook" ? "cook" : "customer",
      full_name: user.user_metadata?.full_name || user.user_metadata?.name || "New user",
      ...contact,
      latitude,
      longitude,
    },
    { onConflict: "id", ignoreDuplicates: true }
  );
  if (error) throw error;

  const { data, error: profileError } = await profileQuery().single();
  if (profileError) throw profileError;
  return data;
}

function FinishSignup({ email, metadata, onSave, onSignOut }) {
  const [contact, setContact] = useState(() => signupContact(metadata ?? {}) ?? {
    ...emptySignupContact,
    phone: typeof metadata?.phone === "string" ? metadata.phone : "",
    locality: typeof metadata?.locality === "string" ? metadata.locality : "",
  });
  const [location, setLocation] = useState(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function requestLocation() {
    setLocation(null);
    setLocationError("");
    if (!navigator.geolocation) {
      setLocationError("Location access is unavailable in this browser. Open the site in a browser that supports location access.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords: { latitude, longitude } }) => {
        setLocation({ latitude, longitude });
        setLocating(false);
      },
      (error) => {
        setLocationError(error.code === 1
          ? "Allow location access in your browser’s settings for this site, then try again."
          : "We couldn’t get your location. Check that location services are on and try again.");
        setLocating(false);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
    );
  }

  async function submit(event) {
    event.preventDefault();
    const details = signupContact(contact);
    if (!details) {
      setError(signupContactError);
      return;
    }
    if (!location) {
      setLocationError("Share your device location to complete sign-up.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave({ ...details, ...location });
    } catch {
      setError("We couldn’t save your sign-up details. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="page center-page">
      <div className="auth-card">
        <h1>Finish signing up</h1>
        <p className="muted small">All fields are required.</p>
        <form onSubmit={submit}>
          <div className="form-block">
            <label htmlFor="signup-confirmed-email">Email</label>
            <input id="signup-confirmed-email" className="text-input" type="email" value={email} readOnly />
          </div>
          <SignupContactFields contact={contact} onChange={setContact} disabled={saving} />
          <div className="form-block">
            <h4>Device location</h4>
            <p className="muted small">Allow location access to finish signing up. We use it to show approximate distances to nearby cooks.</p>
            <button type="button" className="btn btn-ghost" disabled={locating || saving} onClick={requestLocation}>
              {locating ? "Getting your location…" : location ? "Update device location" : "Share device location"}
            </button>
            {location && <p className="muted small" role="status">Device location received.</p>}
            {locationError && <p className="auth-error" role="alert">{locationError}</p>}
          </div>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="btn btn-rust btn-block" disabled={saving || locating || !location}>
            {saving ? "Saving…" : "Complete sign-up"}
          </button>
        </form>
        <div className="auth-code-actions">
          <button type="button" className="btn-sm btn-ghost" disabled={saving} onClick={onSignOut}>Log out</button>
        </div>
      </div>
    </main>
  );
}

function otpErrorMessage(error, fallback) {
  switch (error.code) {
    case "otp_expired":
      return "That code is incorrect or expired. Check the latest email or request a new code.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many attempts. Wait a little and try again.";
    case "otp_disabled":
    case "user_not_found":
      return "Check your email address or choose Sign up if you’re new.";
    case "email_address_not_authorized":
      return "We can’t send a code to this address right now. Contact support if this keeps happening.";
    default:
      return fallback;
  }
}

function AuthPage({ entryRole, googleReturnError, onBack }) {
  const [mode, setMode] = useState(entryRole === "cook" ? "signup" : "login");
  const [method, setMethod] = useState("code");
  const [role, setRole] = useState(entryRole);
  const [fullName, setFullName] = useState("");
  const [contact, setContact] = useState(emptySignupContact);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState(googleReturnError ? "Google sign-in didn’t finish. Try again or continue by email." : "");
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(null);
  const isSignup = mode === "signup";
  const usePassword = !isSignup && method === "password";
  const signupMetadata = { full_name: fullName.trim(), role, ...signupContact(contact) };

  async function continueWithGoogle() {
    setError("");
    setPending("google");
    try {
      if (!(await isGoogleSignInEnabled())) {
        setError("Google sign-in isn’t available yet. You can continue by email.");
        setPending(null);
        return;
      }
      const redirectTo = new URL("/", window.location.origin);
      const intent = isSignup ? role : entryRole === "cook" ? "cook" : "login";
      redirectTo.searchParams.set(GOOGLE_RETURN_PARAM, intent);
      try {
        sessionStorage.setItem(GOOGLE_INTENT_KEY, JSON.stringify({ intent, expiresAt: Date.now() + 10 * 60_000 }));
      } catch {
        // The redirect URL also carries the selected role.
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: redirectTo.href },
      });
      if (error) throw error;
    } catch {
      clearGoogleReturn();
      setError("Couldn’t open Google sign-in. Try again or continue by email.");
      setPending(null);
    }
  }

  useEffect(() => {
    const resetGoogleButton = (event) => {
      if (event.persisted) {
        clearGoogleReturn();
        setPending((value) => value === "google" ? null : value);
      }
    };
    window.addEventListener("pageshow", resetGoogleButton);
    return () => window.removeEventListener("pageshow", resetGoogleButton);
  }, []);

  async function submitCredentials(event) {
    event.preventDefault();
    clearGoogleReturn();
    const address = email.trim();
    if (isSignup && !signupMetadata.full_name) {
      setError("Enter your full name.");
      return;
    }
    if (isSignup && !signupContact(contact)) {
      setError(signupContactError);
      return;
    }
    if (!usePassword) {
      await sendCode(address);
      return;
    }

    setError("");
    setPending("password");
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: address, password });
      if (error) throw error;
      if (!data.session) {
        throw new Error("Login did not return a session.");
      }
    } catch (error) {
      const message = {
        invalid_credentials: "Check your email and password, or log in with an email code.",
        email_not_confirmed: "Confirm your email using the message from signup before logging in with your password.",
      }[error.code];
      setError(message || otpErrorMessage(error, "Couldn’t continue with your password. Try again in a moment."));
    } finally {
      setPending(null);
    }
  }

  async function sendCode(address) {
    setError("");
    setStatus("");
    setPending("send");
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: address,
        options: {
          shouldCreateUser: isSignup,
          data: isSignup ? signupMetadata : undefined,
        },
      });
      if (error) throw error;
      setSentTo(address);
      setCode("");
      if (sentTo) setStatus("A new code was sent. Use the latest email.");
    } catch (error) {
      setError(otpErrorMessage(error, "Couldn’t send a code. Try again in a moment."));
    } finally {
      setPending(null);
    }
  }

  async function verifyCode(event) {
    event.preventDefault();
    setError("");
    setStatus("");
    setPending("verify");
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: sentTo,
        token: code,
        type: "email",
      });
      if (error) throw error;
      if (!data.session) throw new Error("Verification did not return a session.");
    } catch (error) {
      setError(otpErrorMessage(error, "Couldn’t verify the code. Try again in a moment."));
    } finally {
      setPending(null);
    }
  }

  if (sentTo) {
    return (
      <div className="page center-page">
        <div className="auth-card">
          <h1>Check your email</h1>
          <p className="muted auth-email-hint">
            Enter the one-time code sent to <strong>{sentTo}</strong>. Check your spam folder if it hasn’t arrived.
          </p>
          <form onSubmit={verifyCode}>
            <div className="form-block">
              <label htmlFor="auth-code">Email code</label>
              <input
                id="auth-code"
                className="text-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6,10}"
                title="Enter the numeric code from your email"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\s/g, ""))}
                disabled={!!pending}
                required
                autoFocus
              />
            </div>
            {error && <p className="auth-error" role="alert">{error}</p>}
            {status && <p className="muted small" role="status">{status}</p>}
            <button className="btn btn-rust btn-block" disabled={!!pending}>
              {pending === "verify" ? "Verifying…" : "Verify and continue"}
            </button>
          </form>
          <div className="auth-code-actions">
            <button type="button" className="btn-sm btn-ghost" disabled={!!pending} onClick={() => sendCode(sentTo)}>
              {pending === "send" ? "Sending…" : "Resend code"}
            </button>
            <button
              type="button"
              className="btn-sm btn-ghost"
              disabled={!!pending}
              onClick={() => {
                setSentTo("");
                setCode("");
                setError("");
                setStatus("");
              }}
            >
              Change email
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page center-page">
      <div className="auth-card">
        <button type="button" className="back-link" onClick={onBack}>← Back to home</button>
        <div className="pill-set" style={{ marginBottom: 20 }}>
          <button
            className={"pill" + (mode === "login" ? " pill-active" : "")}
            onClick={() => {
              setMode("login");
              setPassword("");
              setError("");
            }}
            type="button"
            disabled={!!pending}
            aria-pressed={!isSignup}
          >
            Log in
          </button>
          <button
            className={"pill" + (isSignup ? " pill-active" : "")}
            onClick={() => {
              setMode("signup");
              setMethod("code");
              setPassword("");
              setError("");
            }}
            type="button"
            disabled={!!pending}
            aria-pressed={isSignup}
          >
            Sign up
          </button>
        </div>

        <h1>{isSignup ? "Create your account" : "Welcome back"}</h1>
        {isSignup && <p className="muted small">All fields are required. You’ll also need to share your device location.</p>}

        <form onSubmit={submitCredentials}>
          {!isSignup && (
            <div className="form-block">
              <div className="pill-set" role="group" aria-label="Login method">
                {[
                  ["code", "Email code"],
                  ["password", "Password"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={"pill" + (method === value ? " pill-active" : "")}
                    aria-pressed={method === value}
                    disabled={!!pending}
                    onClick={() => {
                      setMethod(value);
                      setPassword("");
                      setError("");
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {isSignup && (
            <>
              <div className="form-block">
                <label>I am...</label>
                <div className="pill-set">
                  <button
                    type="button"
                    className={"pill" + (role === "customer" ? " pill-active" : "")}
                    onClick={() => setRole("customer")}
                    disabled={!!pending}
                    aria-pressed={role === "customer"}
                  >
                    Looking for food
                  </button>
                  <button
                    type="button"
                    className={"pill" + (role === "cook" ? " pill-active" : "")}
                    onClick={() => setRole("cook")}
                    disabled={!!pending}
                    aria-pressed={role === "cook"}
                  >
                    A home cook
                  </button>
                </div>
              </div>
              <div className="form-block">
                <label htmlFor="auth-name">Full name</label>
                <input
                  id="auth-name"
                  className="text-input"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={!!pending}
                  required
                />
              </div>
              <SignupContactFields contact={contact} onChange={setContact} disabled={!!pending} />
            </>
          )}
          <div className="form-block">
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              className="text-input"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={!!pending}
              required
            />
          </div>
          {usePassword && (
            <div className="form-block">
              <label htmlFor="auth-password">Password</label>
              <input
                id="auth-password"
                className="text-input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={!!pending}
                required
              />
            </div>
          )}
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="btn btn-rust btn-block" disabled={!!pending}>
            {pending === "send" ? "Sending…" : pending ? "Please wait…" :
              usePassword ? "Log in with password" : "Send email code"}
          </button>
        </form>
        <div className="auth-divider">or</div>
        <button type="button" className="btn btn-ghost btn-block" onClick={continueWithGoogle} disabled={!!pending}>
          {pending === "google" ? "Opening Google…" : "Continue with Google"}
        </button>
      </div>
    </div>
  );
}

/* ---------------------------- Edit profile ---------------------------- */
function EditProfile({ session, onBack, onLocationSaved, onPincodeSaved, onAccountDeleted }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [locality, setLocality] = useState("");
  const [state, setState] = useState("");
  const [district, setDistrict] = useState("");
  const [pincode, setPincode] = useState("");
  const [role, setRole] = useState("");
  const [coords, setCoords] = useState(null); // {lat, lng} once known
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const userId = session?.user?.id;

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError(false);
    supabase
      .from("profiles")
      .select("full_name, phone, locality, state, district, pincode, role, latitude, longitude")
      .eq("id", userId)
      .abortSignal(controller.signal)
      .maybeSingle()
      .then(({ data, error }) => {
        if (controller.signal.aborted) return;
        setLoadError(Boolean(error || !data));
        if (data) {
          setFullName(data.full_name || "");
          setPhone(data.phone || "");
          setLocality(data.locality || "");
          setState(data.state || "");
          setDistrict(data.district || "");
          setPincode(data.pincode || "");
          setRole(data.role || "");
          if (data.latitude != null && data.longitude != null) {
            setCoords({ lat: data.latitude, lng: data.longitude });
          }
        }
        setLoading(false);
      });
    return () => controller.abort();
  }, [userId, loadAttempt]);

  const save = async (event) => {
    event.preventDefault();
    setSaved(false);
    setSaveError("");
    const postalCode = pincode.trim();
    if (postalCode && !PINCODE_PATTERN.test(postalCode)) {
      setSaveError("Enter a valid 6-digit PIN code.");
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase.from("profiles")
        .update({
          full_name: fullName, phone, locality,
          state: state.trim() || null,
          district: district.trim() || null,
          pincode: postalCode || null,
        })
        .eq("id", userId)
        .select("pincode")
        .single();
      if (error || !data) throw error ?? new Error("Profile not found");
      onPincodeSaved(data.pincode ?? "");
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch {
      setSaveError("We couldn’t save your profile. Try again.");
    } finally {
      setSaving(false);
    }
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

  const deleteAccount = async (event) => {
    event.preventDefault();
    if (!deleteConfirmed || deleting || saving || locating) return;
    setDeleting(true);
    setDeleteError("");

    try {
      const { data, error } = await supabase.rpc("delete_my_account", { confirmation: "DELETE" });
      if (error || data !== true) {
        setDeleteError(error?.code === "PT401"
          ? "Your session expired. Sign in again before deleting your account."
          : "We couldn’t delete your account. Try again or contact support.");
        return;
      }

      await supabase.auth.signOut({ scope: "local" });
      onAccountDeleted();
    } catch {
      setDeleteError("We couldn’t confirm the result. If the error persists, contact support.");
    } finally {
      setDeleting(false);
    }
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

  if (loadError) {
    return (
      <div className="page center-page">
        <div>
          <p className="auth-error" role="alert">We couldn’t load your profile.</p>
          <button type="button" className="btn btn-ghost" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Retry</button>
        </div>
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

      <form className="cook-onboard-card" style={{ maxWidth: 480 }} onSubmit={save}>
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
        <StateDistrictFields idPrefix="profile" profile state={state} district={district}
          onChange={(nextState, nextDistrict) => {
            setState(nextState);
            setDistrict(nextDistrict);
          }} />
        <div className="form-block">
          <label htmlFor="profile-pincode">PIN code</label>
          <input id="profile-pincode" className="text-input" inputMode="numeric" autoComplete="postal-code"
            maxLength={6} value={pincode} onChange={(event) => setPincode(event.target.value)} />
          <p className="muted small">{role === "cook"
            ? "Add your PIN code so customers can find your listing by area."
            : "Discover starts with your saved PIN code."}</p>
        </div>
        <div className="form-block">
          <label>Precise location</label>
          <p className="muted small" style={{ marginBottom: 8 }}>
            {coords
              ? "Saved for approximate distance estimates."
              : "Set your location to see approximate distances to nearby cooks."}
          </p>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={useMyLocation}
            disabled={locating || deleting}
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

        {saveError && <p className="auth-error" role="alert">{saveError}</p>}
        <button className="btn btn-rust btn-block" disabled={saving || deleting}>
          {saving ? "Saving…" : saved ? "Saved ✓" : "Save changes"}
        </button>
      </form>
      <section className="cook-onboard-card account-removal" aria-labelledby="account-removal-title">
        <h2 id="account-removal-title">Delete account</h2>
        <p className="muted small">
          Permanently remove your account and profile, including any cook listing and payout details.
          Some transaction or conversation records may be retained.
        </p>
        {confirmDelete ? (
          <form onSubmit={deleteAccount}>
            <label className="account-removal-confirmation">
              <input
                type="checkbox"
                checked={deleteConfirmed}
                onChange={(event) => setDeleteConfirmed(event.target.checked)}
                disabled={deleting}
                autoFocus
                required
              />
              <span>I understand that deleting my account is permanent.</span>
            </label>
            {deleteError && <p className="auth-error" role="alert">{deleteError}</p>}
            <div className="account-removal-actions">
              <button type="submit" className="btn btn-rust" disabled={!deleteConfirmed || deleting || saving || locating}>
                {deleting ? "Deleting…" : "Permanently delete account"}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={deleting}
                onClick={() => {
                  setConfirmDelete(false);
                  setDeleteConfirmed(false);
                  setDeleteError("");
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(true)}>
            Delete my account
          </button>
        )}
      </section>
    </div>
  );
}

/* ---------------------------- App shell ---------------------------- */
const publicPages = {
  about: { path: "/who-we-are.html", title: "Who We Are" },
  mission: { path: "/our-mission.html", title: "Our Mission" },
};

function publicView() {
  return Object.keys(publicPages).find((view) => publicPages[view].path === window.location.pathname) ?? "landing";
}

export default function App() {
  const [view, setView] = useState(publicView);
  const [googleReturnError, setGoogleReturnError] = useState(false);
  const [authEntryRole, setAuthEntryRole] = useState("customer");
  const [trial, setTrial] = useState(false);
  const [activeCook, setActiveCook] = useState(null);
  const [activeRequestId, setActiveRequestId] = useState(null);
  const [requestState, setRequestState] = useState(null);
  const [requestAttempt, setRequestAttempt] = useState(0);
  const [session, setSession] = useState(undefined); // undefined = still checking
  const [role, setRole] = useState(null); // "customer" | "cook" | null (guest)
  const [myCoords, setMyCoords] = useState(null);
  const [profilePincode, setProfilePincode] = useState("");
  function pendingSearch() {
    try {
      return JSON.parse(sessionStorage.getItem("gkk:search"));
    } catch {
      return null;
    }
  }
  const [homeFilters, setHomeFilters] = useState(pendingSearch);
  const [selectedArea, setSelectedArea] = useState(() => homeFilters?.pincode
    ? { ...EMPTY_SEARCH_AREA, pincode: homeFilters.pincode } : null);

  useEffect(() => {
    if (view === "discover" || view === "cook") {
      try { sessionStorage.removeItem("gkk:search"); } catch { /* Storage may be disabled. */ }
    }
  }, [view]);
  const [profileError, setProfileError] = useState("");
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [signupUserId, setSignupUserId] = useState(null);
  const [accountDeleted, setAccountDeleted] = useState(false);
  const user = session?.user;
  const hasProfile = Boolean(user && role);
  const isCustomer = Boolean(user && role === "customer");
  const isCook = Boolean(user && role === "cook");
  const requestOwner = isCustomer ? user.id : null;
  const currentRequests = requestState?.owner === requestOwner ? requestState : null;
  const requests = currentRequests?.rows ?? [];
  const requestStatus = currentRequests?.status ?? "loading";

  useEffect(() => {
    if (!requestOwner || (view !== "profile" && view !== "myrequests")) return;
    const controller = new AbortController();
    setRequestState((current) => ({
      owner: requestOwner,
      rows: current?.owner === requestOwner ? current.rows : [],
      status: "loading",
    }));
    authenticatedFetch(`${API_BASE}/api/connections/customer/${requestOwner}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Could not load requests");
        return response.json();
      })
      .then((rows) => {
        if (!Array.isArray(rows)) throw new Error("Unexpected request data");
        if (!controller.signal.aborted) setRequestState({ owner: requestOwner, rows, status: "ready" });
      })
      .catch(() => {
        if (!controller.signal.aborted) setRequestState((current) => ({ ...current, status: "error" }));
      });
    return () => controller.abort();
  }, [requestOwner, view, requestAttempt]);

  function retryRequests() {
    setRequestAttempt((attempt) => attempt + 1);
  }

  function openRequest(requestId) {
    setActiveRequestId(requestId);
    setView("chat");
  }

  function rememberRequest(row) {
    const request = { ...row, cook_profiles: { profiles: { full_name: activeCook.name } } };
    setRequestState((current) => ({
      owner: requestOwner,
      rows: [request, ...(current?.owner === requestOwner ? current.rows.filter((item) => item.id !== row.id) : [])],
      status: current?.owner === requestOwner ? current.status : "loading",
    }));
    setActiveRequestId(row.id);
    retryRequests();
  }

  useEffect(() => {
    function restorePublicView() {
      setView(publicView());
    }
    window.addEventListener("popstate", restorePublicView);
    return () => window.removeEventListener("popstate", restorePublicView);
  }, []);

  useEffect(() => {
    const page = publicPages[view];
    document.title = page ? `${page.title} | Ghar Ka Khana` : "Ghar Ka Khana";
  }, [view]);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      setSession(newSession);
      if (event === "SIGNED_OUT") {
        setActiveCook(null);
        setActiveRequestId(null);
        setRequestState(null);
        setView(publicView());
      }
      if (event === "INITIAL_SESSION" && !newSession) {
        const intent = getGoogleIntent();
        if (intent) {
          clearGoogleReturn();
          setAuthEntryRole(intent === "cook" ? "cook" : "customer");
          setGoogleReturnError(true);
          setView("auth");
        }
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    setProfileError("");
    if (!user) {
      setRole(null);
      setMyCoords(null);
      setProfilePincode("");
      const pending = pendingSearch();
      setHomeFilters(pending);
      setSelectedArea(pending?.pincode ? { ...EMPTY_SEARCH_AREA, pincode: pending.pincode } : null);
      setSignupUserId(null);
      return;
    }
    let active = true;
    const googleIntent = user.app_metadata?.providers?.includes("google") ? getGoogleIntent() : null;
    ensureProfile(user, googleIntent)
      .then((profile) => {
        if (!active) return;
        if (profile) {
          activateProfile(profile, googleIntent);
        } else {
          setRole(null);
          setSignupUserId(user.id);
        }
      })
      .catch((error) => {
        if (active) setProfileError(profileErrorReference(error));
      });
    return () => {
      active = false;
    };
  }, [user, profileAttempt, authEntryRole]);

  function activateProfile({ role, latitude, longitude, pincode }, googleIntent, finishedSignup = false) {
    clearGoogleReturn();
    setSignupUserId(null);
    setRole(role);
    setMyCoords(latitude != null && longitude != null ? { lat: latitude, lng: longitude } : null);
    setProfilePincode(pincode ?? "");
    setView((current) => {
      if (!finishedSignup && current !== "auth" && !(current === "landing" && googleIntent)) return current;
      const cookEntry = googleIntent === "cook" || (!googleIntent && authEntryRole === "cook");
      return role === "cook" || cookEntry ? "cook" : "discover";
    });
  }

  const customerId = user?.id;

  const nav = Object.entries(publicPages).map(([id, page]) => [id, page.title]);
  if (user && role === "customer") nav.push(["discover", "Discover"]);
  if (user && role === "cook") nav.push(["cook", "Cook dashboard"]);
  if (isCustomer || isCook) nav.push(["myrequests", isCook ? "Customer requests" : "My requests"]);
  if (session) nav.push(["editprofile", "Edit profile"]);

  function navigate(next) {
    setGoogleReturnError(false);
    setAccountDeleted(false);
    const nextPage = publicPages[next];
    if (nextPage || publicPages[publicView()]) {
      const nextPath = nextPage?.path ?? "/";
      if (nextPath !== window.location.pathname) window.history.pushState(null, "", nextPath);
    }
    if (!user && (next === "discover" || next === "cook")) {
      setAuthEntryRole(next === "cook" ? "cook" : "customer");
      setView("auth");
    } else {
      setView(next);
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  async function becomeCook() {
    const { error } = await supabase
      .from("profiles")
      .update({ role: "cook" })
      .eq("id", user.id)
      .select("role")
      .single();
    if (error) throw error;
    setActiveCook(null);
    setActiveRequestId(null);
    setRequestState(null);
    setRole(null);
    setProfileAttempt((attempt) => attempt + 1);
  }

  function goToSection(id) {
    navigate("landing");
    requestAnimationFrame(() => {
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    });
  }

  const auth = session ? {
    label: "Log out",
    action: async () => {
      const { error } = await supabase.auth.signOut();
      if (error) {
        window.alert("Couldn’t log out. Please try again.");
        return;
      }
      navigate("landing");
    },
  } : null;

  if (user && signupUserId === user.id) {
    return (
      <div className="app-root">
        <style>{CSS}</style>
        <FinishSignup
          key={user.id}
          email={user.email}
          metadata={user.user_metadata}
          onSignOut={auth.action}
          onSave={async (details) => {
            const googleIntent = user.app_metadata?.providers?.includes("google") ? getGoogleIntent() : null;
            const profile = await ensureProfile(user, googleIntent, details);
            if (!profile) throw new Error("Missing sign-up details");
            activateProfile(profile, googleIntent, true);
          }}
        />
      </div>
    );
  }

  return (
    <div className="app-root">
      <style>{CSS}</style>
      <MarketplaceHeader view={view} nav={nav} auth={auth} onNavigate={navigate}
        onHow={() => goToSection("how-it-works")} />

      <main>
        {view === "about" && <MarketplaceAbout onHow={() => goToSection("how-it-works")} />}
        {view === "mission" && <MarketplaceMission />}
        {accountDeleted && <p className="page" role="status">Your Ghar Ka Khana account was deleted.</p>}
        {user && profileError && (
          <div className="page">
            <p className="auth-error" role="alert">
              We couldn’t load your account profile. Please try again. Reference: profile-{profileError}.
            </p>
            <button className="btn-sm btn-ghost" onClick={() => setProfileAttempt((attempt) => attempt + 1)}>
              Retry profile setup
            </button>
          </div>
        )}
        {view === "auth" && session === null && (
          <AuthPage key={authEntryRole} entryRole={authEntryRole} googleReturnError={googleReturnError} onBack={() => navigate("landing")} />
        )}
        {view === "auth" && session !== null && !profileError && (
          <p className="page" role="status">{user ? "Loading your profile…" : "Checking your session…"}</p>
        )}
        {view === "landing" && (
          <MarketplaceHome
            goSearch={(filters) => {
              setHomeFilters(filters);
              setSelectedArea(filters.pincode ? { ...EMPTY_SEARCH_AREA, pincode: filters.pincode } : null);
              if (!user) {
                try { sessionStorage.setItem("gkk:search", JSON.stringify(filters)); } catch { /* Keep in memory. */ }
              }
              navigate("discover");
            }}
            apiBase={API_BASE}
            mapCook={mapApiCook}
            goDiscover={() => navigate("discover")}
            goCook={() => navigate("cook")}
            customerRequests={isCook ? <CustomerRequests key={user.id} userId={user.id} onOpenChat={openRequest} /> : null}
            goRequests={() => navigate("myrequests")}
            onOpenCook={isCustomer ? (c) => {
              setActiveCook(c);
              navigate("profile");
            } : undefined}
          />
        )}
        {view === "discover" && role === "cook" && (
          <div className="page center-page">
            <div className="sent-card">
              <h2>This page is for customers</h2>
              <p className="muted">
                You're logged in as a home cook — customers find you through your
                listing. Open your cook dashboard to manage your profile.
              </p>
              <button className="btn btn-rust" onClick={() => setView("cook")}>
                Open cook dashboard
              </button>
            </div>
          </div>
        )}
        {view === "discover" && user && role === "customer" && (
          <Discover
            filters={homeFilters}
            myCoords={myCoords}
            area={selectedArea ?? { ...EMPTY_SEARCH_AREA, pincode: profilePincode }}
            onAreaChange={setSelectedArea}
            onOpenCook={(c) => {
              setActiveCook(c);
              setView("profile");
            }}
          />
        )}
        {view === "profile" && isCustomer && activeCook && (
          <Profile
            key={activeCook.id}
            cook={activeCook}
            existingRequest={requests.find((request) =>
              request.cook_id === activeCook.id && ["pending", "accepted"].includes(request.status)
            )}
            requestStatus={requestStatus}
            onRetryRequests={retryRequests}
            onOpenChat={openRequest}
            onBack={() => setView("discover")}
            onConnect={(isTrial) => { setTrial(isTrial); navigate("connect"); }}
          />
        )}
        {view === "connect" && isCustomer && activeCook && (
          <Connect
            trial={trial}
            cook={activeCook}
            customerId={customerId}
            onBack={() => setView("profile")}
            onSent={rememberRequest}
            onViewChat={() => setView("chat")}
          />
        )}
        {view === "myrequests" && isCook && (
          <section className="page">
            <h1>Customer requests</h1>
            <CustomerRequests key={user.id} userId={user.id} onOpenChat={openRequest} />
          </section>
        )}
        {view === "myrequests" && isCustomer && (
          <MyRequests
            requests={requests}
            status={requestStatus}
            onRetry={retryRequests}
            onOpenChat={openRequest}
          />
        )}
        {view === "chat" && hasProfile && activeRequestId && (
          <Chat
            requestId={activeRequestId}
            viewerId={user.id}
            onHome={() => setView("landing")}
          />
        )}
        {view === "editprofile" && (
          <EditProfile
            session={session}
            onBack={() => setView("landing")}
            onLocationSaved={setMyCoords}
            onPincodeSaved={(pincode) => {
              setProfilePincode(pincode);
              setSelectedArea(null);
            }}
            onAccountDeleted={() => {
              setSession(null);
              setActiveCook(null);
              setActiveRequestId(null);
              navigate("landing");
              setAccountDeleted(true);
            }}
          />
        )}
        {view === "cook" && user && !(!role && profileError) && (
          <CookSide
            session={session}
            role={role}
            onBack={() => setView("landing")}
            onBecomeCook={becomeCook}
            onPincodeSaved={(pincode) => {
              setProfilePincode(pincode);
              setSelectedArea(null);
            }}
            onOpenChat={(id) => {
              setActiveRequestId(id);
              setView("chat");
            }}
          />
        )}
      </main>

      <MarketplaceFooter onNavigate={navigate} onHow={() => goToSection("how-it-works")}
        onHelp={() => goToSection("faq")} />

      {session && (
        <nav className="mobile-nav">
          <button className={view === "landing" ? "active" : ""} onClick={() => navigate("landing")}><span>Home</span></button>
          {role === "customer" && (
            <button className={view === "discover" ? "active" : ""} onClick={() => navigate("discover")}><span>Discover</span></button>
          )}
          {role === "cook" && (
            <button className={view === "cook" ? "active" : ""} onClick={() => navigate("cook")}><span>Cook</span></button>
          )}
          <button className={view === "myrequests" ? "active" : ""} onClick={() => navigate("myrequests")}><span>Requests</span></button>
          <button className={view === "editprofile" ? "active" : ""} onClick={() => navigate("editprofile")}><span>Profile</span></button>
        </nav>
      )}
    </div>
  );
}

/* ---------------------------- styles ---------------------------- */
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@500&display=swap');

*{box-sizing:border-box}
.app-root{background:var(--bg); color:var(--ink); line-height:1.5;}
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

.page{max-width:880px; margin:0 auto; padding:28px 20px 64px;}
.center-page{display:flex; align-items:center; justify-content:center; min-height:60vh;}

.btn{border-radius:999px; padding:12px 22px; font-weight:600; font-size:15px; border:2px solid transparent; transition:transform .12s ease;}
.btn:active{transform:scale(.97);}
.btn-rust{background:var(--rust); color:#fff;}
.btn-rust:hover{background:var(--rust-dark);}
.btn-rust:disabled{background:var(--steel); cursor:not-allowed;}
.btn-ghost{background:transparent; border-color:var(--ink); color:var(--ink);}
.btn-block{width:100%; text-align:center; display:block;}
.btn-sm{border-radius:999px; padding:7px 14px; font-size:13px; font-weight:600; border:2px solid transparent;}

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
.filters{
  --filter-canvas:#F8F5EF;
  --filter-surface:#FFFDF9;
  --filter-text:#625F56;
  --filter-olive:#353E30;
  --filter-selected:#E9EEE5;
  --filter-divider:#E4DED3;
  --filter-control:#8E8373;
  --filter-focus:#526B48;
  display:flex; flex-wrap:wrap; gap:18px; padding:16px; background:var(--filter-surface); border:1px solid var(--filter-divider); border-radius:16px; margin:16px 0 24px;}
.filter-group{display:flex; flex-direction:column; gap:6px;}
.filter-group>span{font-size:.875rem; line-height:1.25rem; font-weight:600; color:var(--filter-text);}
.pill-set{display:flex; gap:6px; flex-wrap:wrap;}
.pill{border-radius:999px; padding:6px 14px; font-size:13px; border:1.5px solid var(--line); background:var(--bg); color:var(--ink-soft); font-weight:500;}
.filters .pill{min-width:44px; min-height:44px; background:var(--filter-canvas); border-color:var(--filter-control); color:var(--filter-text);}
.filters .pill-active{background:var(--filter-selected); border-color:var(--filter-olive); color:var(--filter-olive);}
.filters .pill:hover{border-color:var(--filter-olive); color:var(--filter-olive);}
.app-root .filters .pill:focus-visible{outline-color:var(--filter-focus); outline-offset:2px;}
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

/* connect / form */
.form-block{margin-bottom:18px;}
.form-block>label{display:block; font-family:'IBM Plex Mono',monospace; font-size:12px; text-transform:uppercase; color:var(--ink-soft); margin-bottom:8px;}
.form-block textarea{width:100%; border:1.5px solid var(--line); border-radius:12px; padding:12px; font-family:inherit; font-size:14px; background:var(--card); resize:vertical;}
.sent-card{text-align:center; max-width:420px;}
.auth-card{background:var(--card); border:1px solid var(--line); border-radius:var(--market-radius); padding:clamp(22px,5vw,36px); max-width:440px; width:100%; box-shadow:var(--market-shadow);}
.auth-card h1{font-weight:800; letter-spacing:-.045em; margin-bottom:18px;}
.auth-divider{display:flex; align-items:center; gap:12px; margin:15px 0; color:var(--ink-soft); font-size:13px;}
.auth-divider::before,.auth-divider::after{content:""; flex:1; height:1px; background:var(--line);}
.auth-email-hint{margin:0 0 18px; overflow-wrap:anywhere;}
.auth-code-actions{display:flex; flex-wrap:wrap; gap:8px; margin-top:14px;}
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
.account-removal{max-width:480px;}
.account-removal h2{font-size:22px;}
.account-removal > p{margin-bottom:14px;}
.account-removal-confirmation{display:flex; align-items:center; gap:10px; min-height:44px; margin-bottom:14px; cursor:pointer;}
.account-removal-confirmation input{width:18px; height:18px; margin:0; flex-shrink:0; accent-color:var(--rust);}
.account-removal-actions{display:flex; flex-wrap:wrap; gap:8px;}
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
.req-row{display:flex; flex-wrap:wrap; align-items:center; gap:12px; margin-top:12px;}
.req-info{display:flex; flex-direction:column; flex:1;}
.req-actions{display:flex; gap:8px;}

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
}

@media (max-width:720px){
  .cook-grid{grid-template-columns:1fr;}
  .profile-grid{grid-template-columns:1fr;}
  .profile-head{flex-direction:column; align-items:flex-start;}
}
`;
