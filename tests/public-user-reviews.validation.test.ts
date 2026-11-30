import test from "node:test";
import assert from "node:assert/strict";
import {
  validatePublicUserId,
  validatePublicUserReviewsQuery,
} from "../src/validations/auth.validation";

test("public user reviews query applies pagination and reputation defaults", () => {
  const req: any = { query: {} };
  let nextCalled = false;

  validatePublicUserReviewsQuery(req, {} as any, () => { nextCalled = true; });

  assert.equal(nextCalled, true);
  assert.deepEqual(req.query, { page: 1, limit: 10, sortBy: "newest", type: "all" });
});

test("public user reviews query accepts review type and pagination filters", () => {
  const req: any = {
    query: { page: "2", limit: "20", sortBy: "mostRelevant", type: "expert" },
  };
  let nextCalled = false;

  validatePublicUserReviewsQuery(req, {} as any, () => { nextCalled = true; });

  assert.equal(nextCalled, true);
  assert.deepEqual(req.query, { page: 2, limit: 20, sortBy: "mostRelevant", type: "expert" });
});

test("public user endpoints reject malformed user IDs", () => {
  const req: any = { params: { userId: "not-an-object-id" } };
  let statusCode: number | undefined;
  const res: any = {
    status(code: number) { statusCode = code; return this; },
    json() { return this; },
  };

  validatePublicUserId(req, res, () => {
    throw new Error("next must not be called for an invalid user ID");
  });

  assert.equal(statusCode, 400);
});
