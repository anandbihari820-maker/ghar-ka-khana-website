import { useEffect, useState } from "react";
import { supabase, authenticatedFetch } from "./supabaseClient";

export default function ArrangementReview({ arrangementId, customerId }) {
  const [review, setReview] = useState(null);
  const [rating, setRating] = useState("");
  const [comment, setComment] = useState("");
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    setError("");
    supabase.from("reviews").select("id, food, comment")
      .eq("arrangement_id", arrangementId).eq("customer_id", customerId)
      .order("created_at").order("id").limit(1).abortSignal(controller.signal).maybeSingle()
      .then(({ data, error }) => {
        if (controller.signal.aborted) return;
        setReview(data);
        setStatus(error ? "error" : "ready");
      });
    return () => controller.abort();
  }, [arrangementId, customerId, attempt]);

  async function submit(event) {
    event.preventDefault();
    if (status !== "ready" || review) return;
    setStatus("saving");
    setError("");
    try {
      const { data, error } = await supabase.rpc("submit_arrangement_review", {
        p_arrangement_id: arrangementId,
        p_food: Number(rating),
        p_comment: comment,
      }).single();
      if (error || !data?.id) throw error ?? new Error("Missing review");
      setReview(data);
    } catch (failure) {
      setError(failure?.code === "PT403"
        ? "A confirmed meal arrangement is required to leave a review."
        : "We couldn’t post your review. Try again.");
    } finally {
      setStatus("ready");
    }
  }

  return (
    <section className="arrangement-card" aria-labelledby="arrangement-review-title">
      <h3 id="arrangement-review-title">{review ? "Your review" : "Review this cook"}</h3>
      {status === "loading" && <p role="status" className="muted small">Loading review…</p>}
      {status === "error" && (
        <>
          <p role="alert" className="auth-error">We couldn’t check your review.</p>
          <button type="button" className="btn-sm btn-ghost" onClick={() => setAttempt((next) => next + 1)}>Retry review</button>
        </>
      )}
      {review && (
        <>
          <p><b>{review.food} out of 5</b> · Published</p>
          {review.comment && <p>{review.comment}</p>}
        </>
      )}
      {!review && (status === "ready" || status === "saving") && (
        <form onSubmit={submit}>
          <div className="form-block">
            <label htmlFor="review-rating">Food rating</label>
            <select id="review-rating" className="text-input" required value={rating}
              disabled={status === "saving"} onChange={(event) => setRating(event.target.value)}>
              <option value="">Choose a rating</option>
              {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} out of 5</option>)}
            </select>
          </div>
          <div className="form-block">
            <label htmlFor="review-comment">Comment (optional)</label>
            <textarea id="review-comment" rows={3} maxLength={1000} value={comment}
              disabled={status === "saving"} onChange={(event) => setComment(event.target.value)} />
          </div>
          <p className="muted small">Your rating and comment appear on the cook’s profile.</p>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="btn btn-rust" disabled={status === "saving"}>
            {status === "saving" ? "Posting…" : "Post review"}
          </button>
        </form>
      )}
    </section>
  );
}

export function CookReviews({ apiBase, cookId }) {
  const [reviews, setReviews] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    authenticatedFetch(`${apiBase}/api/cooks/${cookId}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Could not load reviews.");
        return response.json();
      })
      .then((data) => {
        if (!Array.isArray(data.reviews)) throw new Error("Unexpected review data.");
        if (!controller.signal.aborted) setReviews(data.reviews);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [apiBase, cookId, attempt]);

  return (
    <section className="rating-block" aria-labelledby="cook-reviews-title">
      <h3 id="cook-reviews-title">Customer reviews</h3>
      {error ? (
        <>
          <p role="alert" className="auth-error">We couldn’t load the reviews.</p>
          <button type="button" className="btn-sm btn-ghost" onClick={() => setAttempt((next) => next + 1)}>Retry reviews</button>
        </>
      ) : !reviews ? (
        <p role="status" className="muted small">Loading reviews…</p>
      ) : reviews.length === 0 ? (
        <p className="muted small">No reviews yet.</p>
      ) : reviews.map((review) => (
        <article className="cook-review" key={review.id}>
          <b>{review.food} out of 5</b>
          {review.comment && <p>{review.comment}</p>}
        </article>
      ))}
    </section>
  );
}
