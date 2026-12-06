// Public reviews left by real visitors. They expire after 7 days; the stories shown by default are not stored here.
export const REVIEW_DAYS = 7;
export const reviewSchema = `CREATE TABLE IF NOT EXISTS platform_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, country text NOT NULL,
 business text, rating int NOT NULL CHECK(rating BETWEEN 1 AND 5), comment text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS platform_reviews_created ON platform_reviews(created_at DESC);`;
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };

export function reviewInput(body) {
  const text = (key, max, required = true) => {
    const value = typeof body[key] === 'string' ? body[key].trim().replace(/\s+/g, ' ') : '';
    if (required && !value) fail(`Invalid ${key}`);
    if (value.length > max) fail(`Invalid ${key}`);
    return value;
  };
  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) fail('Invalid rating');
  const comment = typeof body.comment === 'string' ? body.comment.trim() : '';
  if (comment.length < 10 || comment.length > 500) fail('Invalid comment');
  return { name: text('name', 60), country: text('country', 60), business: text('business', 80, false) || null, rating, comment };
}

async function purge(registry) {
  await registry.control.query(`DELETE FROM platform_reviews WHERE created_at < now() - interval '${REVIEW_DAYS} days'`);
}

export async function listReviews(registry) {
  await purge(registry);
  const { rows } = await registry.control.query(
    'SELECT id,name,country,business,rating,comment,created_at FROM platform_reviews ORDER BY created_at DESC LIMIT 50');
  return { expires_in_days: REVIEW_DAYS, reviews: rows };
}

export async function submitReview(registry, body) {
  const value = reviewInput(body);
  await purge(registry);
  const { rows: [{ total }] } = await registry.control.query('SELECT count(*)::int AS total FROM platform_reviews');
  if (total >= 200) fail('Reviews are full, try again later', 429);
  await registry.control.query(
    'INSERT INTO platform_reviews(name,country,business,rating,comment) VALUES($1,$2,$3,$4,$5)',
    [value.name, value.country, value.business, value.rating, value.comment]);
  return { received: true };
}
