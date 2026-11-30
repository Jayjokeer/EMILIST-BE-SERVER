"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const job_service_1 = require("../src/services/job.service");
const job_service_2 = require("../src/services/job.service");
const jobs_enum_1 = require("../src/enums/jobs.enum");
(0, node_test_1.default)("job owner name uses first and last names", () => {
    strict_1.default.equal((0, job_service_1.resolveJobOwnerName)({ firstName: "John", lastName: "Doe", userName: "johnny" }), "John Doe");
});
(0, node_test_1.default)("job owner name supports incomplete legacy profiles", () => {
    strict_1.default.equal((0, job_service_1.resolveJobOwnerName)({ userName: "johnny" }), "johnny");
    strict_1.default.equal((0, job_service_1.resolveJobOwnerName)({ email: "john@example.com" }), "john");
    strict_1.default.equal((0, job_service_1.resolveJobOwnerName)(null), null);
});
(0, node_test_1.default)("job cancellation permits unpaid work and blocks financially committed work", () => {
    strict_1.default.equal((0, job_service_2.jobCancellationBlockReason)({
        status: jobs_enum_1.JobStatusEnum.active,
        milestones: [{ paymentStatus: jobs_enum_1.MilestonePaymentStatus.unpaid, invoice: {} }],
    }), null);
    strict_1.default.match((0, job_service_2.jobCancellationBlockReason)({
        status: jobs_enum_1.JobStatusEnum.active,
        milestones: [{ paymentStatus: jobs_enum_1.MilestonePaymentStatus.processing, invoice: {} }],
    }) || "", /paid or processing milestone/i);
});
(0, node_test_1.default)("job cancellation blocks completed jobs and unresolved disputes", () => {
    strict_1.default.match((0, job_service_2.jobCancellationBlockReason)({ status: jobs_enum_1.JobStatusEnum.complete }) || "", /completed or closed/i);
    strict_1.default.match((0, job_service_2.jobCancellationBlockReason)({
        status: jobs_enum_1.JobStatusEnum.active,
        milestones: [{ paymentStatus: jobs_enum_1.MilestonePaymentStatus.unpaid, invoice: { disputeStatus: "open" } }],
    }) || "", /resolve all milestone disputes/i);
});
