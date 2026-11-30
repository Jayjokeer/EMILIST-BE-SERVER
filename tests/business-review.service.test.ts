import test from "node:test";
import assert from "node:assert/strict";
import { buildRatingBreakdown, buildReviewPagination, normalizeBusinessReview } from "../src/services/review.service";

test("business reviews expose reviewer identity, image, note, and timestamp", () => {
  const createdAt = new Date("2026-11-18T12:00:00.000Z");
  const review = normalizeBusinessReview({
    _id: "review-1",
    rating: 5,
    comment: "Excellent work",
    createdAt,
    user: {
      _id: "user-1",
      firstName: "Jane",
      lastName: "Doe",
      userName: "janedoe",
      displayImage: "https://cdn.example.com/jane.jpg",
    },
  });

  assert.equal(review.user.fullName, "Jane Doe");
  assert.equal(review.user.displayImage, "https://cdn.example.com/jane.jpg");
  assert.equal(review.user.profileImage, "https://cdn.example.com/jane.jpg");
  assert.equal(review.note, "Excellent work");
  assert.equal(review.reviewedAt, createdAt);
});

test("deleted reviewers and empty review notes receive safe fallbacks", () => {
  const review = normalizeBusinessReview({ rating: 4, user: null });
  assert.equal(review.user.fullName, "Emilist user");
  assert.equal(review.user.displayImage, null);
  assert.equal(review.note, "");
  assert.equal(review.reviewedAt, null);
});

test("business rating breakdown is ordered for the UI and includes percentages", () => {
  assert.deepEqual(buildRatingBreakdown({ 5: 3, 4: 1, 3: 0, 2: 0, 1: 1 }, 5), [
    { rating: 5, label: "5 Stars", count: 3, percentage: 60 },
    { rating: 4, label: "4 Stars", count: 1, percentage: 20 },
    { rating: 3, label: "3 Stars", count: 0, percentage: 0 },
    { rating: 2, label: "2 Stars", count: 0, percentage: 0 },
    { rating: 1, label: "1 Star", count: 1, percentage: 20 },
  ]);
});

test("business rating breakdown returns safe zeros when there are no reviews", () => {
  assert.deepEqual(buildRatingBreakdown({}, 0).map(({ count, percentage }) => ({ count, percentage })), [
    { count: 0, percentage: 0 },
    { count: 0, percentage: 0 },
    { count: 0, percentage: 0 },
    { count: 0, percentage: 0 },
    { count: 0, percentage: 0 },
  ]);
});

test("business review pagination exposes navigation metadata", () => {
  assert.deepEqual(buildReviewPagination(2, 3, 8), {
    page: 2,
    limit: 3,
    total: 8,
    pages: 3,
    hasNextPage: true,
    hasPreviousPage: true,
  });
});
