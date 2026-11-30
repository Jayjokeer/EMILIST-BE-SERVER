"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const auth_validation_1 = require("../src/validations/auth.validation");
(0, node_test_1.default)("public user reviews query applies pagination and reputation defaults", () => {
    const req = { query: {} };
    let nextCalled = false;
    (0, auth_validation_1.validatePublicUserReviewsQuery)(req, {}, () => { nextCalled = true; });
    strict_1.default.equal(nextCalled, true);
    strict_1.default.deepEqual(req.query, { page: 1, limit: 10, sortBy: "newest", type: "all" });
});
(0, node_test_1.default)("public user reviews query accepts review type and pagination filters", () => {
    const req = {
        query: { page: "2", limit: "20", sortBy: "mostRelevant", type: "expert" },
    };
    let nextCalled = false;
    (0, auth_validation_1.validatePublicUserReviewsQuery)(req, {}, () => { nextCalled = true; });
    strict_1.default.equal(nextCalled, true);
    strict_1.default.deepEqual(req.query, { page: 2, limit: 20, sortBy: "mostRelevant", type: "expert" });
});
(0, node_test_1.default)("public user endpoints reject malformed user IDs", () => {
    const req = { params: { userId: "not-an-object-id" } };
    let statusCode;
    const res = {
        status(code) { statusCode = code; return this; },
        json() { return this; },
    };
    (0, auth_validation_1.validatePublicUserId)(req, res, () => {
        throw new Error("next must not be called for an invalid user ID");
    });
    strict_1.default.equal(statusCode, 400);
});
