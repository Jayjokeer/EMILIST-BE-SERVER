"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const review_validation_1 = require("../src/validations/review.validation");
const validId = "64e1a2b3c4d5e6f7a8b9c0d1";
(0, node_test_1.default)("unified review validation accepts each supported target type", () => {
    for (const type of ["user", "expert", "material"]) {
        let nextCalled = false;
        const req = { params: { type, targetId: validId }, query: {} };
        const res = { status: () => res, json: () => undefined };
        (0, review_validation_1.validateReviewDetailsRequest)(req, res, () => { nextCalled = true; });
        strict_1.default.equal(nextCalled, true);
        strict_1.default.equal(req.query.page, 1);
        strict_1.default.equal(req.query.limit, 10);
        strict_1.default.equal(req.query.sortBy, "newest");
    }
});
(0, node_test_1.default)("unified review validation rejects unsupported types and malformed ids", () => {
    let responseStatus = 0;
    let responseBody;
    const req = { params: { type: "service", targetId: "bad-id" }, query: {} };
    const res = {
        status: (status) => { responseStatus = status; return res; },
        json: (body) => { responseBody = body; },
    };
    (0, review_validation_1.validateReviewDetailsRequest)(req, res, () => strict_1.default.fail("next must not be called"));
    strict_1.default.equal(responseStatus, 400);
    strict_1.default.equal(responseBody.status, "fail");
    strict_1.default.match(responseBody.message, /type/);
    strict_1.default.match(responseBody.message, /targetId/);
});
