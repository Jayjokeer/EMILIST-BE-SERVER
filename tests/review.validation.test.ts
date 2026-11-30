import test from "node:test";
import assert from "node:assert/strict";
import { validateReviewDetailsRequest } from "../src/validations/review.validation";

const validId = "64e1a2b3c4d5e6f7a8b9c0d1";

test("unified review validation accepts each supported target type", () => {
  for (const type of ["user", "expert", "material"]) {
    let nextCalled = false;
    const req: any = { params: { type, targetId: validId }, query: {} };
    const res: any = { status: () => res, json: () => undefined };
    validateReviewDetailsRequest(req, res, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal(req.query.page, 1);
    assert.equal(req.query.limit, 10);
    assert.equal(req.query.sortBy, "newest");
  }
});

test("unified review validation rejects unsupported types and malformed ids", () => {
  let responseStatus = 0;
  let responseBody: any;
  const req: any = { params: { type: "service", targetId: "bad-id" }, query: {} };
  const res: any = {
    status: (status: number) => { responseStatus = status; return res; },
    json: (body: any) => { responseBody = body; },
  };
  validateReviewDetailsRequest(req, res, () => assert.fail("next must not be called"));
  assert.equal(responseStatus, 400);
  assert.equal(responseBody.status, "fail");
  assert.match(responseBody.message, /type/);
  assert.match(responseBody.message, /targetId/);
});
