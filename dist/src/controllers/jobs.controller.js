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
exports.fetchAllRecurringJobsController = exports.convertJobToRecurringController = exports.createRecurringJobController = exports.jobLeadsController = exports.muteJobController = exports.projectAnalyticsController = exports.fetchProjectCountsController = exports.fetchJobCountsController = exports.reviewJobOwnerController = exports.closeContractController = exports.jobAnalyticsController = exports.updateMilestonePaymentController = exports.acceptQuoteController = exports.postQuoteController = exports.requestForQuoteController = exports.rejectMilestoneController = exports.updateMilestoneStatusController = exports.fetchApplicationByStatusController = exports.fetchUserAppliedJobsController = exports.acceptDirectJobController = exports.deleteFileController = exports.fetchJobByStatusController = exports.jobStatusController = exports.updateJobController = exports.delistJobController = exports.listJobController = exports.markApplicationAttentionViewedController = exports.markJobAttentionViewedController = exports.respondToCounterBidController = exports.counterBidController = exports.fetchApplicationByIdController = exports.fetchJobApplicantsController = exports.cancelJobController = exports.deleteJobController = exports.deleteJobApplicationController = exports.applyForJobController = exports.unlikeJobController = exports.fetchLikedJobsController = exports.likeJobController = exports.fetchSingleJobController = exports.allJobsController = exports.allUserJobController = exports.createJobController = void 0;
const http_status_codes_1 = require("http-status-codes");
const error_handler_1 = require("../errors/error-handler");
const success_response_1 = require("../helpers/success-response");
const jobService = __importStar(require("../services/job.service"));
const error_1 = require("../errors/error");
const projectService = __importStar(require("../services/project.service"));
const project_enum_1 = require("../enums/project.enum");
const jobs_enum_1 = require("../enums/jobs.enum");
const authService = __importStar(require("../services/auth.service"));
const send_email_1 = require("../utils/send_email");
const templates_1 = require("../utils/templates");
const mongoose_1 = __importDefault(require("mongoose"));
const project_model_1 = __importDefault(require("../models/project.model"));
const businessService = __importStar(require("../services/business.service"));
const notificationService = __importStar(require("../services/notification.service"));
const notification_enum_1 = require("../enums/notification.enum");
const userService = __importStar(require("../services/auth.service"));
const reviewService = __importStar(require("../services/review.service"));
const subscriptionService = __importStar(require("../services/subscription.service"));
const plan_enum_1 = require("../enums/plan.enum");
const utility_1 = require("../utils/utility");
const job_attention_enum_1 = require("../enums/job-attention.enum");
const jobAttentionService = __importStar(require("../services/job-attention.service"));
const socket_1 = require("../socket");
const server_1 = require("../server");
const invoicePaymentReminderService = __importStar(require("../services/invoice-payment-reminder.service"));
const config_1 = require("../utils/config");
const frontend_url_1 = require("../utils/frontend-url");
// ===================== HELPER: Map new fields to old for backward compat =====================
function mapJobBodyToLegacy(body) {
    const mapped = { ...body };
    // Map jobCategory -> category
    if (mapped.jobCategory && !mapped.category) {
        mapped.category = mapped.jobCategory;
    }
    // Map location object -> legacy location string (for old code paths)
    if (mapped.location && typeof mapped.location === 'object' && mapped.location.address && !mapped.location) {
        // Keep as object; the model handles the mixed type
    }
    // Map experienceLevel -> expertLevel
    if (mapped.experienceLevel && !mapped.expertLevel) {
        const reverseLevelMap = {
            apprentice: 'one',
            junior: 'two',
            intermediate: 'three',
            senior: 'four',
        };
        mapped.expertLevel = reverseLevelMap[mapped.experienceLevel] || mapped.experienceLevel;
    }
    // Map urgency-based budget fields -> legacy budget
    if (!mapped.budget) {
        if (mapped.totalBudget?.amount) {
            mapped.budget = mapped.totalBudget.amount;
        }
        else if (mapped.estimatedBudget?.amount) {
            mapped.budget = mapped.estimatedBudget.amount;
        }
        else if (mapped.recurringBudget?.amount) {
            mapped.budget = mapped.recurringBudget.amount;
        }
    }
    // Map urgency-based duration -> legacy duration
    if (!mapped.duration && mapped.jobDuration) {
        mapped.duration = {
            number: mapped.jobDuration.value,
            period: mapped.jobDuration.unit === 'hours' ? 'days' : mapped.jobDuration.unit,
        };
    }
    // Map jobSchedule.startDate -> startDate
    if (mapped.jobSchedule?.startDate && !mapped.startDate) {
        mapped.startDate = mapped.jobSchedule.startDate;
    }
    // Set type based on allowBidding
    if (mapped.allowBidding !== undefined && !mapped.type) {
        mapped.type = mapped.allowBidding ? jobs_enum_1.JobType.biddable : jobs_enum_1.JobType.regular;
    }
    // If expertId is set, force type to direct
    if (mapped.expertId) {
        mapped.type = jobs_enum_1.JobType.direct;
    }
    return mapped;
}
const emitJobAttention = (recipientId, event) => {
    if (!server_1.io)
        return;
    server_1.io.to((0, socket_1.getUserRoom)(recipientId)).emit('job:attention:new', {
        eventId: String(event._id),
        jobId: String(event.jobId),
        applicationId: event.applicationId ? String(event.applicationId) : undefined,
        type: event.type,
        createdAt: event.createdAt,
    });
};
/**
 * Sanitize body to strip fields not matching the jobUrgency
 */
function sanitizeByUrgency(body) {
    if (!body.jobUrgency)
        return;
    if (body.jobUrgency === jobs_enum_1.JobUrgencyEnum.right_now) {
        delete body.jobFrequency;
        delete body.recurringBudget;
        delete body.jobSchedule;
        delete body.estimatedBudget;
        delete body.startDate;
        delete body.endDate;
    }
    else if (body.jobUrgency === jobs_enum_1.JobUrgencyEnum.in_future) {
        delete body.jobFrequency;
        delete body.recurringBudget;
        delete body.jobDuration;
        delete body.totalBudget;
    }
    else if (body.jobUrgency === jobs_enum_1.JobUrgencyEnum.regularly) {
        delete body.jobSchedule;
        delete body.estimatedBudget;
        delete body.jobDuration;
        delete body.totalBudget;
    }
}
// ===================== CREATE JOB =====================
exports.createJobController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const job = req.body;
    const { artisan } = req.body;
    const files = req.files;
    const mappedBody = mapJobBodyToLegacy(job);
    sanitizeByUrgency(mappedBody);
    if (files && files.length > 0) {
        const fileObjects = files.map((file) => ({
            id: new mongoose_1.default.Types.ObjectId(),
            url: file.path,
        }));
        mappedBody.jobFiles = fileObjects;
    }
    if (mappedBody.expertId) {
        const business = await businessService.findBusinessByUniqueId(mappedBody.expertId);
        if (!business)
            throw new error_1.NotFoundError("Business (expert) not found for the provided expert ID!");
        const userId = req.user.id;
        mappedBody.userId = userId;
        mappedBody.type = jobs_enum_1.JobType.direct;
        mappedBody.allowBidding = false;
        mappedBody.isDirectHire = true;
        const data = await jobService.createJob(mappedBody);
        const artisanUser = await authService.findUserById(String(business.userId));
        if (!artisanUser)
            throw new error_1.NotFoundError("User associated with this business not found!");
        const payload = {
            job: data._id,
            user: artisanUser._id,
            creator: userId,
            businessId: business._id,
            directJobStatus: project_enum_1.ProjectStatusEnum.pending,
        };
        const project = await projectService.createProject(payload);
        data.applications = [];
        data.applications.push(String(project._id));
        await data.save();
        const { html, subject } = (0, templates_1.directJobApplicationMessage)(jobEmailDisplayName(artisanUser, "there"), jobEmailDisplayName(req.user, "An Emilist customer"), String(data._id));
        await (0, send_email_1.sendEmail)(artisanUser.email, subject, html);
        return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.CREATED, data);
    }
    // Handle direct job via artisan field (legacy path)
    if (mappedBody.type == jobs_enum_1.JobType.direct && artisan && !mappedBody.expertId) {
        const user = await authService.findUserByEmailOrUserNameDirectJob(artisan);
        if (!user)
            throw new error_1.NotFoundError("User not found!");
        const userId = req.user.id;
        mappedBody.userId = userId;
        const data = await jobService.createJob(mappedBody);
        const payload = {
            job: data._id,
            user: user._id,
            creator: userId,
            directJobStatus: project_enum_1.ProjectStatusEnum.pending,
        };
        const project = await projectService.createProject(payload);
        data.applications = [];
        data.applications.push(String(project._id));
        await data.save();
        const { html, subject } = (0, templates_1.directJobApplicationMessage)(jobEmailDisplayName(user, "there"), jobEmailDisplayName(req.user, "An Emilist customer"), String(data._id));
        await (0, send_email_1.sendEmail)(user.email, subject, html);
        return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.CREATED, data);
    }
    // Standard job creation
    const user = req.user._id;
    mappedBody.userId = user;
    const data = await jobService.createJob(mappedBody);
    (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.CREATED, data);
});
exports.allUserJobController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const { page = 1, limit = 10, search = null, title, location, category, service } = req.query;
    const filters = {
        title,
        location,
        category,
        service
    };
    const data = await jobService.fetchAllUserJobs(req.user.id, Number(page), Number(limit), search, filters);
    (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
// Accepts either a repeated query param (?categories=A&categories=B) or a
// comma-separated single value (?categories=A,B).
function parseListParam(value) {
    if (value === undefined || value === null || value === '')
        return undefined;
    const list = Array.isArray(value) ? value : String(value).split(',');
    const cleaned = list.map((v) => String(v).trim()).filter(Boolean);
    return cleaned.length > 0 ? cleaned : undefined;
}
const jobEmailDisplayName = (user, fallback) => {
    const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim();
    return fullName || user?.fullName || user?.userName || user?.email?.split("@")[0] || fallback;
};
exports.allJobsController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const { page = 1, limit = 10, title, location, category, service } = req.query;
    const userId = req.user?.id ?? req.user?._id ?? null;
    const search = req.query.search || null;
    const filters = {
        title,
        location,
        category,
        service,
        categories: parseListParam(req.query.categories ?? req.query.jobCategory),
        locations: parseListParam(req.query.locations),
        minBudget: req.query.minBudget !== undefined ? Number(req.query.minBudget) : undefined,
        maxBudget: req.query.maxBudget !== undefined ? Number(req.query.maxBudget) : undefined,
        jobUrgency: req.query.jobUrgency,
        experienceLevel: parseListParam(req.query.experienceLevel),
        minRating: req.query.minRating !== undefined ? Number(req.query.minRating) : undefined,
    };
    const data = await jobService.fetchAllJobs(Number(page), Number(limit), userId, search, filters);
    (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.fetchSingleJobController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const { id, reviewsPage = 1, reviewsLimit = 5 } = req.query;
    if (!id) {
        throw new error_1.NotFoundError("Id required!");
    }
    ;
    const data = await jobService.fetchJobByIdWithDetails(String(id), Number(reviewsPage), Number(reviewsLimit), String(req.user?.id ?? req.user?._id ?? '') || undefined);
    (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.likeJobController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user.id;
    const { jobId } = req.params;
    const job = await jobService.fetchJobById(String(jobId));
    if (!job) {
        throw new error_1.NotFoundError("Job not found!");
    }
    const existingLike = await jobService.ifLikedJob(jobId, userId);
    if (existingLike) {
        throw new error_1.BadRequestError("Job previously liked!");
    }
    const data = await jobService.createJobLike({ job: jobId, user: userId });
    (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.CREATED, data);
});
exports.fetchLikedJobsController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user.id;
    const { page = 1, limit = 10 } = req.query;
    const data = await jobService.fetchLikedJobs(userId, Number(page), Number(limit));
    (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.unlikeJobController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user.id;
    const { jobId } = req.params;
    const data = await jobService.unlikeJob(jobId, userId);
    (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.applyForJobController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user.id;
    const { jobId, type, maximumPrice, milestones, businessId } = req.body;
    const job = await jobService.fetchJobById(String(jobId));
    if (!job) {
        throw new error_1.NotFoundError("Job not found!");
    }
    if (String(userId) === String(job.userId)) {
        throw new error_1.BadRequestError("You cannot apply to your own job!");
    }
    if (job.status !== jobs_enum_1.JobStatusEnum.listed && job.status !== jobs_enum_1.JobStatusEnum.pending && job.status !== jobs_enum_1.JobStatusEnum.in_review) {
        throw new error_1.BadRequestError("You can only apply to a listed job!");
    }
    const existingApplication = await projectService.fetchApplicationByJobAndUser(String(jobId), String(userId));
    if (existingApplication) {
        throw new error_1.BadRequestError("You have already applied to this job!");
    }
    const business = await businessService.fetchSingleBusiness(String(businessId));
    if (!business) {
        throw new error_1.NotFoundError("Business not found!");
    }
    if (String(business.userId?._id || business.userId) !== String(userId)) {
        throw new error_1.UnauthorizedError("You can only apply with a business that belongs to you!");
    }
    const payload = {
        job: jobId,
        user: userId,
        creator: job.userId,
        businessId: businessId,
    };
    if (type === jobs_enum_1.JobType.biddable) {
        if (!maximumPrice || !milestones) {
            throw new error_1.BadRequestError("Both maximumPrice and milestones are required for biddable jobs.");
        }
        payload.biddableDetails = {
            maximumPrice,
            milestones: milestones.map((milestone) => ({
                milestoneId: milestone.milestoneId,
                amount: milestone.amount,
                achievement: milestone.achievement,
            })),
        };
        payload.initialBiddableDetails = payload.biddableDetails;
    }
    const projectData = await projectService.createProject({ ...payload, status: project_enum_1.ProjectStatusEnum.applied });
    job.applications.push(String(projectData._id));
    await job.save();
    const attentionEvent = await jobAttentionService.createAttentionEvent({
        jobId: String(job._id),
        applicationId: String(projectData._id),
        recipientId: String(job.userId),
        actorId: String(userId),
        type: job_attention_enum_1.JobAttentionType.NEW_APPLICATION,
        sourceId: String(projectData._id),
    });
    emitJobAttention(String(job.userId), attentionEvent);
    const applicantName = jobEmailDisplayName(req.user, "An Emilist professional");
    const notificationPayload = {
        userId: job.userId,
        title: "Job Application",
        message: `${applicantName} applied to your job titled: ${job.title || "your job"}`,
        type: notification_enum_1.NotificationTypeEnum.job,
        resourceId: String(job._id),
        action: "application_received",
        metadata: {
            jobId: String(job._id),
            applicationId: String(projectData._id),
            applicantId: String(userId),
        },
    };
    const user = await userService.findUserById(job.userId);
    if (!user)
        throw new error_1.NotFoundError("Job owner not found!");
    const recipientName = jobEmailDisplayName(user, "there");
    const { html, subject } = (0, templates_1.sendJobApplicationMessage)(recipientName, applicantName, job.title || "your job");
    try {
        await (0, send_email_1.sendEmail)(user.email, subject, html);
    }
    catch (error) {
        console.error(`Failed to send job application email for job ${job._id}:`, error);
    }
    await notificationService.createNotification(notificationPayload);
    (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.CREATED, projectData);
});
exports.deleteJobApplicationController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user.id;
    const { projectId } = req.params;
    const project = await projectService.fetchProjectById(projectId);
    if (!project) {
        throw new error_1.NotFoundError("Application not found!");
    }
    if (project.status !== project_enum_1.ProjectStatusEnum.applied && project.status !== project_enum_1.ProjectStatusEnum.in_review && project.status !== "pending") {
        throw new error_1.BadRequestError("You can only withdraw an applied application!");
    }
    const _withdrawJobId = String(project.job);
    await jobService.deleteJobApplication(project.job, projectId);
    await projectService.deleteProject(projectId, userId);
    try {
        const _wJob = await jobService.fetchJobById(_withdrawJobId);
        if (_wJob) {
            const ProjectModelW = project_model_1.default;
            const _remainingW = await ProjectModelW.countDocuments({ job: _wJob._id, status: { $nin: [project_enum_1.ProjectStatusEnum.rejected, "rejected", "cancelled"] } });
            if (_remainingW === 0 && (String(_wJob.status) === String(jobs_enum_1.JobStatusEnum.in_review) || String(_wJob.status) === "pending")) {
                _wJob.status = jobs_enum_1.JobStatusEnum.listed;
                await _wJob.save();
            }
        }
    }
    catch (e) { }
    (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, "Application withdrawn");
});
exports.deleteJobController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user.id;
    const { jobId } = req.params;
    const job = await jobService.fetchJobById(jobId);
    if (!job)
        throw new error_1.NotFoundError("Job not found!");
    if (String(job.userId) !== String(userId))
        throw new error_1.UnauthorizedError("Unauthorized!");
    if (job.acceptedApplicationId) {
        throw new error_1.BadRequestError("You can only delete a job with no accepted applicant!");
    }
    await jobService.deleteJobById(jobId, userId);
    (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, "Job deleted successfully");
});
exports.cancelJobController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = String(req.user.id ?? req.user._id);
    const { jobId } = req.params;
    const { reason } = req.body;
    const job = await jobService.fetchJobById(jobId);
    if (!job)
        throw new error_1.NotFoundError("Job not found!");
    if (String(job.userId) !== userId) {
        throw new error_1.ForbiddenError("Only the job owner can cancel this job");
    }
    const blockReason = jobService.jobCancellationBlockReason(job);
    if (blockReason)
        throw new error_1.BadRequestError(blockReason);
    if (await jobService.hasBlockingJobTransaction(jobId)) {
        throw new error_1.BadRequestError("A payment for this job is pending, processing, or completed; contact support before cancelling");
    }
    const previousStatus = job.status;
    const acceptedProject = job.acceptedApplicationId
        ? await projectService.fetchProjectById(String(job.acceptedApplicationId))
        : null;
    job.status = jobs_enum_1.JobStatusEnum.cancelled;
    job.isListed = false;
    job.cancellation = {
        reason,
        previousStatus,
        cancelledBy: userId,
        cancelledAt: new Date(),
    };
    await job.save();
    if (job.isRecurring || job.recurringJobId) {
        await jobService.deactivateRecurringJobBySourceJob(jobId);
    }
    await project_model_1.default.updateMany({ job: job._id, status: { $nin: [project_enum_1.ProjectStatusEnum.completed, project_enum_1.ProjectStatusEnum.cancelled] } }, { $set: { status: project_enum_1.ProjectStatusEnum.cancelled } });
    if (acceptedProject?.user) {
        try {
            await notificationService.createNotification({
                userId: acceptedProject.user,
                title: "Job cancelled",
                message: `${job.title || "A job"} was cancelled by the job owner. Reason: ${reason}`,
                type: notification_enum_1.NotificationTypeEnum.job,
                resourceId: String(job._id),
                action: "job_cancelled",
                metadata: { jobId: String(job._id), reason },
            });
        }
        catch (error) {
            console.error(`Could not create cancellation notification for job ${job._id}:`, error);
        }
    }
    const data = await jobService.fetchJobByIdWithDetails(jobId, 1, 5, userId);
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.fetchJobApplicantsController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user.id;
    const { jobId, status } = req.query;
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;
    const data = await jobService.fetchJobApplicants(String(userId), jobId ? String(jobId) : undefined, status ? String(status) : undefined, page, limit);
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.fetchApplicationByIdController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = String(req.user.id);
    const { applicationId } = req.params;
    if (!mongoose_1.default.Types.ObjectId.isValid(applicationId)) {
        throw new error_1.BadRequestError('Invalid application ID!');
    }
    const application = await projectService.fetchApplicationByIdWithDetails(applicationId);
    if (!application)
        throw new error_1.NotFoundError('Application not found!');
    const applicantId = String(application.user?._id || application.user);
    const jobOwnerId = String(application.creator?._id || application.creator);
    if (userId !== applicantId && userId !== jobOwnerId) {
        throw new error_1.UnauthorizedError('Only the job owner or applicant can view this application!');
    }
    const offers = Array.isArray(application.counterOffers) ? application.counterOffers : [];
    const initialBid = application.initialBiddableDetails || null;
    const currentBid = application.biddableDetails || null;
    const bidHistory = [
        ...(initialBid ? [{
                type: 'INITIAL_BID',
                madeBy: application.user,
                madeByRole: project_enum_1.CounterOfferRoleEnum.applicant,
                maximumPrice: initialBid.maximumPrice,
                milestones: initialBid.milestones || [],
                message: null,
                status: offers.length ? 'countered' : 'submitted',
                createdAt: application.appliedAt || application.createdAt,
                respondedAt: null,
            }] : []),
        ...offers.map((offer) => ({
            _id: offer._id,
            type: 'COUNTER_OFFER',
            madeBy: offer.madeBy,
            madeByRole: offer.madeByRole,
            maximumPrice: offer.maximumPrice,
            milestones: offer.milestones || [],
            message: offer.message || null,
            status: offer.status,
            createdAt: offer.createdAt,
            respondedAt: offer.respondedAt || null,
        })),
    ];
    const attentionMap = await jobAttentionService.getApplicationAttentionSummaries(userId, [applicationId]);
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, {
        ...application,
        participantRole: userId === jobOwnerId ? project_enum_1.CounterOfferRoleEnum.job_owner : project_enum_1.CounterOfferRoleEnum.applicant,
        initialBid,
        currentBid,
        bidHistory,
        latestCounterOffer: offers.length ? offers[offers.length - 1] : null,
        counterOfferSummary: counterOfferSummary(application),
        attention: attentionMap.get(applicationId) || jobAttentionService.emptyAttentionSummary(),
    });
});
const counterOfferSummary = (project) => {
    const offers = project.counterOffers || [];
    const jobOwnerUsed = offers.filter((offer) => offer.madeByRole === project_enum_1.CounterOfferRoleEnum.job_owner).length;
    const applicantUsed = offers.filter((offer) => offer.madeByRole === project_enum_1.CounterOfferRoleEnum.applicant).length;
    return {
        maxPerParty: 2,
        jobOwnerUsed,
        applicantUsed,
        jobOwnerRemaining: Math.max(0, 2 - jobOwnerUsed),
        applicantRemaining: Math.max(0, 2 - applicantUsed),
    };
};
exports.counterBidController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = String(req.user.id);
    const { projectId } = req.params;
    const { maximumPrice, milestones, message } = req.body;
    const project = await projectService.fetchProjectById(projectId);
    if (!project)
        throw new error_1.NotFoundError("Application not found!");
    const isOwner = String(project.creator) === userId;
    const isApplicant = String(project.user) === userId;
    if (!isOwner && !isApplicant)
        throw new error_1.UnauthorizedError("Only the job owner or applicant can counter this bid!");
    const job = await jobService.fetchJobById(String(project.job));
    if (!job)
        throw new error_1.NotFoundError("Job not found!");
    if (job.type !== jobs_enum_1.JobType.biddable)
        throw new error_1.BadRequestError("Counteroffers are only allowed for biddable jobs!");
    if (job.acceptedApplicationId || ![project_enum_1.ProjectStatusEnum.applied, project_enum_1.ProjectStatusEnum.in_review, project_enum_1.ProjectStatusEnum.pending].includes(project.status)) {
        throw new error_1.BadRequestError("This application is no longer open for negotiation!");
    }
    const role = isOwner ? project_enum_1.CounterOfferRoleEnum.job_owner : project_enum_1.CounterOfferRoleEnum.applicant;
    const offers = project.counterOffers || [];
    const latest = offers[offers.length - 1];
    const used = offers.filter((offer) => offer.madeByRole === role).length;
    if (used >= 2)
        throw new error_1.BadRequestError(`The ${isOwner ? 'job owner' : 'applicant'} has already used both counteroffers!`);
    if (!latest && isApplicant)
        throw new error_1.BadRequestError("The applicant's original bid is already the current offer. Wait for the job owner to counter it!");
    if (latest?.status === project_enum_1.CounterOfferStatusEnum.accepted)
        throw new error_1.BadRequestError("This negotiation has already been accepted!");
    if (latest?.status === project_enum_1.CounterOfferStatusEnum.pending && latest.madeByRole === role) {
        throw new error_1.BadRequestError("You cannot make two counteroffers in a row. Wait for the other party to respond!");
    }
    if (latest?.status === project_enum_1.CounterOfferStatusEnum.rejected && latest.madeByRole !== role) {
        throw new error_1.BadRequestError("Only the party whose counteroffer was rejected can submit the next counteroffer!");
    }
    const milestoneIds = milestones.map((milestone) => String(milestone.milestoneId));
    const validMilestoneIds = new Set((job.milestones || []).map((milestone) => String(milestone._id)));
    if (new Set(milestoneIds).size !== milestoneIds.length || milestoneIds.some((id) => !validMilestoneIds.has(id))) {
        throw new error_1.BadRequestError("Each milestoneId must be unique and belong to this job!");
    }
    if (milestoneIds.length !== validMilestoneIds.size) {
        throw new error_1.BadRequestError("The counteroffer must include every job milestone!");
    }
    const milestoneTotal = milestones.reduce((sum, milestone) => sum + Number(milestone.amount), 0);
    if (Math.abs(milestoneTotal - Number(maximumPrice)) > 0.01) {
        throw new error_1.BadRequestError("maximumPrice must equal the total of all milestone amounts!");
    }
    if (!project.initialBiddableDetails)
        project.initialBiddableDetails = project.biddableDetails;
    if (latest?.status === project_enum_1.CounterOfferStatusEnum.pending) {
        latest.status = project_enum_1.CounterOfferStatusEnum.countered;
        latest.respondedAt = new Date();
    }
    const normalizedMilestones = milestones.map((milestone) => ({
        milestoneId: milestone.milestoneId,
        amount: milestone.amount,
        achievement: milestone.achievement,
    }));
    project.counterOffers.push({
        madeBy: userId,
        madeByRole: role,
        maximumPrice,
        milestones: normalizedMilestones,
        message,
        status: project_enum_1.CounterOfferStatusEnum.pending,
    });
    project.biddableDetails = { maximumPrice, milestones: normalizedMilestones };
    await project.save();
    if (isOwner) {
        await jobAttentionService.resolveApplicationAttention({
            recipientId: userId,
            applicationId: String(project._id),
            type: job_attention_enum_1.JobAttentionType.NEW_APPLICATION,
        });
    }
    const recipientId = isOwner ? String(project.user) : String(project.creator);
    if (isOwner) {
        const createdCounterOffer = project.counterOffers[project.counterOffers.length - 1];
        const attentionEvent = await jobAttentionService.createAttentionEvent({
            jobId: String(job._id),
            applicationId: String(project._id),
            recipientId,
            actorId: userId,
            type: job_attention_enum_1.JobAttentionType.COUNTER_OFFER,
            sourceId: String(createdCounterOffer._id),
        });
        emitJobAttention(recipientId, attentionEvent);
    }
    await notificationService.createNotification({
        userId: recipientId,
        title: "New counteroffer",
        message: `${jobEmailDisplayName(req.user, "An Emilist user")} sent a counteroffer for ${job.title || "your job"}`,
        type: notification_enum_1.NotificationTypeEnum.job,
        resourceId: String(job._id),
        action: "counteroffer_received",
        metadata: {
            jobId: String(job._id),
            applicationId: String(project._id),
        },
    });
    const recipient = await userService.findUserById(recipientId);
    if (recipient?.email) {
        const recipientName = recipient.userName || recipient.firstName || 'there';
        const senderName = req.user.userName || req.user.firstName || 'A user';
        const { html, subject } = (0, templates_1.counterOfferMessage)(recipientName, senderName, job.title, Number(maximumPrice), job.currency);
        try {
            await (0, send_email_1.sendEmail)(recipient.email, subject, html);
        }
        catch (error) {
            console.error(`Failed to send counteroffer email for application ${projectId}:`, error);
        }
    }
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, {
        application: project,
        counterOfferSummary: counterOfferSummary(project),
    });
});
exports.respondToCounterBidController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = String(req.user.id);
    const { projectId } = req.params;
    const { action } = req.body;
    const project = await projectService.fetchProjectById(projectId);
    if (!project)
        throw new error_1.NotFoundError("Application not found!");
    const isOwner = String(project.creator) === userId;
    const isApplicant = String(project.user) === userId;
    if (!isOwner && !isApplicant)
        throw new error_1.UnauthorizedError("Only the job owner or applicant can respond to this counteroffer!");
    const job = await jobService.fetchJobById(String(project.job));
    if (!job)
        throw new error_1.NotFoundError("Job not found!");
    if (job.type !== jobs_enum_1.JobType.biddable)
        throw new error_1.BadRequestError("Counteroffers are only allowed for biddable jobs!");
    if (![project_enum_1.ProjectStatusEnum.applied, project_enum_1.ProjectStatusEnum.in_review, project_enum_1.ProjectStatusEnum.pending].includes(project.status)) {
        throw new error_1.BadRequestError("This application is no longer open for negotiation!");
    }
    const offers = project.counterOffers || [];
    const latest = offers[offers.length - 1];
    if (!latest || latest.status !== project_enum_1.CounterOfferStatusEnum.pending)
        throw new error_1.BadRequestError("There is no pending counteroffer to respond to!");
    if (String(latest.madeBy) === userId)
        throw new error_1.BadRequestError("You cannot respond to your own counteroffer!");
    if (job.acceptedApplicationId)
        throw new error_1.BadRequestError("This job already has an accepted applicant!");
    latest.respondedAt = new Date();
    if (action === 'reject') {
        latest.status = project_enum_1.CounterOfferStatusEnum.rejected;
        const previousOffer = offers.length > 1 ? offers[offers.length - 2] : project.initialBiddableDetails;
        if (previousOffer) {
            project.biddableDetails = {
                maximumPrice: previousOffer.maximumPrice,
                milestones: previousOffer.milestones,
            };
        }
        await project.save();
    }
    else {
        latest.status = project_enum_1.CounterOfferStatusEnum.accepted;
        jobService.activateAcceptedApplication(job, project);
        job.maximumPrice = project.biddableDetails.maximumPrice;
        (project.biddableDetails.milestones || []).forEach((offeredMilestone) => {
            const milestone = (job.milestones || []).find((item) => String(item._id) === String(offeredMilestone.milestoneId));
            if (milestone) {
                milestone.amount = offeredMilestone.amount;
                milestone.achievement = offeredMilestone.achievement;
            }
        });
        await projectService.updateRejectProject(projectId, String(job._id));
        await project.save();
        await job.save();
    }
    if (isOwner) {
        await jobAttentionService.resolveApplicationAttention({
            recipientId: userId,
            applicationId: String(project._id),
            type: job_attention_enum_1.JobAttentionType.NEW_APPLICATION,
        });
    }
    await notificationService.createNotification({
        userId: String(latest.madeBy),
        title: `Counteroffer ${action}ed`,
        message: `${jobEmailDisplayName(req.user, "An Emilist user")} ${action}ed your counteroffer for ${job.title || "your job"}`,
        type: notification_enum_1.NotificationTypeEnum.job,
        resourceId: String(job._id),
        action: `counteroffer_${action}ed`,
        metadata: {
            jobId: String(job._id),
            applicationId: String(project._id),
        },
    });
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, {
        application: project,
        counterOfferSummary: counterOfferSummary(project),
    });
});
exports.markJobAttentionViewedController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = String(req.user.id);
    const { jobId } = req.params;
    const job = await jobService.fetchJobById(jobId);
    if (!job)
        throw new error_1.NotFoundError('Job not found!');
    if (String(job.userId) !== userId)
        throw new error_1.UnauthorizedError('Only the job owner can view job applicant attention!');
    const attention = await jobAttentionService.markAttentionViewed({
        recipientId: userId,
        jobId,
        type: job_attention_enum_1.JobAttentionType.NEW_APPLICATION,
        eventIds: req.body.eventIds,
        viewedThrough: req.body.viewedThrough ? new Date(req.body.viewedThrough) : undefined,
    });
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, { attention });
});
exports.markApplicationAttentionViewedController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = String(req.user.id);
    const { applicationId } = req.params;
    const project = await projectService.fetchProjectById(applicationId);
    if (!project)
        throw new error_1.NotFoundError('Application not found!');
    if (String(project.user) !== userId)
        throw new error_1.UnauthorizedError('Only the applicant can view counteroffer attention!');
    const attention = await jobAttentionService.markAttentionViewed({
        recipientId: userId,
        applicationId,
        type: job_attention_enum_1.JobAttentionType.COUNTER_OFFER,
        eventIds: req.body.eventIds,
        viewedThrough: req.body.viewedThrough ? new Date(req.body.viewedThrough) : undefined,
    });
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, { attention });
});
exports.listJobController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user.id;
    const { jobId } = req.params;
    const job = await jobService.fetchJobById(jobId);
    if (!job)
        throw new error_1.NotFoundError("Job not found!");
    if (String(job.userId) !== String(userId))
        throw new error_1.UnauthorizedError("Unauthorized!");
    const data = await jobService.setJobListing(jobId, String(userId), true);
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, "Job listed successfully");
});
exports.delistJobController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user.id;
    const { jobId } = req.params;
    const job = await jobService.fetchJobById(jobId);
    if (!job)
        throw new error_1.NotFoundError("Job not found!");
    if (String(job.userId) !== String(userId))
        throw new error_1.UnauthorizedError("Unauthorized!");
    const data = await jobService.setJobListing(jobId, String(userId), false);
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, "Job delisted successfully");
});
exports.updateJobController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user.id;
    const { jobId } = req.params;
    const files = req.files;
    const updates = req.body;
    const job = await jobService.fetchJobById(jobId);
    if (!job)
        throw new error_1.NotFoundError("Job not found!");
    if (String(job.userId) !== String(userId))
        throw new error_1.UnauthorizedError("Unauthorized!");
    if (job.acceptedApplicationId) {
        throw new error_1.BadRequestError("You can only edit a job with no accepted applicant!");
    }
    // Map new fields to legacy fields for backward compatibility
    const mappedUpdates = mapJobBodyToLegacy(updates);
    // If jobUrgency is being changed, clear old conditional fields
    if (mappedUpdates.jobUrgency && mappedUpdates.jobUrgency !== job.jobUrgency) {
        sanitizeByUrgency(job.toObject());
        // Also reset on the document itself
        if (mappedUpdates.jobUrgency === jobs_enum_1.JobUrgencyEnum.right_now) {
            job.jobFrequency = undefined;
            job.recurringBudget = undefined;
            job.jobSchedule = undefined;
            job.estimatedBudget = undefined;
            job.startDate = undefined;
            job.endDate = undefined;
        }
        else if (mappedUpdates.jobUrgency === jobs_enum_1.JobUrgencyEnum.in_future) {
            job.jobFrequency = undefined;
            job.recurringBudget = undefined;
            job.jobDuration = undefined;
            job.totalBudget = undefined;
        }
        else if (mappedUpdates.jobUrgency === jobs_enum_1.JobUrgencyEnum.regularly) {
            job.jobSchedule = undefined;
            job.estimatedBudget = undefined;
            job.jobDuration = undefined;
            job.totalBudget = undefined;
        }
    }
    // Handle file uploads
    if (files && files.length > 0) {
        const fileObjects = files.map((file) => ({
            id: new mongoose_1.default.Types.ObjectId(),
            url: file.path,
        }));
        mappedUpdates.jobFiles = [...(job.jobFiles || []), ...fileObjects];
        // Also add to images
        const newImageUrls = files.map((file) => file.path);
        mappedUpdates.images = [...(job.images || []), ...newImageUrls];
    }
    // Apply updates
    Object.keys(mappedUpdates).forEach((key) => {
        job[key] = mappedUpdates[key];
    });
    await job.save();
    const data = await jobService.fetchJobById(jobId);
    (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.jobStatusController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user.id;
    const { projectId } = req.params;
    const { status } = req.body;
    const project = await projectService.fetchProjectById(projectId);
    if (!project) {
        throw new error_1.NotFoundError("Application not found!");
    }
    const user = await userService.findUserById(project.user);
    if (!user)
        throw new error_1.NotFoundError("Applicant not found!");
    if (project.creator != userId) {
        throw new error_1.UnauthorizedError("UnAuthorized!");
    }
    const job = await jobService.fetchJobById(String(project.job));
    if (!job)
        throw new error_1.NotFoundError("Job not found!");
    const applicantName = jobEmailDisplayName(user, "there");
    const jobOwnerName = jobEmailDisplayName(req.user, "The job owner");
    const emailJobTitle = job.title || "the job";
    if (status == project_enum_1.ProjectStatusEnum.pending || status == "applied" || status == project_enum_1.ProjectStatusEnum.applied) {
        job.status = jobs_enum_1.JobStatusEnum.listed;
        project.status = project_enum_1.ProjectStatusEnum.applied;
    }
    else if (status == project_enum_1.ProjectStatusEnum.accepted) {
        if (project.counterOffers?.length) {
            throw new error_1.BadRequestError("Use the counteroffer response endpoint to accept the negotiated bid!");
        }
        jobService.activateAcceptedApplication(job, project);
        if (job.type === jobs_enum_1.JobType.biddable && project.biddableDetails) {
            job.maximumPrice = project.biddableDetails.maximumPrice;
            project.biddableDetails.milestones.forEach((projectMilestone) => {
                const jobMilestone = job.milestones.find((m) => m._id.toString() === projectMilestone.milestoneId);
                if (jobMilestone) {
                    jobMilestone.amount = projectMilestone.amount;
                    jobMilestone.achievement = projectMilestone.achievement;
                }
            });
        }
        await projectService.updateRejectProject(projectId, String(job._id));
        const applicationStatus = "accepted";
        const notificationPayload = {
            userId: project.user,
            title: `Job application ${applicationStatus}`,
            message: `${jobOwnerName} ${applicationStatus} your job application titled: ${emailJobTitle}`,
            type: notification_enum_1.NotificationTypeEnum.job,
            resourceId: String(job._id),
            action: "application_accepted",
            metadata: { jobId: String(job._id), applicationId: String(project._id) },
        };
        const { html, subject } = (0, templates_1.acceptJobApplicationMessage)(applicantName, jobOwnerName, emailJobTitle, applicationStatus);
        await (0, send_email_1.sendEmail)(user.email, subject, html);
        await notificationService.createNotification(notificationPayload);
    }
    else if (status == project_enum_1.ProjectStatusEnum.rejected) {
        project.rejectedAt = new Date();
        project.status = status;
        const applicationStatus = "rejected";
        const notificationPayload = {
            userId: project.user,
            title: `Job application ${applicationStatus}`,
            message: `${jobOwnerName} ${applicationStatus} your job application titled: ${emailJobTitle}`,
            type: notification_enum_1.NotificationTypeEnum.job,
            resourceId: String(job._id),
            action: "application_rejected",
            metadata: { jobId: String(job._id), applicationId: String(project._id) },
        };
        const { html, subject } = (0, templates_1.acceptJobApplicationMessage)(applicantName, jobOwnerName, emailJobTitle, applicationStatus);
        await (0, send_email_1.sendEmail)(user.email, subject, html);
        await notificationService.createNotification(notificationPayload);
    }
    else if (status == project_enum_1.ProjectStatusEnum.pause) {
        job.status = jobs_enum_1.JobStatusEnum.paused;
        job.pausedDate = new Date();
        job.milestones.forEach((milestone) => {
            if (milestone.status !== jobs_enum_1.MilestoneEnum.completed && milestone.status !== jobs_enum_1.MilestoneEnum.pending) {
                milestone.status = jobs_enum_1.MilestoneEnum.paused;
            }
        });
        const applicationStatus = "paused";
        const notificationPayload = {
            userId: project.user,
            title: `Job ${applicationStatus}`,
            message: `${jobOwnerName} ${applicationStatus} your job application titled: ${emailJobTitle}`,
            type: notification_enum_1.NotificationTypeEnum.job,
            resourceId: String(job._id),
            action: "job_paused",
            metadata: { jobId: String(job._id), applicationId: String(project._id) },
        };
        const { html, subject } = (0, templates_1.acceptJobApplicationMessage)(applicantName, jobOwnerName, emailJobTitle, applicationStatus);
        await (0, send_email_1.sendEmail)(user.email, subject, html);
        await notificationService.createNotification(notificationPayload);
    }
    else if (status == project_enum_1.ProjectStatusEnum.unpause) {
        job.status = jobs_enum_1.JobStatusEnum.active;
        job.milestones.forEach((milestone) => {
            if (milestone.status === jobs_enum_1.MilestoneEnum.paused) {
                milestone.status = jobs_enum_1.MilestoneEnum.active;
            }
        });
        const applicationStatus = "unpaused";
        const notificationPayload = {
            userId: project.user,
            title: `Job application ${applicationStatus}`,
            message: `${jobOwnerName} ${applicationStatus} your job application titled: ${emailJobTitle}`,
            type: notification_enum_1.NotificationTypeEnum.job,
            resourceId: String(job._id),
            action: "job_unpaused",
            metadata: { jobId: String(job._id), applicationId: String(project._id) },
        };
        const { html, subject } = (0, templates_1.acceptJobApplicationMessage)(applicantName, jobOwnerName, emailJobTitle, applicationStatus);
        await (0, send_email_1.sendEmail)(user.email, subject, html);
        await notificationService.createNotification(notificationPayload);
    }
    await project.save();
    if ([project_enum_1.ProjectStatusEnum.accepted, project_enum_1.ProjectStatusEnum.rejected, project_enum_1.ProjectStatusEnum.pause, project_enum_1.ProjectStatusEnum.unpause].includes(status)) {
        await jobAttentionService.resolveApplicationAttention({
            recipientId: String(userId),
            applicationId: String(project._id),
            type: job_attention_enum_1.JobAttentionType.NEW_APPLICATION,
        });
    }
    // If every application is now rejected/cancelled and none accepted, revert job to listed.
    try {
        if (status == project_enum_1.ProjectStatusEnum.rejected) {
            const ProjectModel = project_model_1.default;
            const remaining = await ProjectModel.countDocuments({ job: job._id, status: { $nin: [project_enum_1.ProjectStatusEnum.rejected, "rejected", "cancelled"] } });
            if (remaining === 0 && !job.acceptedApplicationId) {
                job.status = jobs_enum_1.JobStatusEnum.listed;
            }
            else if (remaining > 0 && String(job.status) === String(jobs_enum_1.JobStatusEnum.listed)) {
                job.status = jobs_enum_1.JobStatusEnum.in_review;
            }
        }
    }
    catch (e) { }
    await job.save();
    const data = await jobService.fetchJobById(String(job._id));
    (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.fetchJobByStatusController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user.id;
    const { status, orderBy = "newest", page = 1, limit = 10 } = req.query;
    const pageNumber = Number(page);
    const limitNumber = Number(limit);
    const now = new Date();
    let data = [];
    const jobs = await jobService.fetchJobsByUserId(userId, String(orderBy).toLowerCase());
    const processedJobs = jobs.map((job) => {
        const totalMilestones = job.milestones?.length || 0;
        const progressMilestones = job.milestones?.filter((m) => m.status === jobs_enum_1.MilestoneEnum.completed).length || 0;
        const milestoneProgress = `${progressMilestones}/${totalMilestones}`;
        const overallDueDate = jobService.calculateJobDueDate(job);
        const currentMilestoneIndex = (job.milestones || []).findIndex((milestone) => milestone.status === jobs_enum_1.MilestoneEnum.active || milestone.status === jobs_enum_1.MilestoneEnum.paused);
        const currentMilestoneDueDate = currentMilestoneIndex >= 0
            ? jobService.calculateJobDueDate({
                ...(typeof job.toObject === 'function' ? job.toObject() : job),
                milestones: job.milestones.slice(0, currentMilestoneIndex + 1),
            })
            : null;
        const isOverdue = jobService.resolveJobLifecycleStatus(job, now) === jobs_enum_1.JobStatusEnum.overdue;
        return {
            ...(typeof job.toObject === 'function' ? job.toObject() : job),
            milestoneProgress,
            overallDueDate,
            currentMilestoneDueDate,
            isOverdue,
        };
    });
    if (status === jobs_enum_1.JobStatusEnum.pending || status === jobs_enum_1.JobStatusEnum.listed || status === "listed") {
        const sLower = String(status).toLowerCase().trim();
        if (sLower === "listed") {
            data = processedJobs.filter((job) => job.status === jobs_enum_1.JobStatusEnum.pending || job.status === jobs_enum_1.JobStatusEnum.listed || job.status === "listed");
        }
        else if (sLower === "in review" || sLower === "in_review") {
            data = processedJobs.filter((job) => job.status === jobs_enum_1.JobStatusEnum.in_review || job.status === "in review");
        }
        else {
            data = processedJobs.filter((job) => job.status === jobs_enum_1.JobStatusEnum.pending || job.status === jobs_enum_1.JobStatusEnum.listed || job.status === "listed" || job.status === jobs_enum_1.JobStatusEnum.in_review || job.status === "in review");
        }
    }
    if (status === jobs_enum_1.JobStatusEnum.in_review || status === "in review" || status === "in_review") {
        data = processedJobs.filter((job) => job.status === jobs_enum_1.JobStatusEnum.in_review || job.status === "in review");
    }
    if (status === jobs_enum_1.JobStatusEnum.complete) {
        data = processedJobs.filter((job) => job.status === jobs_enum_1.JobStatusEnum.complete);
    }
    if (status === jobs_enum_1.JobStatusEnum.active) {
        data = processedJobs.filter((job) => {
            return jobService.resolveJobLifecycleStatus(job, now) === jobs_enum_1.JobStatusEnum.active;
        });
    }
    if (status === jobs_enum_1.JobStatusEnum.paused) {
        data = processedJobs.filter((job) => job.status === jobs_enum_1.JobStatusEnum.paused);
    }
    if (status === jobs_enum_1.JobStatusEnum.overdue) {
        data = processedJobs.filter((job) => jobService.resolveJobLifecycleStatus(job, now) === jobs_enum_1.JobStatusEnum.overdue);
    }
    const totalJobs = data.length;
    const totalPages = Math.ceil(totalJobs / limitNumber);
    const startIndex = (pageNumber - 1) * limitNumber;
    const paginatedJobs = data.slice(startIndex, startIndex + limitNumber);
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, {
        jobs: paginatedJobs,
        totalJobs,
        totalPages,
        currentPage: pageNumber,
        limit: limitNumber,
    });
});
exports.deleteFileController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const { jobId, fileId } = req.params;
    const job = await jobService.fetchJobById(jobId);
    if (!job) {
        throw new error_1.NotFoundError('Job not found');
    }
    job.jobFiles = job.jobFiles.filter((file) => file.id.toString() !== fileId);
    await job.save();
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, "Image deleted successfully");
});
exports.acceptDirectJobController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const { projectId } = req.params;
    const { status, businessId } = req.body;
    const user = req.user;
    const project = await projectService.fetchProjectById(projectId);
    if (!project) {
        throw new error_1.NotFoundError("Application not found!");
    }
    if (String(project.user) !== String(user.id)) {
        throw new error_1.BadRequestError("Unauthorized!");
    }
    const job = await jobService.fetchJobById(String(project.job));
    if (!job) {
        throw new error_1.NotFoundError("Job not found!");
    }
    if (status == project_enum_1.ProjectStatusEnum.accepted) {
        let acceptedBusiness = null;
        if (businessId) {
            acceptedBusiness = await businessService.fetchSingleBusiness(String(businessId));
        }
        else if (project.businessId) {
            acceptedBusiness = await businessService.fetchSingleBusiness(String(project.businessId));
        }
        else {
            const businesses = await businessService.fetchUserBusiness(String(user.id));
            acceptedBusiness = businesses[0] || null;
        }
        if (!acceptedBusiness)
            throw new error_1.BadRequestError("Create or select your artisan business before accepting this direct job!");
        if (String(acceptedBusiness.userId?._id || acceptedBusiness.userId) !== String(user.id)) {
            throw new error_1.UnauthorizedError("The selected business does not belong to you!");
        }
        jobService.activateAcceptedApplication(job, project);
        project.businessId = acceptedBusiness._id;
        project.directJobStatus = project_enum_1.ProjectStatusEnum.accepted;
    }
    else if (status == project_enum_1.ProjectStatusEnum.rejected) {
        project.status = project_enum_1.ProjectStatusEnum.rejected;
        project.directJobStatus = project_enum_1.ProjectStatusEnum.rejected;
        job.acceptedApplicationId = undefined;
        job.status = jobs_enum_1.JobStatusEnum.listed;
        job.type = jobs_enum_1.JobType.regular;
    }
    ;
    await project.save();
    // If every application is now rejected/cancelled and none accepted, revert job to listed.
    try {
        if (status == project_enum_1.ProjectStatusEnum.rejected) {
            const ProjectModel = project_model_1.default;
            const remaining = await ProjectModel.countDocuments({ job: job._id, status: { $nin: [project_enum_1.ProjectStatusEnum.rejected, "rejected", "cancelled"] } });
            if (remaining === 0 && !job.acceptedApplicationId) {
                job.status = jobs_enum_1.JobStatusEnum.listed;
            }
            else if (remaining > 0 && String(job.status) === String(jobs_enum_1.JobStatusEnum.listed)) {
                job.status = jobs_enum_1.JobStatusEnum.in_review;
            }
        }
    }
    catch (e) { }
    await job.save();
    const jobOwner = await userService.findUserById(job.userId);
    const applicationStatus = status;
    const notificationPayload = {
        userId: job.userId,
        title: `Direct job ${applicationStatus}`,
        message: `${jobEmailDisplayName(req.user, "The assigned professional")} ${applicationStatus} your direct job with ID: ${job._id}`,
        type: notification_enum_1.NotificationTypeEnum.job,
        resourceId: String(job._id),
        action: `direct_job_${applicationStatus}`,
        metadata: { jobId: String(job._id), applicationId: String(project._id) },
    };
    const { html, subject } = (0, templates_1.acceptDirectJobApplicationMessage)(jobEmailDisplayName(jobOwner, "there"), jobEmailDisplayName(user, "The assigned professional"), String(job._id));
    await (0, send_email_1.sendEmail)(jobOwner.email, subject, html);
    await notificationService.createNotification(notificationPayload);
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, "Status changed successfully");
});
exports.fetchUserAppliedJobsController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const user = req.user;
    const { status, search = null, title, location, category, service } = req.query;
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;
    const skip = (page - 1) * limit;
    const statusEnum = status ? status : null;
    const filters = {
        title,
        location,
        category,
        service
    };
    const data = await jobService.fetchUserJobApplications(user.id, skip, limit, statusEnum, page, search, filters);
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.fetchApplicationByStatusController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const user = req.user;
    const { status } = req.query;
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;
    const skip = (page - 1) * limit;
    const data = await jobService.fetchUserApplications(user.id, skip, limit, status, page);
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.updateMilestoneStatusController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const user = req.user;
    const { milestoneId, jobId } = req.params;
    const { status, note, additionalAmount } = req.body;
    const job = await jobService.fetchJobById(String(jobId));
    if (!job) {
        throw new error_1.NotFoundError("Job not found!");
    }
    if (job.status == jobs_enum_1.JobStatusEnum.pending || job.status == jobs_enum_1.JobStatusEnum.listed) {
        throw new error_1.BadRequestError("You cannot update a listed job milestone");
    }
    const project = await projectService.fetchProjectById(String(job.acceptedApplicationId));
    if (!project) {
        throw new error_1.NotFoundError("Application not found!");
    }
    if (String(project.user) !== String(user.id)) {
        throw new error_1.UnauthorizedError("Unauthorized!");
    }
    const milestoneIndex = job.milestones.findIndex((milestone) => String(milestone._id) === String(milestoneId));
    if (milestoneIndex === -1) {
        throw new error_1.NotFoundError("Milestone not found");
    }
    const milestone = job.milestones[milestoneIndex];
    milestone.status = status;
    const invoiceWasAlreadyRaised = Boolean(milestone.invoice?.invoiceRaised);
    let invoiceRaisedNow = false;
    if (status === jobs_enum_1.MilestoneEnum.completed) {
        const nextMilestone = job.milestones[milestoneIndex + 1];
        if (nextMilestone && nextMilestone.status === jobs_enum_1.MilestoneEnum.pending) {
            nextMilestone.status = jobs_enum_1.MilestoneEnum.active;
        }
        if (note) {
            milestone.invoice.note = note;
        }
        if (additionalAmount) {
            milestone.invoice.additionalAmount = additionalAmount;
        }
        jobService.raiseMilestoneInvoice(milestone.invoice);
        invoiceRaisedNow = !invoiceWasAlreadyRaised;
        if (invoiceRaisedNow) {
            milestone.invoice.paymentReminderLastSentAt = milestone.invoice.issuedAt || new Date();
            milestone.invoice.paymentReminderCount = 1;
        }
    }
    if (!milestone)
        throw new error_1.NotFoundError("Milestone not found");
    milestone.status = status;
    await job.save();
    if (invoiceRaisedNow) {
        const owner = await authService.findUserWithoutDetailsById(String(job.userId));
        if (owner) {
            try {
                await invoicePaymentReminderService.sendInvoicePaymentReminder(job, milestone, owner, true);
            }
            catch (error) {
                console.error("Could not create invoice payment reminder:", error);
            }
        }
    }
    const data = await jobService.fetchJobById(String(jobId));
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.rejectMilestoneController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const { jobId, milestoneId } = req.params;
    const { reason } = req.body;
    const job = await jobService.fetchJobById(String(jobId));
    if (!job)
        throw new error_1.NotFoundError('Job not found!');
    if (String(job.userId) !== String(req.user.id)) {
        throw new error_1.UnauthorizedError('Only the job owner can reject a milestone!');
    }
    const milestoneIndex = job.milestones.findIndex((item) => String(item._id) === String(milestoneId));
    if (milestoneIndex === -1)
        throw new error_1.NotFoundError('Milestone not found!');
    const milestone = job.milestones[milestoneIndex];
    if (milestone.status !== jobs_enum_1.MilestoneEnum.completed) {
        throw new error_1.BadRequestError('Only a completed milestone can be rejected!');
    }
    if (milestone.paymentStatus === jobs_enum_1.MilestonePaymentStatus.paid) {
        throw new error_1.BadRequestError('A paid milestone cannot be rejected!');
    }
    jobService.rejectCompletedMilestone(milestone, reason);
    const nextMilestone = job.milestones[milestoneIndex + 1];
    if (nextMilestone?.status === jobs_enum_1.MilestoneEnum.active
        && nextMilestone.paymentStatus !== jobs_enum_1.MilestonePaymentStatus.paid) {
        nextMilestone.status = jobs_enum_1.MilestoneEnum.pending;
    }
    job.status = jobs_enum_1.JobStatusEnum.active;
    const project = await projectService.fetchProjectById(String(job.acceptedApplicationId));
    if (project && project.status === project_enum_1.ProjectStatusEnum.completed) {
        project.status = project_enum_1.ProjectStatusEnum.accepted;
        await project.save();
    }
    await job.save();
    const data = await jobService.fetchJobById(String(jobId));
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.requestForQuoteController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const { jobId } = req.params;
    const loggedInUser = req.user;
    const job = await jobService.fetchJobById(String(jobId));
    if (!job) {
        throw new error_1.NotFoundError("Job not found!");
    }
    if (String(loggedInUser.id) !== String(job.userId)) {
        throw new error_1.UnauthorizedError("Unauthorized");
    }
    if (job.status !== jobs_enum_1.JobStatusEnum.active && job.status !== jobs_enum_1.JobStatusEnum.paused) {
        throw new error_1.BadRequestError("You can only request for quote on an active or paused job!");
    }
    job.isRequestForQuote = true;
    const project = await projectService.fetchProjectById(String(job.acceptedApplicationId));
    const user = await authService.findUserById(String(project?.user));
    if (!user)
        throw new error_1.NotFoundError("user not found!");
    await job.save();
    const { html, subject } = (0, templates_1.requestForQuoteMessage)(jobEmailDisplayName(user, "there"), jobEmailDisplayName(req.user, "The job owner"), String(job._id));
    await (0, send_email_1.sendEmail)(user.email, subject, html);
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, 'Request for quote sent successfully');
});
exports.postQuoteController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const loggedInUser = req.user;
    const { milestones, jobId, totalAmount } = req.body;
    const job = await jobService.fetchJobById(String(jobId));
    if (!job) {
        throw new error_1.NotFoundError("Job not found!");
    }
    if (String(loggedInUser.id) === String(job.userId)) {
        throw new error_1.UnauthorizedError("You cannot post a quote on your own job!");
    }
    if (job.status !== jobs_enum_1.JobStatusEnum.active && job.status !== jobs_enum_1.JobStatusEnum.paused) {
        throw new error_1.BadRequestError("You can only post quote on an active or paused job!");
    }
    if (!job.isRequestForQuote) {
        throw new error_1.BadRequestError("You cannot post a quote on this job");
    }
    const project = await projectService.fetchProjectById(String(job.acceptedApplicationId));
    if (!project) {
        throw new error_1.NotFoundError("Project not found!");
    }
    project.quote = {
        milestones: milestones.map((milestone) => ({
            milestoneId: milestone.milestoneId,
            amount: milestone.amount,
            achievement: milestone.achievement,
        })),
        totalAmount: totalAmount,
        postedAt: new Date()
    };
    await project.save();
    const user = await authService.findUserById(String(job.userId));
    if (!user)
        throw new error_1.NotFoundError("user not found!");
    await job.save();
    const { html, subject } = (0, templates_1.postQuoteMessage)(jobEmailDisplayName(user, "there"), jobEmailDisplayName(req.user, "The assigned professional"), String(job._id));
    await (0, send_email_1.sendEmail)(user.email, subject, html);
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, 'Quote sent successfully');
});
exports.acceptQuoteController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user.id;
    const { projectId } = req.params;
    const { status } = req.body;
    const project = await projectService.fetchProjectById(projectId);
    if (!project) {
        throw new error_1.NotFoundError("Application not found!");
    }
    if (project.creator != userId) {
        throw new error_1.UnauthorizedError("UnAuthorized!");
    }
    const job = await jobService.fetchJobById(String(project.job));
    if (!job)
        throw new error_1.NotFoundError("Job not found!");
    project.quote.status = status;
    if (status == jobs_enum_1.QuoteStatusEnum.accepted) {
        job.status = jobs_enum_1.JobStatusEnum.active;
        project.quote.acceptedAt = new Date();
        if (job.type === jobs_enum_1.JobType.biddable) {
            job.maximumPrice = project.quote.totalAmount;
        }
        else {
            job.budget = project.quote.totalAmount;
        }
        ;
        project.quote.milestones.forEach((projectMilestone) => {
            const jobMilestone = job.milestones.find((m) => m._id.toString() === projectMilestone.milestoneId);
            if (jobMilestone) {
                jobMilestone.amount = projectMilestone.amount;
                jobMilestone.achievement = projectMilestone.achievement;
            }
        });
    }
    else if (status == jobs_enum_1.QuoteStatusEnum.rejected) {
        project.quote.rejectedAt = new Date();
    }
    await project.save();
    // If every application is now rejected/cancelled and none accepted, revert job to listed.
    try {
        if (status == project_enum_1.ProjectStatusEnum.rejected) {
            const ProjectModel = project_model_1.default;
            const remaining = await ProjectModel.countDocuments({ job: job._id, status: { $nin: [project_enum_1.ProjectStatusEnum.rejected, "rejected", "cancelled"] } });
            if (remaining === 0 && !job.acceptedApplicationId) {
                job.status = jobs_enum_1.JobStatusEnum.listed;
            }
            else if (remaining > 0 && String(job.status) === String(jobs_enum_1.JobStatusEnum.listed)) {
                job.status = jobs_enum_1.JobStatusEnum.in_review;
            }
        }
    }
    catch (e) { }
    await job.save();
    const data = await jobService.fetchJobById(String(job._id));
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.updateMilestonePaymentController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const { amountPaid, paymentMethod, date, jobId, milestoneId, note } = req.body;
    if (!jobId && !milestoneId) {
        throw new error_1.NotFoundError("Ids required!");
    }
    ;
    const job = await jobService.fetchJobById(String(jobId));
    if (!job)
        throw new error_1.NotFoundError("Job not found!");
    if (String(job.userId) !== String(req.user.id))
        throw new error_1.BadRequestError("Unauthorized!");
    const milestone = job.milestones.find((milestone) => String(milestone._id) === milestoneId);
    if (!milestone) {
        throw new error_1.NotFoundError("Milestone not found within this job!");
    }
    milestone.paymentInfo = {
        amountPaid,
        paymentMethod,
        date,
        note,
    };
    if (req.file) {
        milestone.paymentInfo.paymentReciept = req.file.path;
    }
    milestone.paymentStatus = jobs_enum_1.MilestonePaymentStatus.paid;
    milestone.invoice.reviewStatus = 'paid';
    if (jobService.areAllMilestonesCompletedAndPaid(job.milestones)) {
        job.status = jobs_enum_1.JobStatusEnum.complete;
        const project = await projectService.fetchProjectById(String(job.acceptedApplicationId));
        if (project) {
            project.status = project_enum_1.ProjectStatusEnum.completed;
            await project.save();
        }
    }
    await job.save();
    const data = await jobService.fetchJobById(String(jobId));
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.jobAnalyticsController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const { startDate, endDate, year, month } = req.query;
    const userId = req.user._id;
    const data = await jobService.jobAnalytics(year, month, startDate, endDate, userId);
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.closeContractController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user._id;
    const { jobId } = req.params;
    const { rating, note, rateCommunication, isRecommendVendor } = req.body;
    const job = await jobService.fetchJobById(String(jobId));
    if (!job)
        throw new error_1.NotFoundError('Job not found!');
    const contractClosure = jobService.jobContractClosureSummary(job, String(userId));
    if (!contractClosure.isJobOwner) {
        throw new error_1.UnauthorizedError("Unauthorized!");
    }
    if (contractClosure.isAlreadyClosed)
        throw new error_1.BadRequestError('Contract is already closed!');
    if (contractClosure.hasUnresolvedDispute) {
        throw new error_1.BadRequestError('This contract cannot be closed while a milestone dispute is unresolved.');
    }
    if (!contractClosure.hasMilestones || !contractClosure.allMilestonesCompleted || !contractClosure.allMilestonesPaid) {
        throw new error_1.BadRequestError('All milestones must be completed and paid before closing the contract.');
    }
    if (job.status !== jobs_enum_1.JobStatusEnum.complete) {
        job.status = jobs_enum_1.JobStatusEnum.complete;
    }
    const project = await projectService.fetchProjectById(String(job.acceptedApplicationId));
    if (!project) {
        throw new error_1.NotFoundError("Project not found!");
    }
    const business = await businessService.fetchSingleBusiness(String(project.businessId));
    if (!business) {
        throw new error_1.NotFoundError("Business not found!");
    }
    ;
    project.status = project_enum_1.ProjectStatusEnum.completed;
    job.isClosed = true;
    const payload = {
        businessId: project.businessId,
        userId,
        rating,
        comment: note,
        rateCommunication,
        isRecommendVendor
    };
    const data = await reviewService.addReview(payload);
    await job.save();
    await project.save();
    await business.reviews?.push(data._id);
    await business.save();
    try {
        const artisan = await authService.findUserByIdAlone(String(project.user));
        if (artisan?.email) {
            const artisanName = [artisan.firstName, artisan.lastName].filter(Boolean).join(" ")
                || artisan.userName
                || artisan.email.split("@")[0];
            const ownerName = [req.user?.firstName, req.user?.lastName].filter(Boolean).join(" ")
                || req.user?.userName
                || req.user?.email?.split("@")[0]
                || "the job owner";
            const reviewUrl = (0, frontend_url_1.buildFrontendUrl)(config_1.config.frontendUrl);
            const { subject, html } = (0, templates_1.contractClosedReviewOwnerMessage)(artisanName, ownerName, String(job.title || "your completed job"), reviewUrl);
            await (0, send_email_1.sendEmail)(artisan.email, subject, html);
        }
    }
    catch (error) {
        console.error("Failed to send the contract-closed review reminder:", error);
    }
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, "Job closed successfully");
});
exports.reviewJobOwnerController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const reviewerId = String(req.user._id);
    const job = await jobService.fetchJobById(String(req.params.jobId));
    if (!job)
        throw new error_1.NotFoundError("Job not found!");
    if (!job.isClosed)
        throw new error_1.BadRequestError("The contract must be closed before the job owner can be reviewed");
    const project = await projectService.fetchProjectById(String(job.acceptedApplicationId));
    if (!project)
        throw new error_1.NotFoundError("Accepted project not found!");
    if (String(project.user?._id || project.user) !== reviewerId) {
        throw new error_1.UnauthorizedError("Only the accepted artisan can review the job owner");
    }
    const ownerId = String(job.userId?._id || job.userId);
    if (await reviewService.findJobOwnerReview(String(job._id), reviewerId, ownerId)) {
        throw new error_1.BadRequestError("You have already reviewed this job owner for this job");
    }
    const review = await reviewService.addReview({
        jobId: job._id,
        projectId: project._id,
        userId: reviewerId,
        reviewedUserId: ownerId,
        rating: req.body.rating,
        comment: req.body.comment,
        rateCommunication: req.body.rateCommunication,
        isRecommendVendor: req.body.isRecommendOwner,
    });
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.CREATED, {
        review,
        hasReviewedJobOwner: true,
        canReviewJobOwner: false,
    });
});
exports.fetchJobCountsController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user._id;
    const data = await jobService.fetchJobCount(String(userId));
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.fetchProjectCountsController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user._id;
    const data = await jobService.fetchProjectCounts(String(userId));
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.projectAnalyticsController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const { startDate, endDate, year, month } = req.query;
    const userId = req.user._id;
    const data = await jobService.projectAnalytics(year, month, startDate, endDate, userId);
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.muteJobController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const { jobId } = req.params;
    const userId = req.user._id;
    const job = await jobService.fetchJobById(jobId);
    if (!job) {
        throw new error_1.NotFoundError("Job not found!");
    }
    if (String(userId) === String(job.userId)) {
        throw new error_1.BadRequestError("You cannot mute your own job!");
    }
    const user = await userService.findUserById(userId);
    const isMuted = user?.mutedJobs.includes(jobId);
    if (isMuted) {
        return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, "Job is already muted.");
    }
    user.mutedJobs.push(jobId);
    await user?.save();
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, "Job muted successfully");
});
exports.jobLeadsController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const { page, limit } = req.query;
    const userId = req.user._id;
    const subscription = await subscriptionService.getActiveSubscription(userId);
    if (!subscription) {
        throw new error_1.BadRequestError("You do not have an active subscription.");
    }
    const plan = subscription.planId.name;
    if (plan === plan_enum_1.PlanEnum.basic) {
        throw new error_1.BadRequestError("Basic subscription does not include the ability to fetch leads.");
    }
    const data = await jobService.fetchJobLeads(userId, page, limit);
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, data);
});
exports.createRecurringJobController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const { frequency, startDate, endDate, reminderDates } = req.body;
    const jobDetails = req.body;
    const appliedUser = req.body.artisan;
    const files = req.files;
    if (files && files.length > 0) {
        const fileObjects = files.map((file) => ({
            id: new mongoose_1.default.Types.ObjectId(),
            url: file.path,
        }));
        jobDetails.jobFiles = fileObjects;
    }
    const user = await authService.findUserByEmailOrUserNameDirectJob(appliedUser);
    if (!user)
        throw new error_1.NotFoundError("User not found!");
    const userId = req.user.id;
    jobDetails.userId = userId;
    if (!jobDetails.type) {
        jobDetails.type = jobs_enum_1.JobType.direct;
    }
    const data = await jobService.createJob(jobDetails);
    const payload = {
        job: data._id,
        user: user._id,
        creator: userId,
        directJobStatus: project_enum_1.ProjectStatusEnum.pending,
    };
    const project = await projectService.createProject(payload);
    data.applications = [];
    data.applications.push(String(project._id));
    await data.save();
    const { html, subject } = (0, templates_1.directJobApplicationMessage)(jobEmailDisplayName(user, "there"), jobEmailDisplayName(req.user, "An Emilist customer"), String(data._id));
    await (0, send_email_1.sendEmail)(user.email, subject, html);
    const nextMaintenanceDate = (0, utility_1.calculateNextMaintenanceDate)(new Date(startDate), frequency);
    const recurringPayload = {
        jobId: data._id,
        frequency,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        nextMaintenanceDate,
        childJobs: [],
        reminderDates,
    };
    const recurringJob = await jobService.createRecurringJob(recurringPayload);
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.CREATED, recurringJob);
});
exports.convertJobToRecurringController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const { jobId } = req.params;
    const { frequency, startDate, endDate, reminderDates } = req.body;
    const job = await jobService.fetchJobByIdWithUserId(jobId);
    if (!job)
        throw new error_1.NotFoundError('Job not found');
    if (String(job.userId) !== String(req.user._id)) {
        throw new error_1.ForbiddenError('You can only convert a job that you own');
    }
    if ([jobs_enum_1.JobStatusEnum.draft, jobs_enum_1.JobStatusEnum.in_review, jobs_enum_1.JobStatusEnum.cancelled].includes(job.status)) {
        throw new error_1.BadRequestError(`A job with status ${job.status} cannot be converted to a recurring job`);
    }
    const assignedArtisanId = job.acceptedApplicationId?.user?._id || job.acceptedApplicationId?.user;
    if (!assignedArtisanId) {
        throw new error_1.BadRequestError('The job must have an accepted artisan before it can become recurring');
    }
    const existingPlan = await jobService.fetchRecurringJobBySourceJob(jobId);
    if (existingPlan)
        throw new error_1.BadRequestError('This job is already recurring');
    const normalizedStartDate = new Date(startDate);
    const normalizedEndDate = new Date(endDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (normalizedStartDate < today)
        throw new error_1.BadRequestError('Start date cannot be in the past');
    const nextMaintenanceDate = (0, utility_1.calculateNextMaintenanceDate)(normalizedStartDate, frequency);
    if (nextMaintenanceDate > normalizedEndDate) {
        throw new error_1.BadRequestError('The recurrence end date must include at least one maintenance occurrence');
    }
    const recurringJob = await jobService.createRecurringJob({
        jobId: job._id,
        frequency,
        startDate: normalizedStartDate,
        endDate: normalizedEndDate,
        nextMaintenanceDate,
        childJobs: [],
        reminderDates: (reminderDates || []).map((item) => ({
            day: new Date(item.day).toISOString().slice(0, 10),
            reminded: false,
        })),
    });
    try {
        job.isRecurring = true;
        job.recurringJobId = recurringJob._id;
        await job.save();
    }
    catch (error) {
        await recurringJob.deleteOne();
        throw error;
    }
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.CREATED, {
        sourceJobId: job._id,
        isRecurring: true,
        recurringJob,
        assignedArtisanId,
    });
});
exports.fetchAllRecurringJobsController = (0, error_handler_1.catchAsync)(async (req, res) => {
    const userId = req.user._id;
    const limit = req.query.limit ? Number(req.query.limit) : 10;
    const page = req.query.page ? Number(req.query.page) : 1;
    const { totalJobs, jobs } = await jobService.fetchAllRecurringJobs(userId, limit, page);
    const recurringJob = {
        page,
        limit,
        totalJobs,
        jobs
    };
    return (0, success_response_1.successResponse)(res, http_status_codes_1.StatusCodes.OK, recurringJob);
});
