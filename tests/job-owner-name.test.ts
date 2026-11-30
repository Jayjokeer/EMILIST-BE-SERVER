import test from "node:test";
import assert from "node:assert/strict";
import { resolveJobOwnerName } from "../src/services/job.service";
import { jobCancellationBlockReason } from "../src/services/job.service";
import { JobStatusEnum, MilestonePaymentStatus } from "../src/enums/jobs.enum";

test("job owner name uses first and last names", () => {
  assert.equal(
    resolveJobOwnerName({ firstName: "John", lastName: "Doe", userName: "johnny" }),
    "John Doe",
  );
});

test("job owner name supports incomplete legacy profiles", () => {
  assert.equal(resolveJobOwnerName({ userName: "johnny" }), "johnny");
  assert.equal(resolveJobOwnerName({ email: "john@example.com" }), "john");
  assert.equal(resolveJobOwnerName(null), null);
});

test("job cancellation permits unpaid work and blocks financially committed work", () => {
  assert.equal(jobCancellationBlockReason({
    status: JobStatusEnum.active,
    milestones: [{ paymentStatus: MilestonePaymentStatus.unpaid, invoice: {} }],
  }), null);
  assert.match(jobCancellationBlockReason({
    status: JobStatusEnum.active,
    milestones: [{ paymentStatus: MilestonePaymentStatus.processing, invoice: {} }],
  }) || "", /paid or processing milestone/i);
});

test("job cancellation blocks completed jobs and unresolved disputes", () => {
  assert.match(jobCancellationBlockReason({ status: JobStatusEnum.complete }) || "", /completed or closed/i);
  assert.match(jobCancellationBlockReason({
    status: JobStatusEnum.active,
    milestones: [{ paymentStatus: MilestonePaymentStatus.unpaid, invoice: { disputeStatus: "open" } }],
  }) || "", /resolve all milestone disputes/i);
});
