"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fetchJobLeads = exports.fetchAllLikedJobs = exports.fetchAllJobsAdmin = exports.fetchAllUserJobsAdmin = exports.fetchAllJobsForAdminDashboard = exports.projectAnalytics = exports.fetchProjectCounts = exports.fetchJobCount = exports.jobAnalytics = exports.formatJobAnalyticsResponse = exports.summarizeJobAnalyticsPeriod = exports.fetchUserApplications = exports.fetchUserJobApplications = exports.fetchJobByUserIdAndStatus = exports.setJobListing = exports.fetchJobApplicants = exports.deleteJobById = exports.deleteJobApplication = exports.unlikeJob = exports.fetchLikedJobs = exports.createJobLike = exports.ifLikedJob = exports.fetchJobByIdWithDetails = exports.fetchJobByIdWithUserId = exports.fetchJobById = exports.fetchAllJobs = exports.fetchAllUserJobs = exports.createJob = exports.buildListedLifecycleScope = exports.withJobsDisplayStatus = exports.withJobDisplayStatus = exports.resolveJobDisplayStatus = exports.milestonePaymentBreakdown = exports.attachMilestonePaymentReferences = exports.serializeMilestoneWithInvoiceDate = exports.rejectCompletedMilestone = exports.raiseMilestoneInvoice = exports.jobContractClosureSummary = exports.hasUnresolvedMilestoneDispute = exports.jobDisputeSummary = exports.areAllMilestonesCompletedAndPaid = exports.activateAcceptedApplication = exports.resolveJobLifecycleStatus = exports.calculateJobDueDate = exports.getJobLifecycleStartDate = exports.normalizeProjectStatus = exports.normalizeJobStatus = exports.hasBlockingJobTransaction = exports.jobCancellationBlockReason = exports.resolveJobOwnerName = void 0;
exports.fetchJobsByUserId = exports.jobCreatedAtSort = exports.buildVisibleJobsQuery = exports.fetchAllRecurringJobs = exports.activePendingJobs = exports.findRecurringJobsWithReminders = exports.findRecurringJobsDue = exports.deactivateRecurringJobBySourceJob = exports.fetchRecurringJobBySourceJob = exports.createRecurringJob = exports.updateMilestone = void 0;
const jobs_model_1 = __importDefault(require("../models/jobs.model"));
const joblike_model_1 = __importDefault(require("../models/joblike.model"));
const project_model_1 = __importDefault(require("../models/project.model"));
const error_1 = require("../errors/error");
const jobs_enum_1 = require("../enums/jobs.enum");
const project_enum_1 = require("../enums/project.enum");
const date_fns_1 = require("date-fns");
const moment_1 = __importDefault(require("moment"));
const userService = __importStar(require("./auth.service"));
const mongoose_1 = require("mongoose");
const business_model_1 = __importDefault(require("../models/business.model"));
const recurring_job_model_1 = __importDefault(require("../models/recurring-job.model"));
const reviewService = __importStar(require("./review.service"));
const jobAttentionService = __importStar(require("./job-attention.service"));
const transaction_model_1 = __importDefault(require("../models/transaction.model"));
const transaction_enum_1 = require("../enums/transaction.enum");
const resolveJobOwnerName = (owner) => {
    if (!owner)
        return null;
    const fullName = [owner.firstName, owner.lastName]
        .filter((value) => typeof value === "string" && value.trim())
        .map((value) => value.trim())
        .join(" ");
    if (fullName)
        return fullName;
    if (typeof owner.fullName === "string" && owner.fullName.trim())
        return owner.fullName.trim();
    if (typeof owner.userName === "string" && owner.userName.trim())
        return owner.userName.trim();
    if (typeof owner.email === "string" && owner.email.includes("@"))
        return owner.email.split("@")[0];
    return null;
};
exports.resolveJobOwnerName = resolveJobOwnerName;
const jobCancellationBlockReason = (job) => {
    if (!job)
        return "Job not found";
    if (job.status === jobs_enum_1.JobStatusEnum.cancelled)
        return "Job has already been cancelled";
    if (job.isClosed || job.status === jobs_enum_1.JobStatusEnum.complete) {
        return "A completed or closed job cannot be cancelled";
    }
    const milestones = Array.isArray(job.milestones) ? job.milestones : [];
    if (milestones.some((milestone) => milestone?.invoice?.disputeStatus === "open")) {
        return "Resolve all milestone disputes before cancelling this job";
    }
    if (milestones.some((milestone) => [jobs_enum_1.MilestonePaymentStatus.paid, jobs_enum_1.MilestonePaymentStatus.processing].includes(milestone?.paymentStatus))) {
        return "A job with a paid or processing milestone cannot be cancelled; contact support instead";
    }
    return null;
};
exports.jobCancellationBlockReason = jobCancellationBlockReason;
const hasBlockingJobTransaction = async (jobId) => {
    const transaction = await transaction_model_1.default.exists({
        jobId,
        serviceType: transaction_enum_1.ServiceEnum.job,
        status: { $in: [transaction_enum_1.TransactionEnum.pending, transaction_enum_1.TransactionEnum.processing, transaction_enum_1.TransactionEnum.completed] },
    });
    return Boolean(transaction);
};
exports.hasBlockingJobTransaction = hasBlockingJobTransaction;
const normalizeJobStatus = (status) => {
    if (!status)
        return null;
    const value = String(status).toLowerCase().trim();
    if (value === 'pending')
        return jobs_enum_1.JobStatusEnum.listed;
    return status;
};
exports.normalizeJobStatus = normalizeJobStatus;
const normalizeProjectStatus = (status) => {
    if (!status)
        return null;
    const value = String(status).toLowerCase().trim();
    if (value === 'pending')
        return project_enum_1.ProjectStatusEnum.applied;
    return status;
};
exports.normalizeProjectStatus = normalizeProjectStatus;
const validDate = (value) => {
    if (!value)
        return null;
    const date = value instanceof Date ? new Date(value) : new Date(String(value));
    return Number.isNaN(date.getTime()) ? null : date;
};
const addDuration = (date, amount, period) => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0)
        return date;
    switch (String(period || '').toLowerCase()) {
        case 'hour':
        case 'hours': return (0, date_fns_1.add)(date, { hours: value });
        case 'day':
        case 'days': return (0, date_fns_1.add)(date, { days: value });
        case 'week':
        case 'weeks': return (0, date_fns_1.add)(date, { weeks: value });
        case 'month':
        case 'months': return (0, date_fns_1.add)(date, { months: value });
        case 'year':
        case 'years': return (0, date_fns_1.add)(date, { years: value });
        default: return date;
    }
};
/**
 * The accepted timestamp is the lifecycle source of truth. A future scheduled
 * date wins when work is not intended to begin immediately.
 */
const getJobLifecycleStartDate = (job) => {
    const acceptedAt = validDate(job?.acceptedAt);
    const legacyStart = validDate(job?.startDate);
    const scheduledStart = validDate(job?.jobSchedule?.startDate);
    const candidates = [acceptedAt, legacyStart, scheduledStart].filter((date) => Boolean(date));
    if (!candidates.length)
        return null;
    return new Date(Math.max(...candidates.map(date => date.getTime())));
};
exports.getJobLifecycleStartDate = getJobLifecycleStartDate;
/** Calculates one consistent due date for list, count and analytics endpoints. */
const calculateJobDueDate = (job) => {
    const start = (0, exports.getJobLifecycleStartDate)(job);
    if (!start)
        return null;
    const milestones = Array.isArray(job?.milestones) ? job.milestones : [];
    const milestonesWithDuration = milestones.filter((milestone) => Number(milestone?.timeFrame?.number) > 0 && milestone?.timeFrame?.period);
    if (milestonesWithDuration.length) {
        return milestonesWithDuration.reduce((dueDate, milestone) => addDuration(dueDate, Number(milestone.timeFrame.number), milestone.timeFrame.period), new Date(start));
    }
    if (Number(job?.jobDuration?.value) > 0 && job?.jobDuration?.unit) {
        return addDuration(new Date(start), Number(job.jobDuration.value), job.jobDuration.unit);
    }
    return validDate(job?.jobSchedule?.endDate) || validDate(job?.endDate);
};
exports.calculateJobDueDate = calculateJobDueDate;
const resolveJobLifecycleStatus = (job, now = new Date()) => {
    const status = (0, exports.normalizeJobStatus)(job?.status) || String(job?.status || '');
    if (status === jobs_enum_1.JobStatusEnum.overdue)
        return jobs_enum_1.JobStatusEnum.overdue;
    if (status !== jobs_enum_1.JobStatusEnum.active)
        return status;
    const dueDate = (0, exports.calculateJobDueDate)(job);
    return dueDate && dueDate.getTime() < now.getTime() ? jobs_enum_1.JobStatusEnum.overdue : jobs_enum_1.JobStatusEnum.active;
};
exports.resolveJobLifecycleStatus = resolveJobLifecycleStatus;
/** Applies every invariant required when an application becomes the assignee. */
const activateAcceptedApplication = (job, project, acceptedAt = new Date()) => {
    const effectiveAcceptedAt = validDate(project?.acceptedAt) || acceptedAt;
    project.status = project_enum_1.ProjectStatusEnum.accepted;
    project.acceptedAt = effectiveAcceptedAt;
    job.status = jobs_enum_1.JobStatusEnum.active;
    job.acceptedApplicationId = project._id;
    job.acceptedAt = effectiveAcceptedAt;
    if (!job.startDate)
        job.startDate = effectiveAcceptedAt;
    const firstOpenMilestone = (job.milestones || []).find((milestone) => milestone.status === jobs_enum_1.MilestoneEnum.pending);
    if (firstOpenMilestone)
        firstOpenMilestone.status = jobs_enum_1.MilestoneEnum.active;
    return { job, project };
};
exports.activateAcceptedApplication = activateAcceptedApplication;
const areAllMilestonesCompletedAndPaid = (milestones = []) => milestones.length > 0 && milestones.every(milestone => milestone.status === jobs_enum_1.MilestoneEnum.completed
    && milestone.paymentStatus === jobs_enum_1.MilestonePaymentStatus.paid);
exports.areAllMilestonesCompletedAndPaid = areAllMilestonesCompletedAndPaid;
const jobDisputeSummary = (milestones = []) => {
    const disputed = milestones.filter((milestone) => Boolean(milestone.invoice?.disputeTicketId));
    const unresolved = disputed.filter((milestone) => milestone.invoice?.disputeStatus === "open");
    return {
        hasDispute: disputed.length > 0,
        hasUnresolvedDispute: unresolved.length > 0,
        disputeCount: disputed.length,
        unresolvedCount: unresolved.length,
        disputedMilestoneIds: disputed.map((milestone) => String(milestone._id)),
        unresolvedMilestoneIds: unresolved.map((milestone) => String(milestone._id)),
        canCloseContract: unresolved.length === 0 && (0, exports.areAllMilestonesCompletedAndPaid)(milestones),
    };
};
exports.jobDisputeSummary = jobDisputeSummary;
const hasUnresolvedMilestoneDispute = (milestones = []) => (0, exports.jobDisputeSummary)(milestones).hasUnresolvedDispute;
exports.hasUnresolvedMilestoneDispute = hasUnresolvedMilestoneDispute;
const jobContractClosureSummary = (job, viewerUserId) => {
    const milestones = Array.isArray(job?.milestones) ? job.milestones : [];
    const hasMilestones = milestones.length > 0;
    const allMilestonesCompleted = hasMilestones && milestones.every((milestone) => milestone.status === jobs_enum_1.MilestoneEnum.completed);
    const allMilestonesPaid = hasMilestones && milestones.every((milestone) => milestone.paymentStatus === jobs_enum_1.MilestonePaymentStatus.paid);
    const hasUnresolvedDispute = (0, exports.hasUnresolvedMilestoneDispute)(milestones);
    const ownerId = String(job?.userId?._id || job?.userId || "");
    const isJobOwner = Boolean(viewerUserId) && ownerId === String(viewerUserId);
    const isAlreadyClosed = Boolean(job?.isClosed);
    const blockingReasons = [];
    if (!isJobOwner) {
        blockingReasons.push({ code: "not_job_owner", message: "Only the job owner can close this contract." });
    }
    if (isAlreadyClosed) {
        blockingReasons.push({ code: "already_closed", message: "This contract is already closed." });
    }
    if (!hasMilestones) {
        blockingReasons.push({ code: "no_milestones", message: "The contract must have at least one milestone." });
    }
    else {
        if (!allMilestonesCompleted) {
            blockingReasons.push({ code: "milestones_incomplete", message: "All milestones must be completed." });
        }
        if (!allMilestonesPaid) {
            blockingReasons.push({ code: "milestones_unpaid", message: "All milestones must be paid." });
        }
    }
    if (hasUnresolvedDispute) {
        blockingReasons.push({ code: "unresolved_dispute", message: "All milestone disputes must be resolved." });
    }
    return {
        canClose: blockingReasons.length === 0,
        isJobOwner,
        isAlreadyClosed,
        hasMilestones,
        allMilestonesCompleted,
        allMilestonesPaid,
        hasUnresolvedDispute,
        blockingReasons,
    };
};
exports.jobContractClosureSummary = jobContractClosureSummary;
const raiseMilestoneInvoice = (invoice, issuedAt = new Date(), invoiceId = new mongoose_1.Types.ObjectId()) => {
    if (!invoice.invoiceId)
        invoice.invoiceId = invoiceId;
    if (!invoice.issuedAt)
        invoice.issuedAt = issuedAt;
    invoice.invoiceRaised = true;
    invoice.reviewStatus = 'pending';
    return invoice;
};
exports.raiseMilestoneInvoice = raiseMilestoneInvoice;
const rejectCompletedMilestone = (milestone, reason, rejectedAt = new Date()) => {
    milestone.status = jobs_enum_1.MilestoneEnum.active;
    milestone.invoice.reviewStatus = 'rejected';
    milestone.invoice.rejectedAt = rejectedAt;
    milestone.invoice.rejectionReason = reason;
    return milestone;
};
exports.rejectCompletedMilestone = rejectCompletedMilestone;
const serializeMilestoneWithInvoiceDate = (milestone) => {
    const plain = typeof milestone?.toObject === 'function' ? milestone.toObject() : { ...milestone };
    plain.invoice = {
        ...(plain.invoice || {}),
        invoiceId: plain.invoice?.invoiceId ?? null,
        issuedAt: plain.invoice?.issuedAt ?? null,
    };
    return plain;
};
exports.serializeMilestoneWithInvoiceDate = serializeMilestoneWithInvoiceDate;
const attachMilestonePaymentReferences = (milestones, transactions) => {
    const latestByMilestone = new Map();
    for (const transaction of transactions) {
        const milestoneId = String(transaction.milestoneId || "");
        if (milestoneId && !latestByMilestone.has(milestoneId))
            latestByMilestone.set(milestoneId, transaction);
    }
    return milestones.map((milestone) => {
        const payment = latestByMilestone.get(String(milestone._id || ""));
        if (!payment?.reference)
            return milestone;
        return {
            ...milestone,
            paymentInfo: {
                ...(milestone.paymentInfo || {}),
                referenceId: payment.reference,
            },
        };
    });
};
exports.attachMilestonePaymentReferences = attachMilestonePaymentReferences;
const milestonePaymentBreakdown = (milestone, includeAdditionalAmount = false) => {
    const originalAmount = Number(milestone?.amount || 0);
    const requestedAdditionalAmount = Math.max(0, Number(milestone?.invoice?.additionalAmount || 0));
    const additionalAmount = includeAdditionalAmount ? requestedAdditionalAmount : 0;
    return {
        originalAmount,
        requestedAdditionalAmount,
        additionalAmount,
        includesAdditionalAmount: includeAdditionalAmount && requestedAdditionalAmount > 0,
        totalAmount: originalAmount + additionalAmount,
    };
};
exports.milestonePaymentBreakdown = milestonePaymentBreakdown;
// Display status depends on who is viewing the job:
// - applicant (non-owner) sees their own application's lens. Once accepted,
//   the job itself is active; the applicationStatus remains accepted.
// - creator (owner) sees the job lens: listed (no active applications) or in review.
const resolveJobDisplayStatus = (job, viewerUserId) => {
    const status = job?.status;
    const applications = Array.isArray(job?.applications) ? job.applications : [];
    const valueId = (value) => String(value?._id ?? value ?? '');
    const hasActiveApplication = applications.some((app) => {
        const appStatus = typeof app === 'string' ? null : String(app?.status || '').toLowerCase();
        return appStatus !== null && appStatus !== project_enum_1.ProjectStatusEnum.rejected && appStatus !== 'cancelled';
    });
    const isOwner = !!viewerUserId && valueId(job?.userId) === String(viewerUserId);
    if (isOwner) {
        if (status === jobs_enum_1.JobStatusEnum.pending)
            return jobs_enum_1.JobStatusEnum.listed;
        if ((status === jobs_enum_1.JobStatusEnum.listed || status === jobs_enum_1.JobStatusEnum.pending) && hasActiveApplication) {
            return jobs_enum_1.JobStatusEnum.in_review;
        }
        return status;
    }
    const mine = viewerUserId
        ? applications.find((app) => typeof app !== 'string' && valueId(app?.user) === String(viewerUserId))
        : undefined;
    const myStatus = mine ? String(mine?.status || '').toLowerCase() : null;
    if (myStatus === project_enum_1.ProjectStatusEnum.rejected || myStatus === 'rejected')
        return project_enum_1.ProjectStatusEnum.rejected;
    if (myStatus === project_enum_1.ProjectStatusEnum.accepted || myStatus === 'accepted') {
        return [jobs_enum_1.JobStatusEnum.active, jobs_enum_1.JobStatusEnum.paused, jobs_enum_1.JobStatusEnum.complete].includes(status)
            ? status
            : jobs_enum_1.JobStatusEnum.active;
    }
    if (myStatus === project_enum_1.ProjectStatusEnum.applied || myStatus === 'pending')
        return project_enum_1.ProjectStatusEnum.applied;
    if (myStatus)
        return myStatus;
    // Legacy records may have persisted `in review`. For everyone except the
    // owner and an applicant viewing their own application, the job is listed.
    if (status === jobs_enum_1.JobStatusEnum.pending || status === jobs_enum_1.JobStatusEnum.in_review) {
        return jobs_enum_1.JobStatusEnum.listed;
    }
    return status;
};
exports.resolveJobDisplayStatus = resolveJobDisplayStatus;
const withJobDisplayStatus = (job, viewerUserId) => {
    if (!job || typeof job !== 'object')
        return job;
    const plain = typeof job.toObject === 'function' ? job.toObject() : { ...job };
    plain.status = (0, exports.resolveJobDisplayStatus)(plain, viewerUserId);
    // Keep legacy `pending` readable for old clients while exposing the canonical value.
    if (plain.status === jobs_enum_1.JobStatusEnum.listed) {
        plain.legacyStatus = 'pending';
    }
    const contractClosure = (0, exports.jobContractClosureSummary)(plain, viewerUserId);
    plain.contractClosure = contractClosure;
    plain.disputeSummary = {
        ...(0, exports.jobDisputeSummary)(plain.milestones || []),
        canCloseContract: contractClosure.canClose,
    };
    plain.milestones = (plain.milestones || []).map((milestone) => ({
        ...milestone,
        hasDispute: Boolean(milestone.invoice?.disputeTicketId),
        hasUnresolvedDispute: milestone.invoice?.disputeStatus === "open",
    }));
    return plain;
};
exports.withJobDisplayStatus = withJobDisplayStatus;
const withJobsDisplayStatus = (jobs, viewerUserId) => jobs.map((job) => (0, exports.withJobDisplayStatus)(job, viewerUserId));
exports.withJobsDisplayStatus = withJobsDisplayStatus;
const buildListedLifecycleScope = () => ({
    status: { $in: [jobs_enum_1.JobStatusEnum.listed, jobs_enum_1.JobStatusEnum.pending, jobs_enum_1.JobStatusEnum.in_review] },
});
exports.buildListedLifecycleScope = buildListedLifecycleScope;
const withJobAttention = async (jobs, userId) => {
    const plainJobs = jobs.map(job => typeof job?.toObject === 'function' ? job.toObject() : { ...job });
    if (!userId) {
        return plainJobs.map(job => ({ ...job, attention: jobAttentionService.emptyAttentionSummary() }));
    }
    const respondedApplicationIds = plainJobs.flatMap(job => {
        const isOwner = String(job.userId?._id || job.userId || '') === String(userId);
        if (!isOwner || !Array.isArray(job.applications))
            return [];
        return job.applications
            .filter(jobAttentionService.ownerHasRespondedToApplication)
            .map((application) => String(application?._id || ''))
            .filter(Boolean);
    });
    await jobAttentionService.resolveRespondedApplicationAttention(userId, respondedApplicationIds);
    const summaries = await jobAttentionService.getJobAttentionSummaries(userId, plainJobs.map(job => String(job._id)));
    return plainJobs.map(job => ({
        ...job,
        ...(() => {
            const application = Array.isArray(job.applications)
                ? job.applications.find((item) => String(item?.user?._id || item?.user || '') === String(userId))
                : undefined;
            return application ? { applicationId: application._id, applicationStatus: application.status } : {};
        })(),
        attention: (() => {
            const summary = summaries.get(String(job._id)) || jobAttentionService.emptyAttentionSummary();
            const isOwner = String(job.userId?._id || job.userId || '') === String(userId);
            const applications = Array.isArray(job.applications) ? job.applications : [];
            const allApplicationsAnswered = applications.length > 0
                && applications.every(jobAttentionService.ownerHasRespondedToApplication);
            return isOwner && allApplicationsAnswered
                ? jobAttentionService.emptyAttentionSummary()
                : summary;
        })(),
    }));
};
const withApplicationAttention = async (jobs, userId) => {
    const contexts = jobs.map(job => {
        const plain = typeof job?.toObject === 'function' ? job.toObject() : { ...job };
        const applications = Array.isArray(plain.applications) ? plain.applications : [];
        const application = applications.find((item) => String(item?.user?._id || item?.user || '') === String(userId));
        return { plain, application };
    });
    const applicationIds = contexts.map(({ application }) => String(application?._id || '')).filter(Boolean);
    const summaries = await jobAttentionService.getApplicationAttentionSummaries(userId, applicationIds);
    return contexts.map(({ plain, application }) => ({
        ...plain,
        applicationId: application?._id || null,
        applicationStatus: application?.status || null,
        attention: application
            ? summaries.get(String(application._id)) || jobAttentionService.emptyAttentionSummary()
            : jobAttentionService.emptyAttentionSummary(),
    }));
};
const createJob = async (data) => {
    if (!data.status)
        data.status = jobs_enum_1.JobStatusEnum.listed;
    else if (String(data.status).toLowerCase() === 'pending')
        data.status = jobs_enum_1.JobStatusEnum.listed;
    return await jobs_model_1.default.create(data);
};
exports.createJob = createJob;
// Builds userId -> { averageRating, totalReviews } from each poster's Business profile
// (a job poster may also run a Business; posters without one simply get 0/0).
const buildPosterRatingMap = async (userIds) => {
    const uniqueIds = [...new Set(userIds.filter(Boolean))];
    if (uniqueIds.length === 0)
        return {};
    const businesses = await business_model_1.default.find({ userId: { $in: uniqueIds } })
        .select('userId reviews')
        .populate('reviews', 'rating');
    const map = {};
    for (const business of businesses) {
        const reviews = business.reviews || [];
        const totalReviews = reviews.length;
        const averageRating = totalReviews > 0
            ? reviews.reduce((sum, review) => sum + review.rating, 0) / totalReviews
            : 0;
        map[String(business.userId)] = {
            averageRating: parseFloat(averageRating.toFixed(2)),
            totalReviews,
        };
    }
    return map;
};
const fetchAllUserJobs = async (userId, page, limit, search = null, filters = {}) => {
    const skip = (page - 1) * limit;
    const userProjects = await project_model_1.default.find({ user: userId }).select('job');
    const appliedJobIds = userProjects.map((project) => project.job);
    const relationshipScope = {
        $or: [
            { userId },
            { _id: { $in: appliedJobIds } },
        ],
    };
    const listedLifecycleScope = (0, exports.buildListedLifecycleScope)();
    const searchCriteria = { $and: [relationshipScope, listedLifecycleScope] };
    if (search) {
        const searchRegex = new RegExp(search, 'i');
        const jobSchemaPaths = jobs_model_1.default.schema.paths;
        const stringFields = Object.keys(jobSchemaPaths).filter((field) => jobSchemaPaths[field].instance === 'String');
        searchCriteria.$and.push({
            $or: stringFields.map((field) => ({ [field]: { $regex: searchRegex } })),
        });
    }
    else {
        if (filters.title)
            searchCriteria.title = { $regex: new RegExp(filters.title, 'i') };
        if (filters.location)
            searchCriteria.location = { $regex: new RegExp(filters.location, 'i') };
        if (filters.category)
            searchCriteria.category = { $regex: new RegExp(filters.category, 'i') };
        if (filters.service)
            searchCriteria.service = { $regex: new RegExp(filters.service, 'i') };
    }
    const jobs = await jobs_model_1.default.find(searchCriteria)
        .populate('applications', 'status user counterOffers.madeByRole')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit);
    const totalJobs = await jobs_model_1.default.countDocuments(searchCriteria);
    const displayJobs = (0, exports.withJobsDisplayStatus)(jobs, userId);
    const jobsWithAttention = await withJobAttention(displayJobs, userId);
    return {
        jobs: jobsWithAttention,
        totalPages: Math.ceil(totalJobs / limit),
        currentPage: page,
        totalJobs,
    };
};
exports.fetchAllUserJobs = fetchAllUserJobs;
const fetchAllJobs = async (page, limit, userId, search, filters = {}) => {
    const skip = (page - 1) * limit;
    const searchCriteria = {
        type: { $ne: jobs_enum_1.JobType.direct },
        status: { $in: [jobs_enum_1.JobStatusEnum.listed, jobs_enum_1.JobStatusEnum.in_review, jobs_enum_1.JobStatusEnum.pending, "pending"] },
        isListed: true,
    };
    if (!search) {
        if (filters.title)
            searchCriteria.title = { $regex: new RegExp(filters.title, 'i') };
        if (filters.location)
            searchCriteria.location = { $regex: new RegExp(filters.location, 'i') };
        if (filters.category)
            searchCriteria.category = { $regex: new RegExp(filters.category, 'i') };
        if (filters.service)
            searchCriteria.service = { $regex: new RegExp(filters.service, 'i') };
        if (filters.description)
            searchCriteria.description = { $regex: new RegExp(filters.description, 'i') };
    }
    // JOB CATEGORY filter (multi-select)
    if (filters.categories && filters.categories.length > 0) {
        const categoryRegexes = filters.categories.map((c) => new RegExp(`^${c}$`, 'i'));
        searchCriteria.$and = (searchCriteria.$and || []).concat([
            { $or: [{ jobCategory: { $in: categoryRegexes } }, { category: { $in: categoryRegexes } }] },
        ]);
    }
    // JOB LOCATION filter (multi-select) - location is Mixed: legacy string or {address,lat,lng}
    if (filters.locations && filters.locations.length > 0) {
        const locationRegexes = filters.locations.map((l) => new RegExp(l, 'i'));
        searchCriteria.$and = (searchCriteria.$and || []).concat([
            { $or: [{ location: { $in: locationRegexes } }, { 'location.address': { $in: locationRegexes } }] },
        ]);
    }
    // PAYMENT (budget) min/max filter - amount lives on different fields depending on jobUrgency
    if (filters.minBudget !== undefined || filters.maxBudget !== undefined) {
        const range = {};
        if (filters.minBudget !== undefined)
            range.$gte = filters.minBudget;
        if (filters.maxBudget !== undefined)
            range.$lte = filters.maxBudget;
        searchCriteria.$and = (searchCriteria.$and || []).concat([
            {
                $or: [
                    { budget: range },
                    { 'totalBudget.amount': range },
                    { 'estimatedBudget.amount': range },
                    { 'recurringBudget.amount': range },
                ],
            },
        ]);
    }
    // NOTICE PERIOD filter (maps to jobUrgency: right_now/in_future/regularly)
    if (filters.jobUrgency) {
        searchCriteria.jobUrgency = filters.jobUrgency;
    }
    // EXPERIENCE LEVEL filter (multi-select)
    if (filters.experienceLevel && filters.experienceLevel.length > 0) {
        searchCriteria.experienceLevel = { $in: filters.experienceLevel };
    }
    if (userId) {
        const user = await userService.fetchUserMutedJobs(userId);
        if (user && user.mutedJobs && user.mutedJobs.length > 0) {
            searchCriteria._id = { $nin: user.mutedJobs };
        }
    }
    let jobsQuery;
    let totalJobs;
    if (search) {
        const words = search.trim().split(/\s+/);
        const regexList = words.map((word) => new RegExp(word, 'i'));
        const orConditions = [];
        const jobFields = ['title', 'location', 'category', 'service', 'description'];
        regexList.forEach((regex) => {
            jobFields.forEach((field) => {
                orConditions.push({ [field]: { $regex: regex } });
            });
            orConditions.push({ 'userId.userName': { $regex: regex } });
            orConditions.push({ 'userId.fullName': { $regex: regex } });
        });
        jobsQuery = await jobs_model_1.default.find({
            ...searchCriteria,
            $or: orConditions,
        })
            .populate({
            path: 'userId',
            select: 'userName fullName profileImage level uniqueId',
        })
            .populate('applications', 'status user')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit);
        totalJobs = await jobs_model_1.default.countDocuments({ ...searchCriteria,
            $or: orConditions,
        });
    }
    else {
        jobsQuery = await jobs_model_1.default.find(searchCriteria)
            .populate('userId', 'userName fullName profileImage level uniqueId')
            .populate('applications', 'status user')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit);
        totalJobs = await jobs_model_1.default.countDocuments(searchCriteria);
    }
    const jobs = jobsQuery;
    let likedJobIds = [];
    if (userId) {
        const likedJobs = await joblike_model_1.default.find({ user: userId }).select('job').lean();
        likedJobIds = likedJobs.map((like) => like.job.toString());
    }
    const posterRatingMap = await buildPosterRatingMap(jobs.map((job) => String(job.userId?._id ?? job.userId)));
    let jobsWithLikeStatus = jobs.map((job) => {
        const posterId = String(job.userId?._id ?? job.userId);
        return (0, exports.withJobDisplayStatus)({
            ...job.toObject(),
            liked: userId ? likedJobIds.includes(job._id.toString()) : false,
            applicantsCount: job.applications?.length ?? 0,
            milestonesCount: job.milestones?.length ?? 0,
            posterRating: posterRatingMap[posterId] ?? { averageRating: 0, totalReviews: 0 },
        }, userId);
    });
    // EMPLOYER (poster) RATING filter - applied post-fetch since rating is computed from Business.reviews
    if (filters.minRating !== undefined) {
        jobsWithLikeStatus = jobsWithLikeStatus.filter((job) => job.posterRating.averageRating >= filters.minRating);
    }
    jobsWithLikeStatus = await withJobAttention(jobsWithLikeStatus, userId);
    return {
        jobs: jobsWithLikeStatus,
        totalPages: Math.ceil(totalJobs / limit),
        currentPage: page,
        totalJobs,
    };
};
exports.fetchAllJobs = fetchAllJobs;
const fetchJobById = async (jobId) => {
    return await jobs_model_1.default.findById(jobId);
};
exports.fetchJobById = fetchJobById;
const fetchJobByIdWithUserId = async (jobId) => {
    return await jobs_model_1.default.findById(jobId)
        .populate({
        path: 'acceptedApplicationId',
        populate: { path: 'user', select: '_id' }
    });
};
exports.fetchJobByIdWithUserId = fetchJobByIdWithUserId;
const fetchJobByIdWithDetails = async (jobId, reviewsPage = 1, reviewsLimit = 5, viewerUserId) => {
    const job = await jobs_model_1.default.findById(jobId)
        .populate('userId', 'firstName lastName fullName userName email location level displayImage profileImage uniqueId')
        .populate({
        path: 'applications',
        select: '_id user status',
    });
    if (!job)
        throw new error_1.NotFoundError("Job not found!");
    const viewerId = viewerUserId ? String(viewerUserId) : "";
    const jobOwnerName = (0, exports.resolveJobOwnerName)(job.userId);
    const ownerId = String(job.userId?._id ?? job.userId);
    const acceptedProject = job.acceptedApplicationId
        ? await project_model_1.default.findById(job.acceptedApplicationId).select("user").lean()
        : null;
    const acceptedArtisanId = String(acceptedProject?.user?._id ?? acceptedProject?.user ?? "");
    const isAcceptedArtisan = Boolean(viewerId && acceptedArtisanId && viewerId === acceptedArtisanId);
    const ownerReview = isAcceptedArtisan
        ? await reviewService.findJobOwnerReview(String(job._id), viewerId, ownerId)
        : null;
    const hasReviewedJobOwner = Boolean(ownerReview);
    const creatorId = job.userId;
    const totalJobsPosted = await jobs_model_1.default.countDocuments({ userId: creatorId });
    const totalArtisansHired = await project_model_1.default.countDocuments({
        creator: creatorId,
        status: 'accepted',
    });
    const applicantsCount = job.applications?.length ?? 0;
    // Poster's Business profile (if any) drives the rating/reviews shown on the job detail page.
    const posterBusiness = await business_model_1.default.findOne({ userId: creatorId?._id ?? creatorId }).select('_id');
    const reviewsSummary = posterBusiness
        ? await reviewService.fetchReviewsForBusiness(String(posterBusiness._id), reviewsPage, reviewsLimit)
        : { averageRating: 0, numberOfRatings: 0, ratingDistribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }, reviews: [] };
    let milestones = [];
    let jobDueDate = null;
    if (job.startDate && (job.status === 'active' || job.status === 'paused')) {
        let cumulativeDays = 0;
        for (const milestone of job.milestones) {
            if (milestone.timeFrame.period === 'days') {
                cumulativeDays += parseInt(milestone.timeFrame.number, 10);
            }
        }
        jobDueDate = (0, date_fns_1.add)(job.startDate, { days: cumulativeDays });
        milestones = job.milestones.map((milestone) => ({
            ...(0, exports.serializeMilestoneWithInvoiceDate)(milestone),
            dueDate: (0, date_fns_1.add)(job.startDate, { days: cumulativeDays }),
        }));
    }
    else {
        milestones = job.milestones.map(exports.serializeMilestoneWithInvoiceDate);
    }
    const cardPayments = await transaction_model_1.default.find({
        jobId: job._id,
        milestoneId: { $in: milestones.map((milestone) => milestone._id) },
        serviceType: transaction_enum_1.ServiceEnum.job,
        paymentMethod: transaction_enum_1.PaymentMethodEnum.card,
        reference: { $exists: true, $ne: null },
        status: { $in: [transaction_enum_1.TransactionEnum.pending, transaction_enum_1.TransactionEnum.processing, transaction_enum_1.TransactionEnum.completed] },
    }).select("milestoneId reference createdAt").sort({ createdAt: -1 }).lean();
    milestones = (0, exports.attachMilestonePaymentReferences)(milestones, cardPayments);
    milestones = milestones.map((milestone) => ({
        ...milestone,
        hasDispute: Boolean(milestone.invoice?.disputeTicketId),
        hasUnresolvedDispute: milestone.invoice?.disputeStatus === "open",
    }));
    const displayJob = (0, exports.withJobDisplayStatus)(job, viewerUserId);
    const [jobWithAttention] = await withJobAttention([displayJob], viewerUserId);
    const publicJob = {
        ...jobWithAttention,
        jobOwnerName,
        jobOwner: jobWithAttention.userId && typeof jobWithAttention.userId === "object"
            ? {
                id: jobWithAttention.userId._id,
                name: jobOwnerName,
                firstName: jobWithAttention.userId.firstName ?? null,
                lastName: jobWithAttention.userId.lastName ?? null,
                displayImage: jobWithAttention.userId.displayImage
                    ?? jobWithAttention.userId.profileImage
                    ?? null,
            }
            : { id: jobWithAttention.userId, name: jobOwnerName },
        userId: jobWithAttention.userId && typeof jobWithAttention.userId === "object"
            ? {
                ...jobWithAttention.userId,
                fullName: jobOwnerName,
            }
            : jobWithAttention.userId,
        applicationId: jobWithAttention.applicationId ?? null,
        dueDate: jobDueDate,
        milestones,
        applicantsCount,
        milestonesCount: milestones.length,
        hasReviewedJobOwner,
        canReviewJobOwner: isAcceptedArtisan && Boolean(job.isClosed) && !hasReviewedJobOwner,
        jobOwnerReview: {
            eligible: isAcceptedArtisan,
            hasReviewed: hasReviewedJobOwner,
            canReview: isAcceptedArtisan && Boolean(job.isClosed) && !hasReviewedJobOwner,
            reviewId: ownerReview?._id ?? null,
            reviewedAt: ownerReview?.createdAt ?? null,
        },
    };
    delete publicJob.applications;
    return {
        job: publicJob,
        totalJobsPosted,
        totalArtisansHired,
        reviews: reviewsSummary,
    };
};
exports.fetchJobByIdWithDetails = fetchJobByIdWithDetails;
const ifLikedJob = async (jobId, userId) => {
    return await joblike_model_1.default.findOne({ job: jobId, user: userId });
};
exports.ifLikedJob = ifLikedJob;
const createJobLike = async (data) => {
    return await joblike_model_1.default.create(data);
};
exports.createJobLike = createJobLike;
const fetchLikedJobs = async (userId, page, limit) => {
    const skip = (page - 1) * limit;
    const likedJobs = await joblike_model_1.default.find({ user: userId }).select('job').lean();
    const likedJobIds = likedJobs.map((like) => like.job);
    const jobs = await jobs_model_1.default.find({ _id: { $in: likedJobIds } })
        .populate('applications', 'status user')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit);
    const totalLikedJobs = likedJobIds.length;
    return {
        jobs: (0, exports.withJobsDisplayStatus)(jobs, userId),
        totalPages: Math.ceil(totalLikedJobs / limit),
        currentPage: page,
        totalLikedJobs,
    };
};
exports.fetchLikedJobs = fetchLikedJobs;
const unlikeJob = async (jobId, userId) => {
    return await joblike_model_1.default.findOneAndDelete({ user: userId, job: jobId });
};
exports.unlikeJob = unlikeJob;
const deleteJobApplication = async (jobId, projectId) => {
    return await jobs_model_1.default.updateOne({ _id: jobId }, { $pull: { applications: projectId } });
};
exports.deleteJobApplication = deleteJobApplication;
const deleteJobById = async (jobId, userId) => {
    const deletedJob = await jobs_model_1.default.findOneAndDelete({ userId: userId, _id: jobId });
    if (deletedJob) {
        // Remove any applications/projects linked to this job so they don't become orphans
        await project_model_1.default.deleteMany({ job: jobId });
    }
    return deletedJob;
};
exports.deleteJobById = deleteJobById;
/**
 * Fetch the applicants (Projects) received on the logged-in user's jobs.
 * `creator` is the job poster; `user` is the applicant.
 */
const fetchJobApplicants = async (userId, jobId, status, page = 1, limit = 10) => {
    const skip = (page - 1) * limit;
    const query = { creator: userId };
    if (jobId)
        query.job = jobId;
    if (status) {
        const sn = String(status).toLowerCase().trim();
        if (sn === "pending")
            query.status = project_enum_1.ProjectStatusEnum.applied;
        else if (sn === "applied")
            query.status = { $in: [project_enum_1.ProjectStatusEnum.applied, "pending"] };
        else if (sn === "in review" || sn === "in_review")
            query.status = { $in: [project_enum_1.ProjectStatusEnum.applied, project_enum_1.ProjectStatusEnum.in_review, "pending"] };
        else
            query.status = status;
    }
    const applicants = await project_model_1.default.find(query)
        .populate('user', 'firstName lastName userName email displayImage level uniqueId')
        .populate({
        path: 'job',
        select: 'title type status jobCategory service userId applications',
        populate: { path: 'applications', select: 'status user' },
    })
        .sort({ appliedAt: -1 })
        .skip(skip)
        .limit(Number(limit));
    const total = await project_model_1.default.countDocuments(query);
    const businessIds = [...new Set(applicants
            .map((application) => application.businessId)
            .filter(Boolean)
            .map((businessId) => String(businessId)))];
    const businesses = businessIds.length
        ? await business_model_1.default.find({ _id: { $in: businessIds } })
            .select('_id businessName services renderedServices yearFounded businessAddress businessCity businessState businessCountry address city state country reviews')
            .populate('reviews', 'rating')
            .lean()
        : [];
    const completedJobCounts = businessIds.length
        ? await project_model_1.default.aggregate([
            { $match: { businessId: { $in: businessIds.map(id => new mongoose_1.Types.ObjectId(id)) }, status: project_enum_1.ProjectStatusEnum.completed } },
            { $group: { _id: '$businessId', count: { $sum: 1 } } },
        ])
        : [];
    const completedJobsByBusiness = new Map(completedJobCounts.map((entry) => [String(entry._id), entry.count]));
    const businessDetailsById = new Map(businesses.map((business) => {
        const reviews = Array.isArray(business.reviews) ? business.reviews : [];
        const totalReviews = reviews.length;
        const averageRating = totalReviews
            ? reviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / totalReviews
            : 0;
        const foundedYear = Number.parseInt(String(business.yearFounded || ''), 10);
        const currentYear = new Date().getFullYear();
        const yearsOfExperience = Number.isInteger(foundedYear) && foundedYear > 0 && foundedYear <= currentYear
            ? currentYear - foundedYear
            : null;
        const address = business.businessAddress || business.address || null;
        const city = business.businessCity || business.city || null;
        const state = business.businessState || business.state || null;
        const country = business.businessCountry || business.country || null;
        return [String(business._id), {
                businessId: String(business._id),
                businessName: business.businessName || null,
                businessLocation: {
                    address,
                    city,
                    state,
                    country,
                    formatted: [address, city, state, country].filter(Boolean).join(', '),
                },
                mainService: business.services?.[0] || business.renderedServices?.[0]?.name || null,
                yearsOfExperience,
                completedJobs: completedJobsByBusiness.get(String(business._id)) ?? 0,
                averageRating: Number(averageRating.toFixed(2)),
                totalReviews,
            }];
    }));
    const applicantAttention = await jobAttentionService.getApplicationAttentionSummaries(userId, applicants.map((application) => String(application._id)));
    return {
        total,
        page: Number(page),
        limit: Number(limit),
        applicants: applicants.map((application) => {
            const plain = application.toObject();
            plain.attention = jobAttentionService.ownerHasRespondedToApplication(plain)
                ? jobAttentionService.emptyAttentionSummary()
                : applicantAttention.get(String(plain._id)) || jobAttentionService.emptyAttentionSummary();
            const businessDetails = businessDetailsById.get(String(plain.businessId));
            const levelMap = {
                one: 'apprentice',
                two: 'junior',
                three: 'intermediate',
                four: 'senior',
            };
            plain.businessName = businessDetails?.businessName ?? null;
            plain.businessLocation = businessDetails?.businessLocation ?? null;
            plain.mainService = businessDetails?.mainService ?? null;
            plain.experienceLevel = plain.user?.level ? levelMap[plain.user.level] || plain.user.level : null;
            plain.yearsOfExperience = businessDetails?.yearsOfExperience ?? null;
            plain.completedJobs = businessDetails?.completedJobs ?? 0;
            plain.averageRating = businessDetails?.averageRating ?? 0;
            plain.totalReviews = businessDetails?.totalReviews ?? 0;
            plain.businessReviewCount = plain.totalReviews;
            const counterOffers = Array.isArray(plain.counterOffers) ? plain.counterOffers : [];
            const jobOwnerCounters = counterOffers.filter((offer) => offer.madeByRole === 'job_owner').length;
            const applicantCounters = counterOffers.filter((offer) => offer.madeByRole === 'applicant').length;
            plain.counterOfferSummary = {
                maxPerParty: 2,
                jobOwnerUsed: jobOwnerCounters,
                applicantUsed: applicantCounters,
                jobOwnerRemaining: Math.max(0, 2 - jobOwnerCounters),
                applicantRemaining: Math.max(0, 2 - applicantCounters),
            };
            if (plain.user) {
                const applicantName = [plain.user.firstName, plain.user.lastName]
                    .filter(Boolean)
                    .join(' ')
                    .trim() || plain.user.userName || '';
                plain.applicantName = applicantName;
                plain.user.fullName = applicantName;
                plain.user.profileImage = plain.user.displayImage;
            }
            if (plain.job)
                plain.job = (0, exports.withJobDisplayStatus)(plain.job, userId);
            return plain;
        }),
    };
};
exports.fetchJobApplicants = fetchJobApplicants;
/**
 * List (true) or delist (false) a job owned by the given user.
 * Returns null if no such job exists.
 */
const setJobListing = async (jobId, userId, isListed) => {
    const job = await jobs_model_1.default.findOne({ _id: jobId, userId });
    if (!job)
        return null;
    job.isListed = isListed;
    await job.save();
    return job;
};
exports.setJobListing = setJobListing;
const fetchJobByUserIdAndStatus = async (userId, status) => {
    const query = { userId };
    if (Array.isArray(status)) {
        query.status = { $in: status };
    }
    else {
        query.status = status;
    }
    return await jobs_model_1.default.find(query);
};
exports.fetchJobByUserIdAndStatus = fetchJobByUserIdAndStatus;
const fetchUserJobApplications = async (userId, skip, limit, status, page, search = null, filters = {}) => {
    const myProjects = await project_model_1.default.find({ user: userId }).select('_id status');
    const projectIds = myProjects.map((project) => project._id);
    const acceptedProjectIds = myProjects
        .filter(project => [project_enum_1.ProjectStatusEnum.accepted, project_enum_1.ProjectStatusEnum.completed].includes(project.status))
        .map(project => project._id);
    let query = { applications: { $in: projectIds } };
    if (status) {
        const sl = String(status).toLowerCase().trim();
        if (sl === "applied" || sl === "pending") {
            const myIds = myProjects.filter((pr) => String(pr.status).toLowerCase() === "applied" || String(pr.status).toLowerCase() === "pending").map((pr) => pr._id);
            query = { applications: { $in: myIds } };
        }
        else if (sl === "rejected") {
            const myIds = myProjects.filter((pr) => String(pr.status).toLowerCase() === "rejected").map((pr) => pr._id);
            query = { applications: { $in: myIds } };
        }
        else if (sl === "accepted") {
            const myIds = myProjects.filter((pr) => String(pr.status).toLowerCase() === "accepted").map((pr) => pr._id);
            query = { applications: { $in: myIds } };
        }
        else
            query.status = status;
        if (status === jobs_enum_1.JobStatusEnum.active || status === 'overdue') {
            query = {
                $or: [
                    { acceptedApplicationId: { $in: projectIds } },
                    { applications: { $in: acceptedProjectIds } },
                ],
                status: jobs_enum_1.JobStatusEnum.active,
            };
        }
    }
    if (search) {
        const searchRegex = new RegExp(search, 'i');
        const jobSchemaPaths = jobs_model_1.default.schema.paths;
        const stringFields = Object.keys(jobSchemaPaths).filter((field) => jobSchemaPaths[field].instance === 'String');
        query.$or = stringFields.map((field) => ({ [field]: { $regex: searchRegex } }));
    }
    else {
        if (filters.title)
            query.title = { $regex: new RegExp(filters.title, 'i') };
        if (filters.location)
            query.location = { $regex: new RegExp(filters.location, 'i') };
        if (filters.category)
            query.category = { $regex: new RegExp(filters.category, 'i') };
        if (filters.service)
            query.service = { $regex: new RegExp(filters.service, 'i') };
    }
    const userApplications = await jobs_model_1.default.find(query)
        .populate('applications', 'title description status user')
        .sort({ createdAt: -1 });
    const applicationsWithDueDates = await Promise.all(userApplications.map(async (job) => {
        if (job.status !== jobs_enum_1.JobStatusEnum.active && job.status !== jobs_enum_1.JobStatusEnum.paused) {
            return job.toObject();
        }
        const totalMilestones = job.milestones.length;
        const completedMilestones = job.milestones.filter((milestone) => milestone.status === jobs_enum_1.MilestoneEnum.completed).length;
        const milestoneProgress = `${completedMilestones}/${totalMilestones}`;
        const overallDueDate = (0, exports.calculateJobDueDate)(job);
        return {
            ...job.toObject(),
            milestoneDueDate: overallDueDate,
            overallDueDate,
            milestoneProgress,
            isOverdue: (0, exports.resolveJobLifecycleStatus)(job) === jobs_enum_1.JobStatusEnum.overdue,
        };
    }));
    const filteredWithDisplay = applicationsWithDueDates
        .filter((job) => {
        if (status === jobs_enum_1.JobStatusEnum.active)
            return (0, exports.resolveJobLifecycleStatus)(job) === jobs_enum_1.JobStatusEnum.active;
        if (status === 'overdue')
            return (0, exports.resolveJobLifecycleStatus)(job) === jobs_enum_1.JobStatusEnum.overdue;
        return true;
    })
        .map((job) => (0, exports.withJobDisplayStatus)(job, userId));
    const totalApplications = filteredWithDisplay.length;
    const paginatedApplications = await withApplicationAttention(filteredWithDisplay.slice(skip, skip + limit), userId);
    return {
        total: totalApplications,
        page,
        limit,
        applications: paginatedApplications,
    };
};
exports.fetchUserJobApplications = fetchUserJobApplications;
const fetchUserApplications = async (userId, skip, limit, status, page) => {
    const userProjects = await project_model_1.default.find({ user: userId,
        status: ((0, exports.normalizeProjectStatus)(status) || status),
    }).select('_id');
    const projectIds = userProjects.map((project) => project._id);
    const userApplications = await jobs_model_1.default.find({
        applications: { $in: projectIds },
    })
        .populate('applications', 'title description status user')
        .skip(skip)
        .limit(Number(limit))
        .sort({ createdAt: -1 });
    const totalApplications = await jobs_model_1.default.countDocuments({
        applications: { $in: projectIds },
    });
    const _mapStatus = (job) => {
        return (0, exports.withJobDisplayStatus)(job, userId);
    };
    const _mapped = await withApplicationAttention(userApplications.map(_mapStatus), userId);
    return {
        total: totalApplications,
        page: Number(page),
        limit: Number(limit),
        applications: typeof _mapped !== "undefined" ? _mapped : userApplications,
    };
};
exports.fetchUserApplications = fetchUserApplications;
const summarizeJobAnalyticsPeriod = (records, period, now = new Date()) => {
    const statuses = records.map(record => (0, exports.resolveJobLifecycleStatus)(record.job, now));
    const totalDraftJobs = statuses.filter(status => status === jobs_enum_1.JobStatusEnum.draft).length;
    const totalListedJobs = statuses.filter(status => status === jobs_enum_1.JobStatusEnum.listed || status === jobs_enum_1.JobStatusEnum.pending).length;
    const totalInReviewJobs = statuses.filter(status => status === jobs_enum_1.JobStatusEnum.in_review).length;
    return {
        period,
        totalJobs: records.length,
        totalActiveJobs: statuses.filter(status => status === jobs_enum_1.JobStatusEnum.active).length,
        totalOverdueJobs: statuses.filter(status => status === jobs_enum_1.JobStatusEnum.overdue).length,
        totalPausedJobs: statuses.filter(status => status === jobs_enum_1.JobStatusEnum.paused).length,
        totalCompletedJobs: statuses.filter(status => status === jobs_enum_1.JobStatusEnum.complete).length,
        totalPendingJobs: totalDraftJobs + totalListedJobs + totalInReviewJobs,
        totalDraftJobs,
        totalListedJobs,
        totalInReviewJobs,
        totalCancelledJobs: statuses.filter(status => status === jobs_enum_1.JobStatusEnum.cancelled).length,
    };
};
exports.summarizeJobAnalyticsPeriod = summarizeJobAnalyticsPeriod;
const formatJobAnalyticsResponse = (periods) => periods.reduce((response, period) => {
    response.totalJobs += period.totalJobs;
    response.totalActiveJobs += period.totalActiveJobs;
    response.totalOverdueJobs += period.totalOverdueJobs;
    response.totalPausedJobs += period.totalPausedJobs;
    response.totalCompletedJobs += period.totalCompletedJobs;
    response.totalPendingJobs += period.totalPendingJobs;
    response.totalDraftJobs += period.totalDraftJobs || 0;
    response.totalListedJobs += period.totalListedJobs || 0;
    response.totalInReviewJobs += period.totalInReviewJobs || 0;
    response.totalCancelledJobs += period.totalCancelledJobs || 0;
    return response;
}, {
    totalJobs: 0,
    totalActiveJobs: 0,
    totalOverdueJobs: 0,
    totalPausedJobs: 0,
    totalCompletedJobs: 0,
    totalPendingJobs: 0,
    totalDraftJobs: 0,
    totalListedJobs: 0,
    totalInReviewJobs: 0,
    totalCancelledJobs: 0,
    periods,
});
exports.formatJobAnalyticsResponse = formatJobAnalyticsResponse;
const resolveAnalyticsRange = (yearInput, monthInput, startDate, endDate) => {
    if (Boolean(startDate) !== Boolean(endDate)) {
        throw new error_1.BadRequestError('startDate and endDate must be provided together');
    }
    const year = Number(yearInput || moment_1.default.utc().year());
    const month = monthInput === undefined || monthInput === null || String(monthInput) === ''
        ? undefined
        : Number(monthInput);
    if (!Number.isInteger(year) || year < 2000 || year > 2100)
        throw new error_1.BadRequestError('Invalid year');
    if (month !== undefined && (!Number.isInteger(month) || month < 1 || month > 12)) {
        throw new error_1.BadRequestError('Month must be between 1 and 12');
    }
    let start;
    let end;
    if (startDate && endDate) {
        start = moment_1.default.utc(startDate, moment_1.default.ISO_8601, true).startOf('day');
        end = moment_1.default.utc(endDate, moment_1.default.ISO_8601, true).endOf('day');
        if (!start.isValid() || !end.isValid() || end.isBefore(start))
            throw new error_1.BadRequestError('Invalid date range');
    }
    else if (month !== undefined) {
        start = moment_1.default.utc(`${year}-${String(month).padStart(2, '0')}-01`, 'YYYY-MM-DD', true).startOf('month');
        end = start.clone().endOf('month');
    }
    else {
        start = moment_1.default.utc(`${year}-01-01`, 'YYYY-MM-DD', true).startOf('year');
        end = start.clone().endOf('year');
    }
    if (end.diff(start, 'days') > 366)
        throw new error_1.BadRequestError('Analytics date range cannot exceed 366 days');
    return { start, end, month };
};
const jobAnalytics = async (year, month, startDate, endDate, userId) => {
    if (!userId || !mongoose_1.Types.ObjectId.isValid(String(userId)))
        throw new error_1.BadRequestError('Valid user is required');
    const { start, end, month: resolvedMonth } = resolveAnalyticsRange(year, month, startDate, endDate);
    const analyticsUserId = new mongoose_1.Types.ObjectId(String(userId));
    const projects = await project_model_1.default.find({ user: analyticsUserId })
        .select('_id status directJobStatus acceptedAt updatedAt')
        .lean();
    const projectById = new Map(projects.map(project => [String(project._id), project]));
    const projectIds = projects.map(project => project._id);
    const jobs = await jobs_model_1.default.find({
        $or: [
            { userId: analyticsUserId },
            { acceptedApplicationId: { $in: projectIds } },
            { applications: { $in: projectIds } },
        ],
    }).lean();
    const records = jobs.flatMap((job) => {
        const isOwner = String(job.userId) === String(analyticsUserId);
        if (isOwner) {
            const relationshipDate = validDate(job.createdAt);
            return relationshipDate ? [{ job, relationship: 'owner', relationshipDate }] : [];
        }
        const applicationIds = [job.acceptedApplicationId, ...(job.applications || [])]
            .filter(Boolean)
            .map((id) => String(id));
        const project = applicationIds.map((id) => projectById.get(id)).find((candidate) => {
            if (!candidate)
                return false;
            const acceptedStatus = [project_enum_1.ProjectStatusEnum.accepted, project_enum_1.ProjectStatusEnum.completed].includes(candidate.status);
            const directAccepted = candidate.directJobStatus === project_enum_1.ProjectStatusEnum.accepted;
            const acceptedPointer = String(job.acceptedApplicationId || '') === String(candidate._id)
                && [jobs_enum_1.JobStatusEnum.active, jobs_enum_1.JobStatusEnum.paused, jobs_enum_1.JobStatusEnum.complete, jobs_enum_1.JobStatusEnum.overdue].includes(job.status);
            return acceptedStatus || directAccepted || acceptedPointer;
        });
        if (!project)
            return [];
        const relationshipDate = validDate(project.acceptedAt)
            || validDate(job.acceptedAt)
            || validDate(job.startDate)
            || validDate(project.updatedAt)
            || validDate(job.createdAt);
        return relationshipDate ? [{ job, relationship: 'assigned', relationshipDate }] : [];
    }).filter(record => record.relationshipDate.getTime() >= start.valueOf() && record.relationshipDate.getTime() <= end.valueOf());
    const interval = resolvedMonth ? 'day' : 'month';
    const periods = [];
    for (let cursor = start.clone().startOf(interval); cursor.isSameOrBefore(end); cursor.add(1, interval)) {
        const periodStart = cursor.clone().startOf(interval).valueOf();
        const periodEnd = cursor.clone().endOf(interval).valueOf();
        const periodRecords = records.filter(record => {
            const value = record.relationshipDate.getTime();
            return value >= periodStart && value <= periodEnd;
        });
        periods.push((0, exports.summarizeJobAnalyticsPeriod)(periodRecords, cursor.format(resolvedMonth ? 'MMM D, YYYY' : 'MMM YYYY')));
    }
    return {
        ...(0, exports.formatJobAnalyticsResponse)(periods),
        scope: {
            ownedJobs: records.filter(record => record.relationship === 'owner').length,
            assignedJobs: records.filter(record => record.relationship === 'assigned').length,
        },
        range: {
            startDate: start.toISOString(),
            endDate: end.toISOString(),
        },
    };
};
exports.jobAnalytics = jobAnalytics;
const fetchJobCount = async (userId) => {
    const jobs = await jobs_model_1.default.find({ userId }).lean();
    const now = new Date();
    let totalPendingJobs = 0;
    let totalActiveJobs = 0;
    let totalPausedJobs = 0;
    let totalCompletedJobs = 0;
    let totalOverdueJobs = 0;
    jobs.forEach(job => {
        const status = (0, exports.resolveJobLifecycleStatus)(job, now);
        if ([jobs_enum_1.JobStatusEnum.draft, jobs_enum_1.JobStatusEnum.listed, jobs_enum_1.JobStatusEnum.pending, jobs_enum_1.JobStatusEnum.in_review].includes(status))
            totalPendingJobs++;
        if (status === jobs_enum_1.JobStatusEnum.paused)
            totalPausedJobs++;
        if (status === jobs_enum_1.JobStatusEnum.complete)
            totalCompletedJobs++;
        if (status === jobs_enum_1.JobStatusEnum.overdue)
            totalOverdueJobs++;
        if (status === jobs_enum_1.JobStatusEnum.active)
            totalActiveJobs++;
    });
    return {
        totalPendingJobs,
        totalActiveJobs,
        totalOverdueJobs,
        totalPausedJobs,
        totalCompletedJobs
    };
};
exports.fetchJobCount = fetchJobCount;
const fetchProjectCounts = async (userId) => {
    if (!mongoose_1.Types.ObjectId.isValid(userId))
        throw new error_1.BadRequestError('Valid user is required');
    const userProjects = await project_model_1.default.find({ user: userId }).select('_id status directJobStatus').lean();
    const userProjectIds = userProjects.map(project => project._id);
    const acceptedProjectIds = userProjects
        .filter(project => [project_enum_1.ProjectStatusEnum.accepted, project_enum_1.ProjectStatusEnum.completed].includes(project.status)
        || project.directJobStatus === project_enum_1.ProjectStatusEnum.accepted)
        .map(project => project._id);
    const jobs = await jobs_model_1.default.find({
        $or: [
            { acceptedApplicationId: { $in: userProjectIds } },
            { applications: { $in: acceptedProjectIds } },
        ],
        status: { $in: [jobs_enum_1.JobStatusEnum.active, jobs_enum_1.JobStatusEnum.paused, jobs_enum_1.JobStatusEnum.complete, jobs_enum_1.JobStatusEnum.overdue] },
    }).lean();
    const currentDate = new Date();
    const threeDaysAhead = new Date(currentDate.getTime() + 3 * 86400000);
    const resolved = jobs.map(job => ({ job, status: (0, exports.resolveJobLifecycleStatus)(job, currentDate) }));
    const totalActiveProjects = resolved.filter(item => item.status === jobs_enum_1.JobStatusEnum.active).length;
    const totalOverdueProjects = resolved.filter(item => item.status === jobs_enum_1.JobStatusEnum.overdue).length;
    const totalPausedProjects = resolved.filter(item => item.status === jobs_enum_1.JobStatusEnum.paused).length;
    const totalCompletedProjects = resolved.filter(item => item.status === jobs_enum_1.JobStatusEnum.complete).length;
    const totalDueProjects = resolved.filter(item => {
        if (item.status !== jobs_enum_1.JobStatusEnum.active)
            return false;
        const dueDate = (0, exports.calculateJobDueDate)(item.job);
        return Boolean(dueDate && dueDate > currentDate && dueDate <= threeDaysAhead);
    }).length;
    const totalPendingProjects = userProjects.filter(project => [project_enum_1.ProjectStatusEnum.pending, project_enum_1.ProjectStatusEnum.applied, project_enum_1.ProjectStatusEnum.in_review].includes(project.status)).length;
    return {
        totalPendingProjects,
        totalActiveProjects,
        totalPausedProjects,
        totalCompletedProjects,
        totalOverdueProjects,
        totalDueProjects,
    };
};
exports.fetchProjectCounts = fetchProjectCounts;
const projectAnalytics = async (year, month, startDate, endDate, userId) => {
    if (!userId || !mongoose_1.Types.ObjectId.isValid(String(userId)))
        throw new error_1.BadRequestError('Valid user is required');
    const { start, end, month: resolvedMonth } = resolveAnalyticsRange(year, month, startDate, endDate);
    const projects = await project_model_1.default.find({ user: userId })
        .select('_id status directJobStatus acceptedAt updatedAt')
        .lean();
    const projectById = new Map(projects.map(project => [String(project._id), project]));
    const projectIds = projects.map(project => project._id);
    const jobs = await jobs_model_1.default.find({
        $or: [
            { acceptedApplicationId: { $in: projectIds } },
            { applications: { $in: projectIds } },
        ],
    }).lean();
    const records = jobs.flatMap((job) => {
        const applicationIds = [job.acceptedApplicationId, ...(job.applications || [])]
            .filter(Boolean)
            .map((id) => String(id));
        const project = applicationIds.map((id) => projectById.get(id)).find((candidate) => {
            if (!candidate)
                return false;
            return [project_enum_1.ProjectStatusEnum.accepted, project_enum_1.ProjectStatusEnum.completed].includes(candidate.status)
                || candidate.directJobStatus === project_enum_1.ProjectStatusEnum.accepted
                || (String(job.acceptedApplicationId || '') === String(candidate._id)
                    && [jobs_enum_1.JobStatusEnum.active, jobs_enum_1.JobStatusEnum.paused, jobs_enum_1.JobStatusEnum.complete, jobs_enum_1.JobStatusEnum.overdue].includes(job.status));
        });
        if (!project)
            return [];
        const relationshipDate = validDate(project.acceptedAt)
            || validDate(job.acceptedAt)
            || validDate(job.startDate)
            || validDate(project.updatedAt)
            || validDate(job.createdAt);
        return relationshipDate ? [{ job, relationship: 'assigned', relationshipDate }] : [];
    }).filter(record => record.relationshipDate.getTime() >= start.valueOf() && record.relationshipDate.getTime() <= end.valueOf());
    const interval = resolvedMonth ? 'day' : 'month';
    const periods = [];
    for (let cursor = start.clone().startOf(interval); cursor.isSameOrBefore(end); cursor.add(1, interval)) {
        const periodStart = cursor.clone().startOf(interval).valueOf();
        const periodEnd = cursor.clone().endOf(interval).valueOf();
        const summary = (0, exports.summarizeJobAnalyticsPeriod)(records.filter(record => {
            const value = record.relationshipDate.getTime();
            return value >= periodStart && value <= periodEnd;
        }), cursor.format(resolvedMonth ? 'MMM D, YYYY' : 'MMM YYYY'));
        periods.push({
            period: summary.period,
            totalProjects: summary.totalJobs,
            totalActiveProjects: summary.totalActiveJobs,
            totalOverdueProjects: summary.totalOverdueJobs,
            totalPausedProjects: summary.totalPausedJobs,
            totalCompletedProjects: summary.totalCompletedJobs,
        });
    }
    const totals = periods.reduce((result, period) => ({
        totalProjects: result.totalProjects + period.totalProjects,
        totalActiveProjects: result.totalActiveProjects + period.totalActiveProjects,
        totalOverdueProjects: result.totalOverdueProjects + period.totalOverdueProjects,
        totalPausedProjects: result.totalPausedProjects + period.totalPausedProjects,
        totalCompletedProjects: result.totalCompletedProjects + period.totalCompletedProjects,
    }), {
        totalProjects: 0,
        totalActiveProjects: 0,
        totalOverdueProjects: 0,
        totalPausedProjects: 0,
        totalCompletedProjects: 0,
    });
    return {
        ...totals,
        periods,
        range: { startDate: start.toISOString(), endDate: end.toISOString() },
    };
};
exports.projectAnalytics = projectAnalytics;
const fetchAllJobsForAdminDashboard = async () => {
    return await jobs_model_1.default.countDocuments();
};
exports.fetchAllJobsForAdminDashboard = fetchAllJobsForAdminDashboard;
const fetchAllUserJobsAdmin = async (userId) => {
    const jobs = await jobs_model_1.default.find({ userId })
        .sort({ createdAt: -1 })
        .populate('applications', 'title description status user')
        .lean();
    return (0, exports.withJobsDisplayStatus)(jobs, userId);
};
exports.fetchAllUserJobsAdmin = fetchAllUserJobsAdmin;
const fetchAllJobsAdmin = async (status, page, limit, search) => {
    const pageNum = Math.max(1, Number(page));
    const limitNum = Math.max(1, Number(limit));
    const skip = (pageNum - 1) * limitNum;
    let matchQuery = {};
    if (status === 'notStarted') {
        matchQuery.status = { $in: [jobs_enum_1.JobStatusEnum.listed, jobs_enum_1.JobStatusEnum.pending] };
    }
    else if (status === 'inProgress') {
        matchQuery.status = jobs_enum_1.JobStatusEnum.active;
    }
    else if (status === 'completed') {
        matchQuery.status = jobs_enum_1.JobStatusEnum.complete;
    }
    const pipeline = [
        {
            $lookup: {
                from: 'Users',
                localField: 'userId',
                foreignField: '_id',
                as: 'user'
            }
        },
        {
            $unwind: {
                path: '$user',
                preserveNullAndEmptyArrays: true
            }
        },
        {
            $match: {
                ...matchQuery,
                ...(search ? {
                    $or: [
                        { title: { $regex: search, $options: 'i' } },
                        { description: { $regex: search, $options: 'i' } },
                        { jobId: { $regex: search, $options: 'i' } },
                        { 'user.userName': { $regex: search, $options: 'i' } },
                        { 'user.fullName': { $regex: search, $options: 'i' } }
                    ]
                } : {})
            }
        }
    ];
    const jobsPipeline = [
        ...pipeline,
        { $sort: { createdAt: -1 } },
        { $skip: Number(skip) },
        { $limit: Number(limitNum) }
    ];
    const countPipeline = [
        ...pipeline,
        { $count: 'total' }
    ];
    const [jobs, countResult] = await Promise.all([
        jobs_model_1.default.aggregate(jobsPipeline),
        jobs_model_1.default.aggregate(countPipeline)
    ]);
    const totalJobs = countResult[0]?.total || 0;
    return {
        totalJobs,
        jobs,
        page: pageNum,
        totalPages: Math.ceil(totalJobs / limitNum)
    };
};
exports.fetchAllJobsAdmin = fetchAllJobsAdmin;
const fetchAllLikedJobs = async (userId) => {
    const likedJobs = await joblike_model_1.default.countDocuments({ user: userId });
    return {
        totalLikedJobs: likedJobs,
    };
};
exports.fetchAllLikedJobs = fetchAllLikedJobs;
const fetchJobLeads = async (userId, page, limit) => {
    const skip = (page - 1) * limit;
    const businesses = await business_model_1.default.find({ userId: userId }).exec();
    let offeredServices = [];
    businesses.forEach(business => {
        if (business.services && business.services.length) {
            offeredServices = offeredServices.concat(business.services);
        }
    });
    offeredServices = Array.from(new Set(offeredServices));
    const filter = {
        service: { $in: offeredServices },
        isClosed: false,
        userId: { $ne: userId }
    };
    const [jobs, total] = await Promise.all([
        jobs_model_1.default.find(filter).skip(skip).limit(limit).exec(),
        jobs_model_1.default.countDocuments(filter)
    ]);
    return {
        leadJobs: jobs,
        page,
        totalPages: Math.ceil(total / limit),
        totalLeads: total,
    };
};
exports.fetchJobLeads = fetchJobLeads;
const updateMilestone = async (jobId, milestoneId, updateData) => {
    return await jobs_model_1.default.updateOne({ _id: jobId, 'milestones._id': milestoneId }, {
        $set: {
            'milestones.$.paymentStatus': updateData.paymentStatus,
            'milestones.$.paymentInfo': updateData.paymentInfo,
        },
    });
};
exports.updateMilestone = updateMilestone;
const createRecurringJob = async (payload) => {
    return await recurring_job_model_1.default.create(payload);
};
exports.createRecurringJob = createRecurringJob;
const fetchRecurringJobBySourceJob = async (jobId) => {
    return recurring_job_model_1.default.findOne({ jobId });
};
exports.fetchRecurringJobBySourceJob = fetchRecurringJobBySourceJob;
const deactivateRecurringJobBySourceJob = async (jobId) => {
    return recurring_job_model_1.default.updateMany({ jobId }, { $set: { isActive: false } });
};
exports.deactivateRecurringJobBySourceJob = deactivateRecurringJobBySourceJob;
const findRecurringJobsDue = async (today) => {
    const normalizedToday = (0, date_fns_1.startOfDay)(today);
    return await recurring_job_model_1.default.find({
        isActive: { $ne: false },
        nextMaintenanceDate: { $lte: normalizedToday },
        endDate: { $gte: normalizedToday },
    });
};
exports.findRecurringJobsDue = findRecurringJobsDue;
const findRecurringJobsWithReminders = async (today) => {
    const formattedDate = (0, date_fns_1.format)(today, 'yyyy-MM-dd');
    return await recurring_job_model_1.default.find({
        isActive: { $ne: false },
        'reminderDates.day': formattedDate,
    });
};
exports.findRecurringJobsWithReminders = findRecurringJobsWithReminders;
const activePendingJobs = async () => {
    return await jobs_model_1.default.find({
        status: { $in: ["active", "paused"] },
        isClosed: false,
    });
};
exports.activePendingJobs = activePendingJobs;
const fetchAllRecurringJobs = async (userId, limit, page) => {
    const ownedJobIds = await jobs_model_1.default.find({ userId }).distinct('_id');
    const query = { jobId: { $in: ownedJobIds } };
    const [jobs, totalJobs] = await Promise.all([
        recurring_job_model_1.default.find(query)
            .populate('jobId')
            .sort({ createdAt: -1 })
            .limit(limit)
            .skip((page - 1) * limit),
        recurring_job_model_1.default.countDocuments(query),
    ]);
    return {
        totalJobs,
        jobs
    };
};
exports.fetchAllRecurringJobs = fetchAllRecurringJobs;
const buildVisibleJobsQuery = (userId, userProjectIds) => ({
    $or: [
        { userId },
        { acceptedApplicationId: { $in: userProjectIds } },
    ],
});
exports.buildVisibleJobsQuery = buildVisibleJobsQuery;
const jobCreatedAtSort = (orderBy = "newest") => ({
    createdAt: orderBy === "oldest" ? 1 : -1,
});
exports.jobCreatedAtSort = jobCreatedAtSort;
const fetchJobsByUserId = async (userId, orderBy = "newest") => {
    const userProjects = await project_model_1.default.find({ user: userId }).select('_id');
    const userProjectIds = userProjects.map(project => project._id);
    const jobs = await jobs_model_1.default.find((0, exports.buildVisibleJobsQuery)(userId, userProjectIds))
        .populate('applications', 'status user counterOffers.madeByRole')
        .sort((0, exports.jobCreatedAtSort)(orderBy));
    return await withJobAttention((0, exports.withJobsDisplayStatus)(jobs, userId), userId);
};
exports.fetchJobsByUserId = fetchJobsByUserId;
