"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const admin_material_service_1 = require("../src/services/admin-material.service");
(0, node_test_1.default)("material summary builds an inclusive custom range and adjacent comparison period", () => {
    const result = (0, admin_material_service_1.materialSummaryRange)(undefined, "2026-11-01", "2026-11-30");
    strict_1.default.equal(result.range, "custom");
    strict_1.default.equal(result.days, 30);
    strict_1.default.equal(result.currentStart.toISOString(), "2026-11-01T00:00:00.000Z");
    strict_1.default.equal(result.currentEnd.toISOString(), "2026-11-30T23:59:59.999Z");
    strict_1.default.equal(result.previousStart.toISOString(), "2026-10-02T00:00:00.000Z");
    strict_1.default.equal(result.previousEnd.toISOString(), "2026-11-01T00:00:00.000Z");
});
(0, node_test_1.default)("material summary retains named ranges when custom dates are absent", () => {
    const now = new Date("2026-11-30T12:00:00.000Z");
    const result = (0, admin_material_service_1.materialSummaryRange)("7d", undefined, undefined, now);
    strict_1.default.equal(result.range, "7d");
    strict_1.default.equal(result.days, 7);
});
